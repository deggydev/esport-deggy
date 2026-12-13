import * as THREE from 'three';
import { Estadio } from './estadio';
import { Modelo3D, POSE, poseNueva, type Pose } from './jugador3d';
import { EQUIPOS, FORMACIONES, equipoPorId } from '../datos/equipos';
import type { Apariencia, DatosJugador, Equipo, Uniforme } from '../datos/tipos';
import { motor } from '../nucleo/motor';

interface Figura { m: Modelo3D; pose: Pose; base: THREE.Vector3; ang: number; turno: number }

// Lobby: animaciones de Mixamo que van rotando (festejos, saltos, gestos y jugadas sin pelota).
const LOBBY = ['feliz', 'salto', 'gesto', 'chalaca', 'saltito', 'gesto_2', 'rodillas', 'cabezazo_2', 'idle_2', 'penal', 'listo', 'feliz', 'idle_4', 'salto'];
// Antes del partido: esperas variadas (con más peso), en guardia o arengando con el puño.
const GESTOS_PREVIA: number[] = [POSE.normal, POSE.normal, POSE.normal, POSE.listo, POSE.puno];

// Escena 3D de fondo para los menús: portada con jugadores celebrando, vista de equipos,
// alineación con los 11 parados en su puesto, y el creador de jugador.
export class Vitrina {
  escena = new THREE.Scene();
  cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.1, 900);
  private t = 0;
  modo: 'titulo' | 'equipos' | 'planteles' | 'alineacion' | 'creador' = 'titulo';
  private figuras: Figura[] = [];
  modelo: Modelo3D | null = null;
  private poseModelo = poseNueva();
  giroModelo = 0;
  verCara = false;
  private camPos = new THREE.Vector3(8, 2.2, 8);
  private camMira = new THREE.Vector3(0, 1, 0);
  private desplazar = 0; // corre la escena a un lado de la pantalla (fracción del ancho)
  private anillo: THREE.Mesh;
  marcado = -1; // jugador resaltado en la alineación
  estadio: Estadio;
  private claveActual = '';

  constructor() {
    this.escena.background = new THREE.Color(0x0e1420);
    this.escena.fog = new THREE.Fog(0x0e1420, 140, 380);
    this.escena.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a3a22, 0.8));
    const sol = new THREE.DirectionalLight(0xfff2dc, 1.15);
    sol.position.set(-30, 60, 40);
    this.escena.add(sol);
    const relleno = new THREE.DirectionalLight(0x9fb8ff, 0.35);
    relleno.position.set(30, 20, -30);
    this.escena.add(relleno);
    const e = new Estadio(EQUIPOS[0].local.camiseta, EQUIPOS[1].local.camiseta);
    e.noche(true);
    e.cargarPublicidad();
    this.escena.add(e.grupo);
    this.estadio = e;
    this.anillo = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 32), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, depthWrite: false }));
    this.anillo.rotation.x = -Math.PI / 2;
    this.anillo.position.y = 0.03;
    this.anillo.visible = false;
    this.escena.add(this.anillo);
  }

  activar() {
    motor.usar(this.escena, this.cam);
  }

  private limpiarFiguras() {
    for (const f of this.figuras) this.escena.remove(f.m.raiz);
    this.figuras = [];
    this.anillo.visible = false;
  }

  private figura(d: DatosJugador, eq: Equipo, base: THREE.Vector3, ang: number, arquero = false): Figura {
    const m = new Modelo3D({ ap: d.apariencia, uni: arquero ? eq.arquero : eq.local, numero: d.numero, apellido: d.apellido, arquero });
    m.raiz.position.copy(base);
    m.raiz.rotation.y = ang;
    this.escena.add(m.raiz);
    const f = { m, pose: poseNueva(), base: base.clone(), ang, turno: 0 };
    this.figuras.push(f);
    return f;
  }

  // Portada (lobby): siete jugadores de tu equipo en grupo, cada uno con sus animaciones de Mixamo.
  portada(idEquipo: string) {
    this.quitarModelo();
    this.modo = 'titulo';
    const clave = 'titulo:' + idEquipo;
    if (clave === this.claveActual) return;
    this.claveActual = clave;
    this.limpiarFiguras();
    const eq = equipoPorId(idEquipo);
    const creado = eq.plantel.find((j) => j.creado);
    const elegidos = [...new Set([creado, ...[9, 7, 10, 8, 5, 3, 0].map((i) => eq.plantel[i])].filter(Boolean))].slice(0, 7) as DatosJugador[];
    // al frente el creado (o el 10); detrás, en abanico, como foto de plantel
    const puestos = [[0, 1.3], [-1.15, 0.7], [1.15, 0.6], [-2.2, -0.2], [2.15, -0.35], [-0.6, -1.1], [0.65, -1.25]];
    elegidos.forEach((d, i) => {
      const [x, z] = puestos[i];
      const f = this.figura(d, eq, new THREE.Vector3(x, 0, z), 0, d === eq.plantel[0]);
      f.turno = -i * 0.9; // no cambian todos a la vez
      f.m.clipEspera(LOBBY[(i * 3) % LOBBY.length]);
    });
  }

  // Selección de equipos: un jugador de cada equipo mirándose de frente.
  equipos(local: Equipo, rival: Equipo) {
    this.quitarModelo();
    this.modo = 'equipos';
    const clave = 'equipos:' + local.id + ':' + rival.id;
    if (clave === this.claveActual) return;
    this.claveActual = clave;
    this.limpiarFiguras();
    this.figura(local.plantel[9], local, new THREE.Vector3(-0.62, 0, 0), 0.35);
    this.figura(rival.plantel[9], rival, new THREE.Vector3(0.62, 0, 0), -0.35);
  }

  // Planteles: tres jugadores de cada equipo al costado de su lista, cada uno con su propio movimiento.
  planteles(local: Equipo, rival: Equipo, listaL: DatosJugador[], listaR: DatosJugador[]) {
    this.quitarModelo();
    this.modo = 'planteles';
    const clave = 'plant:' + local.id + ':' + rival.id + ':' + listaL.concat(listaR).map((j) => j.id).join(',');
    if (clave === this.claveActual) return;
    this.claveActual = clave;
    this.limpiarFiguras();
    // el jugador creado sale primero; luego el 9, el 10 y un defensa
    const tres = (l: DatosJugador[]) => [...new Set([...l.filter((j) => j.creado), l[9], l[7], l[3]].filter(Boolean))].slice(0, 3);
    const sitios = [[1.05, -0.2], [0.62, 0.45], [0.32, -0.75]];
    [[local, listaL, -1], [rival, listaR, 1]].forEach(([eq, l, s]) => {
      tres(l as DatosJugador[]).forEach((d, i) => {
        const [x, z] = sitios[i];
        const sg = s as number;
        const f = this.figura(d, eq as Equipo, new THREE.Vector3(sg * x, 0, z), -sg * (0.45 + i * 0.12));
        f.turno = Math.random() * 7;
        f.pose.estado = GESTOS_PREVIA[Math.floor(Math.random() * GESTOS_PREVIA.length)];
      });
    });
  }

  // Alineación: los once titulares parados en su puesto (cancha "de mesa", comprimida).
  alineacion(eq: Equipo, lista: DatosJugador[], formacion: string) {
    this.quitarModelo();
    this.modo = 'alineacion';
    const clave = 'alin:' + eq.id + ':' + lista.slice(0, 11).map((j) => j.id).join(',') + ':' + formacion;
    if (clave === this.claveActual) return;
    this.claveActual = clave;
    this.limpiarFiguras();
    const form = FORMACIONES[formacion] ?? FORMACIONES['4-4-2'];
    form.forEach((p, i) => {
      const d = lista[i];
      if (d) this.figura(d, eq, this.puesto(p.x, p.z), Math.PI / 2 - p.z * 0.25, i === 0);
    });
  }

  private puesto(x: number, z: number) {
    return new THREE.Vector3((x + 0.5) * 22, 0, z * 11);
  }

  // Punto sobre la cabeza del jugador i (para las etiquetas de la alineación).
  cabezaDe(i: number, out = new THREE.Vector3()) {
    const f = this.figuras[i];
    return f ? out.copy(f.m.raiz.position).setY(2.25) : null;
  }

  private quitarModelo() {
    if (this.modelo) {
      this.escena.remove(this.modelo.raiz);
      this.modelo = null;
    }
  }

  mostrarModelo(ap: Apariencia | null, uni?: Uniforme, numero = 10, apellido = '') {
    this.quitarModelo();
    if (!ap) {
      this.claveActual = '';
      return;
    }
    this.modo = 'creador';
    this.claveActual = '';
    this.limpiarFiguras();
    this.modelo = new Modelo3D({ ap, uni: uni ?? EQUIPOS[0].local, numero, apellido });
    this.modelo.raiz.position.set(0, 0, 0);
    this.escena.add(this.modelo.raiz);
  }

  actualizar(dt: number) {
    this.t += dt;
    this.estadio.actualizar(dt);
    let suavizar = 1 - Math.exp(-3 * dt);
    if (this.modo === 'titulo') {
      // cámara cerca del grupo, con un vaivén lento (sin dar la vuelta entera)
      const a = Math.sin(this.t * 0.15) * 0.32;
      // corrida a la derecha: el grupo cae en el hueco entre el menú y el recuadro de detalle
      this.camPos.set(0.9 + Math.sin(a) * 7.2, 1.55 + Math.sin(this.t * 0.3) * 0.15, Math.cos(a) * 7.2);
      this.camMira.set(0.9, 1.0, 0);
      this.cam.fov = 34;
      this.desplazar = -0.17;
      for (const f of this.figuras) {
        // cada uno pasa a otra animación cada ~6 s y mira hacia la cámara
        f.turno += dt;
        if (f.turno > 6) {
          f.turno = Math.random() * 1.5;
          f.m.clipEspera(LOBBY[Math.floor(Math.random() * LOBBY.length)]);
        }
        f.pose.estado = POSE.normal;
        f.pose.t += dt;
        f.pose.vel = 0;
        const haciaCam = Math.atan2(this.cam.position.x - f.base.x, this.cam.position.z - f.base.z);
        let d = haciaCam - f.m.raiz.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        f.m.raiz.rotation.y += d * (1 - Math.exp(-2 * dt));
        f.m.posar(f.pose, dt);
      }
      suavizar = 1;
    } else if (this.modo === 'equipos') {
      this.camPos.set(0, 1.25, 5.6);
      this.camMira.set(0, 1.08, 0);
      this.cam.fov = 34;
      this.desplazar = 0;
      for (const f of this.figuras) {
        f.pose.estado = POSE.normal;
        f.pose.vel = 0;
        f.m.raiz.rotation.y = f.ang + Math.sin(this.t * 0.6 + f.base.x) * 0.08;
        f.m.posar(f.pose, dt);
      }
    } else if (this.modo === 'planteles') {
      this.camPos.set(0, 1.2, 5.4);
      this.camMira.set(0, 1.02, 0);
      this.cam.fov = 34;
      this.desplazar = 0;
      for (const f of this.figuras) {
        // cada uno cambia de gesto a su ritmo (las esperas ya varían solas dentro de POSE.normal)
        f.turno += dt;
        if (f.turno > 7) {
          f.turno = Math.random() * 2;
          f.pose.estado = GESTOS_PREVIA[Math.floor(Math.random() * GESTOS_PREVIA.length)];
          f.pose.t = 0;
        }
        f.pose.t += dt;
        f.pose.vel = 0;
        f.m.posar(f.pose, dt);
      }
    } else if (this.modo === 'alineacion') {
      // vista de frente, como la presentación de la tele: se les ve la cara
      this.camPos.set(21, 8, 0);
      this.camMira.set(-2.5, 0.4, 0);
      this.cam.fov = 42;
      this.desplazar = 0.2;
      this.figuras.forEach((f, i) => {
        f.pose.estado = i === 0 ? POSE.listo : POSE.normal;
        f.pose.vel = 0;
        f.m.posar(f.pose, dt);
      });
      const sel = this.figuras[this.marcado];
      this.anillo.visible = !!sel;
      if (sel) {
        this.anillo.position.set(sel.base.x, 0.03, sel.base.z);
        this.anillo.scale.setScalar(1 + Math.sin(this.t * 6) * 0.08);
      }
    } else if (this.modelo) {
      // en la vista de la cara mira a la cámara (con un vaivén suave); si no, gira despacio
      if (this.verCara) this.giroModelo = 0.35 + Math.sin(this.t * 0.8) * 0.45;
      else this.giroModelo += dt * 0.35;
      const r = this.modelo.raiz.rotation;
      r.y += (this.giroModelo - r.y) * (this.verCara ? 1 - Math.exp(-4 * dt) : 1);
      this.poseModelo.estado = POSE.normal;
      this.poseModelo.vel = 0;
      this.modelo.posar(this.poseModelo, dt);
      this.desplazar = 0;
      if (this.verCara) {
        this.camPos.set(0.38, 1.78, 1.25);
        this.camMira.set(0.2, 1.7, 0);
        this.cam.fov = 30;
      } else {
        this.camPos.set(1.05, 1.45, 3.6);
        this.camMira.set(0.95, 1.05, 0);
        this.cam.fov = 38;
      }
      suavizar = 1 - Math.exp(-6 * dt);
    }
    this.cam.position.lerp(this.camPos, suavizar);
    this.cam.lookAt(this.camMira);
    // corre el centro de la imagen para dejar sitio al menú
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (this.desplazar) this.cam.setViewOffset(W, H, W * this.desplazar, 0, W, H);
    else this.cam.clearViewOffset();
    this.cam.updateProjectionMatrix();
  }
}
