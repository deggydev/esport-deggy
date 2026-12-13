import * as THREE from 'three';
import type { Partido } from './partido';
import type { Jugador } from './jugador';
import { HL, HW, ARCO_MEDIO, ARCO_ALTO, direccion, arcoRivalX, arcoPropioX, enArea } from './cancha';
import { clamp, azar, prob, gauss, dist2 } from '../nucleo/util';
import { DT_PRED, PASOS_PRED } from './fisica';

const memoria = new WeakMap<Jugador, { tDec: number; dir: THREE.Vector3; corrida: number; desvio: THREE.Vector2; tDesvio: number }>();
function mem(j: Jugador) {
  let m = memoria.get(j);
  if (!m) {
    m = { tDec: azar(0, 0.4), dir: new THREE.Vector3(direccion(j.eq), 0, 0), corrida: 0, desvio: new THREE.Vector2(), tDesvio: 0 };
    memoria.set(j, m);
  }
  return m;
}

const RUIDO = { facil: 1.7, normal: 1, dificil: 0.55 };

// Puesto táctico del jugador según dónde está la pelota y si su equipo ataca.
export function posicionFormacion(p: Partido, j: Jugador, ataque: boolean): THREE.Vector3 {
  const dir = direccion(j.eq);
  const b = p.pelota.pos;
  const bxa = clamp((b.x * dir) / HL, -1, 1);
  const bza = clamp(b.z / HW, -1, 1);
  // el bloque se corre con la pelota, pero cada uno conserva su línea y su banda
  let xa = j.puesto.x * 0.72 + bxa * 0.48 + (ataque ? 0.2 : -0.02);
  let za = j.puesto.z * (ataque ? 1.08 : 0.8) + bza * 0.22;
  const m = mem(j);
  xa += m.desvio.x;
  za += m.desvio.y;
  if (j.puesto.pos === 'DEF') xa = Math.min(xa, bxa + (ataque ? 0.05 : -0.04));
  xa = clamp(xa, -0.92, 0.88);
  za = clamp(za, -0.93, 0.93);
  return new THREE.Vector3(xa * HL * dir, 0, za * HW);
}

function irA(j: Jugador, meta: THREE.Vector3, urgente: boolean, dt: number, mirar: THREE.Vector3, factor = 1) {
  const dx = meta.x - j.pos.x;
  const dz = meta.z - j.pos.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.35) {
    j.mover(0, 0, 0, dt, mirar);
    return;
  }
  let v = urgente ? j.vmax * (d > 8 ? 1.22 : 1.05) : Math.min(j.vmax * 0.9, d * 1.3);
  if (j.energia < 0.2) v = Math.min(v, j.vmax * 0.9);
  j.mover(dx / d, dz / d, v * factor, dt, mirar);
}

export function pensarEquipo(p: Partido, eq: number, dt: number) {
  const equipo = p.equipos[eq];
  const d = p.dueno;
  const rival = 1 - eq;
  const ataque = d ? d.eq === eq : !!(p.ultimoPase && p.ultimoPase.de.eq === eq && p.ultimoPase.t < 2.5);
  const defensa = !!d && d.eq === rival;
  const b = p.pelota.pos;
  const factor = eq === 1 ? { facil: 0.9, normal: 1, dificil: 1.06 }[p.dificultad] : 1;

  // balón parado: cada uno a su sitio
  if (p.fase === 'parado') {
    for (const j of equipo.jugadores) {
      if (j.expulsado || j.arquero || j === p.parado.ejecutor) continue;
      const meta = p.parado.meta(j);
      if (meta) irA(j, meta, true, dt, b, 1);
      else j.mover(0, 0, 0, dt, b);
    }
    return;
  }

  // ¿quién va a la pelota suelta?
  let cazador: Jugador | null = null;
  let presion: Jugador | null = null;
  let cobertura: Jugador | null = null;
  const candidatos = equipo.jugadores.filter((j) => !j.expulsado && !j.arquero && !j.controlado);
  if (!d) {
    const receptor = p.ultimoPase?.a;
    if (receptor && receptor.eq === eq && !receptor.controlado && p.ultimoPase!.t < 3) cazador = receptor;
    else {
      let mt = 99;
      for (const j of candidatos) {
        const t = p.intercepcion(j, 1.0).t;
        if (t < mt) {
          mt = t;
          cazador = j;
        }
      }
      // si yo controlo a uno que está más cerca, la IA no corre (salvo que yo esté lejos)
      if (eq === 0 && p.controlado && cazador) {
        const tu = p.intercepcion(p.controlado, 1.0).t;
        if (tu < mt - 0.2) cazador = null;
      }
    }
  } else if (defensa) {
    const frente = new THREE.Vector3(d.pos.x + direccion(d.eq) * 1.0, 0, d.pos.z);
    const orden = candidatos.map((j) => ({ j, t: j.tiempoA(frente.x, frente.z) })).sort((a, c) => a.t - c.t);
    presion = orden[0]?.j ?? null;
    cobertura = orden[1]?.j ?? null;
    if (eq === 0 && p.controlado && dist2(p.controlado.pos.x, p.controlado.pos.z, d.pos.x, d.pos.z) < 10) {
      cobertura = presion;
      presion = null;
    }
  }

  // los más adelantados (sin contar al que lleva la pelota) son los que entran al área en un centro
  const entranArea = d && d.eq === eq && p.enZonaCentro(d)
    ? equipo.jugadores.filter((o) => !o.expulsado && !o.arquero && o !== d && o.puesto.x > -0.3).sort((a, c) => c.puesto.x - a.puesto.x).slice(0, 4)
    : [];
  for (const j of equipo.jugadores) {
    if (j.expulsado || j.arquero || j.controlado || j === d) continue;
    const m = mem(j);
    m.tDesvio -= dt;
    if (m.tDesvio <= 0) {
      m.tDesvio = azar(2.5, 5);
      m.desvio.set(azar(-0.05, 0.05), azar(-0.06, 0.06));
      m.corrida = j.puesto.pos === 'DEL' && ataque && prob(0.4) ? azar(1.5, 3) : 0;
    }
    if (!j.libre) continue;
    if (j === cazador) {
      const i = p.intercepcion(j, 1.0);
      const esPase = p.ultimoPase?.a === j;
      if (esPase && dist2(i.x, i.z, j.pos.x, j.pos.z) < 2.5) j.mover(0, 0, 0, dt, b);
      else irA(j, new THREE.Vector3(i.x, 0, i.z), !esPase, dt, b, factor);
      continue;
    }
    if (j === presion && d && d.arquero && p.enManos) {
      // al arquero con la pelota en las manos no se le puede disputar: se espera a 5 m, cortando el saque
      const v = new THREE.Vector3(direccion(d.eq), 0, -d.pos.z * 0.04).normalize();
      irA(j, d.pos.clone().addScaledVector(v, 5.5), false, dt, b, factor);
      continue;
    }
    if (j === presion && d) {
      const bp = p.pelota.pos;
      const fr = new THREE.Vector3(bp.x + d.vel.x * 0.2, 0, bp.z + d.vel.z * 0.2);
      irA(j, fr, true, dt, b, factor);
      // barrida de la IA (pocas veces)
      const dist = dist2(j.pos.x, j.pos.z, b.x, b.z);
      const agres = eq === 1 ? { facil: 0.15, normal: 0.3, dificil: 0.45 }[p.dificultad] : 0.25;
      if (dist < 2.2 && dist > 0.9 && j.cdAccion <= 0 && prob(agres * dt)) p.barrer(j);
      continue;
    }
    // compañero por la banda: los de arriba entran al área (primer palo, punto penal, segundo palo, borde)
    if (d && d.eq === eq && p.enZonaCentro(d)) {
      const slot = entranArea.indexOf(j);
      if (slot >= 0) {
        const g = arcoRivalX(eq), s = direccion(eq), lz = Math.sign(d.pos.z) || 1;
        const slots = [[5.5, lz * 2.5], [10.5, -lz * 0.5], [7, -lz * 4.5], [17, lz * 1]];
        const [ax, z] = slots[slot];
        irA(j, new THREE.Vector3(g - s * ax + m.desvio.x * 10, 0, z + m.desvio.y * 10), true, dt, b, factor);
        continue;
      }
    }
    if (p.centroAereo && p.centroAereo.a === j) {
      irA(j, p.centroAereo.base, true, dt, b, factor);
      continue;
    }
    let meta = posicionFormacion(p, j, ataque);
    if (j === cobertura && d) {
      const g = arcoPropioX(eq);
      const v = new THREE.Vector3(g - d.pos.x, 0, -d.pos.z).normalize();
      meta = d.pos.clone().addScaledVector(v, 6);
    } else if (defensa) {
      // marca al rival más cercano de su zona
      let mejor: Jugador | null = null;
      let md = 11;
      for (const o of p.equipos[rival].jugadores) {
        if (o.expulsado || o.arquero || o === d) continue;
        const dd = dist2(o.pos.x, o.pos.z, meta.x, meta.z);
        if (dd < md) {
          md = dd;
          mejor = o;
        }
      }
      if (mejor) {
        const g = arcoPropioX(eq);
        const marca = mejor.pos.clone().add(new THREE.Vector3(Math.sign(g - mejor.pos.x) * 1.6, 0, -mejor.pos.z * 0.04));
        meta.lerp(marca, 0.55);
      }
    } else if (ataque && m.corrida > 0) {
      // desmarque hacia adelante
      m.corrida -= dt;
      meta.x += direccion(eq) * 9;
      meta.x = clamp(meta.x, -HL + 3, HL - 3);
    }
    // que no se amontonen
    for (const o of equipo.jugadores) {
      if (o === j || o.expulsado) continue;
      const dx = meta.x - o.pos.x;
      const dz = meta.z - o.pos.z;
      const dd = Math.hypot(dx, dz);
      if (dd < 4 && dd > 0.01) {
        meta.x += (dx / dd) * (4 - dd) * 0.5;
        meta.z += (dz / dd) * (4 - dd) * 0.5;
      }
    }
    irA(j, meta, false, dt, b, factor);
  }
}

// ------------------------------------------------------------------ portador de la IA
function lineaLibre(p: Partido, a: THREE.Vector3, bpos: THREE.Vector3, eq: number): number {
  const ax = bpos.x - a.x;
  const az = bpos.z - a.z;
  const L2 = ax * ax + az * az;
  let peor = 1;
  for (const o of p.equipos[1 - eq].jugadores) {
    if (o.expulsado) continue;
    const ox = o.pos.x - a.x;
    const oz = o.pos.z - a.z;
    const t = (ox * ax + oz * az) / L2;
    if (t < 0.05 || t > 1.05) continue;
    const perp = Math.abs(ax * oz - az * ox) / Math.sqrt(L2);
    peor = Math.min(peor, clamp((perp - 0.4) / 2.6, 0, 1));
  }
  return peor;
}

function libreDe(p: Partido, j: Jugador): number {
  let m = 12;
  for (const o of p.equipos[1 - j.eq].jugadores) {
    if (o.expulsado) continue;
    m = Math.min(m, dist2(o.pos.x, o.pos.z, j.pos.x, j.pos.z));
  }
  return m;
}

export function decidirPortador(p: Partido, j: Jugador, dt: number) {
  const m = mem(j);
  const dir = direccion(j.eq);
  if (p.enManos) {
    const manejaUsuario = j.eq === 0 && !p.demo && p.tToque < 12;
    if (!manejaUsuario) j.mover(0, 0, 0, dt, p.pelota.pos);
    if (j.cdAccion <= 0 && !manejaUsuario) repartirArquero(p, j);
    return;
  }
  m.tDec -= dt;
  // por la banda: la IA mete el centro si hay alguien en el área
  if (!j.arquero && p.enZonaCentro(j) && j.cdAccion <= 0 && m.tDec <= 0) {
    const obj = p.mejorCabeceador(j);
    const s = direccion(j.eq);
    const fondo = (arcoRivalX(j.eq) - j.pos.x) * s < 18;
    if (obj && prob(fondo ? 0.75 : 0.35)) {
      p.centro(j, obj);
      return;
    }
  }
  // arquero con la pelota en los pies (pase atrás): controla y la toca a un compañero
  if (j.arquero) {
    j.mover(0, 0, 0, dt, p.pelota.pos);
    if (m.tDec <= 0 && j.cdToque <= 0) {
      m.tDec = azar(0.5, 0.9);
      if (p.tToque > 0.45) repartirArquero(p, j);
    }
    return;
  }
  // saque del medio: el que recibe el primer toque la juega para atrás
  if (p.pasoAtras === j && j.cdToque <= 0 && p.tToque > 0.25) {
    p.pasoAtras = null;
    const atras = p.equipos[j.eq].jugadores
      .filter((c) => c !== j && !c.expulsado && !c.arquero && (c.pos.x - j.pos.x) * dir < -3)
      .sort((a, b) => dist2(a.pos.x, a.pos.z, j.pos.x, j.pos.z) - dist2(b.pos.x, b.pos.z, j.pos.x, j.pos.z));
    if (atras[0]) {
      p.pasarA(j, atras[0], 'raso');
      return;
    }
  }
  const ruido = RUIDO[p.dificultad] * (j.eq === 0 ? 1 : 1);
  if (m.tDec <= 0 && j.libre && j.cdToque <= 0) {
    m.tDec = azar(0.28, 0.55) * (p.dificultad === 'facil' ? 1.4 : 1);
    const gx = arcoRivalX(j.eq);
    const dg = dist2(j.pos.x, j.pos.z, gx, 0);
    const presion = libreDe(p, j);
    let mejor = { s: -9, hacer: () => {} };
    const op = (s: number, hacer: () => void) => {
      s += gauss() * 0.28 * ruido;
      if (s > mejor.s) mejor = { s, hacer };
    };
    // remate
    if (dg < 30) {
      let s = (1 - dg / 30) * 3.0 + (dg < 20 ? 1.1 : 0) - (Math.abs(j.pos.z) > 16 ? 0.6 : 0);
      if (presion < 1.4) s -= 0.2;
      op(s, () => p.rematar(j, clamp(0.5 + dg / 50, 0.5, 0.9), null));
    }
    // pases
    const xa = (j.pos.x * dir) / HL;
    const banda = xa > 0.62 && Math.abs(j.pos.z) > HW * 0.45;
    for (const c of p.equipos[j.eq].jugadores) {
      if (c === j || c.expulsado) continue;
      const d = dist2(c.pos.x, c.pos.z, j.pos.x, j.pos.z);
      if (d < 5 || d > 46) continue;
      if (c.arquero && presion > 3) continue;
      const avance = ((c.pos.x - j.pos.x) * dir) / 30;
      const libre = Math.min(8, libreDe(p, c)) / 8;
      const linea = lineaLibre(p, j.pos, c.pos, j.eq);
      const enArea = Math.abs(arcoRivalX(j.eq) - c.pos.x) < 17 && Math.abs(c.pos.z) < 18;
      const sR = avance * 1.9 + libre * 0.7 + linea * 1.2 - d / 55 - (d > 30 ? 0.6 : 0) - (presion < 2 ? 0 : 0.35) - (avance < -0.1 ? 0.35 : 0);
      op(sR, () => p.pasarA(j, c, 'raso'));
      if (d > 14) {
        let sG = avance * 1.6 + libre * 1.0 - d / 90 - 0.4 + (linea < 0.3 ? 0.4 : 0);
        if (banda && enArea) sG += 0.9; // centro al área
        op(sG, () => p.pasarA(j, c, banda && enArea ? 'curva' : 'largo'));
      }
    }
    // conducir
    const espacio = espacioAdelante(p, j);
    op(0.75 + Math.min(10, espacio) / 10 * 1.1 - (presion < 1.6 ? 0.5 : 0), () => {
      m.dir.copy(direccionConduccion(p, j));
      m.tDec = azar(0.6, 1.0); // si conduce, sigue conduciendo un rato
    });
    mejor.hacer();
    // finta si un rival está encima
    if (presion < 2.0 && j.cdAccion <= 0 && prob(j.d.regate / 260)) p.finta(j, direccionConduccion(p, j));
  }
  if (p.dueno === j && j.libre) {
    const sprint = espacioAdelante(p, j) > 6;
    const v = j.vmax * (sprint ? 1.08 : 0.82) * (j.eq === 1 ? { facil: 0.9, normal: 1, dificil: 1.05 }[p.dificultad] : 1);
    const d = m.dir;
    // no salirse de la cancha
    if (Math.abs(j.pos.z + d.z * 3) > HW - 2) d.z *= -0.5;
    if ((j.pos.x + d.x * 3) * dir > HL - 1) d.x = 0;
    d.normalize();
    j.mover(d.x, d.z, v, dt);
  }
}

function espacioAdelante(p: Partido, j: Jugador): number {
  const dir = direccion(j.eq);
  let m = 15;
  for (const o of p.equipos[1 - j.eq].jugadores) {
    if (o.expulsado) continue;
    const dx = (o.pos.x - j.pos.x) * dir;
    if (dx < -1) continue;
    const d = dist2(o.pos.x, o.pos.z, j.pos.x, j.pos.z);
    if (Math.abs(o.pos.z - j.pos.z) < 4 + dx * 0.5) m = Math.min(m, d);
  }
  return m;
}

function direccionConduccion(p: Partido, j: Jugador): THREE.Vector3 {
  const gx = arcoRivalX(j.eq);
  const v = new THREE.Vector3(gx - j.pos.x, 0, -j.pos.z * 0.5).normalize();
  for (const o of p.equipos[1 - j.eq].jugadores) {
    if (o.expulsado) continue;
    const dx = j.pos.x - o.pos.x;
    const dz = j.pos.z - o.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 7 && d > 0.01) {
      v.x += (dx / d) * (7 - d) * 0.12;
      v.z += (dz / d) * (7 - d) * 0.25;
    }
  }
  return v.normalize();
}

function repartirArquero(p: Partido, arq: Jugador) {
  const companeros = p.equipos[arq.eq].jugadores.filter((c) => c !== arq && !c.expulsado);
  let mejor: Jugador | null = null;
  let ms = -9;
  let tipo: 'raso' | 'largo' = 'raso';
  for (const c of companeros) {
    const d = dist2(c.pos.x, c.pos.z, arq.pos.x, arq.pos.z);
    const libre = libreDe(p, c);
    const sCorto = d < 32 && libre > 7 ? libre / 10 + 0.5 - d / 60 : -9;
    const sLargo = d > 30 && d < 60 ? libre / 12 + 0.4 + ((c.pos.x * direccion(arq.eq)) / HL) * 0.5 : -9;
    if (sCorto + gauss() * 0.2 > ms) { ms = sCorto; mejor = c; tipo = 'raso'; }
    if (sLargo + gauss() * 0.2 > ms) { ms = sLargo; mejor = c; tipo = 'largo'; }
  }
  if (!mejor) mejor = companeros[Math.floor(Math.random() * companeros.length)];
  p.enManos = false;
  arq.cambiar('libre');
  p.pasarA(arq, mejor, tipo, false);
}

// ------------------------------------------------------------------ arquero
const reaccion = new WeakMap<Jugador, number>();

export function arqueroPensar(p: Partido, arq: Jugador, dt: number) {
  if (arq.expulsado || p.fase !== 'juego' || arq.controlado) return;
  if (p.dueno === arq) return;
  if (!arq.libre && arq.estado !== 'estirada') return;
  const g = arcoPropioX(arq.eq);
  const s = Math.sign(g);
  const b = p.pelota.pos;
  const v = p.pelota.vel;

  // ¿remate hacia mi arco?
  const deRival = !p.ultimoToque || p.ultimoToque.eq !== arq.eq;
  if (!p.dueno && v.x * s > 5 && !p.decision && deRival) {
    for (let i = 0; i < PASOS_PRED; i++) {
      const x = p.tray[i * 3];
      if ((x - arq.pos.x) * s < 0) continue;
      const y = p.tray[i * 3 + 1];
      const z = p.tray[i * 3 + 2];
      const t = (i + 1) * DT_PRED;
      if (Math.abs(z) > ARCO_MEDIO + 1.4 || y > ARCO_ALTO + 1.0) break;
      const dz = z - arq.pos.z;
      const reac = clamp(0.3 - arq.d.porteria / 450, 0.08, 0.3);
      const alcance = 0.9 + clamp((t - reac) * 6.8, 0, 3.0);
      const rap = v.length();
      const rivalUsuario = arq.eq === 1;
      const ajuste = rivalUsuario ? { facil: 0.78, normal: 1, dificil: 1.15 }[p.dificultad] : { facil: 1.12, normal: 1, dificil: 0.92 }[p.dificultad];
      const pSalvar = clamp((0.55 + arq.d.porteria / 250 - Math.abs(dz) / 12 - Math.max(0, rap - 22) / 60 - (y > 1.9 ? 0.08 : 0)) * ajuste, 0.1, 0.92);
      const vaAdentro = Math.abs(z) < ARCO_MEDIO + 0.2 && y < ARCO_ALTO + 0.1;
      const posible = Math.abs(dz) <= alcance && y < 2.8;
      p.decision = { salvar: vaAdentro && posible && prob(pSalvar), z, y, t, atrapa: rap < 21 && Math.abs(dz) < 1.4 && prob(0.6), resuelta: false };
      reaccion.set(arq, reac);
      break;
    }
  }
  const dcs = p.decision;
  if (dcs && !dcs.resuelta && v.x * s > 0) {
    const r = (reaccion.get(arq) ?? 0.2) - dt;
    reaccion.set(arq, r);
    if (r <= 0 && arq.libre) {
      const dz = dcs.z - arq.pos.z;
      const tiempo = Math.max(0.22, dcs.t - 0.2);
      const meta = dcs.salvar ? dz : dz * 0.62;
      if (Math.abs(dz) > 0.85) {
        arq.cambiar('estirada');
        const localX = new THREE.Vector3(Math.cos(arq.ang), 0, -Math.sin(arq.ang));
        arq.ladoEstirada = Math.sign(localX.z * dz) || 1;
        arq.vel.set(0, 0, clamp(meta / tiempo, -7.5, 7.5));
        if (dcs.y > 1.3) arq.saltar(Math.min(4.2, dcs.y * 1.7));
        else arq.saltar(1.4);
      } else {
        arq.vel.set(0, 0, clamp(meta / tiempo, -4, 4));
        if (dcs.y > 1.7) arq.saltar(3);
      }
    }
    return;
  }
  if (!arq.libre) return;

  // sale a buscar pelotas sueltas en su área o centros que caen en el área chica
  if (!p.dueno && enArea(b.x, b.z, g)) {
    const i = p.intercepcion(arq, 2.4);
    let mejorRival = 99;
    for (const o of p.equipos[1 - arq.eq].jugadores) if (!o.expulsado) mejorRival = Math.min(mejorRival, p.intercepcion(o, 1.0).t);
    if (i.t < mejorRival + 0.2 && Math.abs(i.x - g) < 16) {
      irA(arq, new THREE.Vector3(i.x, 0, i.z), true, dt, b);
      return;
    }
  }
  // ubicación: entre la pelota y el centro del arco
  const db = dist2(b.x, b.z, g, 0);
  const r = clamp(db * 0.11, 0.6, 4.6);
  const vx = b.x - g;
  const vz = b.z;
  const L = Math.hypot(vx, vz) || 1;
  const meta = new THREE.Vector3(g + (vx / L) * r, 0, clamp((vz / L) * r * 1.6, -ARCO_MEDIO + 0.4, ARCO_MEDIO - 0.4));
  irA(arq, meta, db < 30, dt, b);
}
