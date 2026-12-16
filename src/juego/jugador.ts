import * as THREE from 'three';
import type { DatosJugador, Uniforme } from '../datos/tipos';
import type { Puesto } from '../datos/equipos';
import { Modelo3D, POSE, poseNueva, type Pose } from '../mundo/jugador3d';
import { anguloDif, clamp } from '../nucleo/util';

export type TipoLujo = 'bicicleta' | 'elastica' | 'ruleta' | 'huacha' | 'autopase';
export interface Lujo {
  tipo: TipoLujo;
  t: number;
  dur: number;
  lado: number; // -1 / 1
  fr: THREE.Vector3; // adelante al empezar
  lat: THREE.Vector3; // costado al empezar
  ang0: number;
  inicio: THREE.Vector3; // dónde estaba la pelota al empezar
  exito: boolean;
  hecho: boolean;
}

export type Estado = 'libre' | 'barrida' | 'caido' | 'cabezazo' | 'estirada' | 'patada' | 'celebra' | 'quieto' | 'atajada' | 'lateral' | 'finta' | 'lanza';

export class Jugador {
  pos = new THREE.Vector3();
  vel = new THREE.Vector3();
  ang = 0; // hacia dónde mira (0 = +z)
  estado: Estado = 'libre';
  tEstado = 0;
  pose: Pose = poseNueva();
  modelo: Modelo3D;
  energia = 1;
  aturdido = 0;
  cdToque = 0; // no puede tocar la pelota (recién pateó)
  cdAccion = 0;
  cdDisputa = 0;
  controlado = false;
  expulsado = false;
  amarillas = 0;
  meta = new THREE.Vector3();
  rapidezMeta = 0;
  insistencia = 0; // machacar D para ganar el cabezazo
  presionAuto = 0;
  lujo: Lujo | null = null; // finta con pelota en curso (elástica, bicicleta, ruleta, huacha)
  durFinta = 0.3;
  dolor = 0; // segundos que se queda en el piso tras una falta // W lejos del rival: corre solo a presionar o a cortar el pase
  esperaPase = false; // le pasaron: va a buscar la pelota y no se escapa con las flechas
  tUltimoD = 9;
  ladoEstirada = 1;
  salto = 0;
  vSalto = 0;
  goles = 0;
  // velocidad base (m/s)
  vmax: number;

  constructor(public d: DatosJugador, public eq: number, public puesto: Puesto, uni: Uniforme, public arquero: boolean) {
    this.modelo = new Modelo3D({ ap: d.apariencia, uni, numero: d.numero, apellido: d.apellido, arquero });
    this.vmax = 5.9 + ((d.vel - 50) / 50) * 1.5;
  }

  get frente(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.ang), 0, Math.cos(this.ang));
  }

  get libre() {
    return this.estado === 'libre' || this.estado === 'finta';
  }

  cambiar(e: Estado) {
    this.estado = e;
    this.tEstado = 0;
  }

  // Acelera hacia la velocidad deseada (dir normalizada en x-z).
  mover(dx: number, dz: number, rapidez: number, dt: number, girarHacia?: THREE.Vector3) {
    if (!this.libre || (this.estado === 'finta' && this.tEstado < this.durFinta)) return; // la finta no se corta

    const acel = this.aturdido > 0 ? 6 : 22;
    const vx = dx * rapidez;
    const vz = dz * rapidez;
    const ex = vx - this.vel.x;
    const ez = vz - this.vel.z;
    const e = Math.hypot(ex, ez);
    const paso = acel * dt;
    if (e > paso) {
      this.vel.x += (ex / e) * paso;
      this.vel.z += (ez / e) * paso;
    } else {
      this.vel.x = vx;
      this.vel.z = vz;
    }
    const h = Math.hypot(this.vel.x, this.vel.z);
    let objetivo = this.ang;
    if (girarHacia && h < 2.5) objetivo = Math.atan2(girarHacia.x - this.pos.x, girarHacia.z - this.pos.z);
    else if (h > 0.4) objetivo = Math.atan2(this.vel.x, this.vel.z);
    const giro = clamp(anguloDif(this.ang, objetivo), -12 * dt, 12 * dt);
    this.ang += giro;
  }

  // Avanza el estado físico (barridas, saltos, caídas) y la pose.
  integrar(dt: number) {
    this.tEstado += dt;
    this.cdToque = Math.max(0, this.cdToque - dt);
    this.cdAccion = Math.max(0, this.cdAccion - dt);
    this.cdDisputa = Math.max(0, this.cdDisputa - dt);
    this.aturdido = Math.max(0, this.aturdido - dt);
    this.insistencia = Math.max(0, this.insistencia - dt * 0.6);
    this.tUltimoD += dt;
    switch (this.estado) {
      case 'barrida': {
        const f = Math.max(0, 1 - this.tEstado / 0.75);
        const fr = this.frente;
        const v = 8.5 * f;
        this.vel.set(fr.x * v, 0, fr.z * v);
        if (this.tEstado > 1.1) this.cambiar('libre');
        break;
      }
      case 'caido':
        this.vel.multiplyScalar(Math.exp(-6 * dt));
        if (this.dolor > 0) {
          this.dolor -= dt;
          if (this.dolor <= 0) this.tEstado = 0; // recién ahí empieza a pararse
        } else if (this.tEstado > 1.7) this.cambiar('libre');
        break;
      case 'patada':
        this.vel.multiplyScalar(Math.exp(-5 * dt));
        if (this.tEstado > 0.38) this.cambiar('libre');
        break;
      case 'finta':
        if (!this.lujo) this.vel.multiplyScalar(Math.exp(-2.5 * dt));
        if (this.tEstado > this.durFinta + 0.05) this.cambiar('libre');
        break;
      case 'cabezazo':
        this.vel.multiplyScalar(Math.exp(-2 * dt));
        if (this.tEstado > 0.7 && this.salto <= 0) this.cambiar('libre');
        break;
      case 'estirada':
        this.vel.multiplyScalar(Math.exp(-2.5 * dt));
        if (this.tEstado > 1.3) this.cambiar('libre');
        break;
      case 'atajada':
        this.vel.multiplyScalar(Math.exp(-8 * dt));
        break;
      case 'lanza': // arquero que la lanza rodando con la mano
        this.vel.multiplyScalar(Math.exp(-8 * dt));
        if (this.tEstado > 0.75) this.cambiar('libre');
        break;
      case 'celebra':
      case 'quieto':
      case 'lateral':
        break;
    }
    // salto (cabezazo, estirada)
    if (this.salto > 0 || this.vSalto > 0) {
      this.vSalto -= 9.81 * dt;
      this.salto += this.vSalto * dt;
      if (this.salto <= 0) {
        this.salto = 0;
        this.vSalto = 0;
      }
    }
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    // energía: el pique cansa
    const h = Math.hypot(this.vel.x, this.vel.z);
    if (h > this.vmax * 1.02) this.energia = Math.max(0, this.energia - dt * 0.07);
    else this.energia = Math.min(1, this.energia + dt * (h < 3 ? 0.05 : 0.02));
  }

  saltar(v: number) {
    if (this.salto <= 0) this.vSalto = v;
    this.salto = Math.max(this.salto, 0.001);
  }

  // Traduce el estado lógico a la pose del modelo y lo coloca.
  sincronizar(dt: number, mirar?: THREE.Vector3) {
    const p = this.pose;
    const h = Math.hypot(this.vel.x, this.vel.z);
    p.vel = h;
    p.fase += h * dt * 1.55;
    // de espaldas: la velocidad va contra el frente (retroceder antes de patear, defensas que reculan)
    p.atras = h > 0.35 && h < 5 && this.vel.x * Math.sin(this.ang) + this.vel.z * Math.cos(this.ang) < -0.5 * h;
    const nuevo = this.estadoPose();
    if (nuevo !== p.estado) {
      p.estado = nuevo;
      p.t = 0;
    } else p.t += dt;
    p.salto = this.salto;
    p.lado = this.estado === 'estirada' ? this.ladoEstirada : p.lado;
    let mirarX = 0;
    if (mirar && this.libre) {
      const a = Math.atan2(mirar.x - this.pos.x, mirar.z - this.pos.z);
      mirarX = clamp(anguloDif(this.ang, a), -0.6, 0.6);
    }
    this.modelo.posar(p, dt, mirarX);
    this.modelo.raiz.position.set(this.pos.x, 0, this.pos.z);
    this.modelo.raiz.rotation.y = this.ang;
  }

  estadoForzado: number | null = null;
  private estadoPose(): number {
    if (this.estadoForzado !== null) return this.estadoForzado;
    switch (this.estado) {
      case 'barrida': return POSE.barrida;
      case 'caido': return this.dolor > 0 ? POSE.dolor : POSE.caido;
      case 'cabezazo': return POSE.cabezazo;
      case 'estirada': return POSE.estirada;
      case 'patada': return POSE.patada;
      case 'celebra': return POSE.celebra;
      case 'atajada': return POSE.atajada;
      case 'lateral': return POSE.lateral;
      case 'lanza': return POSE.lanza;
      case 'finta': return this.lujo?.tipo === 'bicicleta' ? POSE.bicicleta : this.lujo?.tipo === 'ruleta' || this.lujo?.tipo === 'autopase' || this.lujo?.tipo === 'huacha' ? POSE.normal : POSE.finta;
      default: return this.arquero ? POSE.listo : POSE.normal;
    }
  }

  // Para la cinemática / repetición: pone la pose a mano.
  ponerPose(estado: number, t: number, fase: number, vel: number, lado: number, salto: number) {
    const p = this.pose;
    p.estado = estado;
    p.t = t;
    p.fase = fase;
    p.vel = vel;
    p.lado = lado;
    p.salto = salto;
  }

  // Tiempo aproximado para llegar a un punto.
  tiempoA(x: number, z: number): number {
    const d = Math.hypot(x - this.pos.x, z - this.pos.z);
    const reaccion = this.libre ? 0.12 : 0.6;
    return reaccion + Math.max(0, d - 0.6) / (this.vmax * 1.15 * (0.75 + this.energia * 0.25));
  }

  get media() {
    const d = this.d;
    if (this.arquero) return Math.round(d.porteria * 0.8 + d.vel * 0.2);
    return Math.round((d.vel + d.pase + d.tiro + d.defensa + d.regate) / 5);
  }
}
