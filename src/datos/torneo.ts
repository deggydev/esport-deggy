import { equiposDeLiga, equipoPorId } from './equipos';

// Mi Pichanga 2026: todos contra todos dentro de la liga (5 fechas con 6 equipos).
export interface Torneo {
  liga: string;
  equipo: string; // el tuyo
  fechas: [string, string][][]; // cada fecha: partidos [local, visita]
  fecha: number; // la que toca jugar
  resultados: Record<string, [number, number]>; // "local|visita" → goles
}

export interface FilaTabla { id: string; pj: number; g: number; e: number; p: number; gf: number; gc: number; pts: number }

// Calendario por el método del círculo; la localía se alterna.
export function nuevoTorneo(liga: string, equipo: string): Torneo {
  const ids = equiposDeLiga(liga).map((e) => e.id);
  const n = ids.length;
  const fechas: [string, string][][] = [];
  const rot = ids.slice(1);
  for (let f = 0; f < n - 1; f++) {
    const ronda = [ids[0], ...rot];
    const partidos: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = ronda[i];
      const b = ronda[n - 1 - i];
      partidos.push((f + i) % 2 === 0 ? [a, b] : [b, a]);
    }
    fechas.push(partidos);
    rot.unshift(rot.pop()!);
  }
  return { liga, equipo, fechas, fecha: 0, resultados: {} };
}

// El partido que te toca en la fecha actual.
export function miPartido(t: Torneo) {
  const p = t.fechas[t.fecha]?.find(([a, b]) => a === t.equipo || b === t.equipo);
  if (!p) return null;
  const visitante = p[1] === t.equipo;
  return { local: p[0], visita: p[1], rival: visitante ? p[0] : p[1], visitante };
}

// Resultado al azar según el nivel de cada equipo.
function simular(local: string, visita: string): [number, number] {
  const nl = equipoPorId(local).nivel + 2; // la localía pesa un poco
  const nv = equipoPorId(visita).nivel;
  const goles = (ventaja: number) => {
    let g = 0;
    const media = Math.max(0.3, 1.3 + ventaja * 0.08);
    for (let i = 0; i < 6; i++) if (Math.random() < media / 6) g++;
    return g;
  };
  return [goles(nl - nv), goles(nv - nl)];
}

// Guarda tu resultado, simula el resto de la fecha y pasa a la siguiente.
export function cerrarFecha(t: Torneo, misGoles: number, golesRival: number) {
  const mp = miPartido(t);
  if (!mp) return;
  for (const [a, b] of t.fechas[t.fecha]) {
    if (a === mp.local && b === mp.visita) t.resultados[`${a}|${b}`] = mp.visitante ? [golesRival, misGoles] : [misGoles, golesRival];
    else t.resultados[`${a}|${b}`] = simular(a, b);
  }
  t.fecha++;
}

export const terminado = (t: Torneo) => t.fecha >= t.fechas.length;

export function tabla(t: Torneo): FilaTabla[] {
  const filas = new Map<string, FilaTabla>();
  for (const e of equiposDeLiga(t.liga)) filas.set(e.id, { id: e.id, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, pts: 0 });
  for (const [clave, [gl, gv]] of Object.entries(t.resultados)) {
    const [a, b] = clave.split('|');
    const fa = filas.get(a)!;
    const fb = filas.get(b)!;
    fa.pj++; fb.pj++;
    fa.gf += gl; fa.gc += gv; fb.gf += gv; fb.gc += gl;
    if (gl > gv) { fa.g++; fa.pts += 3; fb.p++; }
    else if (gl < gv) { fb.g++; fb.pts += 3; fa.p++; }
    else { fa.e++; fb.e++; fa.pts++; fb.pts++; }
  }
  return [...filas.values()].sort((x, y) => y.pts - x.pts || (y.gf - y.gc) - (x.gf - x.gc) || y.gf - x.gf);
}
