import * as THREE from 'three';
import { Estadio } from '../mundo/estadio';
import { Modelo3D, POSE, poseNueva, type Pose } from '../mundo/jugador3d';
import type { Apariencia, Uniforme } from '../datos/tipos';
import { aparienciaBase } from '../datos/apariencia';
import { Pelota } from './fisica';
import { HL, HW, PUNTO_PENAL } from './cancha';
import { narrador } from './narrador';
import { audio } from '../nucleo/audio';
import { motor } from '../nucleo/motor';
import { h, capa } from '../ui/dom';
import { semilla } from '../nucleo/util';

// Repeticiones épicas: jugadas famosas recreadas con los personajes del juego, con cámaras de tele.
// La primera: el penal de Pasadena (final de 1994), que se fue por arriba del travesaño.

interface Actor { m: Modelo3D; pose: Pose; pos: THREE.Vector3; rot: number }

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const suave = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

const AZUL: Uniforme = { camiseta: 0x1f47c8, detalle: 0xffffff, short: 0xffffff, medias: 0x1f47c8, numero: 0xffffff };
const AMARILLO: Uniforme = { camiseta: 0xf5d10a, detalle: 0x1b8a3a, short: 0x1f47c8, medias: 0xffffff, numero: 0x1f47c8 };
const ARQUERO: Uniforme = { camiseta: 0x6b7280, detalle: 0x111111, short: 0x22252b, medias: 0x6b7280, numero: 0xffffff };
const ARBITRO: Uniforme = { camiseta: 0xc8202f, detalle: 0x111111, short: 0x111111, medias: 0x111111, numero: 0xffffff };
const BANCA: Uniforme = { ...AMARILLO }; // los suplentes del campeón, también de amarillo

// El 10: rulos con colita, cara alargada, barba de tres días.
const AP_DIEZ: Apariencia = {
  ...aparienciaBase(), piel: 2, rostro: 'alargado', cabello: 'codino', colorCabello: 1, barba: 'tres_dias', ojos: 0,
  cejas: 'gruesas', altura: 0.97, contextura: 0.95, botines: 0,
};

// Lugares de la jugada (arco de la derecha, x = +HL)
const SPOT = V(HL - PUNTO_PENAL, 0, 0);
const INICIO_10 = V(HL - 16.5, 0, -2.4);
const PONE_10 = V(HL - PUNTO_PENAL - 0.6, 0, -0.15); // donde acomoda la pelota
// antes de correr: acomoda la pelota de rodillas, retrocede trotando de espaldas, saltitos y se concentra
const T_PARA = 1.8;
const T_ATRAS = 2.2;
const T_LLEGA = 4.3;
const T_LISTO = 5.8;
const PIE_10 = V(HL - PUNTO_PENAL - 0.45, 0, -0.4);
const T_CORRE = 8.7;
const T_PATEA = 10.05;
const T_SALE = 10.17; // la pelota sale del pie
const T_FESTEJO = 18.2;

// Tomas: [desde, hasta, nombre]. La repetición en cámara lenta vuelve a pasar el remate desde atrás del arco.
const TOMAS: [number, number, string][] = [
  [0, 3.6, 'grua'], [3.6, 8.2, 'cara'], [8.2, 12.4, 'remate'], [12.4, 15.0, 'lenta'],
  [15.0, 18.2, 'nuca'], [18.2, 23.0, 'festejo'], [23.0, 99, 'banca'],
];
const FIN = 26.5;

export class RepeticionEpica {
  escena = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 900);
  private estadio: Estadio;
  private pelota = new Pelota();
  private t = 0;
  private diez: Actor;
  private arquero: Actor;
  private arbitro: Actor;
  private linea: Actor;
  private corredores: Actor[] = [];
  private tristes: Actor[] = [];
  private banca: Actor[] = [];
  private bancaAzul: Actor[] = [];
  private capaUi: HTMLElement;
  private zocalo: HTMLElement;
  private etiqueta: HTMLElement;
  private finMostrado = false;
  private eventos = new Set<string>();
  private destinos: THREE.Vector3[] = [];
  private salidas: THREE.Vector3[] = [];

  constructor(private alSalir: () => void, private alRepetir: () => void) {
    // tarde de sol de verano
    this.escena.background = new THREE.Color(0x9cc9ff);
    this.escena.fog = new THREE.Fog(0x9cc9ff, 160, 420);
    this.escena.add(new THREE.HemisphereLight(0xeef4ff, 0x3a5a2a, 0.95));
    const sol = new THREE.DirectionalLight(0xfff1d6, 1.35);
    sol.position.set(-40, 70, 30);
    this.escena.add(sol);
    const relleno = new THREE.DirectionalLight(0xbcd0ff, 0.35);
    relleno.position.set(40, 25, -30);
    this.escena.add(relleno);
    this.estadio = new Estadio(0xf5d10a, 0x1f47c8);
    this.estadio.cargarPublicidad();
    this.escena.add(this.estadio.grupo);
    this.escena.add(this.pelota.malla, this.pelota.sombra);

    this.diez = this.actor(AP_DIEZ, AZUL, 10, 'R.BAGGIO', INICIO_10);
    this.arquero = this.actor({ ...aparienciaBase(), piel: 2, cabello: 'corto', colorCabello: 1, rostro: 'cuadrado', altura: 1.03 }, ARQUERO, 1, '', V(HL - 0.35, 0, 0), true);
    this.arbitro = this.actor({ ...aparienciaBase(), piel: 1, cabello: 'calvo', colorCabello: 6, altura: 1.0 }, ARBITRO, 0, '', V(HL - 13, 0, 7.5));
    this.linea = this.actor({ ...aparienciaBase(), piel: 1, cabello: 'corto', colorCabello: 2 }, ARBITRO, 0, '', V(HL - 0.3, 0, 10.5));

    const r = semilla(1994);
    const ap = (): Apariencia => ({ ...aparienciaBase(), piel: Math.floor(r() * 6), cabello: (['corto', 'rapado', 'rulos', 'calvo', 'peinado', 'crespo'] as const)[Math.floor(r() * 6)], colorCabello: Math.floor(r() * 3), barba: r() < 0.3 ? 'bigote' : 'ninguna' });
    // los de amarillo salen corriendo desde la mitad de la cancha hacia su arquero
    for (let i = 0; i < 9; i++) {
      const salida = V(-2 + r() * 10, 0, -7 + (i / 8) * 14 + (r() - 0.5) * 2);
      this.salidas.push(salida);
      this.destinos.push(V(HL - 4.5 - r() * 3, 0, 1.5 + (r() - 0.5) * 5));
      const a = this.actor(ap(), AMARILLO, [2, 3, 4, 5, 6, 8, 9, 11, 7][i], '', salida.clone());
      a.m.raiz.visible = false;
      this.corredores.push(a);
    }
    // los de azul se quedan parados, sin poder creerlo
    for (let i = 0; i < 4; i++) {
      const a = this.actor(ap(), AZUL, [5, 4, 6, 9][i], '', V(HL - 24 - i * 2.5, 0, -6 + i * 4));
      a.m.raiz.visible = false;
      this.tristes.push(a);
    }
    // la banca de suplentes salta al costado de la cancha
    for (let i = 0; i < 6; i++) {
      const a = this.actor(ap(), BANCA, 12 + i, '', V(-18 + i * 1.6, 0, HW + 2.6 + (i % 2) * 0.7));
      a.rot = Math.PI;
      this.banca.push(a);
    }
    for (let i = 0; i < 3; i++) {
      const a = this.actor(ap(), AZUL, [14, 15, 18][i], '', V(-8.8 + i * 1.3, 0, HW + 1.4 + i * 0.4));
      a.rot = Math.PI + 0.5;
      this.bancaAzul.push(a);
    }

    // capa de la tele: etiqueta arriba, zócalo abajo y ayuda
    this.etiqueta = h('div', { class: 'epica-etiqueta' }, h('b', {}, 'REPETICIÓN ÉPICA'), h('span', {}, 'Final 1994 · Pasadena · Tanda de penales'));
    this.zocalo = h('div', { class: 'zocalo epica-zocalo' });
    this.capaUi = h('div', { class: 'epica' }, h('div', { class: 'epica-negro' }), this.etiqueta, this.zocalo, h('div', { class: 'epica-ayuda' }, 'ENTER salta · ESC sale'));
    capa().append(this.capaUi);
    motor.usar(this.escena, this.cam);
    audio.musica(false);
  }

  private actor(ap: Apariencia, uni: Uniforme, numero: number, apellido: string, pos: THREE.Vector3, arquero = false): Actor {
    const m = new Modelo3D({ ap, uni, numero, apellido, arquero });
    this.escena.add(m.raiz);
    return { m, pose: poseNueva(), pos: pos.clone(), rot: 0 };
  }

  private una(id: string, desde: number, f: () => void) {
    if (this.t >= desde && !this.eventos.has(id)) {
      this.eventos.add(id);
      f();
    }
  }

  private toma(): [string, number] {
    for (const [a, b, n] of TOMAS) if (this.t >= a && this.t < b) return [n, this.t - a];
    return ['banca', 0];
  }

  // Coloca a todos según el tiempo de la jugada (ts). Así la cámara lenta puede volver a pasar el remate.
  private escenaEn(ts: number, dt: number) {
    const mirar = (a: Actor, x: number, z: number) => (a.rot = Math.atan2(x - a.pos.x, z - a.pos.z));
    const quieto = (a: Actor, estado: number = POSE.normal) => {
      a.pose.estado = estado;
      a.pose.vel = 0;
    };

    // el 10: espera, corre, patea y se queda cabizbajo
    const d = this.diez;
    d.pose.atras = false;
    d.m.clipEspera(ts >= T_LLEGA && ts < T_LISTO ? 'saltito' : null); // una sola vez: si no, el clip vuelve a empezar
    if (ts < T_ATRAS) {
      d.pos.copy(PONE_10);
      quieto(d, ts < T_PARA ? POSE.rodillas : POSE.normal);
      mirar(d, SPOT.x + 5, SPOT.z);
    } else if (ts < T_LLEGA) {
      // trota hacia atrás mirando la pelota
      const k = (ts - T_ATRAS) / (T_LLEGA - T_ATRAS);
      d.pos.lerpVectors(PONE_10, INICIO_10, k);
      d.pose.estado = POSE.normal;
      d.pose.vel = PONE_10.distanceTo(INICIO_10) / (T_LLEGA - T_ATRAS);
      d.pose.atras = true;
      d.pose.fase = PONE_10.distanceTo(d.pos) * 1.55;
      mirar(d, SPOT.x, SPOT.z);
    } else if (ts < T_CORRE) {
      d.pos.copy(INICIO_10);
      if (ts < T_LISTO) {
        quieto(d);
      } else quieto(d, POSE.listo);
      mirar(d, SPOT.x, SPOT.z);
    } else if (ts < T_PATEA) {
      const k = (ts - T_CORRE) / (T_PATEA - T_CORRE);
      d.pos.lerpVectors(INICIO_10, PIE_10, k);
      d.pose.estado = POSE.normal;
      d.pose.vel = INICIO_10.distanceTo(PIE_10) / (T_PATEA - T_CORRE);
      d.pose.fase = INICIO_10.distanceTo(d.pos) * 1.55;
      mirar(d, SPOT.x + 3, SPOT.z);
    } else if (ts < 11.5) {
      d.pos.copy(PIE_10).add(V(Math.min(0.5, (ts - T_PATEA) * 0.8), 0, 0));
      d.pose.estado = POSE.patada;
      d.pose.lado = 1;
      d.pose.t = ts - T_PATEA;
      d.pose.vel = 0;
      d.rot = Math.PI / 2;
    } else {
      d.pos.copy(PIE_10).add(V(0.5, 0, 0));
      quieto(d, POSE.triste);
      d.pose.t = ts - 11.5;
      d.rot = Math.PI / 2 - 0.25;
    }

    // la pelota: quieta en el punto penal y luego por arriba del travesaño hasta la tribuna
    const p = this.pelota;
    if (ts < T_SALE) {
      p.malla.position.set(SPOT.x, 0.11, SPOT.z);
      p.malla.visible = true;
    } else {
      const u = ts - T_SALE;
      p.malla.position.set(SPOT.x + 22.9 * u, 0.11 + 9.0 * u - 4.9 * u * u, SPOT.z + 0.83 * u);
      p.malla.rotation.z = -u * 30;
      p.malla.visible = u < 1.6;
    }
    p.sombra.visible = p.malla.visible;
    p.sombra.position.set(p.malla.position.x, 0.02, p.malla.position.z);

    // el arquero: se mueve en la línea, se tira a un lado y se queda en el piso; después festeja
    const a = this.arquero;
    if (ts < T_SALE) {
      a.pos.set(HL - 0.35, 0, Math.sin(ts * 2.1) * 0.3);
      a.pose.estado = POSE.listo;
      a.pose.vel = Math.abs(Math.cos(ts * 2.1)) * 0.6;
      a.pose.fase = ts * 4;
      a.rot = -Math.PI / 2;
    } else if (ts < T_FESTEJO) {
      const q = clamp01((ts - T_SALE) / 0.45);
      // se tira a su izquierda (z+): el mismo lado al que se inclina el cuerpo con lado = 1
      a.pos.set(HL - 0.35 - q * 0.25, 0, 1.9 * suave(q));
      a.pose.estado = POSE.estirada;
      a.pose.lado = 1;
      a.pose.t = ts - T_SALE;
      // vuela y cae: después queda tendido en el pasto
      a.pose.salto = Math.sin(q * Math.PI) * 0.45 - 0.42 * suave(clamp01((ts - T_SALE - 0.35) / 0.3));
      a.pose.vel = 0;
      a.rot = -Math.PI / 2;
    } else {
      a.pos.set(HL - 3, 0, 1.5);
      a.pose.salto = 0;
      quieto(a, POSE.celebra);
      a.pose.t = ts - T_FESTEJO;
      a.rot = -Math.PI / 2 - 0.6;
    }

    // árbitro y juez de línea miran el remate
    quieto(this.arbitro, ts > T_SALE + 0.6 && ts < 13 ? POSE.senala : POSE.normal);
    this.arbitro.pose.t = ts - T_SALE;
    mirar(this.arbitro, SPOT.x + 4, 0);
    quieto(this.linea);
    this.linea.rot = -Math.PI / 2;

    // festejo: corren con los brazos arriba hasta su arquero y saltan; uno se tira de rodillas
    const festejo = ts >= T_FESTEJO;
    this.corredores.forEach((c, i) => {
      c.m.raiz.visible = festejo;
      if (!festejo) return;
      const u = ts - T_FESTEJO - i * 0.12;
      const dist = c.pos.distanceTo(this.destinos[i]);
      if (u < 0) {
        c.pos.copy(this.salidas[i]);
        quieto(c);
      } else if (dist > 0.3) {
        const vel = 6.4;
        const dir = this.destinos[i].clone().sub(c.pos).normalize();
        c.pos.addScaledVector(dir, Math.min(dist, vel * dt));
        c.pose.estado = POSE.corre_festeja;
        c.pose.vel = vel;
        c.pose.fase += vel * dt * 1.55;
        c.rot = Math.atan2(dir.x, dir.z);
      } else {
        quieto(c, i === 3 ? POSE.rodillas : i % 2 ? POSE.celebra : POSE.cielo);
        c.pose.t += dt;
        c.pose.salto = i === 3 ? 0 : Math.abs(Math.sin(c.pose.t * 6 + i)) * 0.32; // saltan de alegría
      }
    });
    this.tristes.forEach((c, i) => {
      c.m.raiz.visible = festejo;
      quieto(c, POSE.triste);
      c.rot = Math.PI / 2 + (i - 1.5) * 0.4;
    });
    this.banca.forEach((c, i) => {
      quieto(c, ts > T_FESTEJO ? (i % 3 === 0 ? POSE.cielo : POSE.celebra) : POSE.normal);
      c.pose.t = ts - T_FESTEJO + i * 0.15;
      c.pose.salto = ts > T_FESTEJO ? Math.abs(Math.sin(c.pose.t * 6.5)) * 0.38 : 0;
    });
    // los de azul en la banca: de pie, cabizbajos
    this.bancaAzul.forEach((c) => quieto(c, POSE.triste));

    for (const x of [d, a, this.arbitro, this.linea, ...this.corredores, ...this.tristes, ...this.banca, ...this.bancaAzul]) {
      x.m.raiz.position.copy(x.pos);
      x.m.raiz.rotation.y = x.rot;
      x.m.posar(x.pose, dt);
    }
  }

  private camara(nombre: string, u: number) {
    const c = this.cam;
    const d = this.diez.pos;
    let pos: THREE.Vector3;
    let mira: THREE.Vector3;
    let fov = 30;
    const temblor = (k: number) => V(Math.sin(this.t * 1.7) * k, Math.sin(this.t * 2.3) * k, Math.cos(this.t * 1.3) * k);
    switch (nombre) {
      case 'grua': // grúa baja: se ve cómo acomoda la pelota y retrocede
        pos = V(HL - 25 + u * 1.2, 7.5, 13);
        mira = V(HL - 13.5, 0.6, -1.2);
        fov = 30;
        break;
      case 'cara':
        if (u < T_LISTO - 3.6) {
          // cuerpo entero: los saltitos antes de patear
          pos = d.clone().add(V(4.6, 1.4, 1.8)).add(temblor(0.02));
          mira = d.clone().add(V(0, 0.95, 0));
          fov = 30;
        } else {
          // primer plano de la cara, concentrado
          pos = d.clone().add(V(2.2, 1.7, 0.55)).add(temblor(0.02));
          mira = d.clone().add(V(0, 1.6 - u * 0.01, 0));
          fov = 24;
        }
        break;
      case 'remate':
        pos = V(HL - 31 + u * 0.8, 17, 21);
        mira = V(HL - 6.5, 0.5, -0.8);
        fov = 29;
        break;
      case 'lenta': // repetición en cámara lenta desde atrás del arco
        pos = V(HL + 7.5, 2.1, 2.2);
        mira = V(HL - 9, 1.0, -0.3);
        fov = 36;
        break;
      case 'nuca': // de espaldas: la colita y la cabeza gacha
        pos = d.clone().add(V(-1.15, 1.72, 0.7)).add(temblor(0.015));
        mira = d.clone().add(V(0.6, 1.45, 0));
        fov = 30;
        break;
      case 'festejo': { // detrás de los que corren a abrazar a su arquero
        const xs = this.corredores.map((k) => k.pos.x);
        const x = xs.reduce((s, v) => s + v, 0) / xs.length;
        pos = V(x - 9, 2.4, 8.5);
        mira = V(x + 12, 1.1, -1);
        fov = 40;
        break;
      }
      default: // la banca saltando
        pos = V(-12.5, 1.7, HW - 7 + u * 0.2);
        mira = V(-12.5, 1.5, HW + 3);
        fov = 44;
    }
    c.position.copy(pos);
    c.lookAt(mira);
    c.fov = fov;
    c.updateProjectionMatrix();
  }

  actualizar(dt: number, tecla: { pulsada: (c: string) => boolean }) {
    if (tecla.pulsada('Escape')) {
      this.alSalir();
      return;
    }
    if (!this.finMostrado && (tecla.pulsada('Enter') || tecla.pulsada('Space'))) {
      // ENTER salta a la siguiente toma
      const sig = TOMAS.find(([a]) => a > this.t + 0.01);
      this.t = sig ? sig[0] : FIN;
    }
    this.t += dt;
    (window as unknown as { __epicaT: number; __epica: RepeticionEpica }).__epicaT = this.t; // para las pruebas
    (window as unknown as { __epica: RepeticionEpica }).__epica = this;
    const [nombre, u] = this.toma();
    this.etiqueta.classList.toggle('lenta', nombre === 'lenta');
    // en la repetición la jugada vuelve a pasar, a 0,4 de velocidad
    const ts = nombre === 'lenta' ? 9.95 + u * 0.4 : this.t;
    this.escenaEn(ts, nombre === 'lenta' ? dt * 0.4 : dt);
    this.camara(nombre, u);
    this.estadio.actualizar(dt);

    this.una('ambiente', 0.2, () => audio.grito(0.35, 3));
    this.una('intro', 0.6, () => narrador.decirTexto('Final del Mundial del 94. Definición por penales.', 3));
    this.una('nombre', 3.9, () => narrador.decirTexto('Le toca a Roberto Baggio, el Divino Codino. Si falla, se acaba todo.', 3));
    this.una('zocalo', 4.6, () => this.ponerZocalo('10  ROBERTO BAGGIO', 'Italia · el Divino Codino'));
    this.una('zocaloFuera', 8.2, () => this.ponerZocalo('', ''));
    this.una('pito', 8.35, () => audio.pito('corto'));
    this.una('patada', T_SALE - 0.04, () => audio.patada(1));
    this.una('falla', 10.4, () => {
      narrador.decirTexto('¡Se fue por arriba! ¡Se fue por arriba la pelota!', 4);
      audio.grito(1, 4);
      this.estadio.festejo(3);
    });
    this.una('repe', 12.4, () => this.ponerZocalo('REPETICIÓN', 'Por arriba del travesaño'));
    this.una('repeFuera', 15.0, () => this.ponerZocalo('', ''));
    this.una('triste', 15.2, () => narrador.decirTexto('Baggio, cabizbajo. No lo puede creer.', 3));
    this.una('campeon', T_FESTEJO + 0.2, () => {
      narrador.decirTexto('¡Brasil es campeón del mundo! ¡Tetracampeón!', 4);
      audio.grito(1, 6);
      this.estadio.festejo(8);
    });
    this.una('fin', FIN, () => this.mostrarFin());
  }

  private ponerZocalo(t: string, s: string) {
    this.zocalo.innerHTML = '';
    this.zocalo.style.display = t ? 'block' : 'none';
    if (t) this.zocalo.append(h('div', { class: 't' }, t), h('div', { class: 's' }, s));
  }

  private mostrarFin() {
    this.finMostrado = true;
    narrador.callar();
    const panel = h('div', { class: 'epica-fin' },
      h('h2', {}, 'EL PENAL DE PASADENA'),
      h('p', {}, 'Final de 1994, en el Rose Bowl. Roberto Baggio, la figura del torneo, mandó su penal por arriba del travesaño.'),
      h('div', { class: 'fila' },
        h('button', { class: 'btn primario', 'data-inicial': '', onclick: () => this.alRepetir() }, 'Ver otra vez'),
        h('button', { class: 'btn', onclick: () => this.alSalir() }, 'Volver'),
      ),
    );
    this.capaUi.append(panel);
  }

  destruir() {
    narrador.callar();
    this.capaUi.remove();
  }
}
