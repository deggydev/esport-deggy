import type { Jugador } from './jugador';
import type { Pelota } from './fisica';

// Graba los últimos segundos (30 cuadros por segundo) para las repeticiones.
const HZ = 30;
const SEG = 10;
const CUADROS = HZ * SEG;
const POR_CUERPO = 9;

export class Repeticion {
  private datos: Float32Array;
  private n = 0; // cuadros grabados (total)
  private acum = 0;
  private cuerpos: Jugador[];
  private tam: number;
  reproduciendo = false;
  private tRep = 0;
  private inicio = 0;
  private fin = 0;
  velocidad = 0.6;

  constructor(cuerpos: Jugador[]) {
    this.cuerpos = cuerpos;
    this.tam = 6 + cuerpos.length * POR_CUERPO;
    this.datos = new Float32Array(CUADROS * this.tam);
  }

  grabar(dt: number, pelota: Pelota) {
    this.acum += dt;
    if (this.acum < 1 / HZ) return;
    this.acum -= 1 / HZ;
    const o = (this.n % CUADROS) * this.tam;
    const d = this.datos;
    d[o] = pelota.pos.x; d[o + 1] = pelota.pos.y; d[o + 2] = pelota.pos.z;
    d[o + 3] = pelota.vel.x; d[o + 4] = pelota.vel.y; d[o + 5] = pelota.vel.z;
    this.cuerpos.forEach((j, i) => {
      const b = o + 6 + i * POR_CUERPO;
      d[b] = j.pos.x; d[b + 1] = j.pos.z; d[b + 2] = j.ang;
      d[b + 3] = j.pose.estado; d[b + 4] = j.pose.t; d[b + 5] = j.pose.fase;
      d[b + 6] = j.pose.vel; d[b + 7] = j.pose.lado; d[b + 8] = j.salto;
    });
    this.n++;
  }

  get segundosGrabados() {
    return Math.min(this.n, CUADROS) / HZ;
  }

  // Empieza a reproducir los últimos "seg" segundos.
  empezar(seg: number, velocidad = 0.6) {
    const disp = Math.min(this.n, CUADROS);
    const cuantos = Math.min(disp, Math.floor(seg * HZ));
    this.fin = this.n - 1;
    this.inicio = this.n - cuantos;
    this.tRep = 0;
    this.velocidad = velocidad;
    this.reproduciendo = cuantos > 2;
    return this.reproduciendo;
  }

  get progreso() {
    const total = (this.fin - this.inicio) / HZ;
    return total > 0 ? this.tRep / total : 1;
  }

  // Avanza y aplica el cuadro a los cuerpos; devuelve false al terminar.
  avanzar(dt: number, pelota: Pelota): boolean {
    if (!this.reproduciendo) return false;
    this.tRep += dt * this.velocidad;
    const f = this.inicio + this.tRep * HZ;
    if (f >= this.fin) {
      this.reproduciendo = false;
      return false;
    }
    const i0 = Math.floor(f);
    const k = f - i0;
    const a = (i0 % CUADROS) * this.tam;
    const b = ((i0 + 1) % CUADROS) * this.tam;
    const d = this.datos;
    const L = (o: number) => d[a + o] + (d[b + o] - d[a + o]) * k;
    pelota.pos.set(L(0), L(1), L(2));
    pelota.vel.set(L(3), L(4), L(5));
    this.cuerpos.forEach((j, i) => {
      const o = 6 + i * POR_CUERPO;
      j.pos.x = L(o);
      j.pos.z = L(o + 1);
      let da = d[b + o + 2] - d[a + o + 2];
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      j.ang = d[a + o + 2] + da * k;
      j.salto = L(o + 8);
      j.ponerPose(d[a + o + 3], d[a + o + 4] + k / HZ, L(o + 5), L(o + 6), d[a + o + 7], j.salto);
    });
    return true;
  }
}
