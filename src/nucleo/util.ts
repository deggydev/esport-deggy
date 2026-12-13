// Utilidades de matemática y azar.
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const suave = (actual: number, meta: number, k: number, dt: number) => actual + (meta - actual) * (1 - Math.exp(-k * dt));
export const azar = (a = 0, b = 1) => a + Math.random() * (b - a);
export const azarEnt = (a: number, b: number) => Math.floor(azar(a, b + 1));
export const elegir = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
export const prob = (p: number) => Math.random() < p;

// Gaussiana aproximada (para errores de puntería).
export const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

export function anguloDif(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Generador con semilla (para planteles fijos).
export function semilla(s: number) {
  let x = s >>> 0 || 1;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return ((x >>> 0) % 100000) / 100000;
  };
}

export const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export function aclarar(n: number, k: number): number {
  const r = clamp(((n >> 16) & 255) + k, 0, 255);
  const g = clamp(((n >> 8) & 255) + k, 0, 255);
  const b = clamp((n & 255) + k, 0, 255);
  return (r << 16) | (g << 8) | b;
}

// Distancia horizontal (plano x-z).
export const dist2 = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
