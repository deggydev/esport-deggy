import * as THREE from 'three';
import type { Partido } from './partido';
import { HL, HW } from './cancha';
import { narrador } from './narrador';
import { audio } from '../nucleo/audio';
import { grabador } from '../nucleo/grabador';
import { h, boton } from '../ui/dom';
import { enfocar } from '../ui/navegacion';
import { MARCAS, logoHtml } from '../datos/marcas';

// "Penal Estelar": un solo penal con todas las marcas. Intro con auspiciadores, el tifo de Anthony,
// marcador de PJG System, panel de estadísticas Benchips y el "¡Gol Benchips!" grabado para compartir.
const DUR_INTRO = 9.5;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const suave = (u: number) => u * u * (3 - 2 * u);

function marcaBenchips() {
  const s = h('span', { class: 'bc-marca' });
  s.innerHTML = logoHtml(MARCAS.benchips, 30);
  return s;
}

export class PenalEstelar {
  enIntro = true;
  private t = 0;
  private titulo: HTMLElement | null = null;
  private barra: HTMLElement;
  private panel: HTMLElement | null = null;
  private video: Blob | null = null;
  private urlVideo = '';
  private tifoDicho = false;

  constructor(private p: Partido, private alTerminarIntro: () => void) {
    // franja fija de auspiciadores mientras dura el modo
    this.barra = h('div', { class: 'estelar-barra' });
    this.barra.innerHTML = `<b>PENAL ESTELAR</b><span>presentado por</span>${logoHtml(MARCAS.pragmatic, 22)}${logoHtml(MARCAS.holistec, 22)}`;
    p.hud.raiz.append(this.barra);
    p.alCarrera = () => grabador.empezar('Penal Estelar · Pragmatic · Holistec');
  }

  empezar() {
    const p = this.p;
    p.camaras.libre = true;
    this.titulo = h('div', { class: 'estelar-intro' });
    this.titulo.innerHTML = `<div class="ei-kicker">eSPORT DEGGY PRESENTA</div><div class="ei-titulo">PENAL ESTELAR</div><div class="ei-por">presentado por</div>`
      + `<div class="ei-logos"><span>${logoHtml(MARCAS.pragmatic, 64)}</span><span>${logoHtml(MARCAS.holistec, 64)}</span></div>`;
    p.hud.raiz.append(this.titulo);
    audio.grito(0.9, 4);
    audio.pito('corto');
    narrador.decirTexto('¡Bienvenidos al Penal Estelar! Presentado por Pragmatic y Holistec.', 4);
  }

  // Intro con cámara propia: estadio desde la grúa y luego el tifo de Anthony Baldoceda.
  intro(dt: number) {
    const p = this.p;
    this.t += dt;
    const t = this.t;
    p.simularFisica(dt);
    for (const j of p.campo) if (j.libre) j.mover(0, 0, 0, dt, p.pelota.pos);
    if (t < 4.2) {
      const u = suave(t / 4.2);
      p.camaras.cortar(V(HL - 34 + u * 8, 17 - u * 5, 30 - u * 8), V(HL - 9, 1, 0), 46);
    } else {
      if (this.titulo) {
        this.titulo.classList.add('sale');
        const el = this.titulo;
        setTimeout(() => el.remove(), 500);
        this.titulo = null;
      }
      if (!this.tifoDicho) {
        this.tifoDicho = true;
        p.hud.zocalo('ANTHONY BALDOCEDA', 'El tifo gigante de la hinchada');
        narrador.decirTexto('Y en la tribuna, el tifo gigante de Anthony Baldoceda. ¡La hinchada está con todo!', 4);
        audio.grito(1, 3);
      }
      // empuje lento hacia el tifo de la tribuna principal
      const u = suave(Math.min(1, (t - 4.2) / (DUR_INTRO - 4.2)));
      p.camaras.cortar(V(-10 + u * 20, 3.5 + u * 1.5, -4 - u * 10), V(0, 12, -HW - 25), 52);
    }
    if (t >= DUR_INTRO) {
      this.enIntro = false;
      p.hud.zocalo('', '');
      p.camaras.libre = false;
      this.alTerminarIntro();
      p.auspiciar('penal', 0);
    }
  }

  // Resultado del penal: marcador PJG en el gol y luego el panel Benchips.
  resultado(gol: boolean, como: string, nombre: string, tVuelo: number) {
    const p = this.p;
    if (gol) {
      grabador.rotulo = '¡GOL BENCHIPS!';
      setTimeout(() => p.hud.marcadorGol(p, 0, `${nombre} · Penal Estelar`, 'pjg', 5), 700);
      setTimeout(() => narrador.decirTexto('¡Gol Benchips! Y el marcador del gol lo presenta PJG System.', 4), 2300);
      setTimeout(async () => {
        this.video = await grabador.terminar();
        this.mostrarPanel(gol, como, tVuelo);
      }, 3400);
    } else {
      grabador.cancelar();
      setTimeout(() => this.mostrarPanel(gol, como, tVuelo), 2600);
    }
  }

  // Panel Benchips: estadísticas del penal, video del gol y botón para compartir.
  private mostrarPanel(gol: boolean, como: string, tVuelo: number) {
    const p = this.p;
    p.fase = 'final';
    p.terminado = true;
    const r = p.ultimoRemate;
    const kmh = r ? Math.round(r.vel * 3.6) : 0;
    const z = r?.obj.z ?? 0; // desde el pateador (mira a +x): z positivo = derecha
    const y = r?.obj.y ?? 1;
    const lado = z > 1.2 ? 'derecha' : z < -1.2 ? 'izquierda' : 'centro';
    const alto = y > 1.6 ? 'arriba' : y < 0.7 ? 'rasante' : 'a media altura';
    const arq = !r || r.ladoArq === 0 ? 'se quedó al medio' : r.ladoArq > 0 ? 'se lanzó a la derecha' : 'se lanzó a la izquierda';
    const res = gol ? 'GOL' : como === 'atajada' ? 'ATAJADO' : 'AFUERA';
    const filas: [string, string][] = [
      ['Resultado', res],
      ['Velocidad del remate', `${kmh} km/h`],
      ['Precisión de la barra', r?.calif ?? '—'],
      ['Zona del arco', lado === 'centro' ? `Al centro, ${alto}` : `${lado[0].toUpperCase() + lado.slice(1)}, ${alto}`],
      ['Altura', `${y.toFixed(2)} m`],
      ['El arquero', arq],
      ['Tiempo hasta el arco', `${tVuelo.toFixed(2)} s`],
    ];
    // arco de 7,32 × 2,44 visto desde el pateador, con el punto del remate
    const px = ((z + 3.66) / 7.32) * 300;
    const py = 120 - (Math.min(y, 2.9) / 2.44) * 120;
    const arcoSvg = `<svg viewBox="-20 -40 340 170" class="bc-arco">
      <rect x="0" y="0" width="300" height="120" class="red" />
      <path d="M100 0V120M200 0V120M0 40H300M0 80H300" class="rejilla" />
      <path d="M-6 124V-6H306V124" class="palos" />
      ${r && r.ladoArq !== 0 ? `<path d="M150 95 L${150 + r.ladoArq * 85} 55" class="arq" /><circle cx="${150 + r.ladoArq * 85}" cy="55" r="7" class="arq-p" />` : '<circle cx="150" cy="80" r="9" class="arq-p" />'}
      <circle cx="${px}" cy="${py}" r="11" class="${gol ? 'tiro gol' : 'tiro'}" />
    </svg>`;
    const kmhTxt = kmh ? ` a ${kmh} km/h` : '';
    const texto = gol
      ? `¡Gol Benchips! Clavé el Penal Estelar${kmhTxt} en eSport Deggy. Presentado por Pragmatic y Holistec.`
      : `Casi en el Penal Estelar de eSport Deggy. La revancha va con todo. Presentado por Pragmatic y Holistec.`;

    const contenido = h('div', { class: 'bc-cuerpo' });
    contenido.innerHTML = `<div class="bc-izq">${arcoSvg}<div class="bc-leyenda"><i class="tiro"></i> remate <i class="arq-p"></i> arquero</div></div>`
      + `<div class="bc-datos">${filas.map(([k, v]) => `<div class="bc-fila"><span>${k}</span><b>${v}</b></div>`).join('')}</div>`;

    const acciones = h('div', { class: 'fila bc-acciones' });
    const aviso = h('div', { class: 'bc-aviso' });
    const compartir = gol && this.video
      ? boton('Compartir ¡Gol Benchips!', () => this.compartir(texto, aviso), { icono: 'compartir', clase: 'primario' })
      : null;
    const otra = boton('Otra vez', () => this.salir(() => p.hud.alRevancha?.()), { icono: 'revancha', clase: compartir ? '' : 'primario' });
    const menu = boton('Modos de juego', () => this.salir(() => p.hud.alSalir?.()), { icono: 'inicio' });
    if (compartir) acciones.append(compartir);
    acciones.append(otra, menu);

    const panel = h('div', { class: 'panel columna benchips' },
      h('div', { class: 'bc-cab' }, marcaBenchips(), h('span', {}, 'ESTADÍSTICAS DEL PENAL')),
      contenido,
    );
    if (gol && this.video) {
      this.urlVideo = URL.createObjectURL(this.video);
      const vid = h('video', { class: 'bc-video', src: this.urlVideo, autoplay: true, loop: true, muted: true, playsinline: true }) as HTMLVideoElement;
      vid.muted = true;
      panel.append(h('div', { class: 'bc-gol' }, vid, h('div', { class: 'bc-gol-txt' }, h('b', {}, '¡GOL BENCHIPS!'), h('p', {}, texto))));
    }
    panel.append(aviso, acciones);
    this.panel = h('div', { class: 'capa-oscura clicable' }, panel);
    p.hud.raiz.append(this.panel);
    enfocar((compartir ?? otra) as HTMLElement);
    narrador.decirTexto(gol ? `Las estadísticas del penal, presentadas por Benchips. ¡${kmh} kilómetros por hora!` : 'Las estadísticas del penal, presentadas por Benchips.', 3);
  }

  private async compartir(texto: string, aviso: HTMLElement) {
    if (!this.video) return;
    const ext = this.video.type.includes('mp4') ? 'mp4' : 'webm';
    const archivo = new File([this.video], `gol-benchips.${ext}`, { type: this.video.type });
    try {
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], title: '¡Gol Benchips!', text: texto });
        aviso.textContent = '¡Listo! Compartiste tu Gol Benchips.';
        return;
      }
    } catch {
      // si cancela el menú de compartir, se descarga igual
    }
    const a = h('a', { href: this.urlVideo || URL.createObjectURL(this.video), download: archivo.name }) as HTMLAnchorElement;
    document.body.append(a);
    a.click();
    a.remove();
    try {
      await navigator.clipboard.writeText(texto);
      aviso.textContent = 'Video descargado y texto copiado: pégalo en tu red social favorita.';
    } catch {
      aviso.textContent = 'Video descargado. Texto para compartir: ' + texto;
    }
  }

  private salir(accion: () => void) {
    this.panel?.remove();
    this.panel = null;
    accion();
  }

  // Enter en el panel = otra vez
  teclaEnter(): boolean {
    if (!this.panel) return false;
    this.salir(() => this.p.hud.alRevancha?.());
    return true;
  }

  destruir() {
    grabador.cancelar();
    this.titulo?.remove();
    this.barra.remove();
    this.panel?.remove();
    if (this.urlVideo) URL.revokeObjectURL(this.urlVideo);
    this.p.alCarrera = null;
  }
}
