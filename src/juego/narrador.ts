import { FRASES } from '../datos/frases';
import { datos } from '../nucleo/guardado';
import { elegir } from '../nucleo/util';

interface Clip { archivo: string; texto: string }

// Narrador: elige qué decir según lo que pasa y lo dice con la voz clonada (frases grabadas)
// o con la voz del sistema cuando hace falta decir nombres.
export class Narrador {
  private banco: Record<string, Clip[]> = {};
  private voz: SpeechSynthesisVoice | null = null;
  private hablando = false;
  private prioridadActual = 0;
  private finHablar = 0;
  private ultimo: Record<string, number> = {};
  private ultimoTexto = '';
  private audioActual: HTMLAudioElement | null = null;
  alSubtitulo: ((t: string) => void) | null = null;
  activo = true;

  async iniciar() {
    try {
      const r = await fetch('/voz/banco.json', { cache: 'no-store' });
      if (r.ok) this.banco = await r.json();
    } catch {
      this.banco = {};
    }
    const elegirVoz = () => {
      const vs = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('es'));
      const pref = ['es-pe', 'es-419', 'es-mx', 'es-us', 'es-co', 'es-ar', 'es-es'];
      const hombres = /(raul|raúl|jorge|pablo|alvaro|álvaro|alex|gonzalo|diego|jorge|carlos|google)/i;
      vs.sort((a, b) => {
        const pa = pref.indexOf(a.lang.toLowerCase());
        const pb = pref.indexOf(b.lang.toLowerCase());
        const ha = hombres.test(a.name) ? 0 : 1;
        const hb = hombres.test(b.name) ? 0 : 1;
        return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb) || ha - hb;
      });
      this.voz = vs[0] ?? null;
    };
    elegirVoz();
    speechSynthesis.onvoiceschanged = elegirVoz;
  }

  get tieneBanco() {
    return Object.keys(this.banco).length > 0;
  }

  // prioridad: 1 relleno, 2 jugada, 3 ocasión, 4 gol/penal/final (interrumpe)
  decir(clave: string, vars: Record<string, string> = {}, prioridad = 2, enfriar = 0) {
    if (!this.activo || datos.ajustes.voz === 'apagado') return;
    const ahora = performance.now() / 1000;
    if (enfriar > 0 && ahora - (this.ultimo[clave] ?? -99) < enfriar) return;
    const ocupado = this.hablando && ahora < this.finHablar;
    if (ocupado && prioridad <= this.prioridadActual && prioridad < 4) return;
    if (ocupado && prioridad < 3 && prioridad <= this.prioridadActual) return;
    this.ultimo[clave] = ahora;
    this.callar();

    const clips = datos.ajustes.voz === 'clonada' ? this.banco[clave] : undefined;
    if (clips && clips.length) {
      const c = elegir(clips);
      this.reproducir(c, prioridad);
      return;
    }
    const plantillas = FRASES[clave];
    if (!plantillas) return;
    let t = elegir(plantillas);
    if (t === this.ultimoTexto && plantillas.length > 1) t = elegir(plantillas);
    this.ultimoTexto = t;
    const texto = t.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
    this.hablar(texto, prioridad, clave === 'gol' || clave === 'penal');
  }

  // Frase de relleno (auspicios): solo si el narrador está callado.
  decirSiLibre(texto: string) {
    if (!this.activo || datos.ajustes.voz === 'apagado') return;
    if (this.hablando && performance.now() / 1000 < this.finHablar) return;
    this.hablar(texto, 1, false);
  }

  // Mención del auspiciador: siempre se dice. Si el narrador está en algo importante, espera su turno;
  // si solo está rellenando, lo corta después de un rato.
  decirAuspicio(texto: string, intentos = 16) {
    if (!this.activo || datos.ajustes.voz === 'apagado') return;
    const ocupado = this.hablando && performance.now() / 1000 < this.finHablar;
    if (!ocupado || (intentos <= 8 && this.prioridadActual <= 2)) {
      this.callar();
      this.hablar(texto, 2, false);
      return;
    }
    if (intentos > 0) setTimeout(() => this.decirAuspicio(texto, intentos - 1), 500);
  }

  // Texto libre (presentación de equipos).
  decirTexto(texto: string, prioridad = 3) {
    if (!this.activo || datos.ajustes.voz === 'apagado') return;
    this.callar();
    this.hablar(texto, prioridad, false);
  }

  private reproducir(c: Clip, prioridad: number) {
    const a = new Audio('/voz/' + c.archivo);
    a.volume = Math.min(1, datos.ajustes.volumen * 1.1);
    this.audioActual = a;
    this.hablando = true;
    this.prioridadActual = prioridad;
    this.finHablar = performance.now() / 1000 + 8;
    a.onended = () => this.terminar();
    a.onloadedmetadata = () => (this.finHablar = performance.now() / 1000 + a.duration + 0.2);
    a.play().catch(() => this.terminar());
    this.subtitulo(c.texto);
  }

  // Voz grave y pausada para la firma de la intro (sin subtítulo).
  firma(texto: string) {
    if (!('speechSynthesis' in window) || datos.ajustes.voz === 'apagado') return;
    const u = new SpeechSynthesisUtterance(texto);
    if (this.voz) u.voice = this.voz;
    u.lang = this.voz?.lang ?? 'es-419';
    u.rate = 0.85;
    u.pitch = 0.7;
    u.volume = Math.min(1, datos.ajustes.volumen * 1.1);
    speechSynthesis.speak(u);
  }

  private hablar(texto: string, prioridad: number, emocion: boolean) {
    this.subtitulo(texto);
    if (!('speechSynthesis' in window)) return;
    const u = new SpeechSynthesisUtterance(texto);
    if (this.voz) u.voice = this.voz;
    u.lang = this.voz?.lang ?? 'es-419';
    u.rate = emocion ? 1.25 : 1.12;
    u.pitch = emocion ? 1.15 : 1.0;
    u.volume = Math.min(1, datos.ajustes.volumen * 1.1);
    u.onend = () => this.terminar();
    u.onerror = () => this.terminar();
    this.hablando = true;
    this.prioridadActual = prioridad;
    this.finHablar = performance.now() / 1000 + texto.length / 13 + 0.5;
    speechSynthesis.speak(u);
  }

  private subtitulo(t: string) {
    if (datos.ajustes.subtitulos) this.alSubtitulo?.(t);
  }

  private terminar() {
    this.hablando = false;
    this.prioridadActual = 0;
    this.alSubtitulo?.('');
  }

  callar() {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    if (this.audioActual) {
      this.audioActual.pause();
      this.audioActual = null;
    }
    this.hablando = false;
    this.prioridadActual = 0;
  }

  get libre() {
    return !this.hablando || performance.now() / 1000 > this.finHablar;
  }
}

export const narrador = new Narrador();
