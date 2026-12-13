import * as THREE from 'three';
import type { Partido, TipoParado } from './partido';
import type { Jugador } from './jugador';
import { posicionFormacion } from './ia';
import { elegirCompanero } from './usuario';
import { resolverGlobo, resolverTiro } from './fisica';
import { tecla, raton } from '../nucleo/entrada';
import { motor } from '../nucleo/motor';
import { narrador } from './narrador';
import { audio } from '../nucleo/audio';
import { clamp, azar, prob, dist2, elegir, gauss, anguloDif } from '../nucleo/util';
import { HL, HW, ARCO_MEDIO, ARCO_ALTO, CIRCULO, PUNTO_PENAL, AREA_FONDO, RADIO_PELOTA as R, direccion, arcoRivalX } from './cancha';

type Especial = 'penal' | 'libre';
type Etapa = 'prep' | 'apuntar' | 'barra' | 'elegir' | 'listo';

const AYUDA: Record<TipoParado, string> = {
  saque: 'SAQUE DEL MEDIO · Q toca para tu compañero y luego juegas',
  lateral: 'SAQUE LATERAL · flechas eligen a quién · Q saque corto · A saque largo',
  corner: 'CÓRNER · flechas eligen a quién · S centro con curva · A centro alto · Q corto',
  arco: '',
  libre: 'TIRO LIBRE · Q pase · A pase largo · S bombeado · E remate',
};

export class BalonParado {
  ejecutor: Jugador | null = null;
  tipo: TipoParado = 'saque';
  eq = 0;
  private compSaque: Jugador | null = null;
  private metas = new Map<Jugador, THREE.Vector3>();
  private t = 0;
  permiteControl = false;
  // penal / tiro libre directo
  especial: Especial = 'penal';
  etapa: Etapa = 'prep';
  private calif = 'IA';
  private carrera: { obj: THREE.Vector3; err: number; fase: 'atras' | 'espera' | 'corre'; t: number; desde: THREE.Vector3 } | null = null;
  private te = 0;
  objetivo = new THREE.Vector3(0, 1.2, 0); // en el arco (x = línea, y, z)
  private ratonPrevio = { x: -1, y: -1 };
  barraPos = 0;
  private barraDir = 1;
  verde = 0.5;
  private ancho = 0.1;
  private eligeLado = 0; // arquero del usuario en penal: -1 / 0 / 1 (lado en z)
  private barrera: Jugador[] = [];

  constructor(private p: Partido) {}

  meta(j: Jugador) {
    return this.metas.get(j);
  }

  private limpiar() {
    const p = this.p;
    p.soltarPelota();
    p.decision = null;
    p.tiroEnCurso = null;
    p.ultimoPase = null;
    p.carga = 0;
    p.objetivoPase = null;
    this.metas.clear();
    this.carrera = null;
    for (const j of p.campo) {
      j.modelo.concentrado = false;
      j.modelo.clipEspera(null);
    }
    this.barrera = [];
    for (const j of p.campo) {
      j.cambiar('libre');
      j.vel.set(0, 0, 0);
      j.salto = 0;
      j.vSalto = 0;
      j.estadoForzado = null;
    }
  }

  private teletransportar(mirar: THREE.Vector3) {
    for (const [j, m] of this.metas) {
      j.pos.copy(m);
      j.ang = Math.atan2(mirar.x - j.pos.x, mirar.z - j.pos.z);
    }
  }

  private arquerosAlArco(excepto?: Jugador) {
    for (const eq of this.p.equipos) {
      const a = eq.arquero;
      if (a === excepto) continue;
      this.metas.set(a, new THREE.Vector3(-HL * direccion(eq.idx) + direccion(eq.idx) * 0.6, 0, 0));
    }
  }

  // ------------------------------------------------------------------ balón parado común
  preparar(tipo: TipoParado, eq: number, x: number, z: number) {
    const p = this.p;
    this.limpiar();
    this.tipo = tipo;
    this.eq = eq;
    this.t = 0;
    p.fase = 'parado';
    p.tFase = 0;
    const s = direccion(eq);
    const bola = new THREE.Vector3(x, R, z);
    if (tipo === 'corner') bola.set(Math.sign(x) * (HL - 0.35), R, Math.sign(z) * (HW - 0.35));
    if (tipo === 'lateral') bola.set(x, R, Math.sign(z) * (HW + 0.3));
    p.pelota.colocar(bola.x, bola.z);

    // todos a su puesto táctico con la pelota ahí
    for (const j of p.campo) {
      if (j.expulsado || j.arquero) continue;
      this.metas.set(j, posicionFormacion(p, j, j.eq === eq));
    }
    this.arquerosAlArco();
    const eqA = p.equipos[eq];
    const eqD = p.equipos[1 - eq];
    let ejecutor: Jugador;
    if (tipo === 'saque') {
      for (const [j, m] of this.metas) {
        const d = direccion(j.eq);
        // posición de la alineación, en su propia mitad
        m.set(j.puesto.x * HL * 0.88 * d, 0, j.puesto.z * HW * 0.82);
        m.x = d > 0 ? Math.min(m.x, -0.8) : Math.max(m.x, 0.8);
        if (j.eq !== eq) {
          const dc = Math.hypot(m.x, m.z);
          if (dc < CIRCULO + 0.6) m.multiplyScalar((CIRCULO + 0.8) / Math.max(dc, 0.1));
        }
      }
      ejecutor = eqA.jugadores[10]?.expulsado ? eqA.activos[eqA.activos.length - 1] : eqA.jugadores[10];
      const comp = eqA.jugadores[9];
      this.compSaque = comp && comp !== ejecutor && !comp.expulsado ? comp : null;
      // el compañero al lado de la pelota para el primer toque
      if (this.compSaque) this.metas.set(this.compSaque, new THREE.Vector3(-s * 0.3, 0, 2.0));
      this.metas.set(ejecutor, new THREE.Vector3(-s * 0.45, 0, 0));
    } else if (tipo === 'arco') {
      ejecutor = eqA.arquero;
      this.metas.set(ejecutor, new THREE.Vector3(bola.x - s * 0.5, 0, bola.z));
      for (const [j, m] of this.metas) {
        if (j.eq !== eq || j.arquero) continue;
        m.x = clamp(m.x, -HL + 20, HL - 20);
      }
      for (const [j, m] of this.metas) if (j.eq !== eq && !j.arquero && Math.abs(m.x - bola.x) < AREA_FONDO + 2) m.x = bola.x + s * (AREA_FONDO + 3);
    } else if (tipo === 'corner') {
      const gx = arcoRivalX(eq);
      const sz = Math.sign(bola.z);
      const g = Math.sign(gx);
      const puntos = [
        new THREE.Vector3(gx - g * 6, 0, sz * 2.5),
        new THREE.Vector3(gx - g * 11, 0, -sz * 0.5),
        new THREE.Vector3(gx - g * 5, 0, -sz * 3.2),
        new THREE.Vector3(gx - g * 8, 0, sz * 5.5),
        new THREE.Vector3(gx - g * 17, 0, -sz * 6),
      ];
      const atacantes = eqA.jugadores.filter((j) => !j.expulsado && !j.arquero).sort((a, b) => b.d.tiro + b.d.defensa * 0.3 - (a.d.tiro + a.d.defensa * 0.3));
      ejecutor = eqA.jugadores.filter((j) => !j.expulsado && !j.arquero).sort((a, b) => b.d.pase - a.d.pase)[0];
      const enArea = atacantes.filter((j) => j !== ejecutor).slice(0, puntos.length);
      enArea.forEach((j, i) => this.metas.set(j, puntos[i].clone()));
      // defensores: marcan a cada atacante y uno al primer palo
      const defs = eqD.jugadores.filter((j) => !j.expulsado && !j.arquero);
      enArea.forEach((a, i) => {
        const d = defs[i];
        if (d) this.metas.set(d, puntos[i].clone().add(new THREE.Vector3(g * 0.9, 0, 0)));
      });
      if (defs[enArea.length]) this.metas.set(defs[enArea.length], new THREE.Vector3(gx - g * 0.7, 0, sz * 3.4));
      this.metas.set(ejecutor, new THREE.Vector3(bola.x + Math.sign(bola.x) * 0.4, 0, bola.z + sz * 0.4));
      p.equipos[eq].stats.corners++;
      narrador.decir('corner', p.vars(null, null, eq), 2, 6);
    } else {
      // lateral o tiro libre indirecto: el más cercano saca
      ejecutor = eqA.jugadores.filter((j) => !j.expulsado && !j.arquero).sort((a, b) => dist2(a.pos.x, a.pos.z, bola.x, bola.z) - dist2(b.pos.x, b.pos.z, bola.x, bola.z))[0];
      const afuera = tipo === 'lateral' ? Math.sign(bola.z) * 0.6 : 0;
      this.metas.set(ejecutor, new THREE.Vector3(bola.x - (tipo === 'libre' ? s * 0.5 : 0), 0, bola.z + afuera));
      const minimo = tipo === 'libre' ? 9.15 : 2.5;
      for (const [j, m] of this.metas) {
        if (j.eq === eq) continue;
        const d = dist2(m.x, m.z, bola.x, bola.z);
        if (d < minimo) {
          const v = new THREE.Vector3(m.x - bola.x, 0, m.z - bola.z).normalize();
          if (v.lengthSq() < 0.1) v.set(-s, 0, 0);
          m.copy(bola).addScaledVector(v, minimo + 0.3);
          m.y = 0;
        }
      }
      if (tipo === 'lateral' && prob(0.25)) narrador.decir('lateral', p.vars(null, null, eq), 1, 20);
    }
    if (tipo === 'arco' && prob(0.3)) narrador.decir('saque_arco', p.vars(), 1, 20);
    // auspiciador de cada parada
    const ev = ({ corner: 'corner', lateral: 'lateral', arco: 'arco', libre: 'libre', saque: 'saque' } as const)[tipo];
    p.auspiciar(ev, tipo === 'lateral' ? 0.25 : tipo === 'saque' ? 0.35 : 0.6);
    for (const m of this.metas.values()) {
      m.x = clamp(m.x, -HL + 0.5, HL - 0.5);
      if (tipo !== 'lateral') m.z = clamp(m.z, -HW + 0.5, HW - 0.5);
    }
    this.ejecutor = ejecutor;
    this.teletransportar(bola);
    ejecutor.ang = Math.atan2(-bola.x * 0.3 - ejecutor.pos.x + bola.x, -bola.z - ejecutor.pos.z + bola.z * 0.0001 + 0.0001);
    ejecutor.ang = Math.atan2(s, -Math.sign(bola.z) * (tipo === 'lateral' ? 1 : 0.4));
    if (tipo === 'saque') ejecutor.ang = Math.atan2(s, 0);
    if (tipo === 'corner') ejecutor.ang = Math.atan2(-Math.sign(bola.x) * 0.7, -Math.sign(bola.z));
    p.darPelota(ejecutor, tipo === 'lateral' || tipo === 'arco');
    if (tipo === 'lateral') ejecutor.cambiar('lateral');
    else if (tipo === 'arco') ejecutor.cambiar('libre');
    if (eq === 0 && !ejecutor.arquero && !p.demo) p.cambiarControl(ejecutor);
    p.hud.ayuda(eq === 0 && AYUDA[tipo] ? AYUDA[tipo] : null);
    p.camaras.libre = false;
    p.camaras.pos.set(clamp(bola.x * 0.85, -42, 42), 17, 42 + bola.z * 0.4);
    p.camaras.mira.set(clamp(bola.x, -HL + 4, HL - 4), 0.5, bola.z * 0.9 - 1);
  }

  actualizarParado(dt: number) {
    const p = this.p;
    this.t += dt;
    const e = this.ejecutor;
    if (!e) return;
    e.vel.set(0, 0, 0);
    const usuario = this.eq === 0 && !e.arquero && !p.demo;
    if (usuario) {
      const f = p.hud.flechasMundo(p);
      const base = this.tipo === 'corner' ? new THREE.Vector3(-Math.sign(e.pos.x), 0, -Math.sign(e.pos.z) * 0.6).normalize() : new THREE.Vector3(direccion(this.eq), 0, this.tipo === 'lateral' ? -Math.sign(e.pos.z) * 0.8 : 0).normalize();
      const aim = f.lengthSq() > 0.01 ? f : base;
      if (f.lengthSq() > 0.01 && this.tipo !== 'saque') e.ang = Math.atan2(aim.x, aim.z);
      const tipoSel = this.tipo === 'corner' ? 'largo' : 'raso';
      p.objetivoPase = elegirCompanero(p, e, aim, tipoSel) ?? elegirCompanero(p, e, aim, tipoSel === 'raso' ? 'largo' : 'raso');
      if (this.tipo === 'saque' && this.compSaque) {
        // primer toque: siempre para el compañero de al lado
        p.objetivoPase = this.compSaque;
        if (['KeyQ', 'KeyA', 'KeyS', 'KeyE'].some((k) => tecla.pulsada(k)) || this.t > 12) return this.ejecutar(this.compSaque, 'raso');
        return;
      }
      if (!p.objetivoPase) p.objetivoPase = this.masCercano(e);
      const obj = p.objetivoPase;
      if (tecla.pulsada('KeyQ') && obj) return this.ejecutar(obj, 'raso');
      if (tecla.pulsada('KeyA')) {
        const o = elegirCompanero(p, e, aim, 'largo') ?? obj;
        if (o) return this.ejecutar(o, 'largo');
      }
      if (tecla.pulsada('KeyS') && obj && this.tipo !== 'lateral') return this.ejecutar(obj, 'curva');
      if (tecla.pulsada('KeyE') && this.tipo !== 'lateral' && this.tipo !== 'saque') {
        this.reanudar();
        p.tiroDirigido(e, aim);
        return;
      }
      if (this.t > 12 && obj) return this.ejecutar(obj, this.tipo === 'corner' ? 'curva' : 'raso');
      return;
    }
    // la IA saca
    const espera = this.tipo === 'corner' ? 1.8 : this.tipo === 'saque' ? 1.0 : 1.3;
    if (this.t < espera) return;
    const comp = p.equipos[this.eq].jugadores.filter((j) => j !== e && !j.expulsado && !j.arquero);
    let obj: Jugador;
    let tipo: 'raso' | 'largo' | 'curva' = 'raso';
    if (this.tipo === 'corner') {
      const gx = arcoRivalX(this.eq);
      const enArea = comp.filter((j) => Math.abs(j.pos.x - gx) < 14);
      obj = enArea.length ? elegir(enArea) : comp[0];
      tipo = 'curva';
    } else if (this.tipo === 'arco') {
      const medios = comp.filter((j) => j.puesto.pos !== 'DEF');
      obj = elegir(medios.length ? medios : comp);
      tipo = 'largo';
    } else if (this.tipo === 'saque' && this.compSaque) {
      obj = this.compSaque;
    } else if (this.tipo === 'saque') {
      obj = comp.filter((j) => j.puesto.pos === 'MED').sort((a, b) => dist2(a.pos.x, a.pos.z, 0, 0) - dist2(b.pos.x, b.pos.z, 0, 0))[0] ?? comp[0];
    } else {
      obj = comp.sort((a, b) => dist2(a.pos.x, a.pos.z, e.pos.x, e.pos.z) - dist2(b.pos.x, b.pos.z, e.pos.x, e.pos.z))[prob(0.7) ? 0 : 1] ?? comp[0];
      if (dist2(obj.pos.x, obj.pos.z, e.pos.x, e.pos.z) > 22) tipo = 'largo';
    }
    this.ejecutar(obj, tipo);
  }

  private masCercano(e: Jugador): Jugador | null {
    let mejor: Jugador | null = null;
    let md = 1e9;
    for (const j of this.p.equipos[this.eq].jugadores) {
      if (j === e || j.expulsado || j.arquero) continue;
      const d = dist2(j.pos.x, j.pos.z, e.pos.x, e.pos.z);
      if (d < md) { md = d; mejor = j; }
    }
    return mejor;
  }

  private reanudar() {
    const p = this.p;
    p.fase = 'juego';
    p.tFase = 0;
    p.hud.ayuda(null);
    this.ejecutor = null;
    this.metas.clear();
  }

  private ejecutar(obj: Jugador, tipo: 'raso' | 'largo' | 'curva') {
    const p = this.p;
    const e = this.ejecutor!;
    if (this.tipo === 'lateral') {
      // saque de banda con las manos
      e.cambiar('lateral');
      // se suelta sobre la línea (si sale desde afuera, el juego la daría por fuera otra vez)
      const desde = new THREE.Vector3(p.pelota.pos.x, 2.0, Math.sign(p.pelota.pos.z) * (HW - 0.25));
      p.pelota.pos.copy(desde);
      const d = dist2(desde.x, desde.z, obj.pos.x, obj.pos.z);
      const T = tipo === 'largo' ? 1.1 + d * 0.02 : 0.7 + d * 0.02;
      const v = resolverGlobo(desde, obj.pos.clone().addScaledVector(obj.vel, T * 0.6), T, new THREE.Vector3(), p.clima.mojado);
      p.soltarPelota();
      p.pelota.vel.copy(v);
      e.cdToque = 0.5;
      p.ultimoToque = e;
      p.ultimoPase = { de: e, a: obj, t: 0 };
      obj.esperaPase = true;
      p.tToque = 0;
      if (this.eq === 0) p.cambiarControl(obj);
      audio.patada(0.2);
      setTimeout(() => e.estado === 'lateral' && e.cambiar('libre'), 500);
    } else {
      p.enManos = false;
      p.pasarA(e, obj, tipo, this.tipo !== 'corner' && this.tipo !== 'saque');
      if (this.tipo === 'saque') p.pasoAtras = obj;
      if (this.tipo === 'corner' && this.eq === 1) {
        // defiendo un córner: controlo al defensor más cercano a la caída
        setTimeout(() => {
          const caida = p.puntoCaida();
          let mejor: Jugador | null = null;
          let md = 99;
          for (const j of p.equipos[0].jugadores) {
            if (j.expulsado || j.arquero) continue;
            const d = dist2(j.pos.x, j.pos.z, caida.x, caida.z);
            if (d < md) { md = d; mejor = j; }
          }
          if (mejor) p.cambiarControl(mejor);
        }, 60);
      }
      if (this.tipo === 'corner' && this.eq === 0) p.hud.aviso('', '¡Machaca D para cabecear!', 'ayuda');
    }
    this.reanudar();
  }

  // ------------------------------------------------------------------ penal y tiro libre directo
  prepararPenal(eq: number, victima: Jugador, opc: { pateador?: Jugador; tanda?: boolean } = {}) {
    const p = this.p;
    this.limpiar();
    this.especial = 'penal';
    this.eq = eq;
    p.fase = 'especial';
    p.tFase = 0;
    this.etapa = 'prep';
    this.te = 0;
    const gx = arcoRivalX(eq);
    const g = Math.sign(gx);
    const spot = new THREE.Vector3(gx - g * PUNTO_PENAL, R, 0);
    p.pelota.colocar(spot.x, spot.z);
    const eqA = p.equipos[eq];
    const eqD = p.equipos[1 - eq];
    const pateador = opc.pateador ?? eqA.jugadores.filter((j) => !j.expulsado && !j.arquero).sort((a, b) => b.d.tiro - a.d.tiro)[0] ?? victima;
    this.ejecutor = pateador;
    let k = 0;
    const enMedio = [0, 0]; // en la tanda, los demás esperan en la mitad de la cancha
    for (const j of p.campo) {
      if (j.expulsado) continue;
      if (j === pateador) this.metas.set(j, new THREE.Vector3(spot.x - g * 1.5, 0, -0.9));
      else if (j === eqD.arquero) this.metas.set(j, new THREE.Vector3(gx - g * 0.25, 0, 0));
      else if (opc.tanda) {
        const n = enMedio[j.eq]++;
        this.metas.set(j, new THREE.Vector3((j.eq === 0 ? -1 : 1) * (0.7 + (n % 2) * 0.8), 0, -8 + Math.floor(n / 2) * 1.6 + (n % 2) * 0.8));
      } else if (j === eqA.arquero) this.metas.set(j, new THREE.Vector3(-gx + g * 0.6, 0, 0));
      else {
        const lado = k % 2 ? 1 : -1;
        this.metas.set(j, new THREE.Vector3(gx - g * (AREA_FONDO + 2 + (k % 3)), 0, lado * (4 + Math.floor(k / 2) * 2.2)));
        k++;
      }
    }
    this.teletransportar(new THREE.Vector3(gx, 0, 0));
    eqD.arquero.ang = Math.atan2(-g, 0);
    p.arbitro.pos.set(spot.x - g * 2, 0, -6);
    this.objetivo.set(gx, 1.1, 0);
    this.eligeLado = 0;
    this.camaraPenal();
    if (!opc.tanda) {
      p.auspiciar('penal', 1, 3);
      p.hud.aviso('¡PENAL!', p.equipos[eq].datos.nombre, 'rojo');
      narrador.decir('penal', p.vars(null, null, eq), 4);
      audio.grito(0.6, 3);
    }
  }

  prepararLibreDirecto(eq: number, x: number, z: number, victima: Jugador, serie = false) {
    const p = this.p;
    this.limpiar();
    this.especial = 'libre';
    this.eq = eq;
    p.fase = 'especial';
    p.tFase = 0;
    this.etapa = 'prep';
    this.te = 0;
    const gx = arcoRivalX(eq);
    const g = Math.sign(gx);
    const bola = new THREE.Vector3(clamp(x, -HL + 2, HL - 2), R, clamp(z, -HW + 2, HW - 2));
    p.pelota.colocar(bola.x, bola.z);
    const eqA = p.equipos[eq];
    const eqD = p.equipos[1 - eq];
    const pateador = eqA.jugadores.filter((j) => !j.expulsado && !j.arquero).sort((a, b) => b.d.tiro + b.d.pase - (a.d.tiro + a.d.pase))[0] ?? victima;
    this.ejecutor = pateador;
    const alArco = new THREE.Vector3(gx - bola.x, 0, -bola.z).normalize();
    const perp = new THREE.Vector3(-alArco.z, 0, alArco.x);
    // barrera de 4 a 9.15 m, cargada al palo cercano
    const defs = eqD.jugadores.filter((j) => !j.expulsado && !j.arquero).sort((a, b) => dist2(a.pos.x, a.pos.z, bola.x, bola.z) - dist2(b.pos.x, b.pos.z, bola.x, bola.z));
    this.barrera = defs.slice(0, 4);
    const centroBarrera = bola.clone().addScaledVector(alArco, 9.15);
    const cargar = Math.sign(bola.z) * -0.4;
    this.barrera.forEach((j, i) => this.metas.set(j, centroBarrera.clone().addScaledVector(perp, (i - 1.5) * 0.62 + cargar).setY(0)));
    for (const j of p.campo) {
      if (j.expulsado || this.metas.has(j)) continue;
      if (j === pateador) this.metas.set(j, bola.clone().addScaledVector(alArco, -1.7).setY(0));
      else if (j === eqD.arquero) this.metas.set(j, new THREE.Vector3(gx - g * 0.5, 0, clamp(-bola.z * 0.12, -1.5, 1.5)));
      else if (j === eqA.arquero) this.metas.set(j, new THREE.Vector3(-gx + g * 0.6, 0, 0));
      else {
        const m = posicionFormacion(p, j, j.eq === eq);
        if (dist2(m.x, m.z, bola.x, bola.z) < 9.5) m.addScaledVector(alArco, 10);
        m.x = clamp(m.x, -HL + 1, HL - 1);
        m.z = clamp(m.z, -HW + 1, HW - 1);
        this.metas.set(j, m);
      }
    }
    this.teletransportar(new THREE.Vector3(gx, 0, 0));
    this.objetivo.set(gx, 1.6, -Math.sign(bola.z || 1) * 2.2);
    this.camaraPenal();
    if (!serie) p.hud.aviso('TIRO LIBRE', p.equipos[eq].datos.nombre, 'normal');
    p.auspiciar('libre', serie ? 0.3 : 0.8, 3);
    narrador.decir('tiro_libre', p.vars(pateador), 3);
  }

  private camaraPenal() {
    const p = this.p;
    const b = p.pelota.pos;
    const gx = arcoRivalX(this.eq);
    const v = new THREE.Vector3(gx - b.x, 0, -b.z).normalize();
    const perp = new THREE.Vector3(-v.z, 0, v.x);
    p.camaras.libre = true;
    p.camaras.cortar(b.clone().addScaledVector(v, -7).addScaledVector(perp, 1.8).setY(2.5), new THREE.Vector3(gx, 1.0, b.z * 0.15), 40);
  }

  actualizarEspecial(dt: number) {
    const p = this.p;
    this.te += dt;
    const e = this.ejecutor!;
    const gx = arcoRivalX(this.eq);
    const usuarioPatea = this.eq === 0 && !p.demo;
    for (const j of p.campo) if (j !== e && j.libre) j.mover(0, 0, 0, dt, p.pelota.pos);
    e.modelo.concentrado = true;
    p.camaras.aplicar(dt);
    if (this.carrera) return this.correrAPatear(dt);
    e.modelo.clipEspera('idle'); // mientras apunta: tranquilo
    e.vel.set(0, 0, 0);
    e.ang = Math.atan2(gx - e.pos.x, -e.pos.z * 0.2 - e.pos.z * 0);

    if (this.etapa === 'prep') {
      if (this.te > 1.6) {
        this.etapa = usuarioPatea ? 'apuntar' : this.especial === 'penal' && !p.demo ? 'elegir' : 'listo';
        this.te = 0;
        if (this.especial === 'penal') narrador.decir('penal_lista', p.vars(e), 3);
        if (usuarioPatea) p.hud.ayuda('Apunta con el mouse o las flechas · ESPACIO o clic para fijar');
        else if (this.especial === 'penal') p.hud.ayuda('ATAJA: elige lado con las flechas antes del remate');
      }
      return;
    }
    if (this.etapa === 'apuntar') {
      // mouse: rayo contra el plano del arco; flechas: mueven el puntero
      if (raton.dentro && (Math.abs(raton.x - this.ratonPrevio.x) > 0.002 || Math.abs(raton.y - this.ratonPrevio.y) > 0.002)) {
        const ray = new THREE.Raycaster();
        ray.setFromCamera(new THREE.Vector2(raton.x * 2 - 1, -(raton.y * 2 - 1)), p.camaras.cam);
        const plano = new THREE.Plane(new THREE.Vector3(1, 0, 0), -gx);
        const hit = new THREE.Vector3();
        if (ray.ray.intersectPlane(plano, hit)) this.objetivo.set(gx, hit.y, hit.z);
        this.ratonPrevio = { x: raton.x, y: raton.y };
      }
      const ej = p.camaras.ejes();
      const f = { x: (tecla.abajo('ArrowRight') ? 1 : 0) - (tecla.abajo('ArrowLeft') ? 1 : 0), y: (tecla.abajo('ArrowUp') ? 1 : 0) - (tecla.abajo('ArrowDown') ? 1 : 0) };
      this.objetivo.z += ej.derecha.z * f.x * 3.2 * dt;
      this.objetivo.y += f.y * 2.2 * dt;
      this.objetivo.z = clamp(this.objetivo.z, -ARCO_MEDIO - 0.8, ARCO_MEDIO + 0.8);
      this.objetivo.y = clamp(this.objetivo.y, 0.15, ARCO_ALTO + 0.6);
      this.mostrarReticula(false);
      if (tecla.pulsada('Space') || raton.clic) {
        this.etapa = 'barra';
        this.te = 0;
        this.barraPos = 0;
        this.barraDir = 1;
        this.verde = azar(0.3, 0.7);
        this.ancho = { facil: 0.14, normal: 0.1, dificil: 0.075 }[p.dificultad];
        p.hud.ayuda('¡ESPACIO cuando la línea pase por lo verde!');
        audio.clic();
      }
      return;
    }
    if (this.etapa === 'barra') {
      const vel = { facil: 0.9, normal: 1.25, dificil: 1.6 }[p.dificultad];
      this.barraPos += this.barraDir * vel * dt;
      if (this.barraPos > 1) { this.barraPos = 1; this.barraDir = -1; }
      if (this.barraPos < 0) { this.barraPos = 0; this.barraDir = 1; }
      this.mostrarReticula(true);
      p.hud.barra(true, this.barraPos, this.verde - this.ancho / 2, this.verde + this.ancho / 2);
      // el mismo Espacio que fijó el puntero no cuenta (con varios pasos por cuadro llegaba aquí también)
      if ((tecla.pulsada('Space') || raton.clic) && this.te > 0.12) {
        const q = Math.abs(this.barraPos - this.verde);
        const err = q < this.ancho / 2 ? 0.12 : q < this.ancho / 2 + 0.09 ? 0.6 : 1.4 + (q - this.ancho / 2 - 0.09) * 7;
        p.hud.barra(false, 0, 0, 0);
        p.hud.reticula(0, 0, false, false);
        this.calif = q < this.ancho / 2 ? 'PERFECTO' : q < this.ancho / 2 + 0.09 ? 'BIEN' : 'MAL';
        p.hud.calificar(this.calif);
        this.empezarCarrera(this.objetivo.clone(), err);
      }
      return;
    }
    if (this.etapa === 'elegir') {
      this.leerLadoArquero(`remata en ${Math.max(0, 2.6 - this.te).toFixed(1)} s`);
      if (this.te > 2.6) this.patearIA();
      return;
    }
    if (this.etapa === 'listo' && this.te > 1.2) this.patearIA();
  }

  // el usuario es el arquero: elige lado (también mientras el rival toma carrera)
  private leerLadoArquero(cuando: string) {
    const ej = this.p.camaras.ejes();
    if (tecla.abajo('ArrowLeft')) this.eligeLado = Math.sign(-ej.derecha.z) || -1;
    if (tecla.abajo('ArrowRight')) this.eligeLado = Math.sign(ej.derecha.z) || 1;
    if (tecla.abajo('ArrowUp')) this.eligeLado = 0;
    this.p.hud.ayuda(`ATAJA: elige lado con las flechas · ${this.eligeLado === 0 ? 'CENTRO' : 'LADO ELEGIDO'} · ${cuando}`);
  }

  // Antes del remate: retrocede mirando la pelota, se acomoda a un costado, respira y arranca a correr.
  private empezarCarrera(obj: THREE.Vector3, err: number) {
    const e = this.ejecutor!;
    const b = this.p.pelota.pos;
    const d = new THREE.Vector3(obj.x - b.x, 0, obj.z - b.z).normalize();
    const derecha = new THREE.Vector3(-d.z, 0, d.x);
    const lado = e.d.pie === 'izq' ? 1 : -1; // el diestro llega desde su izquierda
    const largo = this.especial === 'penal' ? 3.6 : 4.4;
    const desde = new THREE.Vector3(b.x, 0, b.z).addScaledVector(d, -largo).addScaledVector(derecha, lado * 1.5);
    this.carrera = { obj, err, fase: 'atras', t: 0, desde };
    this.p.alCarrera?.();
    // toma más abierta, desde atrás y al otro costado, para ver la carrera completa y el arco
    this.p.camaras.cortar(new THREE.Vector3(b.x, 0, b.z).addScaledVector(d, -(largo + 7.5)).addScaledVector(derecha, -lado * 3.2).setY(3.4), new THREE.Vector3(b.x, 0, b.z).addScaledVector(d, 5).setY(1.1), 48);
    if (e.estado !== 'libre') e.cambiar('libre');
    if (this.eq === 0 || this.p.demo) this.p.hud.ayuda(null);
  }

  private correrAPatear(dt: number) {
    const p = this.p;
    const c = this.carrera!;
    const e = this.ejecutor!;
    const b = p.pelota.pos;
    c.t += dt;
    e.cdToque = 1; // que no "recoja" la pelota al llegar: la patea
    if (this.etapa === 'elegir' || (this.especial === 'penal' && this.eq === 1 && !p.demo)) this.leerLadoArquero('¡ya viene!');
    if (c.fase === 'atras') {
      e.modelo.clipEspera(null);
      const dx = c.desde.x - e.pos.x;
      const dz = c.desde.z - e.pos.z;
      const dd = Math.hypot(dx, dz);
      if (dd > 0.2 && c.t < 2.4) e.mover(dx / dd, dz / dd, Math.min(2.3, dd * 2.5), dt, b);
      else {
        c.fase = 'espera';
        c.t = 0;
      }
    } else if (c.fase === 'espera') {
      e.mover(0, 0, 0, dt, b);
      e.modelo.clipEspera('saltito'); // saltitos en el sitio antes de arrancar
      e.ang += clamp(anguloDif(e.ang, Math.atan2(b.x - e.pos.x, b.z - e.pos.z)), -6 * dt, 6 * dt);
      if (c.t > 1.4) {
        e.modelo.clipEspera(null);
        c.fase = 'corre';
        c.t = 0;
        audio.grito(0.5, 1.5);
      }
    } else {
      // corre hacia la pelota y le pega al llegar
      const dx = b.x - e.pos.x;
      const dz = b.z - e.pos.z;
      const dd = Math.hypot(dx, dz);
      if (dd < 0.7 || c.t > 2.2) {
        e.modelo.concentrado = false;
        this.carrera = null;
        this.patear(c.obj, c.err);
        return;
      }
      e.mover(dx / dd, dz / dd, Math.min(6.2, 3.2 + c.t * 6), dt, b);
    }
  }

  private mostrarReticula(fija: boolean) {
    const o = { x: 0, y: 0, visible: false };
    motor.aPantalla(this.objetivo, o);
    this.p.hud.reticula(o.x, o.y, o.visible, fija);
  }

  private patearIA() {
    const p = this.p;
    const gx = arcoRivalX(this.eq);
    const e = this.ejecutor!;
    const err = (1 - e.d.tiro / 100) * 1.4 + { facil: 0.5, normal: 0.25, dificil: 0.1 }[p.dificultad];
    let z: number;
    let y: number;
    if (this.especial === 'penal') {
      z = elegir([-1, 1, 1, -1, 0]) * azar(1.6, ARCO_MEDIO - 0.5);
      y = azar(0.3, 1.9);
    } else {
      z = -Math.sign(p.pelota.pos.z || 1) * azar(1.5, ARCO_MEDIO - 0.4);
      y = azar(1.2, 2.1);
    }
    this.empezarCarrera(new THREE.Vector3(gx, y, z), err);
  }

  private patear(obj: THREE.Vector3, err: number) {
    const p = this.p;
    const e = this.ejecutor!;
    const gx = arcoRivalX(this.eq);
    obj.z += gauss() * err;
    obj.y = Math.max(0.12, obj.y + gauss() * err * 0.6);
    const penal = this.especial === 'penal';
    const giro = penal ? new THREE.Vector3() : new THREE.Vector3(0, (e.d.pie === 'izq' ? -1 : 1) * 24, 0);
    const vel = resolverTiro(p.pelota.pos, obj, penal ? 24 : 21, giro, p.clima.mojado);
    p.darPelota(e);
    p.patear(e, vel, giro, 0.9);
    p.registrarTiro(e, obj);
    p.hud.ayuda(null);
    // la barrera salta
    for (const j of this.barrera) j.saltar(2.6);
    // arquero
    const arq = p.equipos[1 - this.eq].arquero;
    const vaAdentro = Math.abs(obj.z) < ARCO_MEDIO && obj.y < ARCO_ALTO;
    let ladoZ: number;
    let salvar = false;
    if (penal) {
      if (this.eq === 1) {
        // ataja el usuario
        ladoZ = this.eligeLado * 2.2;
        const acerto = this.eligeLado === 0 ? Math.abs(obj.z) < 1.1 : Math.sign(obj.z) === this.eligeLado && Math.abs(obj.z - ladoZ) < 1.8;
        salvar = vaAdentro && acerto && obj.y < 2.25 && prob(0.78);
      } else {
        const adivina = { facil: 0.28, normal: 0.38, dificil: 0.5 }[p.dificultad];
        const lado = prob(adivina) ? (Math.abs(obj.z) < 1 ? 0 : Math.sign(obj.z)) : elegir([-1, 0, 1]);
        ladoZ = lado * 2.2;
        const esquina = Math.abs(obj.z) > ARCO_MEDIO - 0.7 && obj.y > 1.6;
        const acerto = lado === 0 ? Math.abs(obj.z) < 1.1 : Math.sign(obj.z) === lado && Math.abs(obj.z - ladoZ) < 1.7;
        salvar = vaAdentro && acerto && prob(esquina ? 0.25 : 0.7);
      }
      if (Math.abs(ladoZ) > 0.3) {
        arq.cambiar('estirada');
        const localX = new THREE.Vector3(Math.cos(arq.ang), 0, -Math.sin(arq.ang));
        arq.ladoEstirada = Math.sign(localX.z * ladoZ) || 1;
        arq.vel.set(0, 0, ladoZ / 0.42);
        arq.saltar(obj.y > 1.2 ? 3.4 : 1.6);
      }
      p.decision = { salvar, z: ladoZ, y: obj.y, t: 0.45, atrapa: false, resuelta: false };
      p.ultimoRemate = { vel: vel.length(), obj: obj.clone(), calif: this.eq === 0 && !p.demo ? this.calif : 'IA', ladoArq: Math.sign(ladoZ), salvo: salvar };
      setTimeout(() => {
        if (p.fase !== 'juego' && p.fase !== 'especial') return;
        if (p.decision && p.decision.salvar && p.decision.resuelta) narrador.decir('penal_atajado', p.vars(arq), 4);
        else if (!vaAdentro) narrador.decir('penal_fuera', p.vars(e), 4);
      }, 900);
    }
    if (!penal) p.ultimoRemate = { vel: vel.length(), obj: obj.clone(), calif: this.eq === 0 && !p.demo ? this.calif : 'IA', ladoArq: 0, salvo: false };
    void gx;
    p.fase = 'juego';
    p.tFase = 0;
    // la cámara del penal se queda un ratito para ver cómo termina
    setTimeout(() => (p.camaras.libre = false), 1700);
    this.ejecutor = null;
    this.metas.clear();
  }
}
