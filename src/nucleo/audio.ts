import { datos } from './guardado';

// Sonido hecho con WebAudio (sin archivos): tribuna, pito, patadas, lluvia, red.
class Audio {
  ctx: AudioContext | null = null;
  private maestro!: GainNode;
  private tribunaGain!: GainNode;
  private tribunaFiltro!: BiquadFilterNode;
  private lluviaGain!: GainNode;
  private ruido!: AudioBuffer;
  private busMusica!: GainNode;
  musicaActiva = true;
  private sonando = false;
  private paso = 0;
  private proximo = 0;
  intensidad = 0.3; // 0–1, emoción de la tribuna
  private meta = 0.3;

  iniciar() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.maestro = ctx.createGain();
    // limitador final: nada pasa de 0 dB aunque suenen muchas cosas juntas
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -4;
    lim.knee.value = 2;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.15;
    this.maestro.connect(lim).connect(ctx.destination);
    this.busMusica = ctx.createGain();
    // compresor: junta la orquesta y evita que sature
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    comp.attack.value = 0.01;
    comp.release.value = 0.2;
    this.busMusica.connect(comp).connect(this.maestro);

    const largo = ctx.sampleRate * 3;
    this.ruido = ctx.createBuffer(1, largo, ctx.sampleRate);
    const d = this.ruido.getChannelData(0);
    let marron = 0;
    for (let i = 0; i < largo; i++) {
      const b = Math.random() * 2 - 1;
      marron = (marron + 0.02 * b) / 1.02;
      d[i] = marron * 3.2 + b * 0.08;
    }
    this.crearEco();
    this.aplicarVolumen();
    if (this.quiereMusica) this.musica(true);

    // tribuna: ruido marrón filtrado que sube y baja con la emoción
    const trib = ctx.createBufferSource();
    trib.buffer = this.ruido;
    trib.loop = true;
    this.tribunaFiltro = ctx.createBiquadFilter();
    this.tribunaFiltro.type = 'bandpass';
    this.tribunaFiltro.frequency.value = 700;
    this.tribunaFiltro.Q.value = 0.6;
    this.tribunaGain = ctx.createGain();
    this.tribunaGain.gain.value = 0;
    trib.connect(this.tribunaFiltro).connect(this.tribunaGain).connect(this.maestro);
    trib.start();

    // hinchada grabada de verdad (estadio lleno) en bucle, encima del ruido sintético
    this.hinchadaGain = ctx.createGain();
    this.hinchadaGain.gain.value = 0;
    this.hinchadaGain.connect(this.maestro);
    fetch('/sonidos/hinchada.mp3')
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => {
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        src.loopStart = 2;
        src.loopEnd = buf.duration - 2;
        src.connect(this.hinchadaGain);
        src.start(0, Math.random() * (buf.duration - 4));
        this.hayHinchada = true;
      })
      .catch(() => {});

    // lluvia: ruido blanco agudo
    const blanco = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const bd = blanco.getChannelData(0);
    for (let i = 0; i < bd.length; i++) bd[i] = Math.random() * 2 - 1;
    const ll = ctx.createBufferSource();
    ll.buffer = blanco;
    ll.loop = true;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 2500;
    this.lluviaGain = ctx.createGain();
    this.lluviaGain.gain.value = 0;
    ll.connect(hp).connect(this.lluviaGain).connect(this.maestro);
    ll.start();
  }

  aplicarVolumen() {
    if (this.maestro) this.maestro.gain.value = datos.ajustes.volumen;
    if (this.busMusica) this.busMusica.gain.value = this.musicaActiva ? (datos.ajustes.musica ?? 0.6) * 0.95 : 0;
  }

  // ---------- música de los menús: himno futbolero propio (secuenciador, sin archivos) ----------
  private quiereMusica = false;
  private eco!: GainNode;
  musica(on: boolean) {
    this.quiereMusica = on;
    if (!this.ctx) return;
    if (on && !this.sonando) {
      this.paso = 0;
      this.proximo = Math.max(this.ctx.currentTime + 0.1, this.libreDesde);
    }
    this.sonando = on;
  }

  alternarMusica() {
    this.musicaActiva = !this.musicaActiva;
    this.aplicarVolumen();
  }

  // Reverberación de estadio hecha con ruido que se apaga.
  private crearEco() {
    const c = this.ctx!;
    const largo = Math.floor(c.sampleRate * 2.2);
    const ir = c.createBuffer(2, largo, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = ir.getChannelData(ch);
      for (let i = 0; i < largo; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / largo, 3.2);
    }
    const conv = c.createConvolver();
    conv.buffer = ir;
    this.eco = c.createGain();
    this.eco.gain.value = 0.32;
    this.eco.connect(conv).connect(this.busMusica);
  }

  private secuenciar() {
    if (!this.ctx || !this.sonando) return;
    const dur = 60 / 126 / 4; // semicorchea a 126 bpm
    while (this.proximo < this.ctx.currentTime + 0.15) {
      this.notaMusica(this.paso, this.proximo, dur);
      this.paso = this.paso + 1 >= 320 ? 128 : this.paso + 1; // intro y primera parte una vez; luego se repite desde el tema
      this.proximo += dur;
    }
  }

  // Himno épico en re menor: i – VI – III – VII. Partes de 4 compases:
  // 0 intro, 1 cuerdas que empujan, 2 tema con metales, 3 tema arriba, 4 la tribuna canta.
  private notaMusica(paso: number, t: number, dur: number) {
    const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    const D = 62;
    const raices = [0, -4, 3, -2];
    const terceras = [3, 4, 4, 4];
    const c = Math.floor(paso / 16) % 4;
    const r = D + raices[c];
    const tri = [0, terceras[c], 7];
    const p16 = paso % 16;
    const parte = Math.floor(paso / 64);
    const compas = 16 * dur;
    const cerca = c === 3 && p16 === 0; // último compás de la parte

    // coro de fondo (todo el compás)
    if (p16 === 0 && parte !== 1) for (const iv of tri) this.coro(midi(r + iv - (iv === 7 ? 12 : 0)), t, compas * 1.02, parte === 0 ? 0.03 : 0.045);
    // cuerdas en semicorcheas (ostinato)
    if (parte >= 1 && parte <= 3 || (parte === 0 && c >= 2)) {
      const pat = [0, 7, 12, 7, 0, 7, 12, 7, 0, 7, 12, 12 + tri[1], 12, 7, tri[1], 7];
      const acento = p16 % 4 === 0 ? 1.4 : 1;
      this.cuerdas(midi(r - 12 + pat[p16]), t, dur * 0.9, (parte === 0 ? 0.02 + c * 0.006 : 0.032) * acento);
    }
    // bajo en corcheas
    if (parte >= 1 && p16 % 2 === 0) {
      this.notaProg(midi(r - 24), t, dur * 1.8, 'sawtooth', 0.07);
      this.notaProg(midi(r - 24), t, dur * 1.8, 'sine', 0.22);
    }
    // metales graves: golpes en 1 y en la "y" del 2
    if ((parte >= 2 || parte === 0) && (p16 === 0 || p16 === 6)) for (const iv of [0, 7, 12]) this.bronce(midi(r - 24 + iv), t, p16 === 0 ? dur * 5 : dur * 3, parte === 0 ? 0.05 : 0.06);
    // tema heroico: [corchea, nota, largo en corcheas]
    const TEMA: [number, number, number][][] = [
      [[0, 7, 3], [3, 5, 1], [4, 3, 2], [6, 2, 2]],
      [[0, 12, 3], [3, 10, 1], [4, 8, 2], [6, 7, 2]],
      [[0, 10, 3], [3, 8, 1], [4, 7, 2], [6, 5, 2]],
      [[0, 14, 2], [2, 15, 2], [4, 17, 4]],
    ];
    if ((parte === 2 || parte === 3) && p16 % 2 === 0) {
      for (const [e, n, l] of TEMA[c]) {
        if (e !== p16 / 2) continue;
        const alto = parte === 3 ? 12 : 0;
        this.bronce(midi(D + n + alto - 12), t, dur * 2 * l * 0.95, 0.075, true);
        if (parte === 3) this.cuerdas(midi(D + n + 12), t, dur * 2 * l * 0.9, 0.03, true);
      }
    }
    // tambores
    if (parte === 0) {
      if (p16 === 0 || (c >= 2 && p16 === 8)) this.taiko(t, 0.7);
      if (c === 3 && p16 >= 8) this.tambor(140 + p16 * 6, t, 0.35);
    } else if (parte === 4) {
      // la tribuna: taikos grandes, palmas X . X . X X X . y "¡hey!"
      if ([0, 4, 8, 10, 12].includes(p16)) this.taiko(t, p16 === 0 ? 0.9 : 0.6);
      const palma = [1, 0, 1, 0, 1, 1, 1, 0];
      if (p16 % 2 === 0 && palma[p16 / 2]) this.palmas(t, 0.4);
      if (p16 === 14) this.hey(t, 0.45);
      if (c === 3 && p16 >= 8) this.tambor(150 + p16 * 6, t, 0.45);
    } else {
      if ([0, 3, 6, 8, 11, 14].includes(p16)) this.taiko(t, p16 % 8 === 0 ? 0.8 : 0.45);
      if (p16 === 0 || p16 === 8) this.bomboM(t, 0.55);
      if (p16 === 4 || p16 === 12) this.caja(t);
      if (parte >= 2 && p16 % 2 === 1) this.platilloM(t, 0.025);
      if (c === 3 && p16 >= 12) this.tambor(170 + p16 * 8, t, 0.4);
    }
    // platillo grande al empezar cada parte
    if (paso % 64 === 0 && parte > 0) this.platilloM(t, 0.22, 2, this.busMusica);
    // subida de ruido antes de cada parte nueva
    if (cerca) this.subida(t, compas);
  }

  // Cuerdas: tres sierras desafinadas con filtro (ostinato de orquesta).
  private cuerdas(frec: number, t: number, dur: number, vol: number, legato = false) {
    const c = this.ctx!;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = legato ? 3200 : 2400;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + (legato ? 0.06 : 0.006));
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    f.connect(g);
    g.connect(this.busMusica);
    g.connect(this.eco);
    for (const det of [-11, 0, 11]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = frec;
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  // Coro "aah": sierras suaves con un formante de vocal y entrada lenta.
  private coro(frec: number, t: number, dur: number, vol: number) {
    const c = this.ctx!;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 800;
    f.Q.value = 0.9;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + dur * 0.3);
    g.gain.setValueAtTime(vol, t + dur * 0.75);
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    f.connect(g);
    g.connect(this.busMusica);
    g.connect(this.eco);
    for (const [mult, det] of [[1, -8], [1, 8], [2, 0]]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = frec * mult;
      o.detune.value = det;
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  // Taiko: golpe grave y largo con eco.
  private taiko(t: number, vol: number, destino: AudioNode = this.busMusica) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.35);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    o.connect(g);
    g.connect(destino);
    g.connect(this.eco);
    o.start(t);
    o.stop(t + 0.72);
    const s = c.createBufferSource();
    s.buffer = this.ruido;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 500;
    const gn = c.createGain();
    gn.gain.setValueAtTime(vol * 0.9, t);
    gn.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    s.connect(f).connect(gn).connect(destino);
    s.start(t, Math.random());
    s.stop(t + 0.13);
  }

  // Ruido que sube de tono durante un compás, antes de una parte nueva.
  private subida(t: number, largo: number) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.ruido;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(4500, t + largo);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16, t + largo * 0.97);
    g.gain.linearRampToValueAtTime(0, t + largo);
    s.connect(f).connect(g).connect(this.busMusica);
    s.start(t);
    s.stop(t + largo + 0.02);
  }

  // Metal (trompeta/trombón) con dos sierras desafinadas y filtro que se abre.
  private bronce(frec: number, t: number, dur: number, vol: number, vibrato = false) {
    const c = this.ctx!;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.Q.value = 2;
    f.frequency.setValueAtTime(frec * 1.5, t);
    f.frequency.linearRampToValueAtTime(frec * 6, t + 0.05);
    f.frequency.exponentialRampToValueAtTime(frec * 2.5, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.025);
    g.gain.setValueAtTime(vol * 0.8, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    f.connect(g);
    g.connect(this.busMusica);
    g.connect(this.eco);
    for (const det of [-7, 7]) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = frec;
      o.detune.value = det;
      if (vibrato) {
        const lfo = c.createOscillator();
        lfo.frequency.value = 5.5;
        const lg = c.createGain();
        lg.gain.value = 9;
        lfo.connect(lg).connect(o.detune);
        lfo.start(t);
        lfo.stop(t + dur + 0.05);
      }
      o.connect(f);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  private notaProg(frec: number, t: number, dur: number, tipo: OscillatorType, vol: number, destino: AudioNode = this.busMusica) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.type = tipo;
    o.frequency.value = frec;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(destino);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private bomboM(t: number, vol = 0.6, destino: AudioNode = this.busMusica) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.14);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(destino);
    o.start(t);
    o.stop(t + 0.21);
  }

  // Tambor de banda (tom) con caída de tono.
  private tambor(frec: number, t: number, vol: number, destino: AudioNode = this.busMusica) {
    const c = this.ctx!;
    const o = c.createOscillator();
    o.frequency.setValueAtTime(frec, t);
    o.frequency.exponentialRampToValueAtTime(frec * 0.55, t + 0.18);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(destino);
    g.connect(this.eco);
    o.start(t);
    o.stop(t + 0.23);
  }

  private caja(t: number) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.ruido;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 2200;
    f.Q.value = 0.7;
    const g = c.createGain();
    g.gain.setValueAtTime(0.5, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    s.connect(f).connect(g);
    g.connect(this.busMusica);
    g.connect(this.eco);
    s.start(t, Math.random());
    s.stop(t + 0.14);
    this.tambor(190, t, 0.18);
  }

  private palmas(t: number, vol = 0.32, destino: AudioNode = this.busMusica) {
    const c = this.ctx!;
    for (const d of [0, 0.011, 0.023, 0.031]) {
      const s = c.createBufferSource();
      s.buffer = this.ruido;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1300 + Math.random() * 300;
      const g = c.createGain();
      g.gain.setValueAtTime(vol, t + d);
      g.gain.exponentialRampToValueAtTime(0.001, t + d + 0.1);
      s.connect(f).connect(g);
      g.connect(destino);
      g.connect(this.eco);
      s.start(t + d, Math.random());
      s.stop(t + d + 0.11);
    }
  }

  // "¡Hey!" de muchas voces: ruido con dos formantes de vocal "e".
  private hey(t: number, vol = 0.5, destino: AudioNode = this.busMusica) {
    const c = this.ctx!;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    g.connect(destino);
    g.connect(this.eco);
    for (const [fr, q] of [[520, 4], [1900, 6]]) {
      const s = c.createBufferSource();
      s.buffer = this.ruido;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = fr;
      f.Q.value = q;
      s.connect(f).connect(g);
      s.start(t, Math.random());
      s.stop(t + 0.3);
    }
  }

  private platilloM(t: number, vol: number, largo = 0.05, destino: AudioNode = this.busMusica) {
    const c = this.ctx!;
    const s = c.createBufferSource();
    s.buffer = this.ruido;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = largo > 0.3 ? 4500 : 7000;
    const g = c.createGain();
    g.gain.setValueAtTime(vol * 3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + largo);
    s.connect(f).connect(g);
    g.connect(destino);
    if (largo > 0.3) g.connect(this.eco);
    s.start(t, Math.random());
    s.stop(t + largo + 0.02);
  }

  // Firma de marca de la intro: subida, golpe, acorde de metales y tribuna.
  private libreDesde = 0;
  firmaMarca() {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime + 0.05;
    const golpe = t + 1.4;
    const m = c.createGain();
    m.gain.value = 0.5;
    m.connect(this.maestro);
    // subida de ruido
    const s = c.createBufferSource();
    s.buffer = this.ruido;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 3;
    f.frequency.setValueAtTime(250, t);
    f.frequency.exponentialRampToValueAtTime(5000, golpe);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5, golpe - 0.02);
    g.gain.linearRampToValueAtTime(0, golpe);
    s.connect(f).connect(g).connect(m);
    s.start(t);
    s.stop(golpe + 0.05);
    // redoble que se acelera
    let x = t + 0.3;
    let paso = 0.16;
    while (x < golpe - 0.03) {
      this.tambor(120 + (x - t) * 90, x, 0.25 + (x - t) * 0.3, m);
      x += paso;
      paso = Math.max(0.045, paso * 0.86);
    }
    // golpe
    this.bomboM(golpe, 1, m);
    this.notaProg(48, golpe, 1.6, 'sine', 0.7, m);
    this.platilloM(golpe, 0.3, 1.8, m);
    this.hey(golpe, 0.6, m);
    // golpe de metales en re menor y luego si bemol mayor, con coro y taikos
    const fr = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
    for (const n of [38, 50, 57, 62, 65, 69]) this.bronceA(fr(n), golpe, 1.0, 0.065, m);
    for (const n of [46, 58, 65, 70, 74, 77]) this.bronceA(fr(n), golpe + 1.05, 2.6, 0.06, m);
    for (const n of [62, 65, 69]) this.coroA(fr(n), golpe, 1.05, 0.06, m);
    for (const n of [58, 62, 65]) this.coroA(fr(n), golpe + 1.05, 2.8, 0.06, m);
    this.taiko(golpe, 1, m);
    this.taiko(golpe + 0.52, 0.6, m);
    this.taiko(golpe + 1.05, 1, m);
    this.bomboM(golpe + 1.05, 0.9, m);
    this.platilloM(golpe + 1.05, 0.25, 2.2, m);
    this.grito(1.1, 3.5);
    // la música de los menús entra cuando termina la firma
    this.libreDesde = golpe + 3.4;
    if (this.sonando) this.proximo = Math.max(this.proximo, this.libreDesde);
  }

  private coroA(frec: number, t: number, dur: number, vol: number, destino: AudioNode) {
    const bus = this.busMusica;
    this.busMusica = destino as GainNode;
    this.coro(frec, t, dur, vol);
    this.busMusica = bus;
  }

  private bronceA(frec: number, t: number, dur: number, vol: number, destino: AudioNode) {
    const bus = this.busMusica;
    this.busMusica = destino as GainNode;
    this.bronce(frec, t, dur, vol, true);
    this.busMusica = bus;
  }

  // Golpe corto al elegir algo en un menú.
  confirmar() {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    this.bomboM(t, 0.5, this.maestro);
    for (const n of [62, 69, 74]) this.bronceA(440 * Math.pow(2, (n - 69) / 12), t, 0.35, 0.035, this.maestro);
  }

  // Viento corto de la cortina entre pantallas.
  barrido() {
    const c = this.ctx;
    if (!c) return;
    const t = c.currentTime;
    const s = c.createBufferSource();
    s.buffer = this.ruido;
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = 1.5;
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(3500, t + 0.25);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    s.connect(f).connect(g).connect(this.maestro);
    s.start(t, Math.random());
    s.stop(t + 0.4);
  }

  // Tic suave al mover el foco en los menús.
  tic() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1320, t);
    o.frequency.exponentialRampToValueAtTime(990, t + 0.04);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g).connect(this.maestro);
    o.start(t);
    o.stop(t + 0.06);
  }

  emocion(v: number) {
    this.meta = v;
  }

  tribunaActiva = false;
  private hinchadaGain!: GainNode;
  private hayHinchada = false;
  actualizar(dt: number) {
    if (!this.ctx) return;
    this.secuenciar();
    this.intensidad += (this.meta - this.intensidad) * Math.min(1, dt * 1.5);
    const vol = this.tribunaActiva ? (0.05 + this.intensidad * 0.22) * datos.ajustes.tribuna : 0;
    // con la hinchada real, el ruido sintético queda de colchón
    this.tribunaGain.gain.setTargetAtTime(this.hayHinchada ? vol * 0.45 : vol, this.ctx.currentTime, 0.2);
    const real = this.tribunaActiva ? (0.35 + this.intensidad * 0.55) * datos.ajustes.tribuna : 0;
    this.hinchadaGain.gain.setTargetAtTime(real, this.ctx.currentTime, 0.4);
    this.tribunaFiltro.frequency.setTargetAtTime(500 + this.intensidad * 700, this.ctx.currentTime, 0.3);
  }

  lluvia(v: number) {
    if (this.ctx) this.lluviaGain.gain.setTargetAtTime(v * 0.05, this.ctx.currentTime, 0.8);
  }

  // Grito de la tribuna (gol, ocasión).
  grito(fuerza = 1, dur = 3) {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = ctx.createBufferSource();
    s.buffer = this.ruido;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 900;
    f.Q.value = 0.5;
    const g = ctx.createGain();
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.5 * fuerza * datos.ajustes.tribuna, t + 0.25);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.maestro);
    s.start(t, Math.random() * 1.5);
    s.stop(t + dur + 0.1);
  }

  // Lamento ("uuuh") de la tribuna.
  lamento() {
    const ctx = this.ctx;
    if (!ctx) return;
    const s = ctx.createBufferSource();
    s.buffer = this.ruido;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    const t = ctx.currentTime;
    f.frequency.setValueAtTime(1200, t);
    f.frequency.linearRampToValueAtTime(350, t + 1.6);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.35 * datos.ajustes.tribuna, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.8);
    s.connect(f).connect(g).connect(this.maestro);
    s.start(t, Math.random());
    s.stop(t + 2);
  }

  // Pito del árbitro: corto, largo o tres pitazos (final).
  pito(tipo: 'corto' | 'largo' | 'final' = 'corto') {
    const ctx = this.ctx;
    if (!ctx) return;
    const tramos = tipo === 'corto' ? [[0, 0.25]] : tipo === 'largo' ? [[0, 0.9]] : [[0, 0.3], [0.4, 0.3], [0.8, 1.0]];
    for (const [ini, dur] of tramos) {
      const t = ctx.currentTime + ini;
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoG = ctx.createGain();
      o.frequency.value = 2900;
      o2.frequency.value = 3050;
      lfo.frequency.value = 38;
      lfoG.gain.value = 90;
      lfo.connect(lfoG).connect(o.frequency);
      lfoG.connect(o2.frequency);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.09, t + 0.02);
      g.gain.setValueAtTime(0.09, t + dur - 0.05);
      g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(g);
      o2.connect(g);
      g.connect(this.maestro);
      for (const n of [o, o2, lfo]) {
        n.start(t);
        n.stop(t + dur + 0.05);
      }
    }
  }

  patada(fuerza = 0.6) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(160, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25 * fuerza + 0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    o.connect(g).connect(this.maestro);
    o.start(t);
    o.stop(t + 0.16);
    // chasquido del cuero
    const s = ctx.createBufferSource();
    s.buffer = this.ruido;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 1800;
    const g2 = ctx.createGain();
    g2.gain.setValueAtTime(0.12 * fuerza, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    s.connect(f).connect(g2).connect(this.maestro);
    s.start(t, Math.random());
    s.stop(t + 0.06);
  }

  red() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.ruido;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 3000;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.25, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    s.connect(f).connect(g).connect(this.maestro);
    s.start(t, Math.random());
    s.stop(t + 0.45);
  }

  poste() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const fr of [620, 1210, 1830]) {
      const o = ctx.createOscillator();
      o.frequency.value = fr;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.08, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      o.connect(g).connect(this.maestro);
      o.start(t);
      o.stop(t + 0.75);
    }
  }

  trueno() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + 0.3 + Math.random() * 0.8;
    const s = ctx.createBufferSource();
    s.buffer = this.ruido;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 180;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.9, t + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
    s.connect(f).connect(g).connect(this.maestro);
    s.start(t);
    s.stop(t + 2.6);
  }

  clic() {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 880;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.03, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g).connect(this.maestro);
    o.start(t);
    o.stop(t + 0.06);
  }

  // Salida para la voz (clips del narrador), con el volumen general.
  destino(): AudioNode | null {
    return this.ctx ? this.maestro : null;
  }
}

export const audio = new Audio();
