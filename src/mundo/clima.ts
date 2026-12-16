import * as THREE from 'three';
import type { Clima } from '../datos/tipos';
import { audio } from '../nucleo/audio';
import { suave, azar } from '../nucleo/util';

interface Ambiente { cielo: number; niebla: number; nieblaCerca: number; nieblaLejos: number; sol: number; hemi: number; lluvia: number; nieve: number }
export type Tiempo = 'soleado' | 'nublado' | 'lluvia' | 'tormenta' | 'nieve' | 'aguanieve';

const AMB: Record<Tiempo, Ambiente> = {
  // más sol directo y menos luz pareja: sombras marcadas y colores con cuerpo (el tono ACES los acomoda)
  soleado: { cielo: 0x8ec9f0, niebla: 0xb9dcf2, nieblaCerca: 180, nieblaLejos: 460, sol: 2.6, hemi: 0.85, lluvia: 0, nieve: 0 },
  nublado: { cielo: 0x9aa5b1, niebla: 0xa7b0ba, nieblaCerca: 150, nieblaLejos: 380, sol: 1.2, hemi: 1.15, lluvia: 0, nieve: 0 },
  lluvia: { cielo: 0x5d6873, niebla: 0x6c7682, nieblaCerca: 95, nieblaLejos: 300, sol: 0.7, hemi: 0.95, lluvia: 1, nieve: 0 },
  tormenta: { cielo: 0x2f363f, niebla: 0x3a424c, nieblaCerca: 75, nieblaLejos: 260, sol: 0.5, hemi: 0.75, lluvia: 1.6, nieve: 0 },
  nieve: { cielo: 0xb7c2cc, niebla: 0xd5dde4, nieblaCerca: 80, nieblaLejos: 280, sol: 1.0, hemi: 1.15, lluvia: 0, nieve: 1 },
  aguanieve: { cielo: 0x9aa4ae, niebla: 0xb9c2ca, nieblaCerca: 85, nieblaLejos: 285, sol: 0.85, hemi: 1.05, lluvia: 0.55, nieve: 0.45 },
};
// De noche el cielo se oscurece y alumbran los reflectores (luz fija, algo fría).
const CIELO_NOCHE = 0x0c1220;
const nocturno = (a: Ambiente): Ambiente => ({
  ...a,
  cielo: new THREE.Color(a.cielo).lerp(new THREE.Color(CIELO_NOCHE), 0.85).getHex(),
  niebla: new THREE.Color(a.niebla).lerp(new THREE.Color(0x101827), 0.8).getHex(),
  sol: 1.4, hemi: a.hemi * 0.38,
});

// Cada partido tiene UN tipo de día y el clima solo se mueve dentro de él (como en la vida real):
// un día de sol no termina en nieve, y un día de nieve no tiene sol.
type Escenario = 'despejado' | 'gris' | 'lluvioso' | 'frio';
const CAMINOS: Record<Escenario, { inicio: Tiempo[]; sigue: Partial<Record<Tiempo, Tiempo[]>> }> = {
  // sol con algunas nubes que van y vienen
  despejado: { inicio: ['soleado', 'soleado', 'nublado'], sigue: { soleado: ['nublado'], nublado: ['soleado', 'soleado'] } },
  // gris con lloviznas; de vez en cuando se abre un poquito el sol
  gris: { inicio: ['lluvia', 'nublado'], sigue: { nublado: ['lluvia', 'lluvia', 'soleado'], lluvia: ['nublado'], soleado: ['nublado'] } },
  // día de lluvia: puede ponerse en tormenta y bajar otra vez, pero no sale el sol
  lluvioso: { inicio: ['lluvia', 'lluvia', 'tormenta'], sigue: { nublado: ['lluvia'], lluvia: ['tormenta', 'nublado'], tormenta: ['lluvia'] } },
  // frío de altura: nieve, y si sube un poco la temperatura, aguanieve (lluvia con nieve); nunca sol ni tormenta
  frio: { inicio: ['nieve', 'nieve', 'aguanieve'], sigue: { nublado: ['nieve'], nieve: ['aguanieve', 'nublado'], aguanieve: ['nieve', 'nublado'] } },
};
// Qué tipo de día es más probable según la zona de la liga (casi siempre hay lluvia o nieve: es parte del show).
const ZONAS: Record<string, [Escenario, number][]> = {
  pacifico: [['despejado', 0.15], ['gris', 0.5], ['lluvioso', 0.35]], // costa: cielo panza de burro y garúa
  amazonica: [['despejado', 0.2], ['lluvioso', 0.8]], // selva: sol fuerte o aguacero, nunca nieve
  andina: [['despejado', 0.15], ['gris', 0.2], ['lluvioso', 0.35], ['frio', 0.3]],
  altiplano: [['despejado', 0.15], ['gris', 0.1], ['lluvioso', 0.3], ['frio', 0.45]],
  barrio: [['despejado', 0.2], ['gris', 0.4], ['lluvioso', 0.4]],
};
const elegir = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
function escenarioDe(zona: string): Escenario {
  const ops = ZONAS[zona] ?? ZONAS.andina;
  let r = Math.random();
  for (const [e, p] of ops) if ((r -= p) <= 0) return e;
  return ops[0][0];
}
const PRECIPITA: Tiempo[] = ['lluvia', 'tormenta', 'nieve', 'aguanieve'];

// Clima vivo: cielo, luz, niebla, lluvia y relámpagos. Avisa cuando cambia (para el narrador).
export class ClimaVivo {
  actual: Tiempo;
  readonly noche: boolean;
  private cambiante: boolean;
  private copos: THREE.Points;
  private posCopos: Float32Array;
  private nieveVis = 0;
  nevado = 0; // 0 – 1, cuánto blanquea la cancha
  private amb: Ambiente;
  private cielo = new THREE.Color();
  private nieblaCol = new THREE.Color();
  sol: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  private gotas: THREE.LineSegments;
  private posGotas: Float32Array;
  private lluviaVis = 0;
  mojado = 0; // 0 seco – 1 empapado (afecta la pelota)
  private relampago = 0;
  private proxRelampago = 6;
  private proxCambio = azar(22, 38);
  alCambiar: ((c: Tiempo, antes: string) => void) | null = null;
  private centro = new THREE.Vector3();
  readonly escenario: Escenario;
  luces = 0; // 0 apagadas – 1 reflectores a full (de noche o con lluvia/nieve)
  private relleno: THREE.DirectionalLight;
  private colorSol = new THREE.Color(0xfff2dc);

  constructor(private escena: THREE.Scene, clima: Clima, zona = 'andina') {
    // automático: se elige el tipo de día según la zona y el clima se mueve dentro de él
    this.cambiante = clima === 'cambiante';
    this.noche = clima === 'noche' || (this.cambiante && Math.random() < 0.3);
    const fijo: Tiempo = clima === 'cambiante' || clima === 'noche' ? 'soleado' : clima;
    this.escenario = this.cambiante ? escenarioDe(zona) : fijo === 'nieve' || fijo === 'aguanieve' ? 'frio' : fijo === 'soleado' ? 'despejado' : 'lluvioso';
    this.actual = this.cambiante ? elegir(CAMINOS[this.escenario].inicio) : fijo;
    this.amb = { ...this.ambiente(this.actual) };
    this.cielo.setHex(this.amb.cielo);
    this.nieblaCol.setHex(this.amb.niebla);
    escena.background = this.cielo.clone();
    escena.userData.tono = THREE.ACESFilmicToneMapping;
    escena.userData.exposicion = 1.05;
    escena.fog = new THREE.Fog(this.nieblaCol, this.amb.nieblaCerca, this.amb.nieblaLejos);
    this.hemi = new THREE.HemisphereLight(0xdfefff, 0x3a5a2a, this.amb.hemi);
    escena.add(this.hemi);
    this.sol = new THREE.DirectionalLight(0xfff2dc, this.amb.sol);
    this.sol.position.set(-40, 80, 30);
    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(1024, 1024);
    const sc = this.sol.shadow.camera;
    sc.left = sc.bottom = -34;
    sc.right = sc.top = 34;
    sc.near = 20;
    sc.far = 200;
    this.sol.shadow.bias = -0.0006;
    this.sol.shadow.normalBias = 0.02;
    escena.add(this.sol, this.sol.target);
    // segunda luz, sin sombra, que simula las torres del otro lado cuando se prenden los reflectores
    this.relleno = new THREE.DirectionalLight(0xe8f0ff, 0);
    escena.add(this.relleno, this.relleno.target);
    this.luces = this.necesitaLuces() ? 1 : 0;
    // lluvia: segmentos que caen alrededor de la cámara
    const n = 2600;
    this.posGotas = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) this.ponerGota(i, true);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.posGotas, 3));
    this.gotas = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc9d6e2, transparent: true, opacity: 0.0, depthWrite: false }));
    this.gotas.frustumCulled = false;
    escena.add(this.gotas);
    this.mojado = this.amb.lluvia > 0 ? 0.8 : 0;
    this.lluviaVis = this.amb.lluvia;
    // nieve: copos que bajan despacio y se mecen
    const nc = 1800;
    this.posCopos = new Float32Array(nc * 3);
    for (let i = 0; i < nc; i++) {
      this.posCopos[i * 3] = azar(-45, 45);
      this.posCopos[i * 3 + 1] = azar(0, 26);
      this.posCopos[i * 3 + 2] = azar(-35, 35);
    }
    const gc = new THREE.BufferGeometry();
    gc.setAttribute('position', new THREE.BufferAttribute(this.posCopos, 3));
    this.copos = new THREE.Points(gc, new THREE.PointsMaterial({ color: 0xffffff, size: 0.16, transparent: true, opacity: 0, depthWrite: false }));
    this.copos.frustumCulled = false;
    escena.add(this.copos);
    this.nieveVis = this.amb.nieve;
    this.nevado = this.amb.nieve * 0.7;
  }

  private ambiente(t: Tiempo): Ambiente {
    return this.noche ? nocturno(AMB[t]) : AMB[t];
  }

  private ponerGota(i: number, alAzar: boolean) {
    const p = this.posGotas;
    const x = this.centro.x + azar(-45, 45);
    const z = this.centro.z + azar(-35, 35);
    const y = alAzar ? azar(0, 30) : 30;
    p[i * 6] = x; p[i * 6 + 1] = y; p[i * 6 + 2] = z;
    p[i * 6 + 3] = x + 0.05; p[i * 6 + 4] = y - 0.7; p[i * 6 + 5] = z;
  }

  forzar(c: Tiempo) {
    const antes = this.actual;
    this.actual = c;
    this.alCambiar?.(c, antes);
  }

  get llueve() {
    return this.lluviaVis > 0.3;
  }

  actualizar(dt: number, foco: THREE.Vector3) {
    // el sol (y su sombra) acompaña a la zona que mira la cámara
    this.sol.target.position.set(foco.x, 0, foco.z);
    this.sol.position.set(foco.x - 40, 80, foco.z + 30);
    this.centro.copy(foco);
    if (this.cambiante) {
      this.proxCambio -= dt;
      if (this.proxCambio <= 0) {
        this.proxCambio = azar(25, 45);
        // a veces el clima se mantiene; si cambia, va a uno posible para este tipo de día
        const op = CAMINOS[this.escenario].sigue[this.actual];
        if (op && Math.random() < 0.7) this.forzar(elegir(op));
      }
    }
    const meta = this.ambiente(this.actual);
    const k = 0.5;
    this.amb.sol = suave(this.amb.sol, meta.sol, k, dt);
    this.amb.hemi = suave(this.amb.hemi, meta.hemi, k, dt);
    this.amb.nieblaCerca = suave(this.amb.nieblaCerca, meta.nieblaCerca, k, dt);
    this.amb.nieblaLejos = suave(this.amb.nieblaLejos, meta.nieblaLejos, k, dt);
    this.cielo.lerp(new THREE.Color(meta.cielo), 1 - Math.exp(-k * dt));
    this.nieblaCol.lerp(new THREE.Color(meta.niebla), 1 - Math.exp(-k * dt));
    this.lluviaVis = suave(this.lluviaVis, meta.lluvia, 0.4, dt);
    this.mojado = suave(this.mojado, meta.lluvia > 0 ? 1 : 0, meta.lluvia > 0 ? 0.05 : 0.02, dt);
    this.nieveVis = suave(this.nieveVis, meta.nieve, 0.4, dt);
    // con aguanieve la cancha queda a medio blanquear (la lluvia derrite)
    const metaNevado = meta.nieve >= 1 ? 1 : meta.nieve > 0 ? 0.45 : 0;
    this.nevado = suave(this.nevado, metaNevado, this.nevado < metaNevado ? 0.035 : 0.025, dt);
    this.moverCopos(dt);
    // reflectores: se prenden de noche o cuando llueve o nieva, y la cancha se ve nítida
    this.luces = suave(this.luces, this.necesitaLuces() ? 1 : 0, 0.9, dt);
    const L = this.luces;
    const fog = this.escena.fog as THREE.Fog;
    fog.near = this.amb.nieblaCerca + L * 45;
    fog.far = this.amb.nieblaLejos + L * 110;
    fog.color.copy(this.nieblaCol);

    // relámpagos en tormenta
    if (this.actual === 'tormenta') {
      this.proxRelampago -= dt;
      if (this.proxRelampago <= 0) {
        this.proxRelampago = azar(5, 13);
        this.relampago = 0.35;
        audio.trueno();
      }
    }
    let flash = 0;
    if (this.relampago > 0) {
      this.relampago -= dt;
      flash = this.relampago > 0.25 || (this.relampago > 0.1 && this.relampago < 0.16) ? 1.6 : 0;
    }
    this.sol.intensity = Math.max(this.amb.sol, L * (this.noche ? 1.9 : 1.5)) + flash * 1.6;
    this.hemi.intensity = Math.max(this.amb.hemi, L * 0.6) + flash * 0.6;
    this.sol.color.copy(this.colorSol).lerp(new THREE.Color(0xf4f8ff), L);
    this.relleno.intensity = L * 1.1;
    this.relleno.position.set(foco.x + 45, 60, foco.z - 35);
    this.relleno.target.position.set(foco.x, 0, foco.z);
    (this.escena.background as THREE.Color).copy(this.cielo);
    if (flash > 0) (this.escena.background as THREE.Color).setHex(0xc9d3e6);

    // gotas
    const mm = this.gotas.material as THREE.LineBasicMaterial;
    mm.opacity = Math.min(0.55, this.lluviaVis * 0.45);
    this.gotas.visible = this.lluviaVis > 0.03;
    audio.lluvia(this.lluviaVis);
    if (this.gotas.visible) {
      const p = this.posGotas;
      const caida = 22 * dt;
      const viento = 2.5 * dt * (this.actual === 'tormenta' ? 2 : 1);
      const n = p.length / 6;
      const activas = Math.floor(n * Math.min(1, this.lluviaVis));
      for (let i = 0; i < n; i++) {
        const o = i * 6;
        if (i >= activas) {
          p[o + 1] = -10; p[o + 4] = -10;
          continue;
        }
        p[o + 1] -= caida; p[o + 4] -= caida;
        p[o] += viento; p[o + 3] += viento;
        if (p[o + 4] < 0 || Math.abs(p[o] - this.centro.x) > 50 || Math.abs(p[o + 2] - this.centro.z) > 40) this.ponerGota(i, p[o + 1] < -5);
      }
      (this.gotas.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private moverCopos(dt: number) {
    const mat = this.copos.material as THREE.PointsMaterial;
    mat.opacity = Math.min(0.9, this.nieveVis);
    this.copos.visible = this.nieveVis > 0.03;
    if (!this.copos.visible) return;
    const p = this.posCopos;
    const n = p.length / 3;
    const activos = Math.floor(n * Math.min(1, this.nieveVis));
    const tt = performance.now() / 1000;
    for (let i = 0; i < n; i++) {
      const o = i * 3;
      if (i >= activos) {
        p[o + 1] = -5;
        continue;
      }
      p[o + 1] -= (1.3 + (i % 5) * 0.12) * dt;
      p[o] += Math.sin(tt * 0.9 + i) * 0.4 * dt + 0.25 * dt;
      p[o + 2] += Math.cos(tt * 0.7 + i * 1.3) * 0.3 * dt;
      if (p[o + 1] < 0 || Math.abs(p[o] - this.centro.x) > 46 || Math.abs(p[o + 2] - this.centro.z) > 36) {
        p[o] = this.centro.x + azar(-45, 45);
        p[o + 1] = p[o + 1] < 0 ? azar(20, 26) : azar(0, 26);
        p[o + 2] = this.centro.z + azar(-35, 35);
      }
    }
    (this.copos.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private necesitaLuces() {
    return this.noche || PRECIPITA.includes(this.actual);
  }

  get esNoche() {
    return this.noche;
  }

  get nieva() {
    return this.nieveVis > 0.3;
  }
}
