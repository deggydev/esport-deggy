import { enfocar } from './navegacion';
import { MARCAS, AUSPICIO, logoHtml, type EventoAuspicio, type IdMarca } from '../datos/marcas';
import * as THREE from 'three';
import type { Partido } from '../juego/partido';
import { h, icono, boton, capa, hexCss } from './dom';
import { tecla, flechas } from '../nucleo/entrada';
import { motor } from '../nucleo/motor';
import { HL, HW } from '../juego/cancha';
import { NOMBRE_CAMARA } from '../juego/camaras';
import { svgLiga, type Liga } from '../datos/ligas';

// Interfaz del partido: marcador, jugador, radar, subtítulos, avisos, penal (puntero y barra), pausa y resultados.
export class Hud {
  raiz: HTMLDivElement;
  private elMarcador: HTMLDivElement;
  private elReloj: HTMLDivElement;
  private elGoles: HTMLDivElement;
  private elClima: HTMLDivElement;
  private elJugador: HTMLDivElement;
  private elPotencia: HTMLDivElement;
  private radarCv: HTMLCanvasElement;
  private elSub: HTMLDivElement;
  private elAviso: HTMLDivElement;
  private elAyuda: HTMLDivElement;
  private elZocalo: HTMLDivElement;
  private elRet: HTMLDivElement;
  private elBarra: HTMLDivElement;
  private rastro: number[] = [];
  private elAuspicio: HTMLElement | null = null;
  private elMarcadorGol: HTMLElement | null = null;
  private elCalif: HTMLDivElement;
  private elEtiqueta: HTMLDivElement;
  private elRep: HTMLDivElement;
  private elCamara: HTMLDivElement;
  private elLeyenda: HTMLDivElement;
  private claveLeyenda = '';
  private verLeyenda = true;
  private modal: HTMLDivElement | null = null;
  private tAviso = 0;
  private tCalif = 0;
  alSalir: (() => void) | null = null;
  alFinal: ((golesMios: number, golesRival: number) => void) | null = null;
  textoRevancha = 'Revancha';
  alRevancha: (() => void) | null = null;
  private partido: Partido | null = null;
  private alEnter: (() => void) | null = null;

  constructor() {
    this.raiz = h('div', { class: 'hud' });
    this.elMarcador = h('div', { class: 'marcador' });
    this.elGoles = h('div', { class: 'goles' }, '0 - 0');
    this.elReloj = h('div', { class: 'reloj' }, "00:00");
    this.elClima = h('div', { class: 'clima' });
    this.elJugador = h('div', { class: 'jugador-hud' });
    this.elPotencia = h('div', { class: 'potencia' }, h('i'));
    this.radarCv = h('canvas', { class: 'radar', width: 210, height: 136 });
    this.elSub = h('div', { class: 'subtitulo' });
    this.elAviso = h('div', { class: 'aviso' });
    this.elAyuda = h('div', { class: 'ayuda' });
    this.elZocalo = h('div', { class: 'zocalo' });
    this.elRet = h('div', { class: 'reticula' });
    // mira de tiro: anillo de segmentos que gira, anillo interior punteado, esquinas, cruz y punto
    this.elRet.innerHTML = `<svg viewBox="-60 -60 120 120" width="120" height="120">
      <g class="r-giro"><path d="M0,-44 A44,44 0 0 1 31,-31" /><path d="M44,0 A44,44 0 0 1 31,31" /><path d="M0,44 A44,44 0 0 1 -31,31" /><path d="M-44,0 A44,44 0 0 1 -31,-31" /></g>
      <circle class="r-int" r="30" />
      <g class="r-esq"><path d="M-54,-38 V-54 H-38" /><path d="M54,-38 V-54 H38" /><path d="M-54,38 V54 H-38" /><path d="M54,38 V54 H38" /></g>
      <g class="r-cruz"><path d="M0,-24 V-10 M0,10 V24 M-24,0 H-10 M10,0 H24" /></g>
      <circle class="r-punto" r="3.5" />
    </svg><div class="r-txt">APUNTA</div>`;
    this.elBarra = h('div', { class: 'barra-precision' });
    // barra de precisión: se arma una vez y luego solo se mueven sus partes
    this.elBarra.append(
      h('div', { class: 'bp-titulo' }, h('span', {}, 'PRECISIÓN'), h('span', { class: 'bp-tecla' }, 'ESPACIO')),
      h('div', { class: 'bp-pista' },
        h('div', { class: 'bp-marcas' }, ...Array.from({ length: 19 }, (_, i) => h('i', { style: { left: (i + 1) * 5 + '%' } }))),
        h('div', { class: 'amarilla' }),
        h('div', { class: 'verde' }, h('span', {}, 'PERFECTO')),
        h('div', { class: 'rastro r3' }), h('div', { class: 'rastro r2' }), h('div', { class: 'rastro r1' }),
        h('div', { class: 'linea' }, h('i', { class: 'arriba' }), h('i', { class: 'abajo' })),
      ),
    );
    this.elCalif = h('div', { class: 'calif' });
    this.elEtiqueta = h('div', { class: 'etiqueta' });
    this.elRep = h('div', { class: 'rep' }, icono('repeticion'), 'REPETICIÓN');
    this.elCamara = h('div', { class: 'camara-hud' });
    this.elLeyenda = h('div', { class: 'leyenda' });
    this.raiz.append(this.elMarcador, this.elJugador, this.elPotencia, this.radarCv, this.elSub, this.elAviso, this.elAyuda, this.elZocalo, this.elRet, this.elBarra, this.elCalif, this.elEtiqueta, this.elRep, this.elCamara, this.elLeyenda);
    capa().append(this.raiz);
  }

  conectar(p: Partido) {
    this.partido = p;
  }

  marcador(p: Partido) {
    const [a, b] = p.equipos;
    this.elMarcador.innerHTML = '';
    this.elGoles.textContent = `${a.goles} - ${b.goles}`;
    const logo = h('div', { class: 'liga-mini' });
    logo.innerHTML = svgLiga(p.liga, 26);
    this.elMarcador.append(
      logo,
      h('div', { class: 'barra-color', style: { background: hexCss(a.uni.camiseta) } }),
      h('div', { class: 'eq' }, a.datos.corto),
      this.elGoles,
      h('div', { class: 'eq' }, b.datos.corto),
      h('div', { class: 'barra-color', style: { background: hexCss(b.uni.camiseta) } }),
      this.elReloj,
      this.elClima,
    );
    this.clima(p.clima.actual, p.clima.esNoche);
  }

  private noche = false;
  clima(c: string, noche = this.noche) {
    this.noche = noche;
    this.elClima.innerHTML = '';
    this.elClima.append(icono(noche && (c === 'soleado' || c === 'nublado') ? 'noche' : c === 'aguanieve' ? 'nieve' : c, 18));
  }

  subtitulo(t: string) {
    this.elSub.style.display = t ? 'block' : 'none';
    this.elSub.innerHTML = '';
    if (t) this.elSub.append(h('span', { class: 'quien' }, 'NARRADOR'), t);
  }

  aviso(titulo: string, sub: string, tipo: 'gol' | 'rojo' | 'amarillo' | 'normal' | 'ayuda') {
    this.elAviso.className = 'aviso ' + tipo;
    this.elAviso.innerHTML = '';
    this.elAviso.append(h('div', { class: 't' }, titulo), h('br'), sub ? h('div', { class: 's' }, sub) : '');
    this.elAviso.style.display = 'block';
    this.tAviso = tipo === 'gol' ? 3.4 : 2.2;
  }

  // Cintillo del auspiciador: "TIRO LIBRE · presentado por [logo]".
  auspicio(ev: EventoAuspicio, seg = 3.6) {
    const a = AUSPICIO[ev];
    const el = h('div', { class: 'auspicio' });
    el.innerHTML = `<div class="au-tit">${a.titulo}</div><div class="au-por">presentado por</div><div class="au-logos">${a.marcas.map((m) => `<span class="au-logo">${logoHtml(MARCAS[m], 30)}</span>`).join('')}</div>`;
    this.elAuspicio?.remove();
    this.elAuspicio = el;
    this.raiz.append(el);
    setTimeout(() => {
      el.classList.add('sale');
      setTimeout(() => el.remove(), 400);
    }, seg * 1000);
  }

  // Marcador que anuncia el gol, con su auspiciador (PJG System).
  marcadorGol(p: Partido, eq: number, autor: string, marca: IdMarca = 'pjg', seg = 4.5) {
    const [a, b] = p.equipos;
    const el = h('div', { class: 'marcador-gol' });
    el.innerHTML = `<div class="mg-fila"><span class="mg-gol">¡GOL!</span><b class="${eq === 0 ? 'anota' : ''}">${a.datos.corto}</b><span class="mg-num">${a.goles} - ${b.goles}</span><b class="${eq === 1 ? 'anota' : ''}">${b.datos.corto}</b></div>`
      + `<div class="mg-pie"><span>${autor}</span><span class="mg-marca">marcador presentado por ${logoHtml(MARCAS[marca], 24)}</span></div>`;
    this.elMarcadorGol?.remove();
    this.elMarcadorGol = el;
    this.raiz.append(el);
    setTimeout(() => {
      el.classList.add('sale');
      setTimeout(() => el.remove(), 400);
    }, seg * 1000);
  }

  quitarAviso() {
    this.tAviso = 0;
    this.elAviso.style.display = 'none';
  }

  // Cortinilla de transmisión: barras con los colores de la liga y su logo; tapa la pantalla un instante.
  cortinilla(l: Liga) {
    const hx = (n: number) => '#' + n.toString(16).padStart(6, '0');
    const c = h('div', { class: 'cortina' },
      h('div', { class: 'b1', style: { background: hx(l.color) } }),
      h('div', { class: 'b2', style: { background: hx(l.color2) } }),
    );
    const logo = h('div', { class: 'logo' });
    logo.innerHTML = svgLiga(l, 150) + `<div class="nom">${l.nombre}</div>`;
    c.append(logo);
    this.raiz.append(c);
    setTimeout(() => c.remove(), 1100);
  }

  ayuda(t: string | null) {
    this.elAyuda.style.display = t ? 'block' : 'none';
    this.elAyuda.textContent = t ?? '';
  }

  zocalo(t: string, s: string) {
    this.elZocalo.style.display = t || s ? 'block' : 'none';
    this.elZocalo.innerHTML = '';
    if (t) this.elZocalo.append(h('div', { class: 't' }, t));
    if (s) this.elZocalo.append(h('div', { class: 's' }, s));
  }

  reticula(x: number, y: number, visible: boolean, fija: boolean) {
    this.elRet.style.display = visible ? 'block' : 'none';
    this.elRet.style.left = x + 'px';
    this.elRet.style.top = y + 'px';
    (this.elRet.querySelector('.r-txt') as HTMLElement).textContent = fija ? 'FIJADO' : 'APUNTA';
    this.elRet.classList.toggle('fija', fija);
  }

  barra(visible: boolean, pos: number, ini: number, fin: number) {
    this.elBarra.style.display = visible ? 'block' : 'none';
    if (!visible) return;
    const am = 0.09;
    const q = (s: string) => this.elBarra.querySelector(s) as HTMLElement;
    Object.assign(q('.amarilla').style, { left: (ini - am) * 100 + '%', width: (fin - ini + am * 2) * 100 + '%' });
    Object.assign(q('.verde').style, { left: ini * 100 + '%', width: (fin - ini) * 100 + '%' });
    // la línea deja un rastro de tres sombras detrás
    this.rastro.unshift(pos);
    this.rastro.length = 4;
    q('.linea').style.left = pos * 100 + '%';
    ['.r1', '.r2', '.r3'].forEach((s, i) => (q(s).style.left = (this.rastro[i + 1] ?? pos) * 100 + '%'));
    const dentro = pos >= ini && pos <= fin;
    this.elBarra.classList.toggle('en-verde', dentro);
  }

  calificar(t: string) {
    this.elCalif.textContent = t;
    this.elCalif.style.color = t === 'PERFECTO' ? 'var(--verde)' : t === 'BIEN' ? 'var(--amarillo)' : 'var(--rojo)';
    this.elCalif.style.display = 'block';
    this.tCalif = 1.6;
  }

  repeticion(v: boolean) {
    this.elRep.style.display = v ? 'flex' : 'none';
    this.elCamara.style.display = v ? 'none' : 'flex';
  }

  saltarPedido() {
    return tecla.pulsada('Enter') || tecla.pulsada('Space') || tecla.pulsada('Escape');
  }

  teclaLenta() {
    return tecla.abajo('KeyC');
  }

  // Flechas traducidas al piso según hacia dónde mira la cámara.
  flechasMundo(p: Partido): THREE.Vector3 {
    const f = flechas();
    if (f.x === 0 && f.y === 0) return new THREE.Vector3();
    const { adelante, derecha } = p.camaras.ejes();
    return derecha.multiplyScalar(f.x).add(adelante.multiplyScalar(f.y)).normalize();
  }

  actualizar(p: Partido) {
    const dt = 1 / 60;
    const min = Math.floor(p.reloj / 60);
    const seg = Math.floor(p.reloj % 60);
    this.elReloj.textContent = `${String(min).padStart(2, '0')}:${String(seg).padStart(2, '0')}`;
    if (this.tAviso > 0) {
      this.tAviso -= dt;
      if (this.tAviso <= 0) this.elAviso.style.display = 'none';
    }
    if (this.tCalif > 0) {
      this.tCalif -= dt;
      if (this.tCalif <= 0) this.elCalif.style.display = 'none';
    }
    const jugando = p.fase === 'juego' || p.fase === 'parado';
    const c = p.controlado;
    this.elJugador.style.display = jugando && c ? 'block' : 'none';
    if (c && jugando) {
      this.elJugador.innerHTML = `<div class="nombre">${c.d.numero} · ${c.d.apellido.toUpperCase()}</div><div class="det">${c.puesto.rol} · media ${c.media}</div><div class="medidor"><i style="width:${Math.round(c.energia * 100)}%;background:${c.energia > 0.35 ? 'var(--verde)' : 'var(--acento)'}"></i></div>`;
      const o = { x: 0, y: 0, visible: false };
      motor.aPantalla(c.pos.clone().setY(2.35), o);
      this.elEtiqueta.style.display = o.visible ? 'block' : 'none';
      this.elEtiqueta.style.left = o.x + 'px';
      this.elEtiqueta.style.top = o.y + 'px';
      this.elEtiqueta.textContent = c.d.apodo;
    } else this.elEtiqueta.style.display = 'none';
    this.elPotencia.style.display = p.carga > 0 ? 'block' : 'none';
    if (p.carga > 0) {
      const i = this.elPotencia.firstChild as HTMLElement;
      i.style.width = Math.round(p.carga * 100) + '%';
      i.className = p.carga > 0.92 ? 'alto' : '';
    }
    this.leyenda(p);
    this.radarCv.style.display = jugando ? 'block' : 'none';
    if (jugando) this.dibujarRadar(p);
    this.elCamara.innerHTML = '';
    if (jugando) this.elCamara.append(icono('camara', 14), `${NOMBRE_CAMARA[p.camaras.modo]} · V cambia · ESC pausa`);
  }

  alternarLeyenda() {
    this.verLeyenda = !this.verLeyenda;
    this.claveLeyenda = '';
  }

  // Teclas que sirven en este momento (con pelota, sin pelota o en un saque).
  private leyenda(p: Partido) {
    let clave = 'nada';
    const c = p.controlado;
    if (p.fase === 'parado' && p.parado.ejecutor && p.parado.eq === 0 && !p.parado.ejecutor.arquero) clave = 'saque-' + p.parado.tipo;
    else if (p.fase === 'juego' && p.dueno && p.dueno.eq === 0 && p.dueno.arquero && p.enManos) clave = 'arquero';
    else if (p.fase === 'juego' && c && p.centroAereo && p.centroAereo.a === c) clave = 'cabeza';
    else if (p.fase === 'juego' && c) clave = p.dueno === c ? (p.enZonaCentro(c) ? 'con-banda' : 'con') : 'sin';
    if (!this.verLeyenda && clave !== 'nada') clave = 'oculta';
    if (clave === this.claveLeyenda) return;
    this.claveLeyenda = clave;
    const items: [string, string][] =
      clave === 'cabeza' ? [['D', 'Cabezazo (machaca)'], ['Flechas', 'A qué palo / acomodarse']]
      : clave === 'con-banda' ? [['A', 'Centro al área'], ['Q', 'Pase al pie'], ['S', 'Globo por arriba'], ['E', 'Tiro a las flechas'], ['R', 'Tiro (mantén)'], ['W', 'Finta'], ['Espacio', 'Correr']]
      : clave === 'con' ? [['Q', 'Pase al pie'], ['A', 'Pase largo'], ['S', 'Globo por arriba'], ['E', 'Tiro a las flechas'], ['R', 'Tiro (mantén)'], ['W', 'Finta (W + flecha: elástica, ruleta, huacha)'], ['Espacio', 'Correr'], ['C', 'Lento']]
      : clave === 'sin' ? [['Flechas', 'Moverse'], ['W', 'Quitar / cortar'], ['W mantener', 'Carretilla'], ['F / Q', 'Cambiar jugador'], ['D', 'Cabezazo'], ['Espacio', 'Correr']]
      : clave === 'arquero' ? [['Flechas', 'Elegir a quién'], ['Q', 'Saque con la mano'], ['A', 'Despeje largo']]
      : clave === 'saque-saque' ? [['Q', 'Tocar para tu compañero']]
      : clave === 'saque-lateral' ? [['Flechas', 'Elegir a quién'], ['Q', 'Saque corto'], ['A', 'Saque largo']]
      : clave === 'saque-corner' ? [['Flechas', 'Elegir a quién'], ['S', 'Centro con efecto'], ['A', 'Centro largo'], ['Q', 'Corto']]
      : clave.startsWith('saque-') ? [['Flechas', 'Elegir a quién'], ['Q', 'Pase al pie'], ['A', 'Pase largo'], ['S', 'Globo']]
      : clave === 'oculta' ? [['H', 'Ver teclas']]
      : [];
    this.elLeyenda.innerHTML = '';
    this.elLeyenda.style.display = items.length ? 'flex' : 'none';
    for (const [k, t] of items) this.elLeyenda.append(h('span', {}, h('kbd', {}, k), t));
    if (clave !== 'oculta' && items.length) this.elLeyenda.append(h('span', { class: 'tenue' }, h('kbd', {}, 'H'), 'Ocultar'));
  }

  private dibujarRadar(p: Partido) {
    const c = this.radarCv.getContext('2d')!;
    const W = this.radarCv.width;
    const H = this.radarCv.height;
    const X = (x: number) => ((x + HL) / (HL * 2)) * (W - 10) + 5;
    const Z = (z: number) => ((z + HW) / (HW * 2)) * (H - 10) + 5;
    c.clearRect(0, 0, W, H);
    c.strokeStyle = 'rgba(244,244,238,0.5)';
    c.lineWidth = 1;
    c.strokeRect(5, 5, W - 10, H - 10);
    c.beginPath();
    c.moveTo(W / 2, 5);
    c.lineTo(W / 2, H - 5);
    c.stroke();
    c.strokeRect(5, Z(-20), X(-HL + 16.5) - 5, Z(20) - Z(-20));
    c.strokeRect(X(HL - 16.5), Z(-20), W - 5 - X(HL - 16.5), Z(20) - Z(-20));
    const r = p.radar();
    for (const j of r.jugadores) {
      c.fillStyle = hexCss(r.colores[j.eq]);
      c.beginPath();
      c.arc(X(j.x), Z(j.z), j.yo ? 4.5 : 3.2, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = j.yo ? '#ffd23f' : '#0b0c0f';
      c.lineWidth = j.yo ? 2 : 1;
      c.stroke();
    }
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(X(r.pelota.x), Z(r.pelota.z), 2.6, 0, Math.PI * 2);
    c.fill();
  }

  // ------------------------------------------------------------------ pausa, entretiempo y final
  private cerrarModal() {
    this.volverPausa = null;
    this.modal?.remove();
    this.modal = null;
    this.alEnter = null;
  }

  // Enter o Espacio = botón principal del entretiempo o del final.
  teclaModal() {
    if (this.alEnter && (tecla.pulsada('Enter') || tecla.pulsada('Space') || tecla.pulsada('NumpadEnter'))) this.alEnter();
  }

  get hayModal() {
    return !!this.modal;
  }

  // Si está abierto un subpanel de la pausa (Controles), vuelve al menú de pausa.
  atras(): boolean {
    if (!this.volverPausa) return false;
    this.volverPausa();
    return true;
  }
  private volverPausa: (() => void) | null = null;

  pausa(p: Partido, controles: (volver: () => void) => HTMLElement) {
    if (this.modal) {
      this.cerrarModal();
      p.pausar(false);
      return;
    }
    p.pausar(true);
    let btnControles: HTMLElement | null = null;
    const cont = h('div', { class: 'panel columna' },
      h('h2', { style: { font: '28px var(--titulo)', margin: '0 0 8px' } }, 'PAUSA'),
      boton('Continuar', () => { this.cerrarModal(); p.pausar(false); }, { icono: 'play', clase: 'primario' }),
      boton('Ver repetición (últimos 8 s)', () => { this.cerrarModal(); p.pausar(false); p.verRepeticionManual(); }, { icono: 'repeticion' }),
      boton('Cambiar cámara', () => p.camaras.siguiente(), { icono: 'camara' }),
      boton('Controles', () => {
        this.volverPausa = () => {
          this.volverPausa = null;
          panel.replaceWith(cont);
          enfocar(btnControles); // vuelve al mismo botón
        };
        const panel = controles(this.volverPausa);
        panel.classList.add('panel-largo');
        cont.replaceWith(panel);
      }, { icono: 'teclado' }),
      boton('Salir al menú', () => { this.cerrarModal(); this.alSalir?.(); }, { icono: 'salir' }),
    );
    btnControles = [...cont.querySelectorAll<HTMLElement>('.btn')].find((b) => b.textContent === 'Controles') ?? null;
    this.modal = h('div', { class: 'capa-oscura clicable' }, cont);
    this.raiz.append(this.modal);
  }

  private tablaStats(p: Partido) {
    const [a, b] = p.equipos;
    const total = a.stats.posesion + b.stats.posesion || 1;
    const filas: [string, string | number, string | number][] = [
      ['Posesión', Math.round((a.stats.posesion / total) * 100) + '%', Math.round((b.stats.posesion / total) * 100) + '%'],
      ['Remates', a.stats.tiros, b.stats.tiros],
      ['Remates al arco', a.stats.alArco, b.stats.alArco],
      ['Atajadas', a.stats.atajadas, b.stats.atajadas],
      ['Córners', a.stats.corners, b.stats.corners],
      ['Faltas', a.stats.faltas, b.stats.faltas],
      ['Amarillas', a.stats.amarillas, b.stats.amarillas],
    ];
    const t = h('table', { class: 'tabla-stats' });
    for (const [n, x, y] of filas) t.append(h('tr', {}, h('td', {}, String(x)), h('td', {}, n), h('td', {}, String(y))));
    return t;
  }

  private resultado(p: Partido) {
    const [a, b] = p.equipos;
    const gol = (e: typeof a) => e.goleadores.map((g) => `${g.nombre} ${g.minuto}'`).join(' · ') || '—';
    return h('div', {},
      h('div', { class: 'resultado' }, h('span', {}, a.datos.corto), h('span', { style: { color: 'var(--acento)' } }, `${a.goles} - ${b.goles}`), h('span', {}, b.datos.corto)),
      h('div', { class: 'fila', style: { justifyContent: 'space-between', color: 'var(--tenue)', fontSize: '13px' } }, h('span', {}, gol(a)), h('span', {}, gol(b))),
      this.tablaStats(p),
    );
  }

  entretiempo(p: Partido, continuar: () => void) {
    this.cerrarModal();
    const panel = h('div', { class: 'panel columna' },
      h('h2', { style: { font: '28px var(--titulo)', margin: 0, textAlign: 'center' } }, 'ENTRETIEMPO'),
      this.resultado(p),
      boton('Jugar el segundo tiempo (Enter)', () => { this.cerrarModal(); continuar(); }, { icono: 'play', clase: 'primario' }),
    );
    this.modal = h('div', { class: 'capa-oscura clicable' }, panel);
    this.raiz.append(this.modal);
    this.alEnter = () => { this.cerrarModal(); continuar(); };
  }

  final(p: Partido, titulo = 'FINAL DEL PARTIDO') {
    this.cerrarModal();
    this.alFinal?.(p.equipos[0].goles, p.equipos[1].goles);
    setTimeout(() => {
      const panel = h('div', { class: 'panel columna' },
        h('h2', { style: { font: '28px var(--titulo)', margin: 0, textAlign: 'center' } }, titulo),
        p.serie ? h('div', { class: 'resultado' }, h('span', {}, p.equipos[0].datos.corto), h('span', { style: { color: 'var(--acento)' } }, `${p.equipos[0].goles} - ${p.equipos[1].goles}`), h('span', {}, p.serie.tipo === 'libres' ? 'GOLES' : p.equipos[1].datos.corto)) : this.resultado(p),
        h('div', { class: 'fila' },
          boton(`${this.textoRevancha} (Enter)`, () => { this.cerrarModal(); this.alRevancha?.(); }, { icono: 'revancha', clase: 'primario' }),
          boton('Menú principal', () => { this.cerrarModal(); this.alSalir?.(); }, { icono: 'inicio' }),
        ),
      );
      this.modal = h('div', { class: 'capa-oscura clicable' }, panel);
      this.raiz.append(this.modal);
      this.alEnter = () => { this.cerrarModal(); this.alRevancha?.(); };
    }, 2500);
  }

  destruir() {
    this.raiz.remove();
  }
}
