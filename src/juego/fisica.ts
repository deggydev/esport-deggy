import * as THREE from 'three';
import { HL, HW, ARCO_MEDIO, ARCO_ALTO, ARCO_FONDO, PALO_R, RADIO_PELOTA as R } from './cancha';
import { texturaCanvas } from '../nucleo/motor';

export const G = 9.81;
const ARRASTRE = 0.0065;
const MAGNUS = 0.0028;

// Un paso de vuelo/rodado sin choques con arcos (sirve también para predecir).
export function pasoLibre(p: THREE.Vector3, v: THREE.Vector3, w: THREE.Vector3, dt: number, mojado: number): boolean {
  let boto = false;
  const vel = v.length();
  if (p.y > R + 0.01 || v.y > 0.01) {
    // en el aire: gravedad + arrastre + efecto (Magnus)
    const ax = -ARRASTRE * vel * v.x + MAGNUS * (w.y * v.z - w.z * v.y);
    const ay = -G - ARRASTRE * vel * v.y + MAGNUS * (w.z * v.x - w.x * v.z);
    const az = -ARRASTRE * vel * v.z + MAGNUS * (w.x * v.y - w.y * v.x);
    v.x += ax * dt;
    v.y += ay * dt;
    v.z += az * dt;
    p.addScaledVector(v, dt);
    if (p.y < R) {
      p.y = R;
      if (v.y < -1.3) {
        const e = 0.58 - mojado * 0.16;
        v.y = -v.y * e;
        const f = 0.86 + mojado * 0.05;
        v.x *= f;
        v.z *= f;
        w.multiplyScalar(0.6);
        boto = true;
      } else v.y = 0;
    }
  } else {
    // rodando: el césped mojado frena menos (la pelota patina)
    p.y = R;
    v.y = 0;
    const h = Math.hypot(v.x, v.z);
    if (h > 0.001) {
      const frena = (2.3 - mojado * 0.8 + 0.12 * h) * dt;
      const k = Math.max(0, h - frena) / h;
      v.x *= k;
      v.z *= k;
      // el efecto también curva un poco a ras del piso
      v.x += MAGNUS * 0.4 * w.y * v.z * dt;
      v.z -= MAGNUS * 0.4 * w.y * v.x * dt;
    }
    p.x += v.x * dt;
    p.z += v.z * dt;
  }
  w.multiplyScalar(Math.exp(-0.7 * dt));
  return boto;
}

// Trayectoria futura: N pasos de dt (x, y, z por paso).
export const PASOS_PRED = 150;
export const DT_PRED = 1 / 30;
const tp = new THREE.Vector3();
const tv = new THREE.Vector3();
const tw = new THREE.Vector3();
export function predecir(p: THREE.Vector3, v: THREE.Vector3, w: THREE.Vector3, mojado: number, out: Float32Array) {
  tp.copy(p);
  tv.copy(v);
  tw.copy(w);
  for (let i = 0; i < PASOS_PRED; i++) {
    pasoLibre(tp, tv, tw, DT_PRED / 2, mojado);
    pasoLibre(tp, tv, tw, DT_PRED / 2, mojado);
    out[i * 3] = tp.x;
    out[i * 3 + 1] = tp.y;
    out[i * 3 + 2] = tp.z;
  }
}

// Velocidad inicial para que un globo caiga en "hasta" en T segundos (corrige arrastre y efecto).
export function resolverGlobo(desde: THREE.Vector3, hasta: THREE.Vector3, T: number, giro: THREE.Vector3, mojado: number): THREE.Vector3 {
  const v = new THREE.Vector3((hasta.x - desde.x) / T, (G * T) / 2, (hasta.z - desde.z) / T);
  const p = new THREE.Vector3();
  const vv = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (let it = 0; it < 8; it++) {
    p.copy(desde);
    p.y = Math.max(p.y, R + 0.02);
    vv.copy(v);
    w.copy(giro);
    let t = 0;
    while (t < T * 2.5) {
      const boto = pasoLibre(p, vv, w, 1 / 120, mojado);
      t += 1 / 120;
      // se mide en el primer contacto con el piso (antes seguía rodando y la corrección salía mal)
      if (t > 0.05 && (boto || p.y <= R + 0.001)) break;
    }
    v.x += ((hasta.x - p.x) / T) * 0.95;
    v.z += ((hasta.z - p.z) / T) * 0.95;
    v.y *= t > 0 ? Math.min(1.25, Math.max(0.8, Math.sqrt(T / t))) : 1;
  }
  return v;
}

// Velocidad para que un remate cruce el plano x = objetivo.x a la altura y lado deseados.
export function resolverTiro(desde: THREE.Vector3, objetivo: THREE.Vector3, rapidez: number, giro: THREE.Vector3, mojado: number): THREE.Vector3 {
  const dx = objetivo.x - desde.x;
  const dz = objetivo.z - desde.z;
  const dh = Math.hypot(dx, dz);
  const t0 = dh / rapidez;
  const v = new THREE.Vector3((dx / dh) * rapidez, (objetivo.y - desde.y) / t0 + 0.5 * G * t0, (dz / dh) * rapidez);
  const p = new THREE.Vector3();
  const vv = new THREE.Vector3();
  const w = new THREE.Vector3();
  for (let it = 0; it < 4; it++) {
    p.copy(desde);
    vv.copy(v);
    w.copy(giro);
    let t = 0;
    const s = Math.sign(dx) || 1;
    while (t < 4 && (objetivo.x - p.x) * s > 0) {
      pasoLibre(p, vv, w, 1 / 120, mojado);
      t += 1 / 120;
    }
    const tt = Math.max(0.15, t);
    v.y += (objetivo.y - p.y) / tt;
    v.z += ((objetivo.z - p.z) / tt) * 0.9;
  }
  return v;
}

function texturaPelota() {
  return texturaCanvas(128, 64, (c) => {
    c.fillStyle = '#f7f7f2';
    c.fillRect(0, 0, 128, 64);
    c.fillStyle = '#16181d';
    const pts = [[16, 14], [48, 14], [80, 14], [112, 14], [0, 40], [32, 40], [64, 40], [96, 40], [128, 40], [16, 60], [80, 60]];
    for (const [x, y] of pts) {
      c.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
        c.lineTo(x + Math.cos(a) * 7, y + Math.sin(a) * 6);
      }
      c.fill();
    }
    c.fillStyle = '#ff8a1f';
    c.fillRect(0, 30, 128, 3);
  });
}

export interface EventoPelota { poste: boolean; red: boolean; bote: boolean }

export class Pelota {
  pos = new THREE.Vector3(0, R, 0);
  vel = new THREE.Vector3();
  giro = new THREE.Vector3();
  malla: THREE.Mesh;
  sombra: THREE.Mesh;
  private redTocada = false;

  constructor() {
    this.malla = new THREE.Mesh(new THREE.SphereGeometry(R, 16, 12), new THREE.MeshLambertMaterial({ map: texturaPelota() }));
    const s = texturaCanvas(32, 32, (c) => {
      c.fillStyle = 'rgba(0,0,0,0.45)';
      c.beginPath();
      c.arc(16, 16, 14, 0, Math.PI * 2);
      c.fill();
    });
    this.sombra = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: s, transparent: true, depthWrite: false }));
    this.sombra.rotation.x = -Math.PI / 2;
  }

  colocar(x: number, z: number, y = R) {
    this.pos.set(x, y, z);
    this.vel.set(0, 0, 0);
    this.giro.set(0, 0, 0);
    this.redTocada = false;
  }

  paso(dt: number, mojado: number): EventoPelota {
    const ev: EventoPelota = { poste: false, red: false, bote: false };
    ev.bote = pasoLibre(this.pos, this.vel, this.giro, dt, mojado);
    const p = this.pos;
    const v = this.vel;
    for (const X of [-HL, HL]) {
      if (Math.abs(p.x - X) > 3) continue;
      // palos
      for (const zp of [-ARCO_MEDIO, ARCO_MEDIO]) {
        if (p.y > ARCO_ALTO + R) continue;
        const dx = p.x - X;
        const dz = p.z - zp;
        const d = Math.hypot(dx, dz);
        if (d < R + PALO_R && d > 0) {
          const nx = dx / d;
          const nz = dz / d;
          const vn = v.x * nx + v.z * nz;
          if (vn < 0) {
            v.x -= 1.6 * vn * nx;
            v.z -= 1.6 * vn * nz;
            ev.poste = true;
          }
          p.x = X + nx * (R + PALO_R);
          p.z = zp + nz * (R + PALO_R);
        }
      }
      // travesaño
      if (Math.abs(p.z) < ARCO_MEDIO) {
        const dx = p.x - X;
        const dy = p.y - ARCO_ALTO;
        const d = Math.hypot(dx, dy);
        if (d < R + PALO_R && d > 0) {
          const nx = dx / d;
          const ny = dy / d;
          const vn = v.x * nx + v.y * ny;
          if (vn < 0) {
            v.x -= 1.6 * vn * nx;
            v.y -= 1.6 * vn * ny;
            ev.poste = true;
          }
          p.x = X + nx * (R + PALO_R);
          p.y = ARCO_ALTO + ny * (R + PALO_R);
        }
      }
      // red (adentro del arco)
      const s = Math.sign(X);
      const dentro = (p.x - X) * s;
      if (dentro > 0 && dentro < ARCO_FONDO + 0.3 && Math.abs(p.z) < ARCO_MEDIO + 0.05 && p.y < ARCO_ALTO + 0.05) {
        if (dentro > ARCO_FONDO - R) {
          p.x = X + s * (ARCO_FONDO - R);
          v.x *= -0.12; v.y *= 0.4; v.z *= 0.4;
          if (!this.redTocada) ev.red = true;
          this.redTocada = true;
        }
        if (Math.abs(p.z) > ARCO_MEDIO - R) {
          p.z = Math.sign(p.z) * (ARCO_MEDIO - R);
          v.z *= -0.2; v.x *= 0.6;
          if (!this.redTocada) ev.red = true;
          this.redTocada = true;
        }
        if (p.y > ARCO_ALTO - R && dentro > 0.3) {
          p.y = ARCO_ALTO - R;
          v.y *= -0.2;
        }
      } else if (dentro > 0 && dentro < ARCO_FONDO && p.y < ARCO_ALTO && Math.abs(p.z) < ARCO_MEDIO + R + 0.05 && Math.abs(p.z) > ARCO_MEDIO) {
        // red lateral desde afuera
        p.z = Math.sign(p.z) * (ARCO_MEDIO + R + 0.05);
        v.z *= -0.25; v.x *= 0.5;
      }
    }
    // vallas publicitarias: la pelota rebota
    if (Math.abs(p.z) > HW + 3.3) { p.z = Math.sign(p.z) * (HW + 3.3); v.z *= -0.3; v.x *= 0.5; }
    if (Math.abs(p.x) > HL + 3.8) { p.x = Math.sign(p.x) * (HL + 3.8); v.x *= -0.3; v.z *= 0.5; }
    return ev;
  }

  // Gira la malla según lo que avanzó (ruedita).
  visual(dt: number) {
    this.malla.position.copy(this.pos);
    const h = Math.hypot(this.vel.x, this.vel.z);
    if (h > 0.05) {
      const eje = new THREE.Vector3(this.vel.z, 0, -this.vel.x).normalize();
      this.malla.rotateOnWorldAxis(eje, (h * dt) / R);
    }
    if (this.giro.lengthSq() > 1) this.malla.rotateOnWorldAxis(this.giro.clone().normalize(), this.giro.length() * dt * 0.3);
    this.sombra.position.set(this.pos.x, 0.025, this.pos.z);
    const s = Math.max(0.4, 1 - this.pos.y * 0.08);
    this.sombra.scale.set(s, s, 1);
  }
}
