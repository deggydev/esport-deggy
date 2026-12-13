import * as THREE from 'three';
import type { Partido } from './partido';
import type { Jugador } from './jugador';
import { POSE } from '../mundo/jugador3d';
import { narrador } from './narrador';
import { audio } from '../nucleo/audio';
import { presentacion } from '../datos/frases';
import { tecla } from '../nucleo/entrada';
import { texturaCanvas, caja, mat } from '../nucleo/motor';
import { HW, direccion } from './cancha';

// Previa del partido: vista del estadio, salida del túnel, presentación, sorteo, reloj del árbitro y pitazo.
interface Camino { j: Jugador; puntos: THREE.Vector3[]; demora: number; i: number }

const ETAPAS = [
  { id: 'estadio', dur: 5.5 },
  { id: 'hinchas', dur: 6.5 },
  { id: 'salida', dur: 8 },
  { id: 'local', dur: 9.5 },
  { id: 'visita', dur: 9.5 },
  { id: 'sorteo', dur: 5 },
  { id: 'reloj', dur: 3.6 },
  { id: 'pitazo', dur: 3.2 },
] as const;

export class Cinematica {
  private etapa = 0;
  private t = 0;
  private caminos: Camino[] = [];
  private moneda: THREE.Mesh | null = null;
  private reloj: THREE.Object3D | null = null;
  private capitanes: [Jugador, Jugador] | null = null;
  private zocaloActual = '';
  private ganaSorteo = 0;

  constructor(private p: Partido) {}

  empezar() {
    this.etapa = 0;
    this.t = 0;
    this.p.camaras.libre = true;
    // todos esperan dentro del túnel
    for (const j of this.p.todos) {
      j.pos.set(0, 0, HW + 30);
      j.modelo.raiz.visible = false;
    }
    this.p.pelota.colocar(0, 0);
    this.p.pelota.malla.visible = false;
    const c = this.p.clima.actual;
    const clave = c === 'lluvia' || c === 'tormenta' ? 'bienvenida_lluvia' : this.p.clima.esNoche ? 'bienvenida_noche' : 'bienvenida';
    narrador.decir(clave, this.p.vars(null, null, 0), 4);
    this.p.hud.zocalo(this.p.sede.estadio.toUpperCase(), `${this.p.equipos[0].datos.nombre}  vs  ${this.p.equipos[1].datos.nombre}`);
    this.p.hud.ayuda('ENTER para saltar la previa');
  }

  actualizar(dt: number) {
    const p = this.p;
    this.t += dt;
    if (tecla.pulsada('Enter') || tecla.pulsada('Escape')) {
      this.terminar(true);
      return;
    }
    const e = ETAPAS[this.etapa];
    const k = Math.min(1, this.t / e.dur);
    switch (e.id) {
      case 'estadio': {
        // vuelo alrededor del estadio
        const a = -0.6 + k * 1.4;
        p.camaras.cortar(new THREE.Vector3(Math.sin(a) * 95, 42 - k * 12, Math.cos(a) * 75), new THREE.Vector3(0, 0, 0), 45);
        break;
      }
      case 'hinchas': {
        // paneo cercano a la tribuna principal, desde la línea de banda
        const x = -34 + k * 52;
        p.camaras.cortar(new THREE.Vector3(x, 3.6 + k * 1.8, -HW + 9), new THREE.Vector3(x + 9, 9.5, -HW - 22), 50);
        break;
      }
      case 'salida': {
        this.moverCaminos(dt);
        const lider = this.caminos[0]?.j.pos ?? new THREE.Vector3(0, 0, HW);
        p.camaras.pos.lerp(new THREE.Vector3(-7 + k * 4, 2.4, HW + 3.5 - k * 6), 1 - Math.exp(-2 * dt));
        p.camaras.mira.lerp(new THREE.Vector3(lider.x * 0.3, 1.4, Math.max(2, lider.z)), 1 - Math.exp(-3 * dt));
        p.camaras.fov = 40;
        p.camaras.aplicar(dt);
        break;
      }
      case 'local':
      case 'visita': {
        this.moverCaminos(dt);
        const eq = e.id === 'local' ? 0 : 1;
        const fila = p.equipos[eq].jugadores.filter((j) => !j.expulsado);
        const s = eq === 0 ? -1 : 1;
        // la cámara pasa por delante de la fila, jugador por jugador
        const x0 = s * 1.5;
        const x1 = s * 12.5;
        const x = x0 + (x1 - x0) * Math.min(1, k * 1.08);
        p.camaras.cortar(new THREE.Vector3(x, 1.75, 4.6), new THREE.Vector3(x, 1.55, 0.5), 34);
        let cerca = fila[0];
        let md = 99;
        for (const j of fila) {
          const d = Math.abs(j.pos.x - x);
          if (d < md) { md = d; cerca = j; }
        }
        const id = cerca.d.id;
        if (id !== this.zocaloActual) {
          this.zocaloActual = id;
          p.hud.zocalo(`${cerca.d.numero}  ${cerca.d.nombre.toUpperCase()} ${cerca.d.apellido.toUpperCase()}`, `${cerca.puesto.rol} · ${p.equipos[eq].datos.nombre} · media ${cerca.media}`);
        }
        for (const j of fila) if (j === cerca) j.estadoForzado = POSE.aplauso;
        else if (j.estadoForzado === POSE.aplauso) j.estadoForzado = null;
        break;
      }
      case 'sorteo': {
        const [a, b] = this.capitanes!;
        this.ir(a, new THREE.Vector3(-1.1, 0, 4.6), dt);
        this.ir(b, new THREE.Vector3(1.1, 0, 4.6), dt);
        this.ir(p.arbitro, new THREE.Vector3(0, 0, 3.9), dt);
        p.arbitro.ang = 0;
        a.ang = Math.PI / 2;
        b.ang = -Math.PI / 2;
        p.camaras.pos.lerp(new THREE.Vector3(0.8, 1.7, 8.6), 1 - Math.exp(-3 * dt));
        p.camaras.mira.lerp(new THREE.Vector3(0, 1.3, 4.2), 1 - Math.exp(-3 * dt));
        p.camaras.fov = 36;
        p.camaras.aplicar(dt);
        if (this.t > 1.4 && this.moneda) {
          const tm = this.t - 1.4;
          // sube el brazo, la lanza con el pulgar (~45 cm), gira en el aire y la recibe en la mano
          const tv = tm - 0.35;
          const h = tv > 0 ? Math.max(0, 3.0 * tv - 4.9 * tv * tv) : 0;
          const mano = p.arbitro.modelo.puntoMano(true);
          this.moneda.visible = true;
          this.moneda.position.set(mano.x, mano.y + 0.03 + h, mano.z);
          if (h > 0.005) this.moneda.rotation.x += dt * 38;
          else if (tv > 0.3) this.moneda.rotation.x = 0; // quieta y plana en la palma
          p.arbitro.estadoForzado = POSE.moneda;
          if (tm > 0.9 && this.zocaloActual !== 'sorteo') {
            this.zocaloActual = 'sorteo';
            p.hud.zocalo('SORTEO', `Gana ${p.equipos[this.ganaSorteo].datos.nombre}: saca del medio`);
          }
        }
        break;
      }
      case 'reloj': {
        p.arbitro.estadoForzado = POSE.reloj;
        if (this.moneda) this.moneda.visible = false;
        const m = p.arbitro.modelo.puntoMano(false);
        if (this.reloj) this.reloj.visible = true;
        p.camaras.pos.lerp(m.clone().add(new THREE.Vector3(0.3, 0.3, 0.6)), 1 - Math.exp(-6 * dt));
        p.camaras.mira.lerp(m, 1 - Math.exp(-8 * dt));
        p.camaras.fov = 30;
        p.camaras.aplicar(dt);
        break;
      }
      case 'pitazo': {
        if (this.reloj) this.reloj.visible = false;
        p.arbitro.estadoForzado = this.t > 1.0 ? POSE.pito : null;
        const cab = p.arbitro.pos.clone().add(new THREE.Vector3(0, 1.75, 0));
        p.camaras.pos.lerp(cab.clone().add(new THREE.Vector3(1.2, 0.1, 2.2)), 1 - Math.exp(-3 * dt));
        p.camaras.mira.lerp(cab, 1 - Math.exp(-5 * dt));
        p.camaras.fov = 32;
        p.camaras.aplicar(dt);
        break;
      }
    }
    for (const j of p.todos) j.integrar(dt);
    if (this.t >= e.dur) this.siguiente();
  }

  private ir(j: Jugador, meta: THREE.Vector3, dt: number) {
    const dx = meta.x - j.pos.x;
    const dz = meta.z - j.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 0.15) j.mover(dx / d, dz / d, Math.min(2.2, d * 2), dt);
    else j.mover(0, 0, 0, dt);
  }

  private moverCaminos(dt: number) {
    for (const c of this.caminos) {
      c.demora -= dt;
      if (c.demora > 0) continue;
      c.j.modelo.raiz.visible = true;
      const m = c.puntos[c.i];
      if (!m) {
        c.j.mover(0, 0, 0, dt);
        c.j.ang = 0; // de frente a la tribuna principal
        continue;
      }
      const dx = m.x - c.j.pos.x;
      const dz = m.z - c.j.pos.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3) c.i++;
      else c.j.mover(dx / d, dz / d, 3.2, dt);
    }
  }

  private siguiente() {
    const p = this.p;
    this.etapa++;
    this.t = 0;
    if (this.etapa >= ETAPAS.length) {
      this.terminar(false);
      return;
    }
    const e = ETAPAS[this.etapa];
    if (e.id === 'hinchas') {
      const sede = p.sede;
      p.hud.zocalo('LA HINCHADA', `${sede.estadio} está lleno`);
      p.estadio.festejo(6.5);
      audio.grito(1, 6);
      audio.emocion(0.95);
      narrador.decirTexto(`¡Qué ambiente, señores! La hinchada de ${sede.nombre} no para de cantar.`, 3);
    } else if (e.id === 'salida') {
      // fila doble saliendo del túnel con el árbitro adelante
      p.hud.zocalo('SALEN LOS EQUIPOS', '');
      const salida = new THREE.Vector3(0, 0, HW + 8);
      p.arbitro.pos.copy(salida);
      this.caminos = [{ j: p.arbitro, puntos: [new THREE.Vector3(0, 0, HW - 2), new THREE.Vector3(0, 0, 0.6)], demora: 0, i: 0 }];
      for (const eq of p.equipos) {
        const s = eq.idx === 0 ? -1 : 1;
        eq.jugadores.forEach((j, i) => {
          j.pos.set(s * 0.7, 0, HW + 8 + i * 0.9);
          j.cambiar('libre');
          this.caminos.push({ j, puntos: [new THREE.Vector3(s * 0.7, 0, HW - 2), new THREE.Vector3(s * (1.5 + i), 0, 0.6)], demora: 0.4 + i * 0.4, i: 0 });
        });
      }
      audio.grito(0.9, 5);
      audio.emocion(0.8);
    } else if (e.id === 'local' || e.id === 'visita') {
      // en la fila cada uno se para a su manera
      if (e.id === 'local') for (const eq2 of p.equipos) eq2.jugadores.forEach((j, i) => j.modelo.paradoFormal(true, i));
      const eq = p.equipos[e.id === 'local' ? 0 : 1];
      for (const c of this.caminos) {
        const fin = c.puntos[c.puntos.length - 1];
        c.j.pos.copy(fin);
        c.i = c.puntos.length;
        c.j.modelo.raiz.visible = true;
        c.j.ang = 0;
        c.j.vel.set(0, 0, 0);
      }
      const js = eq.jugadores;
      const nom = (j: Jugador) => j.d.apodo;
      const texto = presentacion(eq.datos.nombre, nom(js[0]), js.filter((j) => j.puesto.pos === 'DEF').map(nom), js.filter((j) => j.puesto.pos === 'MED').map(nom), js.filter((j) => j.puesto.pos === 'DEL').map(nom));
      narrador.decirTexto(texto, 3);
    } else if (e.id === 'sorteo') {
      for (const j of p.campo) {
        j.estadoForzado = null;
        j.modelo.paradoFormal(false);
      }
      const capitan = (eq: number) => p.equipos[eq].jugadores.reduce((a, b) => (b.media > a.media && !b.arquero ? b : a), p.equipos[eq].jugadores[1]);
      this.capitanes = [capitan(0), capitan(1)];
      this.ganaSorteo = p.sacoPrimero;
      this.moneda = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.012, 16), mat(0xf2c94c));
      this.moneda.visible = false;
      p.escena.add(this.moneda);
      p.hud.zocalo('SORTEO', 'Capitanes y árbitro al centro');
      narrador.decir('sorteo', p.vars(), 2);
    } else if (e.id === 'reloj') {
      // reloj pulsera con la hora real
      const ahora = new Date();
      const hora = `${String(ahora.getHours()).padStart(2, '0')}:${String(ahora.getMinutes()).padStart(2, '0')}`;
      const tex = texturaCanvas(64, 32, (c) => {
        c.fillStyle = '#0b0c0f';
        c.fillRect(0, 0, 64, 32);
        c.fillStyle = '#3ccf6e';
        c.font = '20px "Share Tech Mono", monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(hora, 32, 17);
      });
      // reloj de verdad: esfera de 4 cm con bisel y correa negra, en la muñeca
      const r = new THREE.Group();
      const correa = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.008, 6, 20), mat(0x15171b));
      correa.rotation.x = Math.PI / 2;
      const bisel = caja(0.044, 0.012, 0.04, mat(0x2a2d33));
      bisel.position.set(0, 0, -0.034);
      const cara = caja(0.036, 0.004, 0.03, new THREE.MeshBasicMaterial({ map: tex }));
      cara.position.set(0, 0, -0.042);
      bisel.rotation.x = cara.rotation.x = Math.PI / 2;
      r.add(correa, bisel, cara);
      r.position.set(0, -0.1, 0);
      p.arbitro.modelo.manoL.add(r);
      this.reloj = r;
      p.hud.zocalo(`HORA ${hora}`, 'El árbitro revisa su reloj');
      narrador.decir('reloj', p.vars(), 2);
    } else if (e.id === 'pitazo') {
      this.colocarSaque();
      p.hud.zocalo('', '');
      setTimeout(() => audio.pito('largo'), 1100);
    }
  }

  private colocarSaque() {
    const p = this.p;
    for (const j of p.todos) {
      j.modelo.raiz.visible = !j.expulsado;
      j.estadoForzado = null;
      j.modelo.paradoFormal(false);
    }
    p.pelota.malla.visible = true;
    p.saqueInicial(this.ganaSorteo);
    p.fase = 'cinematica';
    p.arbitro.pos.set(-4, 0, -6);
    p.arbitro.ang = Math.atan2(4, 6);
  }

  terminar(saltado: boolean) {
    const p = this.p;
    if (this.moneda) p.escena.remove(this.moneda);
    if (this.reloj) this.reloj.removeFromParent();
    for (const j of p.todos) {
      j.modelo.raiz.visible = !j.expulsado;
      j.estadoForzado = null;
      j.modelo.paradoFormal(false);
    }
    p.pelota.malla.visible = true;
    p.hud.zocalo('', '');
    p.hud.ayuda(null);
    p.camaras.libre = false;
    narrador.callar();
    p.saqueInicial(p.sacoPrimero);
    if (saltado) audio.pito('largo');
    narrador.decir('inicio', p.vars(), 3);
    void direccion;
  }
}
