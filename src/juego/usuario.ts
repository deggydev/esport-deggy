import * as THREE from 'three';
import type { Partido } from './partido';
import type { Jugador } from './jugador';
import { tecla } from '../nucleo/entrada';
import { dist2, clamp } from '../nucleo/util';
import { ARCO_MEDIO, arcoRivalX, HL, AREA_FONDO, AREA_MEDIO } from './cancha';

// Compañero al que va el pase según la dirección de las flechas (la flecha amarilla lo marca).
export function elegirCompanero(p: Partido, j: Jugador, aim: THREE.Vector3, tipo: 'raso' | 'largo'): Jugador | null {
  let mejor: Jugador | null = null;
  let ms = -9;
  const a = Math.atan2(aim.x, aim.z);
  for (const c of p.equipos[j.eq].jugadores) {
    if (c === j || c.expulsado) continue;
    const dx = c.pos.x - j.pos.x;
    const dz = c.pos.z - j.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 3) continue;
    let da = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - a), Math.cos(Math.atan2(dx, dz) - a)));
    const limite = tipo === 'raso' ? 1.0 : 0.75;
    if (da > limite) continue;
    let libre = 12;
    for (const o of p.equipos[1 - j.eq].jugadores) if (!o.expulsado) libre = Math.min(libre, dist2(o.pos.x, o.pos.z, c.pos.x, c.pos.z));
    let s = Math.cos(da) * 2.2 - (da / limite) * 0.6 + Math.min(libre, 8) / 8 * 0.35;
    if (tipo === 'raso') s -= Math.abs(d - 15) / 28 + (d > 38 ? 1 : 0);
    else s += Math.min(d, 48) / 48 * 0.9 - (d < 16 ? 1 : 0);
    if (c.arquero) s -= 0.8;
    da = 0;
    if (s > ms) {
      ms = s;
      mejor = c;
    }
  }
  return mejor;
}

let ultimoDuenoEq = -1;
let tAuto = 0; // espera entre cambios automáticos
let tSinFlecha = 0;
let ciclo: Jugador[] = []; // orden para cambiar con F / Q sin pelota
let iCiclo = 0;
let tCiclo = 9;
let tW = 0; // cuánto se mantiene W
let barrioW = false;

// Qué tan bien ubicado está cada compañero para ir a quitarle la pelota al rival (menor = mejor).
function puntajeDefensa(p: Partido, j: Jugador): number {
  const d = p.dueno;
  const b = p.pelota.pos;
  const ox = d ? d.pos.x + d.vel.x * 0.4 : b.x;
  const oz = d ? d.pos.z + d.vel.z * 0.4 : b.z;
  let s = j.tiempoA(ox, oz);
  // el rival ataca hacia -x: el que quedó detrás de él ya no llega a tiempo
  if (d && d.eq === 1) s += j.pos.x > d.pos.x + 0.3 ? 0.9 : -0.3;
  if (!j.libre || j.aturdido > 0 || j.cdToque > 0) s += 2.0; // caído, recién burlado o recién la perdió
  return s;
}

function ordenDefensa(p: Partido): Jugador[] {
  return p.equipos[0].jugadores
    .filter((j) => !j.expulsado && !j.arquero)
    .map((j) => ({ j, s: puntajeDefensa(p, j) }))
    .sort((a, b) => a.s - b.s)
    .map((x) => x.j);
}

// Mi arquero la tiene en las manos: flechas eligen a quién, Q la lanza con la mano, A despeje largo.
function manejarArquero(p: Partido, arq: Jugador, dt: number) {
  const f = p.hud.flechasMundo(p);
  const hayFlecha = f.lengthSq() > 0.01;
  const aim = hayFlecha ? f.clone() : new THREE.Vector3(1, 0, 0);
  // con las flechas camina dentro de su área (para desmarcarse) y apunta hacia donde va
  if (hayFlecha) {
    const vel = tecla.abajo('Space') || tecla.abajo('ShiftLeft') || tecla.abajo('ShiftRight') ? 5.2 : 3.4;
    arq.mover(f.x, f.z, vel, dt);
    const gx = -HL; // mi arco (equipo 0 defiende -x)
    const nx = arq.pos.x + arq.vel.x * dt, nz = arq.pos.z + arq.vel.z * dt;
    if (nx > gx + AREA_FONDO - 0.6 || nx < gx + 0.3) arq.vel.x = 0;
    if (Math.abs(nz) > AREA_MEDIO - 0.6) arq.vel.z = 0;
    arq.ang = Math.atan2(aim.x, aim.z);
  } else arq.mover(0, 0, 0, dt);
  let obj = elegirCompanero(p, arq, aim, 'raso');
  if (!obj) {
    let md = 1e9;
    for (const j of p.equipos[0].jugadores) {
      if (j === arq || j.expulsado) continue;
      const d = dist2(j.pos.x, j.pos.z, arq.pos.x, arq.pos.z);
      if (d < md) { md = d; obj = j; }
    }
  }
  p.objetivoPase = obj;
  p.candidatoCambio = null;
  if (arq.cdAccion > 0.4) return; // recién atajó
  if (tecla.pulsada('KeyQ') && obj) {
    p.saqueMano(arq, obj);
    p.objetivoPase = null;
  } else if (tecla.pulsada('KeyA')) {
    p.despejeArquero(arq, aim, elegirCompanero(p, arq, aim, 'largo'));
    p.objetivoPase = null;
  }
}

export function controlarUsuario(p: Partido, dt: number) {
  if (p.dueno && p.dueno.eq === 0 && p.dueno.arquero && p.enManos) {
    manejarArquero(p, p.dueno, dt);
    ultimoDuenoEq = 0;
    return;
  }
  const dEq = p.dueno ? p.dueno.eq : -1;
  tAuto -= dt;
  tCiclo += dt;
  // al perder la pelota, paso al compañero mejor ubicado para recuperarla (no al que la perdió)
  if (dEq === 1 && ultimoDuenoEq !== 1) {
    const mejor = ordenDefensa(p)[0];
    if (mejor) p.cambiarControl(mejor);
    tAuto = 1.0;
  }
  ultimoDuenoEq = dEq;
  if (p.hud.flechasMundo(p).lengthSq() > 0.01) tSinFlecha = 0;
  else tSinFlecha += dt;
  const yo = p.controlado;
  if (dEq === 1 && tAuto <= 0 && yo) {
    const d = p.dueno!;
    const mejor = ordenDefensa(p)[0];
    if (mejor && mejor !== yo) {
      const dif = puntajeDefensa(p, yo) - puntajeDefensa(p, mejor);
      // me dejaron atrás (el rival ya me pasó): cambio aunque esté apretando flechas
      const meDejaron = yo.pos.x > d.pos.x + 1.2 && dist2(yo.pos.x, yo.pos.z, d.pos.x, d.pos.z) > 1.8;
      if ((meDejaron && dif > 0.25) || (tSinFlecha > 0.3 && dif > 0.7) || dif > 1.8) {
        p.cambiarControl(mejor);
        tAuto = 0.9;
      }
    }
  }
  // el rival pasa la pelota: tomo al que mejor llega a cortar o a marcar al que recibe
  const up = p.ultimoPase;
  if (!p.dueno && up && up.de.eq === 1 && up.t < 0.05 && tAuto <= 0.5) {
    let mejor: Jugador | null = null;
    let mt = 99;
    for (const j of p.equipos[0].jugadores) {
      if (j.expulsado || j.arquero) continue;
      const t = p.intercepcion(j, 1.0).t + (j.libre ? 0 : 1.5);
      if (t < mt) { mt = t; mejor = j; }
    }
    if (mejor && mejor !== yo) {
      p.cambiarControl(mejor);
      tAuto = 0.9;
    }
  }
  // quién sería el siguiente con F / Q (se marca con un triángulo blanco)
  if (p.dueno !== yo) {
    if (tCiclo > 1.4 || !ciclo.length) p.candidatoCambio = ordenDefensa(p).find((j) => j !== yo) ?? null;
    else p.candidatoCambio = ciclo[(iCiclo + 1) % ciclo.length] ?? null;
  } else p.candidatoCambio = null;

  let c = p.controlado;
  if (!c || c.expulsado || c.arquero) {
    cambiarAlMejor(p);
    c = p.controlado;
    if (!c) return;
  }
  // si le acaban de pasar, las flechas que venías apretando no lo hacen escapar:
  // solo una flecha nueva (o recibir la pelota) le devuelve el control
  const meVan = !p.dueno && p.ultimoPase?.a === c && p.ultimoPase.t < 3;
  if (!meVan) c.esperaPase = false;
  if (c.esperaPase && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => tecla.pulsada(k))) c.esperaPase = false;
  const f = c.esperaPase ? new THREE.Vector3() : p.hud.flechasMundo(p);
  const hayFlecha = f.lengthSq() > 0.01;
  const sprint = tecla.abajo('Space') || tecla.abajo('ShiftLeft') || tecla.abajo('ShiftRight');
  const lenta = tecla.abajo('KeyC');
  const tiene = p.dueno === c && !p.enManos;
  const aim = hayFlecha ? f.clone() : c.frente;

  p.objetivoPase = tiene ? elegirCompanero(p, c, aim, 'raso') : null;

  // machacar D: más chance de ganar el cabezazo
  if (tecla.pulsada('KeyD')) {
    c.insistencia = Math.min(1.6, c.insistencia + 0.35);
    c.tUltimoD = 0;
  }

  // movimiento
  let dx = f.x;
  let dz = f.z;
  const ca = p.centroAereo;
  if (ca && ca.a === c && !tiene && !p.dueno) {
    // centro para mí: corro al punto donde llega a la cabeza (las flechas lo corrigen)
    const meta = ca.base.clone();
    if (hayFlecha) meta.addScaledVector(f, 2.5);
    const vx = meta.x - c.pos.x, vz = meta.z - c.pos.z;
    const L = Math.hypot(vx, vz);
    if (L > 0.5) { dx = vx / L; dz = vz / L; } else { dx = 0; dz = 0; }
  } else if (!hayFlecha && !tiene && !p.dueno) {
    // corre solo a recibir el pase o a la caída de un centro (si machaca D)
    if (meVan || c.tUltimoD < 0.8) {
      const i = c.tUltimoD < 0.8 ? p.puntoCaida() : (() => { const r = p.intercepcion(c, 1.2); return new THREE.Vector3(r.x, 0, r.z); })();
      const vx = i.x - c.pos.x;
      const vz = i.z - c.pos.z;
      const L = Math.hypot(vx, vz);
      if (L > 0.4) {
        dx = vx / L;
        dz = vz / L;
      }
      if (meVan && L < 2.5) { dx = 0; dz = 0; } // ya está en la línea: espera y recibe
    }
  }
  if (c.presionAuto > 0) {
    c.presionAuto -= dt;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => tecla.pulsada(k)) || tiene) c.presionAuto = 0;
    else {
      const d = p.dueno && p.dueno.eq !== c.eq ? p.dueno : null;
      const i = d ? new THREE.Vector3(d.pos.x + d.vel.x * 0.3, 0, d.pos.z + d.vel.z * 0.3) : (() => { const r = p.intercepcion(c, 1.2); return new THREE.Vector3(r.x, 0, r.z); })();
      const vx = i.x - c.pos.x;
      const vz = i.z - c.pos.z;
      const L = Math.hypot(vx, vz);
      if (L > 0.5) { dx = vx / L; dz = vz / L; }
    }
  }
  const mov = Math.hypot(dx, dz) > 0.01;
  let v = 0;
  if (mov && c.presionAuto > 0) v = c.vmax * 1.2;
  else if (mov && c.esperaPase) v = c.vmax * 0.8;
  else if (mov) {
    if (tiene) v = sprint && c.energia > 0.05 ? c.vmax * 1.17 : lenta ? c.vmax * 0.5 : c.vmax * 0.88;
    else v = sprint && c.energia > 0.05 ? c.vmax * 1.27 : c.vmax * 0.95;
  }
  c.mover(dx, dz, v, dt, mov ? undefined : p.pelota.pos);

  // acciones
  if (tiene) {
    if (tecla.pulsada('KeyQ')) {
      if (p.objetivoPase) p.pasarA(c, p.objetivoPase, 'raso');
      else p.pasarEspacio(c, aim, 'raso');
      return;
    }
    if (tecla.pulsada('KeyA') && p.enZonaCentro(c)) {
      p.centro(c, p.mejorCabeceador(c, hayFlecha ? f : undefined));
      return;
    }
    if (tecla.pulsada('KeyA')) {
      const obj = elegirCompanero(p, c, aim, 'largo');
      if (obj) p.pasarA(c, obj, 'largo');
      else p.pasarEspacio(c, aim, 'largo');
      return;
    }
    if (tecla.pulsada('KeyS')) {
      const obj = p.objetivoPase ?? elegirCompanero(p, c, aim, 'largo');
      if (obj) p.pasarA(c, obj, 'curva');
      else p.pasarEspacio(c, aim, 'curva');
      return;
    }
    if (tecla.pulsada('KeyE')) {
      p.tiroDirigido(c, aim);
      return;
    }
    if (tecla.pulsada('KeyW')) {
      p.hacerLujo(c, hayFlecha ? f : new THREE.Vector3());
    }
    if (tecla.abajo('KeyR')) p.carga = clamp(tecla.duracion('KeyR') / 0.9, 0.15, 1);
    if (tecla.soltada('KeyR') && p.carga > 0) {
      const gx = arcoRivalX(c.eq);
      let lado: number | null = null;
      if (Math.abs(f.z) > 0.35) lado = Math.sign(f.z) * (ARCO_MEDIO - 0.55);
      void gx;
      p.rematar(c, p.carga, lado);
      p.carga = 0;
      return;
    }
  } else {
    p.carga = 0;
    // W: toque corto = quite de pie (o correr a presionar / cortar el pase); mantenida = carretilla
    if (tecla.pulsada('KeyW')) { tW = 0; barrioW = false; }
    if (tecla.abajo('KeyW')) {
      tW += dt;
      if (!barrioW && tW > 0.22) { p.barrer(c); barrioW = true; }
    }
    if (tecla.soltada('KeyW') && !barrioW) p.quitar(c);
    if (tecla.pulsada('KeyD')) {
      const b = p.pelota.pos;
      const cerca = dist2(b.x, b.z, c.pos.x, c.pos.z) < 4 && b.y > 0.8;
      if (!cerca && c.libre && c.salto <= 0) {
        c.cambiar('cabezazo');
        c.saltar(2.6);
      }
    }
    // F (o Q sin pelota): cambia de jugador; si vuelves a apretar enseguida, pasa al siguiente más cercano
    if (tecla.pulsada('KeyF') || tecla.pulsada('KeyQ')) {
      if (tCiclo > 1.4) {
        ciclo = ordenDefensa(p).filter((j) => j !== c);
        iCiclo = 0;
      } else iCiclo = (iCiclo + 1) % Math.max(1, ciclo.length);
      const sig = ciclo[iCiclo];
      if (sig) p.cambiarControl(sig);
      tCiclo = 0;
      tAuto = 1.2; // no pisar la elección del usuario
    }
  }
}

// Cambia al compañero mejor ubicado para llegar a la pelota.
export function cambiarAlMejor(p: Partido, distinto = false) {
  let mejor: Jugador | null = null;
  let mt = 99;
  for (const j of p.equipos[0].jugadores) {
    if (j.expulsado || j.arquero) continue;
    if (distinto && j === p.controlado) continue;
    const t = p.intercepcion(j, 1.0).t;
    if (t < mt) {
      mt = t;
      mejor = j;
    }
  }
  if (mejor) p.cambiarControl(mejor);
}
