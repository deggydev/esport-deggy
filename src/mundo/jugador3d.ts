import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as clonarConHuesos } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Apariencia, Uniforme } from '../datos/tipos';
import { PIELES, COLORES_CABELLO, COLORES_ACCESORIO, COLORES_BOTINES, COLORES_OJOS, CH38_PIEL, CH38_CABELLO } from '../datos/apariencia';
import { mat, caja, texturaCanvas } from '../nucleo/motor';
import { texturaCara } from './cara';
import { materialCh38, esPiezaCh38, CORTES_CH38, type PiezaCh38, type PinturaCh38 } from './pintura_ch38';
import { hex, aclarar } from '../nucleo/util';

// Estados de pose (números para poder grabarlos en la repetición).
export const POSE = {
  normal: 0, patada: 1, barrida: 2, caido: 3, cabezazo: 4, estirada: 5, celebra: 6, listo: 7,
  lateral: 8, pito: 9, reloj: 10, senala: 11, atajada: 12, moneda: 13, aplauso: 14, rodillas: 15, tarjeta: 16, finta: 17, bicicleta: 18, dolor: 19,
  avion: 20, cielo: 21, giro: 22, puno: 23, baile: 24, abrazo: 25, triste: 26, corre_festeja: 27, lanza: 28,
} as const;

export interface Pose {
  estado: number;
  t: number; // tiempo dentro del estado
  fase: number; // ciclo de carrera
  vel: number; // m/s
  lado: number; // pierna o lado de la estirada (-1 / 1)
  salto: number; // altura del cuerpo
  atras?: boolean; // se mueve de espaldas a donde mira (trota hacia atrás)
}

export const poseNueva = (): Pose => ({ estado: POSE.normal, t: 0, fase: 0, vel: 0, lado: 1, salto: 0 });

const N = 18; // articulaciones animadas
const GEO_ESFERA = new THREE.SphereGeometry(1, 14, 12);
const GEO_ESFERA_CUAD = new THREE.SphereGeometry(1, 6, 6);
const GEO_CIL = new THREE.CylinderGeometry(1, 1, 1, 8);
const GEO_ANILLO = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
const GEO_ESFERA_FINA = new THREE.SphereGeometry(1, 18, 14);

// Materiales con sombreado suave (sin facetas), compartidos por color.
const matsSuaves = new Map<string, THREE.MeshLambertMaterial>();
function suave(color: number, brillo = false): THREE.MeshLambertMaterial {
  const k = color + (brillo ? 'b' : '');
  let m = matsSuaves.get(k);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    if (brillo) m.emissive.setHex(0x000000);
    matsSuaves.set(k, m);
  }
  return m;
}
const geos = new Map<string, THREE.BufferGeometry>();
function geo(k: string, f: () => THREE.BufferGeometry) {
  let g = geos.get(k);
  if (!g) { g = f(); geos.set(k, g); }
  return g;
}
function capsula(r: number, largo: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const me = new THREE.Mesh(geo(`cap${r}:${largo}`, () => new THREE.CapsuleGeometry(r, largo, 4, 12)), m);
  me.position.set(x, y, z);
  return me;
}
function tronco(rArriba: number, rAbajo: number, alto: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const me = new THREE.Mesh(geo(`tr${rArriba}:${rAbajo}:${alto}`, () => new THREE.CylinderGeometry(rArriba, rAbajo, alto, 14)), m);
  me.position.set(x, y, z);
  return me;
}
// Luminosidad aproximada de un color (0 oscuro, 1 claro).
const luz = (c: number) => (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255;

// Camiseta que envuelve el torso: adelante escudo y número; atrás apellido y número; paneles a los costados.
function texCamisetaEnvolvente(u: Uniforme, numero: number | null, apellido: string): THREE.CanvasTexture {
  const W = 512, H = 256;
  return texturaCanvas(W, H, (c) => {
    c.fillStyle = hex(u.camiseta);
    c.fillRect(0, 0, W, H);
    // pliegues suaves de la tela
    for (let i = 0; i < 14; i++) {
      c.fillStyle = i % 2 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.03)';
      c.fillRect(0, 20 + i * 17, W, 9);
    }
    // paneles laterales (costados = u 0.25 y 0.75)
    c.fillStyle = hex(u.detalle);
    for (const x of [W * 0.25, W * 0.75]) c.fillRect(x - 12, 0, 24, H);
    c.fillStyle = hex(aclarar(u.camiseta, -25));
    c.fillRect(0, H - 14, W, 14); // basta
    c.fillStyle = hex(u.detalle);
    c.fillRect(0, 0, W, 7); // borde del cuello
    if (numero === null) return;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const fx = W / 2; // centro del pecho
    // escudo al lado del corazón
    c.fillStyle = hex(u.detalle);
    c.beginPath();
    c.moveTo(fx + 44, 46); c.lineTo(fx + 66, 46); c.lineTo(fx + 66, 64); c.lineTo(fx + 55, 74); c.lineTo(fx + 44, 64); c.closePath();
    c.fill();
    c.fillStyle = hex(u.numero);
    c.font = '30px Bungee, sans-serif';
    c.fillText(String(numero), fx - 52, 60);
    // espalda: el centro cae en el borde de la textura, se dibuja en los dos extremos
    for (const bx of [0, W]) {
      c.font = '600 22px "Chakra Petch", sans-serif';
      c.fillText(apellido.toUpperCase().slice(0, 12), bx, 44);
      c.font = '92px Bungee, sans-serif';
      c.fillText(String(numero), bx, 140);
    }
  });
}

function texShortLados(u: Uniforme): THREE.CanvasTexture {
  return texturaCanvas(128, 64, (c) => {
    c.fillStyle = hex(u.short);
    c.fillRect(0, 0, 128, 64);
    c.fillStyle = hex(u.detalle);
    for (const x of [32, 96]) c.fillRect(x - 4, 0, 8, 64);
    c.fillRect(0, 0, 128, 5); // pretina
  });
}

let texSombra: THREE.CanvasTexture | null = null;
function sombraTex() {
  if (!texSombra) {
    texSombra = texturaCanvas(64, 64, (c) => {
      c.fillStyle = 'rgba(0,0,0,0.42)';
      c.beginPath();
      c.arc(32, 32, 28, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.beginPath();
      c.arc(32, 32, 31, 0, Math.PI * 2);
      c.fill();
    });
  }
  return texSombra;
}
const MAT_SOMBRA = () => new THREE.MeshBasicMaterial({ map: sombraTex(), transparent: true, depthWrite: false });
const GEO_PLANO = new THREE.PlaneGeometry(1, 1);

// Casquete de esfera abierto por delante (para que el cabello no tape la cara).
function casco(r: number, abiertoFrente: number, theta: number, m: THREE.Material): THREE.Mesh {
  const g = new THREE.SphereGeometry(r, 24, 12, Math.PI / 2 + abiertoFrente, Math.PI * 2 - abiertoFrente * 2, 0, theta);
  return new THREE.Mesh(g, m);
}

function texCamiseta(u: Uniforme, numero: number | null, apellido: string, espalda: boolean): THREE.CanvasTexture {
  return texturaCanvas(128, 128, (c) => {
    c.fillStyle = hex(u.camiseta);
    c.fillRect(0, 0, 128, 128);
    c.fillStyle = hex(u.detalle);
    c.fillRect(0, 0, 128, 8); // cuello
    if (numero === null) return;
    c.fillStyle = hex(u.numero);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (espalda) {
      c.font = '600 15px "Chakra Petch", sans-serif';
      c.fillText(apellido.toUpperCase().slice(0, 11), 64, 26);
      c.font = '64px Bungee, sans-serif';
      c.fillText(String(numero), 64, 78);
    } else {
      c.font = '30px Bungee, sans-serif';
      c.fillText(String(numero), 84, 50);
      c.fillStyle = hex(u.detalle);
      c.fillRect(30, 34, 18, 20); // escudo simple
    }
  });
}

// ---- Peinados y adornos armados en Three, en unidades de la cabeza modelada
// (x ancho ±1, y arriba: coronilla 1 y mentón -0.8, z adelante: nariz ~1.1, nuca -1)
const BASE_PELO: Partial<Record<Apariencia['cabello'], string>> = {
  cola_cerquillo: 'corto', twists: 'rapado', rastas: 'corto', trenzas_pegadas: 'rapado', high_top: 'rapado', crespo: 'rapado', 'moñitos': 'corto', 'moño_mechones': 'peinado', codino: 'corto',
};
const V3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
// punto sobre el cuero cabelludo en la dirección d (algo más afuera con extra > 1)
const cuero = (d: THREE.Vector3, extra = 1) => {
  const n = d.clone().normalize();
  return V3(n.x * 1.0 * extra, 0.08 + n.y * 0.98 * extra, -0.03 + n.z * 1.02 * extra);
};
// barra de a hasta b que se angosta (mechón, rasta, twist)
function palo(a: THREE.Vector3, b: THREE.Vector3, r0: number, r1: number, m: THREE.Material) {
  const me = new THREE.Mesh(geo(`palo${r0}:${r1}`, () => new THREE.CylinderGeometry(r1, r0, 1, 7)), m);
  const d = b.clone().sub(a);
  me.scale.set(1, d.length(), 1);
  me.position.copy(a).addScaledVector(d, 0.5);
  me.quaternion.setFromUnitVectors(EJE_Y, d.normalize());
  return me;
}
function bola(p: THREE.Vector3, s: number | THREE.Vector3, m: THREE.Material) {
  const b = new THREE.Mesh(GEO_ESFERA, m);
  b.position.copy(p);
  if (typeof s === 'number') b.scale.setScalar(s);
  else b.scale.copy(s);
  return b;
}
const azarFijo = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
// direcciones repartidas parejo en la parte de arriba de la cabeza (espiral de Fibonacci)
function puntosCabeza(n: number, yMin: number) {
  const out: THREE.Vector3[] = [];
  for (let i = 0; out.length < n && i < n * 4; i++) {
    const y = 1 - (i / (n * 4)) * 2;
    if (y < yMin) break;
    const r = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    out.push(V3(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  return out;
}

function peloExtra(estilo: Apariencia['cabello'], m: THREE.Material): THREE.Object3D[] {
  const o: THREE.Object3D[] = [];
  switch (estilo) {
    case 'cola_cerquillo': {
      // cola atrás y cerquillo de mechones sobre la frente
      const nudo = cuero(V3(0, 0.25, -1), 1.04);
      o.push(bola(nudo, 0.13, m));
      o.push(palo(nudo, V3(0, -0.85, -1.38), 0.17, 0.06, m));
      for (let i = -4; i <= 4; i++) {
        const x = i * 0.17;
        o.push(palo(cuero(V3(x, 0.8, 0.6)), V3(x * 1.05, 0.42 - Math.abs(i) * 0.03, 0.98 - Math.abs(i) * 0.04), 0.1, 0.035, m));
      }
      break;
    }
    case 'twists':
      for (const d of puntosCabeza(60, 0.05)) {
        if (d.z > 0.75 && d.y < 0.55) continue; // la frente queda libre
        const a = cuero(d);
        o.push(palo(a, a.clone().addScaledVector(d, 0.3), 0.07, 0.035, m));
      }
      break;
    case 'rastas':
      for (let i = 0; i < 18; i++) {
        const t = -2.6 + (i / 17) * 5.2; // de un costado al otro por atrás
        const d = V3(Math.sin(t), 0.35, -Math.cos(t));
        const a = cuero(d, 0.98);
        o.push(palo(a, a.clone().add(V3(d.x * 0.25, -1.25 - azarFijo(i) * 0.3, d.z * 0.25 - 0.1)), 0.06, 0.045, m));
      }
      break;
    case 'trenzas_pegadas':
      for (let k = -3; k <= 3; k++) {
        for (let j = 0; j < 13; j++) {
          const f = Math.PI * (0.3 + (j / 12) * 0.85);
          const d = V3(k * 0.22, Math.sin(f), Math.cos(f));
          o.push(bola(cuero(d, 1.01), V3(0.075, 0.06, 0.09), m));
        }
      }
      break;
    case 'high_top': {
      const b = new THREE.Mesh(geo('hightop', () => new THREE.BoxGeometry(1.8, 0.75, 1.85)), m);
      b.position.set(0, 0.9, -0.06);
      o.push(b);
      break;
    }
    case 'crespo':
      for (const [i, d] of puntosCabeza(90, -0.15).entries()) {
        if (d.z > 0.7 && d.y < 0.5) continue;
        o.push(bola(cuero(d, 1.1 + azarFijo(i) * 0.08), 0.17 + azarFijo(i + 50) * 0.07, m));
      }
      break;
    case 'codino': {
      // rulos cortos arriba y una colita trenzada larga que cae desde la nuca hasta la espalda
      for (const [i, d] of puntosCabeza(70, 0.05).entries()) {
        if (d.z > 0.62 && d.y < 0.62) continue; // frente libre
        o.push(bola(cuero(d, 1.05 + azarFijo(i) * 0.07), 0.15 + azarFijo(i + 40) * 0.06, m));
      }
      // la colita va pegada a la nuca (así cuelga bien también con la cabeza gacha)
      const puntos = [V3(0, -0.35, -1.0), V3(0, -0.75, -1.05), V3(0.03, -1.15, -1.06), V3(0.05, -1.55, -1.04), V3(0.07, -1.95, -1.0), V3(0.08, -2.3, -0.95)];
      o.push(bola(puntos[0], 0.17, m)); // el amarre
      for (let i = 0; i < puntos.length - 1; i++) {
        o.push(palo(puntos[i], puntos[i + 1], 0.13 - i * 0.012, 0.11 - i * 0.012, m));
        o.push(bola(puntos[i + 1], 0.12 - i * 0.012, m)); // nudos de la trenza
      }
      break;
    }
    case 'moño_mechones': {
      // pelo jalado atrás en un moño alto, con mechones largos sueltos que enmarcan la cara
      const nudo = V3(0, 0.58, -1.2);
      o.push(bola(nudo, V3(0.4, 0.34, 0.36), m));
      o.push(bola(V3(0, 0.38, -1.0), V3(0.22, 0.16, 0.18), m)); // base del amarre
      for (let i = 0; i < 5; i++) o.push(palo(cuero(V3((i - 2) * 0.35, 0.5, -0.8)), nudo, 0.09, 0.07, m)); // pelo que sube al moño
      // mechones de adelante: bajan por los costados de la frente hasta la mejilla (en dos tramos, con curva)
      for (const [x, largo, abre] of [[0.22, 0.95, 0.5], [0.42, 1.05, 0.6], [-0.3, 0.9, 0.5], [-0.5, 1.0, 0.62], [0.05, 0.6, 0.25]]) {
        const a = cuero(V3(x, 0.85, 0.55));
        const medio = V3(x * 1.4 + Math.sign(x) * 0.1, 0.55, 1.0);
        const fin = V3(x * 1.2 + Math.sign(x) * abre * 0.6, 0.55 - largo * 0.75, 0.9);
        o.push(palo(a, medio, 0.14, 0.1, m), palo(medio, fin, 0.1, 0.035, m));
      }
      // patillas sueltas sobre las orejas
      for (const s of [-1, 1]) o.push(palo(V3(s * 0.95, 0.45, 0.15), V3(s * 1.04, -0.35, 0.22), 0.08, 0.03, m));
      break;
    }
    case 'moñitos':
      for (const s of [-1, 1]) o.push(bola(V3(s * 0.62, 1.0, -0.15), 0.42, m));
      break;
  }
  return o;
}

const MAT_METAL = new THREE.MeshLambertMaterial({ color: 0xd9c27a, emissive: 0x2a2208 });
function adornos(ap: Apariencia): THREE.Object3D[] {
  const o: THREE.Object3D[] = [];
  const color = COLORES_ACCESORIO[ap.colorAccesorio] ?? 0xffffff;
  const plano = (w: number, h: number, mat: THREE.Material, p: THREE.Vector3, rz = 0) => {
    const b = new THREE.Mesh(geo(`ad${w}:${h}`, () => new THREE.BoxGeometry(w, h, 0.03)), mat);
    b.position.copy(p);
    b.rotation.z = rz;
    return b;
  };
  switch (ap.adorno) {
    case 'aretes':
    case 'arete':
      for (const s of ap.adorno === 'aretes' ? [-1, 1] : [1]) o.push(bola(V3(s * 1.0, -0.22, -0.05), 0.07, MAT_METAL));
      break;
    case 'piercing_ceja':
      // en la punta de la ceja (medido sobre la cara de Ch38)
      o.push(bola(V3(0.6, 0.24, 0.86), 0.045, MAT_METAL), bola(V3(0.6, 0.12, 0.88), 0.045, MAT_METAL));
      break;
    case 'piercing_nariz':
      o.push(bola(V3(0.16, -0.45, 1.0), 0.045, MAT_METAL)); // en el ala de la nariz de Ch38
      break;
    case 'tira_nasal':
      o.push(plano(0.5, 0.11, suave(color), V3(0, -0.05, 1.09)));
      break;
    case 'curita':
      o.push(plano(0.26, 0.1, suave(0xe8c39e), V3(-0.5, -0.22, 0.9), 0.5));
      break;
    case 'pintura':
      for (const s of [-1, 1]) o.push(plano(0.32, 0.07, suave(0x111111), V3(s * 0.38, -0.05, 0.99)));
      break;
  }
  return o;
}

// ---- Cuerpo con esqueleto hecho en Blender (herramientas/blender/jugador_mixamo.py → public/modelos/jugador.glb)
let plantilla: THREE.Object3D | null = null;
const clips = new Map<string, THREE.AnimationClip>();
const NOMBRES_HUESOS = ['cadera', 'torso', 'cabeza', 'hL', 'cL', 'manoL', 'hR', 'cR', 'manoR', 'mL', 'rL', 'mR', 'rR'] as const;
type NombreHueso = (typeof NOMBRES_HUESOS)[number];
// Esqueleto de Mixamo: el lado "L" del juego está en -x, que en Mixamo es el lado derecho del personaje
const HUESOS_MIXAMO: Record<NombreHueso, string> = {
  cadera: 'Hips', torso: 'Spine', cabeza: 'Head',
  hL: 'RightArm', cL: 'RightForeArm', manoL: 'RightHand', hR: 'LeftArm', cR: 'LeftForeArm', manoR: 'LeftHand',
  mL: 'RightUpLeg', rL: 'RightLeg', mR: 'LeftUpLeg', rR: 'LeftLeg',
};
const LADO_HUESO: Partial<Record<NombreHueso, number>> = { hL: -1, cL: -1, manoL: -1, hR: 1, cR: 1, manoR: 1 };

// Materiales de Ch38: su textura tal cual; la tela (blanca) se multiplica por el color del equipo.
const matsCh38 = new Map<string, THREE.MeshLambertMaterial>();
function matCh38(orig: THREE.Material, tinte?: THREE.Color): THREE.MeshLambertMaterial {
  const clave = orig.name + '|' + (tinte ? tinte.getHexString() : '');
  let m = matsCh38.get(clave);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ map: (orig as THREE.MeshStandardMaterial).map ?? null, color: tinte ?? 0xffffff });
    if (orig.name === 'ch38_pelo') {
      m.alphaTest = 0.5; // mechones: se recorta por el alfa de la textura
      m.side = THREE.DoubleSide;
    }
    matsCh38.set(clave, m);
  }
  return m;
}

// peinados y barbas (en unidades de la cabeza vieja; se cuelgan del marco_cabeza de Ch38)
let piezasCh38: Map<string, THREE.Object3D> | null = null;

export function esModeloCh38() {
  let si = false;
  plantilla?.traverse((o) => { if (o.userData.modelo === 'ch38') si = true; });
  return si;
}

// Se llama una vez al arrancar; si falla, los jugadores se arman con piezas como antes.
export async function cargarModeloJugador(): Promise<boolean> {
  try {
    const gltf = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}modelos/jugador.glb`);
    plantilla = gltf.scene;
    for (const c of gltf.animations) clips.set(c.name.split('|').pop()!, c);
    try {
      const p = await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}modelos/peinados.glb`);
      piezasCh38 = new Map();
      p.scene.traverse((o) => { if (/^(pelo|barba)_/.test(o.name) && !piezasCh38!.has(o.name)) piezasCh38!.set(o.name, o); });
    } catch (e) {
      console.warn('Sin peinados para Ch38', e);
    }
    return true;
  } catch (e) {
    console.warn('Sin modelo GLB del jugador, se usan las piezas', e);
    return false;
  }
}

// Busca el hueso por su nombre del juego o por el de Mixamo (el GLTFLoader quita los ':' del prefijo)
function buscarHueso(raiz: THREE.Object3D, n: NombreHueso): THREE.Bone | undefined {
  const directo = raiz.getObjectByName(n);
  if (directo) return directo as THREE.Bone;
  const fin = HUESOS_MIXAMO[n];
  let hallado: THREE.Bone | undefined;
  raiz.traverse((o) => {
    if (hallado || !(o as THREE.Bone).isBone || !o.name.endsWith(fin)) return;
    if (/^(mixamorig\d*:?)?$/.test(o.name.slice(0, o.name.length - fin.length))) hallado = o as THREE.Bone;
  });
  return hallado;
}

// Qué clip de Mixamo usa cada estado (los demás estados siguen con las poses hechas a mano)
interface ClipPose { nombre: string; tiempo: (dur: number) => number }
// esperas distintas: cada jugador arranca con una y la va cambiando (así la fila no se ve copiada)
const ESPERAS = ['idle', 'idle_2', 'idle_3', 'idle_4', 'listo', 'idle_3', 'idle_2', 'idle_4'];
const PASO_CAMINAR = 1.66; // metros que avanza un ciclo del clip "caminar"
const VEL_CAMINAR = 2.6; // por debajo de esta velocidad (m/s) camina; por encima corre
const PASO_ATRAS = 1.83; // metros que retrocede un ciclo del clip "trote_atras"
function clipDePose(p: Pose, desfase: number, forzado: { nombre: string; desde: number } | null): ClipPose | null {
  const ciclo = (dur: number) => ((((p.fase / (Math.PI * 2)) % 1) + 1) % 1) * dur;
  const reloj = (dur: number) => ((performance.now() / 1000 + desfase) % dur);
  // caminar: el pie no patina si el clip avanza lo mismo que el jugador (1,66 m por ciclo; fase = metros × 1,55)
  const paso = (dur: number) => ((((p.fase / 1.55) % PASO_CAMINAR) + PASO_CAMINAR) % PASO_CAMINAR) / PASO_CAMINAR * dur;
  const atras = (dur: number) => ((((p.fase / 1.55) % PASO_ATRAS) + PASO_ATRAS) % PASO_ATRAS) / PASO_ATRAS * dur;
  const mover = (): ClipPose =>
    p.atras && clips.has('trote_atras') ? { nombre: 'trote_atras', tiempo: atras }
    : p.vel < VEL_CAMINAR && clips.has('caminar') ? { nombre: 'caminar', tiempo: paso } : { nombre: 'correr', tiempo: ciclo };
  switch (p.estado) {
    case POSE.normal:
      if (p.vel > 0.35) return mover();
      if (forzado && clips.has(forzado.nombre)) return { nombre: forzado.nombre, tiempo: (dur) => ((performance.now() / 1000 - forzado.desde) % dur) };
      {
        const lista = ESPERAS.filter((n) => clips.has(n));
        if (!lista.length) return null;
        const k = Math.floor(desfase * 7) + Math.floor((performance.now() / 1000 + desfase) / 13);
        // uno de cada cinco da saltitos para entrar en calor
        // uno de cada cinco da saltitos para entrar en calor (el clip "saltito", sin la cuerda)
        if (Math.floor(desfase * 3) % 5 === 0 && clips.has('saltito')) return { nombre: 'saltito', tiempo: reloj };
        return { nombre: lista[k % lista.length], tiempo: reloj };
      }
    case POSE.listo:
      return p.vel > 1.5 ? mover() : { nombre: 'listo', tiempo: reloj };
    case POSE.patada:
      return { nombre: 'patada', tiempo: (dur) => Math.min(dur - 0.001, p.t * 1.25) };
    case POSE.cabezazo:
      return { nombre: 'cabezazo', tiempo: (dur) => Math.min(dur - 0.001, p.t * 1.8) };
    case POSE.rodillas:
      return { nombre: 'rodillas', tiempo: reloj };
  }
  return null;
}

interface Hueso {
  b: THREE.Bone;
  quietoPos: THREE.Vector3;
  wInvPadre: THREE.Quaternion; // orientación de reposo del padre (invertida)
  w: THREE.Quaternion; // orientación de reposo propia
}

// Cabeza del modelo de Blender: algo más chica y baja que la esfera (proporción de futbolista, cuello corto)
const ESC_CABEZA_GLB = 0.84;
const Y_CABEZA_GLB = 0.09;

// Las piezas de piel (brazo, mano, cuello) vienen partidas por material y cada una trae sus normales:
// en la unión la luz cambia de golpe y se ve la línea de maniquí. Aquí se promedian las normales de
// los vértices que coinciden en el mismo punto, así la luz pasa suave de una pieza a otra.
const geosUnidas = new WeakSet<THREE.BufferGeometry>();
function unirNormales(raiz: THREE.Object3D) {
  const geos: THREE.BufferGeometry[] = [];
  raiz.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && !/^Cabeza/.test(m.name) && !geosUnidas.has(m.geometry)) geos.push(m.geometry);
  });
  if (!geos.length) return;
  const suma = new Map<string, THREE.Vector3>();
  const cuenta = new Map<string, Set<THREE.BufferGeometry>>();
  const clave = (pos: THREE.BufferAttribute, i: number) => `${Math.round(pos.getX(i) * 2000)},${Math.round(pos.getY(i) * 2000)},${Math.round(pos.getZ(i) * 2000)}`;
  for (const g of geos) {
    const pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute;
    if (!nor) continue;
    for (let i = 0; i < pos.count; i++) {
      const k = clave(pos, i);
      (suma.get(k) ?? suma.set(k, new THREE.Vector3()).get(k)!).add(new THREE.Vector3(nor.getX(i), nor.getY(i), nor.getZ(i)));
      (cuenta.get(k) ?? cuenta.set(k, new Set()).get(k)!).add(g);
    }
  }
  for (const g of geos) {
    geosUnidas.add(g);
    const pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute;
    if (!nor) continue;
    for (let i = 0; i < pos.count; i++) {
      const k = clave(pos, i);
      if (cuenta.get(k)!.size < 2) continue; // solo los bordes compartidos entre piezas
      const n = suma.get(k)!.clone().normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    nor.needsUpdate = true;
  }
}

// Debajo de la mandíbula las normales miran al piso y quedan oscuras junto al cuello iluminado:
// se inclinan hacia los costados para que la unión cabeza–cuello no marque una línea.
const geosMandibula = new WeakSet<THREE.BufferGeometry>();
function suavizarMandibula(cab: THREE.Object3D) {
  cab.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || geosMandibula.has(m.geometry)) return;
    geosMandibula.add(m.geometry);
    const g = m.geometry, pos = g.attributes.position as THREE.BufferAttribute, nor = g.attributes.normal as THREE.BufferAttribute;
    if (!nor) return;
    g.computeBoundingBox();
    const y0 = g.boundingBox!.min.y, alto = g.boundingBox!.max.y - y0;
    const n = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      const h = (pos.getY(i) - y0) / alto;
      n.set(nor.getX(i), nor.getY(i), nor.getZ(i));
      if (h > 0.35 || n.y > -0.2) continue;
      const q = 1 - h / 0.35; // más fuerte abajo del todo
      n.y *= 1 - 0.9 * q;
      n.normalize();
      nor.setXYZ(i, n.x, n.y, n.z);
    }
    nor.needsUpdate = true;
  });
}

// El maniquí de Mixamo trae una ranura marcada en las muñecas. Se alisa solo esa zona (Laplace, en reposo),
// sin tocar el resto del molde: los vértices a pocos cm de la articulación se acercan al promedio de sus vecinos.
function alisarMunecas(raiz: THREE.Object3D) {
  const piezas: THREE.SkinnedMesh[] = [];
  raiz.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh && m.name !== 'Cabeza') piezas.push(m); });
  if (!piezas.length || geosUnidas.has(piezas[0].geometry)) return;
  const sk = piezas[0].skeleton;
  const posHueso = (re: RegExp) => sk.bones.map((b, i) => [b.name, i] as const).filter(([n]) => re.test(n))
    .map(([, i]) => new THREE.Vector3().setFromMatrixPosition(sk.boneInverses[i].clone().invert()));
  const manos = posHueso(/Hand$/), codos = posHueso(/ForeArm$/);
  if (manos.length !== 2 || codos.length !== 2) return;
  // la ranura está en el tramo de la muñeca: del hueso de la mano hasta 8 cm hacia el codo
  const tramos = manos.map((m) => { const c = codos.reduce((a, b) => (a.distanceTo(m) < b.distanceTo(m) ? a : b)); return new THREE.Line3(m.clone(), m.clone().lerp(c, 0.08 / c.distanceTo(m))); });
  const pt = new THREE.Vector3();
  // y el cuello: del hueso del cuello al de la cabeza (ahí el maniquí trae su anillo)
  const cuello = posHueso(/Neck$/), cabezaH = posHueso(/Head$/);
  if (cuello.length && cabezaH.length) tramos.push(new THREE.Line3(cuello[0], cabezaH[0]));
  const R = 0.075;
  const clave = (x: number, y: number, z: number) => `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)}`;
  const vecinos = new Map<string, Set<string>>();
  const coord = new Map<string, THREE.Vector3>();
  const v = new THREE.Vector3();
  for (const m of piezas) {
    const g = m.geometry, pos = g.attributes.position as THREE.BufferAttribute, idx = g.index;
    if (!idx) continue;
    const k = (i: number) => {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      const c = clave(v.x, v.y, v.z);
      if (!coord.has(c)) coord.set(c, v.clone());
      return c;
    };
    for (let t = 0; t < idx.count; t += 3) {
      const a = k(idx.getX(t)), b = k(idx.getX(t + 1)), c = k(idx.getX(t + 2));
      for (const [p1, p2] of [[a, b], [b, c], [c, a]]) {
        (vecinos.get(p1) ?? vecinos.set(p1, new Set()).get(p1)!).add(p2);
        (vecinos.get(p2) ?? vecinos.set(p2, new Set()).get(p2)!).add(p1);
      }
    }
  }
  const zona = [...coord.keys()].filter((c) => tramos.some((t) => t.closestPointToPoint(coord.get(c)!, true, pt).distanceTo(coord.get(c)!) < R));
  const nuevo = new Map<string, THREE.Vector3>();
  for (let it = 0; it < 6; it++) {
    for (const c of zona) {
      const ns = vecinos.get(c);
      if (!ns?.size) continue;
      const prom = new THREE.Vector3();
      ns.forEach((n) => prom.add(nuevo.get(n) ?? coord.get(n)!));
      prom.divideScalar(ns.size);
      const p0 = nuevo.get(c) ?? coord.get(c)!;
      const d = Math.min(...tramos.map((t) => t.closestPointToPoint(coord.get(c)!, true, pt).distanceTo(coord.get(c)!)));
      const peso = 0.6 * Math.max(0, 1 - d / R); // suave hacia el borde de la zona
      nuevo.set(c, p0.clone().lerp(prom, peso));
    }
  }
  const inv = new THREE.Matrix4();
  for (const m of piezas) {
    const pos = m.geometry.attributes.position as THREE.BufferAttribute;
    inv.copy(m.bindMatrix).invert();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(m.bindMatrix);
      const n = nuevo.get(clave(v.x, v.y, v.z));
      if (n) { v.copy(n).applyMatrix4(inv); pos.setXYZ(i, v.x, v.y, v.z); }
    }
    pos.needsUpdate = true;
    m.geometry.computeVertexNormals();
  }
}

const qTmp = new THREE.Quaternion();
const qTmp2 = new THREE.Quaternion();
const qTmp3 = new THREE.Quaternion();
const EJE_Y = new THREE.Vector3(0, 1, 0);
const eTmp = new THREE.Euler();
const vTmp = new THREE.Vector3();
const EJE_Z = new THREE.Vector3(0, 0, 1);
// Rota el hueso como si fuera un grupo sin rotación de reposo (así sirven las mismas poses): q = Wpadre⁻¹ · R · W
function girar(h: Hueso, x: number, y: number, z: number) {
  qTmp.setFromEuler(eTmp.set(x, y, z));
  h.b.quaternion.copy(h.wInvPadre).multiply(qTmp).multiply(h.w);
}

export interface OpcionesModelo {
  ap: Apariencia;
  uni: Uniforme;
  numero: number | null;
  apellido: string;
  arquero?: boolean;
  arbitro?: boolean;
}

// Formas de estar parado (se intercalan para que no todos parezcan maniquíes).
const PARADO = { relajado: 0, cintura: 1, cruzados: 2, rodillas: 3, rebote: 4, unaMano: 5, estira: 6, atras: 7, juntas: 8 } as const;
// [estilo, peso, segundos quieto que hacen falta]: los de descanso solo cuando ya lleva rato parado
const ESTILOS_PARADO: [number, number, number][] = [
  [PARADO.relajado, 26, 0], [PARADO.rebote, 22, 0],
  [PARADO.cruzados, 14, 3], [PARADO.rodillas, 12, 3], [PARADO.estira, 10, 4], [PARADO.atras, 12, 1.5],
];
// En la fila de presentación: posturas formales, cada uno la suya. (Sin manos en la cintura: no pegaban.)
const ESTILOS_FORMAL: number[] = [PARADO.atras, PARADO.juntas, PARADO.cruzados, PARADO.rebote, PARADO.relajado, PARADO.atras, PARADO.juntas, PARADO.cruzados, PARADO.relajado];

export class Modelo3D {
  // estado de la pose de parado de este jugador
  private estiloParado: number = PARADO.relajado;
  private tEstilo = Math.random() * 6;
  private tQuieto = 0;
  private faseParado = Math.random() * 10;
  private ladoParado = Math.random() < 0.5 ? 1 : -1;
  private formal = false;
  raiz = new THREE.Group(); // en el piso (x, 0, z)
  cuerpo = new THREE.Group(); // sube con el salto
  private cadera = new THREE.Group();
  private torso = new THREE.Group();
  cabeza = new THREE.Group();
  private hL = new THREE.Group();
  private hR = new THREE.Group();
  private cL = new THREE.Group();
  private cR = new THREE.Group();
  private mL = new THREE.Group();
  private mR = new THREE.Group();
  private rL = new THREE.Group();
  private rR = new THREE.Group();
  manoR = new THREE.Group();
  manoL = new THREE.Group();
  sombra: THREE.Mesh;
  private actual = new Float32Array(N);
  private meta = new Float32Array(N);
  private texCara: THREE.CanvasTexture | null = null;
  private cabezaMalla!: THREE.Object3D;
  private pelo = new THREE.Group();
  private escCabeza = [0.106, 0.128, 0.117];
  private huesos: Record<NombreHueso, Hueso> | null = null;
  private piezasPelo: Map<string, THREE.Object3D> | null = null;
  private peloGLB = new THREE.Group();
  private ch38 = false;
  private hombros: { h: Hueso; lado: number }[] = [];
  // animaciones de Mixamo (si el GLB las trae)
  private mixer: THREE.AnimationMixer | null = null;
  private acciones = new Map<string, THREE.AnimationAction>();
  private accionActual: THREE.AnimationAction | null = null;
  private modo = ''; // clip activo o 'manual'
  private mezclaT = 0;
  private huesosTodos: { b: THREE.Bone; q0: THREE.Quaternion; p0: THREE.Vector3; qv: THREE.Quaternion; pv: THREE.Vector3 }[] = [];
  private desfase = Math.random() * 20;
  private escalaCadera = 1; // metros del juego -> unidades locales de la cadera
  private cabEsc = [ESC_CABEZA_GLB, ESC_CABEZA_GLB, ESC_CABEZA_GLB];
  private cabPos = [0, Y_CABEZA_GLB, 0];
  op: OpcionesModelo;

  constructor(op: OpcionesModelo) {
    this.op = op;
    this.raiz.add(this.cuerpo);
    this.sombra = new THREE.Mesh(GEO_PLANO, MAT_SOMBRA());
    this.sombra.rotation.x = -Math.PI / 2;
    this.sombra.position.y = 0.02;
    this.sombra.scale.set(1.1, 1.1, 1);
    this.raiz.add(this.sombra);
    this.construir();
  }

  private construir() {
    const { ap, uni } = this.op;
    const arq = !!this.op.arquero;
    const piel = suave(PIELES[ap.piel] ?? PIELES[3]);
    piel.side = THREE.DoubleSide; // el cuello es un tubo abierto: por dentro también se pinta de piel, no se ve el fondo
    const camiseta = suave(uni.camiseta);
    const detalle = suave(uni.detalle);
    const short = suave(uni.short);
    const medias = suave(uni.medias);
    const colBotin = COLORES_BOTINES[ap.botines] ?? 0x111111;
    const botin = suave(colBotin, true);
    const acento = suave(luz(colBotin) > 0.55 ? 0x15171c : 0xf4f4ee, true);
    const suela = suave(luz(colBotin) > 0.55 ? 0x2a2a2a : 0xe9e9e9, true);
    const w = ap.contextura;
    this.cuerpo.scale.setScalar(ap.altura);
    if (plantilla) {
      const guante = suave(aclarar(uni.camiseta, 70));
      const texCam = texCamisetaEnvolvente(uni, this.op.numero, this.op.apellido);
      texCam.flipY = false; // UV de glTF
      texCam.wrapS = THREE.RepeatWrapping; // la espalda cae en la costura
      const mats: Record<string, THREE.Material> = {
        camiseta: new THREE.MeshLambertMaterial({ map: texCam }), manga: camiseta, short, medias, piel,
        brazo: arq ? camiseta : piel, mano: arq ? guante : piel, detalle, botin, suela, acento,
      };
      this.construirGLB(plantilla, mats, w);
      return;
    }

    // ---- cadera y short
    this.cadera.position.y = 0.95;
    this.cuerpo.add(this.cadera);
    const texShort = texShortLados(uni);
    const shortCuerpo = new THREE.Mesh(geo('short', () => new THREE.CylinderGeometry(1, 1.06, 1, 16, 1, false, Math.PI)), [new THREE.MeshLambertMaterial({ map: texShort }), short, short]);
    shortCuerpo.scale.set(0.205 * w, 0.22, 0.13);
    shortCuerpo.position.y = -0.05;
    this.cadera.add(shortCuerpo);

    // ---- torso con camiseta envolvente
    this.torso.position.y = 0.05;
    this.cadera.add(this.torso);
    const tex = texCamisetaEnvolvente(uni, this.op.numero, this.op.apellido);
    const torsoM = new THREE.Mesh(geo('torso', () => new THREE.CylinderGeometry(1, 0.84, 1, 18, 1, false, Math.PI)), [new THREE.MeshLambertMaterial({ map: tex }), camiseta, camiseta]);
    torsoM.scale.set(0.215 * w, 0.54, 0.128);
    torsoM.position.y = 0.29;
    this.torso.add(torsoM);
    // pecho y hombros redondeados
    const pecho = new THREE.Mesh(GEO_ESFERA_FINA, camiseta);
    pecho.scale.set(0.2 * w, 0.1, 0.115);
    pecho.position.set(0, 0.5, 0.004);
    this.torso.add(pecho);
    for (const s of [-1, 1]) {
      const hom = new THREE.Mesh(GEO_ESFERA_FINA, camiseta);
      hom.scale.set(0.07, 0.06, 0.072);
      hom.position.set(s * 0.215 * w, 0.505, 0);
      this.torso.add(hom);
    }
    // cuello de la camiseta y cuello
    const cuelloCam = new THREE.Mesh(geo('cuelloCam', () => new THREE.TorusGeometry(0.062, 0.014, 6, 18)), detalle);
    cuelloCam.rotation.x = Math.PI / 2;
    cuelloCam.position.y = 0.585;
    this.torso.add(cuelloCam);
    this.torso.add(tronco(0.052, 0.058, 0.12, piel, 0, 0.63, 0));

    // ---- cabeza (un poco más chica: proporción de adulto)
    this.cabeza.position.y = 0.66;
    this.torso.add(this.cabeza);
    this.texCara = texturaCara(ap);
    const g = ap.rostro === 'cuadrado' ? GEO_ESFERA_CUAD : GEO_ESFERA_FINA;
    this.cabezaMalla = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: this.texCara }));
    const e0 = { ovalado: [0.118, 0.142, 0.13], redondo: [0.128, 0.134, 0.132], cuadrado: [0.132, 0.145, 0.135], alargado: [0.11, 0.152, 0.126] }[ap.rostro];
    const esc = e0.map((v) => v * 0.9);
    this.escCabeza = esc;
    this.cabezaMalla.scale.set(esc[0], esc[1], esc[2]);
    this.cabezaMalla.position.y = 0.11;
    this.cabeza.add(this.cabezaMalla);
    for (const s of [-1, 1]) {
      const oreja = new THREE.Mesh(GEO_ESFERA_FINA, piel);
      oreja.scale.set(0.014, 0.028, 0.018);
      oreja.position.set(s * esc[0] * 0.98, 0.105, -0.005);
      this.cabeza.add(oreja);
    }
    this.cabeza.add(this.pelo);
    this.armarPelo();

    // ---- brazos (el arquero usa manga larga y guantes)
    for (const [hombro, codo, mano, s] of [[this.hL, this.cL, this.manoL, -1], [this.hR, this.cR, this.manoR, 1]] as const) {
      hombro.position.set(s * 0.25 * w, 0.5, 0);
      this.torso.add(hombro);
      hombro.add(tronco(0.066, 0.058, 0.17, camiseta, 0, -0.07, 0)); // manga
      if (!arq) hombro.add(tronco(0.06, 0.06, 0.024, detalle, 0, -0.155, 0)); // puño de la manga
      hombro.add(capsula(0.044, 0.1, arq ? camiseta : piel, 0, -0.2, 0));
      codo.position.y = -0.27;
      hombro.add(codo);
      codo.add(capsula(0.039, 0.16, arq ? camiseta : piel, 0, -0.12, 0));
      mano.position.y = -0.27;
      codo.add(mano);
      const m = new THREE.Mesh(GEO_ESFERA_FINA, arq ? suave(aclarar(uni.camiseta, 70)) : piel);
      if (arq) m.scale.set(0.06, 0.075, 0.042);
      else m.scale.set(0.038, 0.052, 0.028);
      m.position.y = -0.03;
      mano.add(m);
    }

    // ---- piernas: short, muslo, media con banda y chimpún con suela
    for (const [muslo, rodilla, s] of [[this.mL, this.rL, -1], [this.mR, this.rR, 1]] as const) {
      muslo.position.set(s * 0.105 * w, -0.08, 0);
      this.cadera.add(muslo);
      muslo.add(tronco(0.086, 0.092, 0.2, short, 0, -0.07, 0));
      muslo.add(tronco(0.093, 0.093, 0.02, detalle, 0, -0.17, 0)); // ribete del short
      muslo.add(capsula(0.066, 0.18, piel, 0, -0.28, 0));
      rodilla.position.y = -0.43;
      muslo.add(rodilla);
      rodilla.add(capsula(0.053, 0.27, medias, 0, -0.19, 0));
      const pantorrilla = new THREE.Mesh(GEO_ESFERA_FINA, medias);
      pantorrilla.scale.set(0.058, 0.1, 0.06);
      pantorrilla.position.set(0, -0.13, -0.012);
      rodilla.add(pantorrilla);
      rodilla.add(tronco(0.057, 0.057, 0.022, detalle, 0, -0.02, 0)); // banda de la media
      // chimpún
      const zap = new THREE.Mesh(GEO_ESFERA_FINA, botin);
      zap.scale.set(0.054, 0.042, 0.128);
      zap.position.set(0, -0.418, 0.045);
      rodilla.add(zap);
      const talon = new THREE.Mesh(GEO_ESFERA_FINA, botin);
      talon.scale.set(0.052, 0.05, 0.06);
      talon.position.set(0, -0.41, -0.035);
      rodilla.add(talon);
      rodilla.add(caja(0.096, 0.016, 0.25, suela, 0, -0.452, 0.045));
      const franja = caja(0.112, 0.014, 0.075, acento, 0, -0.412, 0.02);
      franja.rotation.x = -0.35;
      rodilla.add(franja);
    }

    // todo proyecta sombra real
    this.cuerpo.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  }

  private construirGLB(base: THREE.Object3D, mats: Record<string, THREE.Material>, w: number) {
    const malla = clonarConHuesos(base);
    // la cabeza modelada viene suelta en el GLB: se saca para colgarla del hueso
    const cabezaGLB = malla.getObjectByName('Cabeza');
    cabezaGLB?.removeFromParent();
    // peinados y barbas: se guardan aparte y se usa solo el que corresponde
    const piezas = new Map<string, THREE.Object3D>();
    for (const o of [...malla.children]) {
      if (/^(pelo|barba)_/.test(o.name)) {
        piezas.set(o.name, o);
        o.removeFromParent();
      }
    }
    // futbolista Ch38 de Mixamo: trae su cara, su pelo y su uniforme (no lleva la cabeza del juego)
    let ch38 = false;
    malla.traverse((o) => { if (o.userData.modelo === 'ch38') ch38 = true; });
    this.ch38 = ch38;
    // más o menos ancho según la contextura (la cabeza se compensa para no deformarla); Ch38 va igual para todos
    const ancho = ch38 ? 1 : 1 + (w - 1) * 0.8;
    // Ch38: su textura con la pintura de cada jugador (piel, pelo, uniforme y chimpunes) hecha en el shader
    const ap0 = this.op.ap;
    const personal = ch38 && !!ap0.personalizada;
    const uni = this.op.uni;
    const colorPelo = personal && ap0.colorCabello >= 0 ? COLORES_CABELLO[ap0.colorCabello] ?? null : null;
    const cabello = personal ? ap0.cabello : 'original';
    const otro = (c: number) => (uni.detalle !== c ? uni.detalle : uni.camiseta !== c ? uni.camiseta : uni.numero);
    const nB = COLORES_BOTINES.length;
    const pintura: Record<PiezaCh38, PinturaCh38> = {
      ch38_piel: personal
        ? { piel: ap0.piel >= 0 ? PIELES[ap0.piel] ?? null : null, pielBase: CH38_PIEL, ojos: ap0.ojos >= 0 ? COLORES_OJOS[ap0.ojos] ?? null : null,
          cabello, barba: ap0.barba, colorBarba: colorPelo ?? CH38_CABELLO }
        : {},
      ch38_pelo: { cabello, colorPelo },
      ch38_camiseta: { c1: uni.camiseta, c2: otro(uni.camiseta), c3: uni.numero, diseno: uni.diseno, numero: this.op.numero },
      ch38_short: { c1: uni.short, c2: otro(uni.short), diseno: uni.disenoShort },
      ch38_medias: { c1: uni.medias, c2: otro(uni.medias), diseno: uni.disenoMedias },
      ch38_botin: { estiloBotin: ap0.estiloBotin ?? 0, c1: COLORES_BOTINES[ap0.botines] ?? 0x111111, c2: COLORES_BOTINES[(ap0.botines + 3) % nB] },
    };
    this.cuerpo.add(malla);
    malla.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      const orig = Array.isArray(m.material) ? m.material[0] : m.material;
      if (ch38 && esPiezaCh38(orig.name)) {
        m.material = materialCh38(orig, orig.name, pintura[orig.name]);
        // su pelo se ve con sus cortes; con otro peinado se ve el cuero cabelludo pintado y encima la pieza
        if (orig.name === 'ch38_pelo') m.visible = CORTES_CH38.includes(cabello);
      } else {
        m.material = ch38 ? matCh38(orig) : mats[orig.name] ?? mats.piel;
      }
      m.castShadow = true;
      m.frustumCulled = false; // la caja de reposo no cubre al jugador tirado en el piso
    });
    // el arreglo de muñecas y cuello era para el maniquí; Ch38 ya viene limpio
    if (!ch38) alisarMunecas(malla);
    unirNormales(malla);
    malla.updateMatrixWorld(true);
    const huesos = {} as Record<NombreHueso, Hueso>;
    const invRaiz = malla.matrixWorld.clone().invert();
    const mTmp = new THREE.Matrix4();
    const orient = (o: THREE.Object3D) => {
      const q = new THREE.Quaternion();
      mTmp.multiplyMatrices(invRaiz, o.matrixWorld).decompose(new THREE.Vector3(), q, new THREE.Vector3());
      return q;
    };
    // El modelo viene con los brazos en A (o en T, Mixamo): para las poses se usa la orientación "virtual" del brazo colgando
    let aPose = 0;
    // se deja el brazo algo separado del cuerpo (como las figuras de futbolistas) y así el hombro casi no se deforma
    malla.traverse((o) => {
      const u = o.userData;
      if (typeof u.apose_grados === 'number') aPose = THREE.MathUtils.degToRad(Math.max(0, u.apose_grados - 9));
      if (Array.isArray(u.cabeza_esc)) this.cabEsc = u.cabeza_esc;
      if (Array.isArray(u.cabeza_pos)) this.cabPos = u.cabeza_pos;
    });
    const rol = new Map<THREE.Object3D, NombreHueso>();
    const encontrados = {} as Record<NombreHueso, THREE.Bone>;
    for (const n of NOMBRES_HUESOS) {
      const b = buscarHueso(malla, n);
      if (!b) throw new Error(`falta el hueso ${n} en jugador.glb`);
      encontrados[n] = b;
      rol.set(b, n);
    }
    const zAxis = new THREE.Vector3(0, 0, 1);
    const virtual = (o: THREE.Object3D) => {
      const q = orient(o);
      const r = rol.get(o);
      const lado = r ? LADO_HUESO[r] ?? 0 : 0;
      return lado ? new THREE.Quaternion().setFromAxisAngle(zAxis, -lado * aPose).multiply(q) : q;
    };
    for (const n of NOMBRES_HUESOS) {
      const b = encontrados[n];
      huesos[n] = { b, quietoPos: b.position.clone(), w: virtual(b), wInvPadre: virtual(b.parent!).invert() };
    }
    this.huesos = huesos;
    // clavículas (Mixamo: el lado "L" del juego es RightShoulder): suben con el brazo en las poses a mano
    this.hombros = [];
    for (const [nombre, lado] of [['RightShoulder', -1], ['LeftShoulder', 1]] as const) {
      let b: THREE.Bone | undefined;
      malla.traverse((o) => { if (!b && (o as THREE.Bone).isBone && o.name.endsWith(nombre)) b = o as THREE.Bone; });
      if (b) this.hombros.push({ h: { b, quietoPos: b.position.clone(), w: orient(b), wInvPadre: orient(b.parent!).invert() }, lado });
    }
    // la cadera se mueve en las unidades de su padre (Mixamo puede venir en centímetros)
    const escPadre = new THREE.Vector3();
    mTmp.multiplyMatrices(invRaiz, huesos.cadera.b.parent!.matrixWorld).decompose(new THREE.Vector3(), new THREE.Quaternion(), escPadre);
    this.escalaCadera = 1 / (escPadre.y || 1);
    // con clips de Mixamo: un mezclador por jugador y la pose de reposo de todos los huesos (para volver a las poses a mano)
    if (clips.size && huesos.cadera.b.name !== 'cadera') {
      this.mixer = new THREE.AnimationMixer(malla);
      malla.traverse((o) => {
        const b = o as THREE.Bone;
        if (b.isBone) this.huesosTodos.push({ b, q0: b.quaternion.clone(), p0: b.position.clone(), qv: b.quaternion.clone(), pv: b.position.clone() });
      });
    }
    malla.scale.x = ancho;
    // la cabeza (cara pintada y pelo) y las manos cuelgan de sus huesos, enderezadas
    const colgar = (g: THREE.Object3D, h: Hueso, compensarAncho: boolean) => {
      const ancla = new THREE.Group();
      ancla.quaternion.copy(h.w).invert();
      if (compensarAncho) ancla.scale.set(1 / ancho, 1, 1);
      h.b.add(ancla);
      ancla.add(g);
    };
    colgar(this.cabeza, huesos.cabeza, true);
    colgar(this.manoL, huesos.manoL, false);
    colgar(this.manoR, huesos.manoR, false);
    this.texCara = texturaCara(this.op.ap);
    const ap = this.op.ap;
    const e0 = { ovalado: [0.118, 0.142, 0.13], redondo: [0.128, 0.134, 0.132], cuadrado: [0.132, 0.145, 0.135], alargado: [0.11, 0.152, 0.126] }[ap.rostro];
    const esc = e0.map((v, i) => v * (cabezaGLB ? this.cabEsc[i] : 0.9));
    this.escCabeza = esc;
    if (ch38) {
      this.cabezaMalla = new THREE.Group(); // la cara y el pelo ya vienen en el cuerpo de Ch38
      // peinados, barbas y adornos van en un marco sobre la cabeza (sigue al hueso, en unidades de la cabeza vieja);
      // el encaje lo calcula el script de Blender (marco_pos / marco_esc)
      let fit: { pos: number[]; esc: number[] } | null = null;
      malla.traverse((o) => {
        const u = o.userData;
        if (Array.isArray(u.marco_pos) && Array.isArray(u.marco_esc)) fit = { pos: u.marco_pos, esc: u.marco_esc };
      });
      if (personal && fit && piezasCh38) {
        const { pos, esc: e } = fit as { pos: number[]; esc: number[] };
        const marco = new THREE.Group();
        marco.position.set(pos[0], pos[1], pos[2]);
        marco.scale.set(e[0], e[1], e[2]);
        marco.add(this.peloGLB);
        this.cabeza.add(marco);
        this.piezasPelo = piezasCh38;
      }
    } else if (cabezaGLB) {
      // cabeza con forma (mandíbula, nariz, cejas, orejas); la UV es la de la esfera, así la cara cae igual
      this.texCara.flipY = false;
      const matCara = new THREE.MeshLambertMaterial({ map: this.texCara });
      cabezaGLB.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.material = (m.material as THREE.Material).name === 'cara' ? matCara : mats.piel;
      });
      cabezaGLB.quaternion.identity();
      suavizarMandibula(cabezaGLB);
      // relleno delgado escondido dentro del cuello: tapa la ranura bajo la barbilla sin abultar
      const relleno = new THREE.Mesh(geo('rellenoCuello', () => new THREE.CylinderGeometry(0.05, 0.036, 0.09, 14)), mats.piel);
      relleno.position.set(0, 0.035, 0.006);
      this.cabeza.add(relleno);
      cabezaGLB.add(this.peloGLB);
      this.piezasPelo = piezas;
      this.cabezaMalla = cabezaGLB;
    } else {
      const g = ap.rostro === 'cuadrado' ? GEO_ESFERA_CUAD : GEO_ESFERA_FINA;
      this.cabezaMalla = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: this.texCara }));
      for (const s of [-1, 1]) {
        const oreja = new THREE.Mesh(GEO_ESFERA_FINA, mats.piel);
        oreja.scale.set(0.014, 0.028, 0.018);
        oreja.position.set(s * esc[0] * 0.98, 0.105, -0.005);
        this.cabeza.add(oreja);
      }
    }
    if (!ch38) this.cabezaMalla.scale.set(esc[0], esc[1], esc[2]);
    if (cabezaGLB) this.cabezaMalla.position.set(this.cabPos[0], this.cabPos[1], this.cabPos[2]);
    else this.cabezaMalla.position.set(0, 0.11, 0);
    this.cabeza.add(this.cabezaMalla);
    this.cabeza.add(this.pelo);
    this.armarPelo();
    this.cabeza.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; });
  }

  private armarPelo() {
    const { ap } = this.op;
    this.pelo.clear();
    if (this.ch38 && !ap.personalizada) return; // los jugadores de los equipos: Ch38 tal cual
    const m = suave(COLORES_CABELLO[ap.colorCabello] ?? 0x141210);
    const r = 0.142;
    const cy = 0.13;
    // el cabello se arma a la escala de la cabeza original y se ajusta a la actual
    // con la cabeza modelada (cráneo más lleno que la esfera) el cabello va un poco más grande
    const ep = plantilla ? this.cabEsc.map((v) => 0.97 * (v / 0.9)) : [0.9, 0.9, 0.9];
    this.pelo.scale.set(ep[0], ep[1], ep[2]);
    if (plantilla) this.pelo.position.set(this.cabPos[0], this.cabPos[1] - 0.13 * ep[1], this.cabPos[2]);
    else this.pelo.position.set(0, 0.11 - 0.13 * ep[1], 0);
    const add = (o: THREE.Object3D) => this.pelo.add(o);
    if (this.piezasPelo) {
      // peinado y barba modelados en Blender (en las unidades de la cabeza; la de tres días queda pintada)
      this.peloGLB.clear();
      for (const o of [...peloExtra(ap.cabello, m), ...adornos(ap)]) {
        o.castShadow = true;
        this.peloGLB.add(o);
      }
      for (const n of [`pelo_${BASE_PELO[ap.cabello] ?? ap.cabello}`, `barba_${ap.barba}`]) {
        // en Ch38 el rapado es su cuero cabelludo pintado (sin pieza encima)
        // y la barba va pintada en su cara
        if (this.ch38 && (n === 'pelo_rapado' || n === 'pelo_calvo' || n.startsWith('barba_'))) continue;
        const pieza = this.piezasPelo.get(n);
        if (!pieza) continue;
        const c = pieza.clone();
        c.position.set(0, 0, 0);
        c.quaternion.identity();
        c.scale.set(1, 1, 1);
        c.traverse((o) => {
          if (!(o as THREE.Mesh).isMesh) return;
          (o as THREE.Mesh).material = m;
          o.castShadow = true;
        });
        this.peloGLB.add(c);
      }
    } else {
      // barba en 3D (la de tres días y el bigote quedan pintados en la cara)
      const zonaBarba: Record<string, [number, number, number]> = { completa: [0.95, 0.56, 0.9], candado: [0.42, 0.66, 0.9], chivo: [0.22, 0.74, 0.92] };
      const zb = zonaBarba[ap.barba];
      if (zb) {
        const [abre, t0, t1] = zb;
        const gb = new THREE.SphereGeometry(1.04, 20, 10, Math.PI / 2 - abre, abre * 2, Math.PI * t0, Math.PI * (t1 - t0));
        const barba = new THREE.Mesh(gb, m);
        const e = this.escCabeza.map((v) => v / 0.9);
        barba.scale.set(e[0], e[1], e[2]);
        barba.position.y = cy;
        add(barba);
      }
      const cap = (abierto = 0.0, theta = Math.PI * 0.42) => {
        const c = casco(r, abierto, theta, m);
        c.position.set(0, cy + 0.008, -0.004);
        add(c);
        return c;
      };
      const bolita = (x: number, y: number, z: number, s: number) => {
        const b = new THREE.Mesh(GEO_ESFERA, m);
        b.scale.setScalar(s);
        b.position.set(x, y, z);
        add(b);
      };
      switch (ap.cabello) {
        case 'calvo':
        case 'rapado':
          break;
        case 'corto':
          cap(0, Math.PI * 0.36);
          break;
        case 'peinado': {
          cap(0, Math.PI * 0.38);
          const t = caja(0.2, 0.05, 0.2, m, 0.03, cy + 0.13, 0.02);
          t.rotation.z = -0.2;
          add(t);
          break;
        }
        case 'flequillo':
          cap(0, Math.PI * 0.38);
          add(caja(0.2, 0.06, 0.05, m, 0.01, cy + 0.085, 0.115));
          break;
        case 'rulos':
          cap(0, Math.PI * 0.4);
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * Math.PI * 2;
            bolita(Math.cos(a) * 0.1, cy + 0.11 + (i % 2) * 0.02, Math.sin(a) * 0.09 - 0.01, 0.045);
          }
          break;
        case 'afro': {
          const c = casco(r * 1.6, 0.85, Math.PI * 0.62, m);
          c.position.set(0, cy + 0.04, -0.03);
          add(c);
          break;
        }
        case 'largo':
          cap(0, Math.PI * 0.42);
          add(caja(0.27, 0.3, 0.08, m, 0, cy - 0.1, -0.11));
          break;
        case 'cola': {
          cap(0, Math.PI * 0.45);
          bolita(0, cy + 0.04, -0.15, 0.035);
          const cola = new THREE.Mesh(GEO_CIL, m);
          cola.scale.set(0.035, 0.22, 0.035);
          cola.position.set(0, cy - 0.06, -0.19);
          cola.rotation.x = 0.35;
          add(cola);
          break;
        }
        case 'mono':
          cap(0, Math.PI * 0.42);
          bolita(0, cy + 0.15, -0.04, 0.06);
          break;
        case 'hippie':
          cap(0, Math.PI * 0.42);
          add(caja(0.29, 0.36, 0.09, m, 0, cy - 0.12, -0.1));
          add(caja(0.06, 0.26, 0.08, m, -0.13, cy - 0.1, 0.0));
          add(caja(0.06, 0.26, 0.08, m, 0.13, cy - 0.1, 0.0));
          break;
        case 'mohicano':
          add(caja(0.05, 0.08, 0.27, m, 0, cy + 0.14, -0.01));
          break;
        case 'trenzas':
          cap(0, Math.PI * 0.42);
          for (let i = 0; i < 5; i++) {
            const t = new THREE.Mesh(GEO_CIL, m);
            t.scale.set(0.018, 0.24, 0.018);
            t.position.set(-0.08 + i * 0.04, cy - 0.12, -0.12);
            t.rotation.x = 0.15;
            add(t);
          }
          break;
      }
    }
    // vincha / cintillo (el hippie siempre lleva vincha)
    const acc = ap.cabello === 'hippie' && ap.accesorio === 'ninguno' ? 'vincha' : ap.accesorio;
    if (acc !== 'ninguno') {
      const v = new THREE.Mesh(GEO_ANILLO, mat(COLORES_ACCESORIO[ap.colorAccesorio] ?? 0xffffff));
      const alto = acc === 'vincha' ? 0.045 : 0.018;
      v.scale.set(0.132, alto, 0.138);
      v.position.y = cy + 0.075;
      add(v);
    }
    // lentes
    if (ap.lentes !== 'ninguno') {
      const marco = mat(ap.lentes === 'deportivos' ? 0xff8a1f : 0x161616);
      const vidrio = new THREE.MeshLambertMaterial({ color: 0x1a2a3a, transparent: true, opacity: 0.55 });
      const z = plantilla ? 0.134 : 0.124; // la cabeza modelada tiene nariz
      const ly = cy + (plantilla ? -0.012 : 0); // altura de los ojos
      if (ap.lentes === 'deportivos') {
        add(caja(0.2, 0.04, 0.02, vidrio, 0, ly + 0.035, z));
        add(caja(0.22, 0.012, 0.022, marco, 0, ly + 0.058, z));
      } else {
        for (const dx of [-0.045, 0.045]) {
          const s = ap.lentes === 'redondos' ? 0.038 : 0.045;
          add(caja(s, 0.034, 0.012, vidrio, dx, ly + 0.035, z));
          add(caja(s + 0.01, 0.008, 0.016, marco, dx, ly + 0.055, z));
          add(caja(s + 0.01, 0.006, 0.016, marco, dx, ly + 0.016, z));
        }
        add(caja(0.03, 0.006, 0.014, marco, 0, ly + 0.045, z));
      }
    }
  }

  // Cambia la apariencia sin rehacer todo (para el creador de jugador).
  actualizarApariencia(ap: Apariencia) {
    this.op.ap = ap;
    this.cuerpo.clear();
    this.cadera = new THREE.Group();
    this.torso = new THREE.Group();
    this.cabeza = new THREE.Group();
    this.pelo = new THREE.Group();
    this.hL = new THREE.Group(); this.hR = new THREE.Group(); this.cL = new THREE.Group(); this.cR = new THREE.Group();
    this.mL = new THREE.Group(); this.mR = new THREE.Group(); this.rL = new THREE.Group(); this.rR = new THREE.Group();
    this.manoL = new THREE.Group(); this.manoR = new THREE.Group();
    this.huesos = null;
    this.piezasPelo = null;
    this.peloGLB = new THREE.Group();
    this.mixer?.stopAllAction();
    this.mixer = null;
    this.acciones.clear();
    this.accionActual = null;
    this.modo = '';
    this.huesosTodos = [];
    this.actual.fill(0);
    this.construir();
  }

  // Fila de presentación (true) o juego normal (false). En la fila cada uno toma una postura formal distinta.
  concentrado = false; // el que va a patear: quieto y serio, sin saltitos ni estiramientos
  private forzado: { nombre: string; desde: number } | null = null;

  // Clip de espera elegido por el juego (saltito antes de patear, festejo...); null vuelve a lo normal.
  clipEspera(nombre: string | null) {
    if (nombre === (this.forzado?.nombre ?? null)) return;
    this.forzado = nombre ? { nombre, desde: performance.now() / 1000 } : null;
  }

  paradoFormal(activo: boolean, indice = 0) {
    this.formal = activo;
    if (activo) {
      this.estiloParado = ESTILOS_FORMAL[(indice + Math.floor(Math.random() * 3)) % ESTILOS_FORMAL.length];
      this.tEstilo = 8 + Math.random() * 6;
      this.ladoParado = Math.random() < 0.5 ? 1 : -1;
    } else this.tEstilo = Math.random() * 3;
  }

  // Pose de parado según el estilo de este jugador; cambia cada tanto. Devuelve la suavidad.
  private parado(dt: number): number {
    const m = this.meta;
    this.tQuieto += dt;
    this.faseParado += dt;
    this.tEstilo -= dt;
    if (this.tEstilo <= 0 && this.formal) {
      this.tEstilo = 6 + Math.random() * 6;
      this.estiloParado = ESTILOS_FORMAL[Math.floor(Math.random() * ESTILOS_FORMAL.length)];
    } else if (this.tEstilo <= 0) {
      this.tEstilo = 5 + Math.random() * 9;
      const ops = ESTILOS_PARADO.filter(([, , min]) => this.tQuieto >= min);
      let r = Math.random() * ops.reduce((a, [, w]) => a + w, 0);
      for (const [e, w] of ops) if ((r -= w) <= 0) { this.estiloParado = e; break; }
      this.ladoParado = Math.random() < 0.5 ? 1 : -1;
    }
    // recién parado: solo los estilos "activos"; los de descanso esperan un rato
    const min = ESTILOS_PARADO.find(([e]) => e === this.estiloParado)?.[2] ?? 0;
    const est = this.concentrado ? PARADO.relajado : this.tQuieto < min && !this.formal ? PARADO.rebote : this.estiloParado;
    const f = this.faseParado;
    const L = this.ladoParado;
    // base: respira, el peso cae un poco en una pierna y mira alrededor
    m[3] = 0.04 + Math.sin(f * 1.4) * 0.012;
    m[1] = 0.035 * L;
    m[4] = Math.sin(f * 0.37) * 0.18;
    m[5] = Math.sin(f * 0.53 + 1) * 0.08;
    m[8] = -0.15;
    m[11] = -0.15;
    if (L > 0) m[14] = 0.12; else m[17] = 0.12;
    switch (est) {
      case PARADO.cintura: // manos en la cintura
        m[6] = 0.2; m[9] = 0.2; m[7] = -0.62; m[10] = 0.62; m[8] = -1.75; m[11] = -1.75;
        m[3] = -0.02;
        break;
      case PARADO.unaMano: { // una mano en la cintura, la otra suelta
        const [x, z, c] = L > 0 ? [9, 10, 11] : [6, 7, 8];
        m[x] = 0.2; m[z] = 0.62 * L; m[c] = -1.75;
        m[1] = 0.06 * L;
        break;
      }
      case PARADO.cruzados: // brazos cruzados
        m[6] = -0.85; m[9] = -0.85; m[7] = 0.32; m[10] = -0.32; m[8] = -2.05; m[11] = -2.05;
        m[3] = -0.03;
        break;
      case PARADO.rodillas: // descansa con las manos en las rodillas
        m[3] = 0.72; m[2] = 0.86; m[12] = -0.4; m[15] = -0.4; m[14] = 0.62; m[17] = 0.62;
        m[6] = -0.75; m[9] = -0.75; m[7] = -0.12; m[10] = 0.12; m[8] = -0.05; m[11] = -0.05;
        m[5] = -0.45 + Math.sin(f * 1.8) * 0.04; // levanta la mirada
        m[4] = 0;
        break;
      case PARADO.rebote: // saltitos de un pie al otro, activo
        m[2] = 0.95 - Math.abs(Math.sin(f * 5)) * 0.025;
        m[1] = Math.sin(f * 2.5) * 0.05;
        m[14] = 0.15 + Math.max(0, Math.sin(f * 2.5)) * 0.12;
        m[17] = 0.15 + Math.max(0, -Math.sin(f * 2.5)) * 0.12;
        m[8] = -0.55; m[11] = -0.55; m[6] = -0.12; m[9] = -0.12;
        break;
      case PARADO.atras: // manos atrás de la espalda
        m[6] = 0.72; m[9] = 0.72; m[7] = 0.16; m[10] = -0.16; m[8] = -1.0; m[11] = -1.0;
        m[3] = -0.06; m[5] = -0.06; // pecho afuera, mentón arriba
        break;
      case PARADO.juntas: // manos juntas adelante, a la altura de la cadera
        m[6] = -0.55; m[9] = -0.55; m[7] = 0.42; m[10] = -0.42; m[8] = -1.05; m[11] = -1.05;
        m[5] = 0.08; // mirada un poco abajo
        break;
      case PARADO.estira: { // estira el cuádriceps agarrándose el pie
        const [mx, rod, hx, co, hz2] = L > 0 ? [15, 17, 9, 11, 7] : [12, 14, 6, 8, 10];
        m[mx] = 0.35; m[rod] = 2.1; m[hx] = 0.75; m[co] = -0.7;
        m[hz2] = -0.45 * L; // el otro brazo abierto para equilibrar
        m[1] = -0.04 * L;
        break;
      }
    }
    return 7;
  }

  // Calcula la pose meta y la suaviza (k alto = cambio rápido).
  posar(p: Pose, dt: number, mirarX = 0) {
    const m = this.meta;
    m.fill(0);
    // índices: 0 caderaX 1 caderaZ 2 caderaY 3 torsoX 4 torsoY 5 cabezaX 6 hLx 7 hLz 8 codoL 9 hRx 10 hRz 11 codoR 12 mLx 13 mLz 14 rodL 15 mRx 16 mRz 17 rodR
    m[2] = 0.95;
    m[7] = -0.08;
    m[10] = 0.08;
    let k = 16;
    const correr = Math.min(1, p.vel / 7.5);
    const s = Math.sin(p.fase);
    const marcha = (amp: number) => {
      m[12] = -s * amp;
      m[15] = s * amp;
      m[14] = Math.max(0, Math.sin(p.fase + 2.2)) * amp * 1.6 + 0.08;
      m[17] = Math.max(0, Math.sin(p.fase + 2.2 + Math.PI)) * amp * 1.6 + 0.08;
      m[6] = s * amp * 0.9;
      m[9] = -s * amp * 0.9;
      m[8] = -0.3 - correr * 0.9;
      m[11] = -0.3 - correr * 0.9;
      m[3] = correr * 0.22;
      m[2] = 0.95 - Math.abs(Math.cos(p.fase)) * 0.04 * correr;
    };
    const t = p.t;
    switch (p.estado) {
      case POSE.normal:
        if (p.vel > 0.3) {
          marcha(0.25 + correr * 0.65);
          this.tQuieto = 0;
        } else {
          k = this.parado(dt);
        }
        break;
      case POSE.listo: // arquero o defensor esperando
        marcha(Math.min(0.5, p.vel * 0.12));
        m[3] = 0.32;
        m[12] += -0.35; m[15] += -0.35; m[14] += 0.6; m[17] += 0.6;
        m[2] = 0.86;
        m[6] = -0.55; m[9] = -0.55; m[7] = -0.35; m[10] = 0.35;
        m[8] = -0.5; m[11] = -0.5;
        break;
      case POSE.triste: // manos en la cintura y la cabeza gacha, mirando el piso
        k = 4;
        m[6] = 0.2; m[9] = 0.2; m[7] = -0.62; m[10] = 0.62; m[8] = -1.75; m[11] = -1.75;
        m[3] = 0.16; m[5] = 0.4; m[1] = 0.05; m[14] = 0.12;
        break;
      case POSE.corre_festeja: // corre con los brazos arriba
        marcha(0.25 + correr * 0.65);
        m[6] = -2.75 + Math.sin(p.fase * 2) * 0.12; m[9] = -2.75 - Math.sin(p.fase * 2) * 0.12;
        m[7] = -0.35; m[10] = 0.35; m[8] = -0.2; m[11] = -0.2; m[3] = -0.08; m[5] = -0.25;
        break;
      case POSE.patada: {
        k = 30;
        const d = 0.42;
        const q = Math.min(1, t / d);
        const [mx, rod] = p.lado > 0 ? [15, 17] : [12, 14];
        const [ox, orod] = p.lado > 0 ? [12, 14] : [15, 17];
        if (q < 0.4) {
          m[mx] = 0.8 * (q / 0.4);
          m[rod] = 1.3 * (q / 0.4);
        } else {
          const r = (q - 0.4) / 0.6;
          m[mx] = 0.8 - 2.2 * Math.min(1, r * 1.5);
          m[rod] = 1.3 * Math.max(0, 1 - r * 2.5);
        }
        m[ox] = -0.15;
        m[orod] = 0.25;
        m[3] = -0.12;
        m[7] = -0.7; m[10] = 0.7;
        m[6] = p.lado > 0 ? -0.4 : 0.3;
        m[9] = p.lado > 0 ? 0.3 : -0.4;
        break;
      }
      case POSE.barrida:
        k = 22;
        m[0] = -1.15;
        m[2] = 0.3;
        m[3] = 0.35;
        m[15] = -0.35; m[17] = 0.0;
        m[12] = 0.5; m[14] = 1.5;
        m[7] = -1.0; m[10] = 0.6; m[6] = -0.5;
        break;
      case POSE.dolor: { // de espaldas en el piso, se revuelca agarrándose la pierna
        k = 8;
        const r = Math.sin(t * 2.6);
        m[0] = -1.42;
        m[1] = r * 0.55;
        m[2] = 0.18;
        m[12] = -1.3 - r * 0.25; m[14] = 1.9; // pierna lastimada encogida
        m[15] = -0.5 + r * 0.35; m[17] = 0.6 + Math.max(0, r) * 0.6; // la otra patalea
        m[6] = -0.5 - r * 0.12; m[9] = -0.42; m[8] = -0.25; m[11] = -0.3; // manos a la pierna
        m[7] = 0.25; m[10] = -0.25;
        m[5] = -0.5 + Math.sin(t * 4.1) * 0.15; // cabeza levantada, quejándose
        break;
      }
      case POSE.caido: {
        const levantarse = t > 1.1 ? Math.min(1, (t - 1.1) / 0.5) : 0;
        k = 10;
        m[0] = -1.45 * (1 - levantarse);
        m[2] = 0.2 + 0.75 * levantarse;
        m[12] = -0.4; m[14] = 0.8; m[15] = -0.1; m[17] = 0.3;
        m[6] = -2.0 * (1 - levantarse); m[9] = -0.4;
        break;
      }
      case POSE.cabezazo: {
        k = 24;
        const q = Math.min(1, t / 0.6);
        m[3] = q < 0.45 ? -0.35 : 0.55;
        m[5] = q < 0.45 ? -0.3 : 0.4;
        m[14] = 0.9; m[17] = 0.9; m[12] = -0.3; m[15] = -0.3;
        m[7] = -1.2; m[10] = 1.2; m[8] = -0.6; m[11] = -0.6;
        break;
      }
      case POSE.estirada: {
        k = 14;
        const q = Math.min(1, t / 0.35);
        m[1] = -p.lado * 1.35 * q;
        m[2] = 0.95 - 0.4 * q;
        m[6] = -2.9; m[9] = -2.9;
        m[7] = -0.25; m[10] = 0.25;
        m[12] = -0.2; m[15] = 0.2; m[14] = 0.3;
        break;
      }
      case POSE.atajada: // pelota abrazada contra el pecho
        m[6] = -0.45; m[9] = -0.45; m[8] = -1.2; m[11] = -1.2; m[7] = 0.6; m[10] = -0.6;
        m[3] = 0.12;
        break;
      case POSE.lanza: { // arquero que la saca rodando: brazo de atrás hacia adelante, bajo, con un paso
        k = 16;
        const q = Math.min(1, t / 0.5);
        const e = q * q * (3 - 2 * q);
        m[6] = 0.85 - 1.85 * e; m[8] = -0.15; m[7] = 0.1;
        m[9] = -0.7; m[11] = -0.6; m[10] = -0.2;
        m[3] = 0.35 + 0.15 * e; m[2] = 0.88;
        m[15] = -0.55 * e; m[17] = 0.45 * e; m[12] = 0.25 * e; m[14] = 0.55 * e;
        break;
      }
      case POSE.celebra: {
        const b = Math.abs(Math.sin(t * 7));
        m[7] = -2.6; m[10] = 2.6;
        m[8] = -0.2; m[11] = -0.2;
        m[2] = 0.95 + b * 0.05;
        if (p.vel > 0.5) {
          // corriendo: brazos rectos arriba (la marcha dejaba los codos doblados como al trotar)
          marcha(0.7);
          m[6] = -2.75 + Math.sin(p.fase * 2) * 0.1; m[9] = -2.75 - Math.sin(p.fase * 2) * 0.1;
          m[7] = -0.3; m[10] = 0.3; m[8] = -0.15; m[11] = -0.15; m[3] = -0.08;
        }
        break;
      }
      case POSE.rodillas: // celebración de rodillas
        m[2] = 0.5; m[12] = -1.4; m[15] = -1.4; m[14] = 2.2; m[17] = 2.2;
        m[3] = -0.35; m[5] = -0.4; m[7] = -2.4; m[10] = 2.4;
        break;
      case POSE.lateral: {
        const q = Math.min(1, t / 0.5);
        m[6] = -2.9 + q * 1.8; m[9] = -2.9 + q * 1.8;
        m[8] = -1.4 + q * 1.2; m[11] = -1.4 + q * 1.2;
        m[3] = -0.2 + q * 0.4;
        break;
      }
      case POSE.pito:
        m[9] = -1.6; m[11] = -2.1; m[10] = 0.15;
        break;
      case POSE.reloj: { // codo pegado al cuerpo, antebrazo cruzado delante del pecho y mirada a la muñeca
        const q = Math.min(1, t / 0.45);
        m[6] = -0.55 * q; m[7] = 0.18 * q; m[8] = -1.75 * q;
        m[5] = 0.38 * q; m[4] = 0.08 * q;
        break;
      }
      case POSE.senala:
        m[9] = -1.7; m[11] = -0.05;
        break;
      case POSE.finta: { // amague: el cuerpo se tira a un lado y la pierna pasa por encima de la pelota
        const q = Math.sin(Math.min(1, t / 0.42) * Math.PI);
        m[1] = p.lado * 0.38 * q; m[3] = 0.18 * q;
        m[12] = -0.9 * q; m[13] = -p.lado * 0.35 * q; m[14] = 0.6 * q;
        m[7] = 0.5 * q; m[10] = -0.5 * q;
        break;
      }
      case POSE.bicicleta: { // dos pasadas de pierna sobre la pelota, una con cada pie
        const k = Math.min(1.999, t / 0.3);
        const izq = k < 1;
        const s = Math.sin((k % 1) * Math.PI);
        if (izq) { m[12] = -0.75 * s; m[13] = 0.55 * s; m[14] = 0.7 * s; m[1] = -0.22 * s; }
        else { m[15] = -0.75 * s; m[16] = -0.55 * s; m[17] = 0.7 * s; m[1] = 0.22 * s; }
        m[3] = 0.15; m[7] = 0.45; m[10] = -0.45; m[2] -= 0.05;
        break;
      }
      case POSE.tarjeta: // brazo derecho bien arriba
        m[9] = -2.95 * Math.min(1, t * 3); m[10] = 0.12; m[11] = -0.1; m[3] = -0.08;
        break;
      case POSE.moneda: { // mano a la altura del pecho, golpecito al lanzar, mira la moneda y la recibe
        const q = Math.min(1, t / 0.35);
        const vuelo = t > 0.35 && t < 0.97;
        m[9] = -0.75 * q - (vuelo ? 0.12 : 0); m[11] = -1.25 * q; m[10] = 0.1;
        m[5] = vuelo ? -0.3 : 0.25 * q;
        if (t > 0.9) { m[6] = -0.6; m[8] = -1.35; m[7] = 0.15; } // la otra mano se acerca a ver
        break;
      }
      // ---- celebraciones de gol ----
      case POSE.avion: { // brazos abiertos como alas, inclinándose en las curvas
        if (p.vel > 0.5) marcha(0.55);
        m[6] = 0; m[9] = 0; m[7] = -1.5; m[10] = 1.5; m[8] = -0.1; m[11] = -0.1;
        m[1] = Math.sin(t * 2.2) * 0.22; m[3] = 0.12; m[5] = -0.15;
        break;
      }
      case POSE.cielo: { // mira arriba y señala el cielo con las dos manos
        const q = Math.min(1, t / 0.6);
        m[6] = -2.75 * q; m[9] = -2.75 * q; m[7] = -0.22; m[10] = 0.22; m[8] = -0.12; m[11] = -0.12;
        m[5] = -0.6 * q; m[3] = -0.22 * q; m[2] = 0.95 - 0.02 * q;
        break;
      }
      case POSE.giro: { // salta girando y cae con piernas abiertas y brazos estirados hacia abajo
        k = 22;
        if (p.salto > 0.05) {
          m[14] = 1.0; m[17] = 1.0; m[12] = -0.5; m[15] = -0.5;
          m[7] = -0.5; m[10] = 0.5; m[8] = -0.8; m[11] = -0.8; m[3] = 0.1;
        } else {
          m[13] = -0.28; m[16] = 0.28; m[14] = 0.35; m[17] = 0.35; m[12] = -0.12; m[15] = -0.12;
          m[2] = 0.86;
          m[7] = -0.75; m[10] = 0.75; m[6] = 0.35; m[9] = 0.35; m[8] = -0.05; m[11] = -0.05;
          m[3] = -0.18; m[5] = -0.3;
        }
        break;
      }
      case POSE.puno: { // saltitos con el puño arriba, bajándolo con fuerza
        const b = Math.abs(Math.sin(t * 5.5));
        m[2] = 0.95 + b * 0.09; m[14] = 0.25 + (1 - b) * 0.3; m[17] = 0.25 + (1 - b) * 0.3;
        m[9] = -2.6; m[10] = 0.15; m[11] = -0.3 - (1 - b) * 1.5;
        m[6] = -0.4; m[8] = -1.6; m[7] = -0.2;
        m[5] = -0.35; m[3] = -0.1;
        break;
      }
      case POSE.baile: { // baile de cadera con los brazos
        const b = Math.sin(t * 5.2);
        m[1] = b * 0.14; m[4] = b * 0.35; m[3] = 0.05;
        m[6] = -1.0 + b * 0.6; m[9] = -1.0 - b * 0.6; m[8] = -1.5; m[11] = -1.5; m[7] = -0.35; m[10] = 0.35;
        m[14] = 0.3 + Math.abs(b) * 0.35; m[17] = 0.3 + Math.abs(b) * 0.35; m[2] = 0.92 - Math.abs(b) * 0.05;
        m[13] = -0.12; m[16] = 0.12;
        break;
      }
      case POSE.abrazo: { // compañeros que llegan a abrazar, dando saltitos
        const b = Math.abs(Math.sin(t * 6 + p.fase));
        m[6] = -1.25; m[9] = -1.25; m[7] = 0.45; m[10] = -0.45; m[8] = -0.9; m[11] = -0.9;
        m[3] = 0.15; m[2] = 0.95 + b * 0.05; m[5] = -0.1;
        break;
      }
      case POSE.aplauso: {
        const a = Math.sin(t * 16) * 0.2;
        m[6] = -1.1; m[9] = -1.1; m[7] = 0.5 + a; m[10] = -0.5 - a; m[8] = -0.9; m[11] = -0.9;
        break;
      }
    }
    m[4] += mirarX;
    const h = this.huesos;
    // con Mixamo: correr, esperar, patear y cabecear salen de los clips; lo demás, de las poses a mano
    const c = h && this.mixer ? clipDePose(p, this.desfase, this.forzado) : null;
    const accion = c ? this.accion(c.nombre) : null;
    const modo = accion ? c!.nombre : 'manual';
    if (modo !== this.modo) {
      if (this.modo) this.mezclaT = 0.25; // transición suave entre clip y pose
      if (modo === 'manual' && this.mixer) this.actual.set(m);
      this.modo = modo;
    }
    const f = 1 - Math.exp(-k * dt);
    const a = this.actual;
    for (let i = 0; i < N; i++) a[i] += (m[i] - a[i]) * f;
    if (h && accion) {
      if (this.accionActual !== accion) {
        this.accionActual?.stop();
        accion.play();
        this.accionActual = accion;
      }
      accion.time = c!.tiempo(accion.getClip().duration);
      this.mixer!.update(0);
      if (mirarX) {
        // girar el tronco hacia la pelota: rotación en ejes del cuerpo llevada al espacio del padre
        qTmp.setFromAxisAngle(EJE_Y, mirarX);
        qTmp2.copy(h.torso.wInvPadre).multiply(qTmp).multiply(qTmp3.copy(h.torso.wInvPadre).invert());
        h.torso.b.quaternion.premultiply(qTmp2);
      }
      this.mezclar(dt);
    } else if (h) {
      if (this.accionActual) {
        this.accionActual.stop();
        this.accionActual = null;
      }
      if (this.mixer) for (const x of this.huesosTodos) { x.b.quaternion.copy(x.q0); x.b.position.copy(x.p0); }
      girar(h.cadera, a[0], 0, a[1]);
      h.cadera.b.position.copy(h.cadera.quietoPos).setY(h.cadera.quietoPos.y + (a[2] - 0.95) * this.escalaCadera);
      girar(h.torso, a[3], a[4], 0);
      girar(h.cabeza, a[5], 0, 0);
      girar(h.hL, a[6], 0, a[7]);
      girar(h.cL, a[8], 0, 0);
      girar(h.hR, a[9], 0, a[10]);
      girar(h.cR, a[11], 0, 0);
      // brazo arriba del hombro: la clavícula sube con él (si no, la malla se pellizca en el hombro).
      // El brazo cuelga de la clavícula: se le descuenta ese giro para que la pose quede igual.
      for (const { h: hh, lado } of this.hombros) {
        const [x, z] = lado < 0 ? [a[6], a[7]] : [a[9], a[10]];
        vTmp.set(0, -1, 0).applyEuler(eTmp.set(x, 0, z));
        const desdeAbajo = Math.acos(THREE.MathUtils.clamp(-vTmp.y, -1, 1)); // 0 colgando, π arriba
        const sube = Math.min(0.55, Math.max(0, desdeAbajo - 1.15) * 0.4);
        if (sube <= 0) continue;
        qTmp2.setFromAxisAngle(EJE_Z, lado * sube);
        hh.b.quaternion.copy(hh.wInvPadre).multiply(qTmp2).multiply(hh.w);
        const brazo = lado < 0 ? h.hL : h.hR;
        qTmp3.copy(qTmp2).invert().multiply(qTmp.setFromEuler(eTmp.set(x, 0, z)));
        brazo.b.quaternion.copy(brazo.wInvPadre).multiply(qTmp3).multiply(brazo.w);
      }
      girar(h.mL, a[12], 0, a[13]);
      girar(h.rL, a[14], 0, 0);
      girar(h.mR, a[15], 0, a[16]);
      girar(h.rR, a[17], 0, 0);
      this.mezclar(dt);
    }
    this.cadera.rotation.set(a[0], 0, a[1]);
    this.cadera.position.y = a[2];
    this.torso.rotation.set(a[3], a[4], 0);
    this.cabeza.rotation.x = a[5];
    this.hL.rotation.set(a[6], 0, a[7]);
    this.cL.rotation.x = a[8];
    this.hR.rotation.set(a[9], 0, a[10]);
    this.cR.rotation.x = a[11];
    this.mL.rotation.set(a[12], 0, a[13]);
    this.rL.rotation.x = a[14];
    this.mR.rotation.set(a[15], 0, a[16]);
    this.rR.rotation.x = a[17];
    this.cuerpo.position.y = p.salto;
    const ss = 1.1 - Math.min(0.5, p.salto * 0.4);
    this.sombra.scale.set(ss, ss, 1);
  }

  private accion(n: string): THREE.AnimationAction | null {
    let a = this.acciones.get(n);
    if (!a) {
      const clip = clips.get(n);
      if (!clip || !this.mixer) return null;
      a = this.mixer.clipAction(clip);
      this.acciones.set(n, a);
    }
    return a;
  }

  // Al cambiar de clip a pose (o al revés) los huesos llegan a la nueva postura en ~0,25 s en vez de saltar
  private mezclar(dt: number) {
    const todos = this.huesosTodos;
    if (!todos.length) return;
    if (this.mezclaT > 0) {
      this.mezclaT -= dt;
      const f = 1 - Math.exp(-14 * dt);
      for (const x of todos) {
        x.qv.slerp(x.b.quaternion, f);
        x.b.quaternion.copy(x.qv);
        x.pv.lerp(x.b.position, f);
        x.b.position.copy(x.pv);
      }
    } else {
      for (const x of todos) {
        x.qv.copy(x.b.quaternion);
        x.pv.copy(x.b.position);
      }
    }
  }

  private tarjetaMalla: THREE.Mesh | null = null;
  // Tarjeta amarilla o roja en la mano derecha (null la guarda).
  mostrarTarjeta(color: 'amarilla' | 'roja' | null) {
    if (this.tarjetaMalla) {
      this.tarjetaMalla.parent?.remove(this.tarjetaMalla);
      this.tarjetaMalla = null;
    }
    if (!color) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.16, 0.01), new THREE.MeshBasicMaterial({ color: color === 'roja' ? 0xe0262b : 0xffd200 }));
    m.position.set(0, -0.1, 0.04);
    this.manoR.add(m);
    this.tarjetaMalla = m;
  }

  // Posición mundial de la mano derecha (para la moneda, el reloj, etc.).
  puntoMano(der = true, out = new THREE.Vector3()) {
    (der ? this.manoR : this.manoL).getWorldPosition(out);
    return out;
  }
}
