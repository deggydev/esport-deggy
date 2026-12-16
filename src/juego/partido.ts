import * as THREE from 'three';
import type { Clima, DatosJugador, Dificultad, Equipo, Uniforme } from '../datos/tipos';
import { FORMACIONES } from '../datos/equipos';
import { Jugador, type TipoLujo } from './jugador';
import { Pelota, predecir, resolverGlobo, resolverTiro, PASOS_PRED, DT_PRED } from './fisica';
import { Estadio } from '../mundo/estadio';
import { ClimaVivo } from '../mundo/clima';
import { elegirPelota } from '../mundo/pelotas';
import { Camaras } from './camaras';
import { Repeticion } from './repeticion';
import { narrador } from './narrador';
import { audio } from '../nucleo/audio';
import { motor } from '../nucleo/motor';
import { clamp, azar, prob, gauss, dist2, elegir, anguloDif } from '../nucleo/util';
import { HL, HW, ARCO_MEDIO, ARCO_ALTO, RADIO_PELOTA as R, direccion, arcoRivalX, arcoPropioX, enArea, AREA_MEDIO } from './cancha';
import { POSE, Modelo3D } from '../mundo/jugador3d';
import { pensarEquipo, decidirPortador, arqueroPensar } from './ia';
import { controlarUsuario } from './usuario';
import { BalonParado } from './balonParado';
import { Serie, type TipoSerie } from './serie';
import { AUSPICIO, type EventoAuspicio } from '../datos/marcas';
import { Cinematica } from './cinematica';
import type { Hud } from '../ui/hud';
import { datos } from '../nucleo/guardado';
import { ligaPorId, type Liga } from '../datos/ligas';

const manoTmp = new THREE.Vector3();
export interface ConfigPartido {
  local: Equipo;
  rival: Equipo;
  titulares: [DatosJugador[], DatosJugador[]];
  formaciones: [string, string];
  clima: Clima;
  duracion: number;
  dificultad: Dificultad;
  cinematica: boolean;
  visitante?: boolean; // el usuario (equipo 0) juega en la cancha del rival
  serie?: TipoSerie; // tanda de penales o desafío de tiros libres en vez de partido
}

export type Fase = 'cinematica' | 'parado' | 'juego' | 'especial' | 'gol' | 'repeticion' | 'entretiempo' | 'final' | 'falta' | 'tarjeta' | 'transicion';
export type TipoParado = 'saque' | 'lateral' | 'corner' | 'arco' | 'libre';

export class EquipoPartido {
  jugadores: Jugador[] = [];
  goles = 0;
  stats = { posesion: 0, tiros: 0, alArco: 0, faltas: 0, corners: 0, amarillas: 0, atajadas: 0 };
  goleadores: { nombre: string; minuto: number }[] = [];
  constructor(public datos: Equipo, public idx: number, public uni: Uniforme) {}
  get arquero() {
    return this.jugadores[0];
  }
  get activos() {
    return this.jugadores.filter((j) => !j.expulsado);
  }
}

const UNI_ARBITRO: Uniforme = { camiseta: 0x1b1b1b, detalle: 0xf2c94c, short: 0x111111, medias: 0x111111, numero: 0xf2c94c };

// Decisión del arquero frente a un remate (se calcula una vez por remate).
export interface DecisionArquero { salvar: boolean; z: number; y: number; t: number; atrapa: boolean; resuelta: boolean }

export class Partido {
  escena = new THREE.Scene();
  camaras = new Camaras();
  estadio: Estadio;
  clima: ClimaVivo;
  pelota = new Pelota();
  equipos: [EquipoPartido, EquipoPartido];
  arbitro: Jugador;
  todos: Jugador[] = []; // 22 + árbitro
  campo: Jugador[] = []; // 22
  repeticion: Repeticion;
  parado: BalonParado;
  cinematica: Cinematica;
  fase: Fase = 'cinematica';
  tFase = 0;
  reloj = 0; // segundos de juego
  periodo = 1;
  sacoPrimero = 0;
  escalaReloj: number;
  dueno: Jugador | null = null;
  enManos = false;
  // arquero que ya echó el brazo atrás para sacarla rodando (la suelta a mitad del movimiento)
  private saquePendiente: { arq: Jugador; obj: Jugador; t: number } | null = null;
  pasoAtras: Jugador | null = null; // en el saque del medio, el que recibe toca para atrás
  ultimoToque: Jugador | null = null;
  ultimoPase: { de: Jugador; a: Jugador | null; t: number } | null = null;
  centroAereo: { a: Jugador | null; base: THREE.Vector3; t: number } | null = null; // centro en el aire hacia el área
  tToque = 9;
  controlado: Jugador | null = null;
  objetivoPase: Jugador | null = null;
  candidatoCambio: Jugador | null = null; // a quién pasas con F / Q (marcador blanco)
  private marcaCambio!: THREE.Mesh;
  tray = new Float32Array(PASOS_PRED * 3);
  decision: DecisionArquero | null = null;
  tiroEnCurso: { de: Jugador; t: number; alArco: boolean } | null = null;
  pausado = false;
  dificultad: Dificultad;
  private acum = 0;
  private anillo: THREE.Mesh;
  private flecha: THREE.Mesh;
  private tRelleno = 12;
  private tPeligro = 0;
  carga = 0; // potencia del remate (R mantenida)
  terminado = false;
  serie: Serie | null = null;
  nombrePelota = '';
  // datos del último remate de penal o tiro libre (para el panel de estadísticas)
  ultimoRemate: { vel: number; obj: THREE.Vector3; calif: string; ladoArq: number; salvo: boolean } | null = null;
  alCarrera: (() => void) | null = null; // avisa cuando el pateador empieza a tomar carrera
  private tAuspicio: Record<string, number> = {};
  alTerminar: (() => void) | null = null;
  ultimoGol: { eq: number; autor: Jugador | null } | null = null;
  // celebración elegida al azar para cada gol
  private festejo: 'rodillas' | 'avion' | 'cielo' | 'giro' | 'puno' | 'baile' = 'rodillas';
  private festejoFase = 0; // 0 corre, 1 gesto
  private giroHecho = false;
  sinRepeticion = false;
  demo = false; // CPU contra CPU (para probar la IA)
  liga: Liga = ligaPorId(datos.config.liga);
  private cortina: { t: number; accion: () => void } | null = null;
  // falta en curso: se muestra la repetición y la tarjeta antes de cobrarla
  private faltaPend: { infractor: Jugador; victima: Jugador; tarjeta: 'amarilla' | 'roja' | null; punto: THREE.Vector3; eq: number } | null = null;

  // equipo dueño de la cancha
  get sede() {
    return this.cfg.visitante ? this.cfg.rival : this.cfg.local;
  }

  constructor(public cfg: ConfigPartido, public hud: Hud) {
    this.dificultad = cfg.dificultad;
    this.escalaReloj = 45 / cfg.duracion;
    this.estadio = cfg.visitante ? new Estadio(cfg.rival.local.camiseta, cfg.local.local.camiseta) : new Estadio(cfg.local.local.camiseta, cfg.rival.local.camiseta);
    this.escena.add(this.estadio.grupo);
    {
      const sede = this.sede;
      const otro = cfg.visitante ? cfg.local : cfg.rival;
      this.estadio.hinchada(`¡VAMOS ${sede.nombre.toUpperCase()}!`, sede.local.camiseta, sede.local.detalle, otro.local.camiseta);
    }
    this.estadio.cargarPublicidad();
    this.clima = new ClimaVivo(this.escena, cfg.clima, this.sede.liga);
    this.estadio.noche(this.clima.esNoche);
    this.clima.alCambiar = (c, antes) => this.alCambiarClima(c, antes);
    // una pelota distinta en cada partido (con nieve, la naranja)
    const bp = elegirPelota(this.clima.escenario === 'frio');
    this.pelota.vestir(bp.id);
    this.nombrePelota = bp.nombre;

    // de visitante, tu equipo es el que cambia de camiseta si chocan los colores
    this.equipos = cfg.visitante
      ? [new EquipoPartido(cfg.local, 0, this.uniformeVisita(cfg.rival.local, cfg.local)), new EquipoPartido(cfg.rival, 1, cfg.rival.local)]
      : [new EquipoPartido(cfg.local, 0, cfg.local.local), new EquipoPartido(cfg.rival, 1, this.uniformeVisita(cfg.local.local, cfg.rival))];
    for (const eq of this.equipos) {
      const form = FORMACIONES[cfg.formaciones[eq.idx]] ?? FORMACIONES['4-4-2'];
      cfg.titulares[eq.idx].forEach((d, i) => {
        const arq = i === 0;
        const uni = arq ? eq.datos.arquero : eq.uni;
        const j = new Jugador(d, eq.idx, form[i], uni, arq);
        eq.jugadores.push(j);
        this.campo.push(j);
        this.escena.add(j.modelo.raiz);
      });
    }
    const ref: DatosJugador = {
      id: 'arbitro', nombre: 'Árbitro', apellido: 'Árbitro', apodo: 'el árbitro', numero: 0, pos: 'MED', pie: 'der',
      vel: 70, pase: 50, tiro: 50, defensa: 50, regate: 50, porteria: 30,
      apariencia: { piel: 2, rostro: 'ovalado', cabello: 'rapado', colorCabello: 0, barba: 'ninguna', ojos: 0, cejas: 'normales', lentes: 'ninguno', accesorio: 'ninguno', colorAccesorio: 0, altura: 1, contextura: 1.05, botines: 0 },
    };
    this.arbitro = new Jugador(ref, -1, { pos: 'MED', x: 0, z: 0, rol: 'Árbitro' }, UNI_ARBITRO, false);
    this.arbitro.modelo = new Modelo3D({ ap: ref.apariencia, uni: UNI_ARBITRO, numero: null, apellido: '', arbitro: true });
    this.escena.add(this.arbitro.modelo.raiz);
    this.todos = [...this.campo, this.arbitro];

    this.escena.add(this.pelota.malla, this.pelota.sombra);
    // los jugadores, el árbitro, la pelota y los arcos proyectan sombra real
    const conSombra = [...this.campo.map((j) => j.modelo.raiz), this.arbitro.modelo.raiz, this.pelota.malla, ...this.estadio.arcoGrupo];
    for (const o of conSombra) o.traverse((m) => { if ((m as THREE.Mesh).isMesh && !((m as THREE.Mesh).material as THREE.Material).transparent) m.castShadow = true; });
    if (motor.renderer.shadowMap.enabled) for (const j of [...this.campo, this.arbitro]) (j.modelo.sombra.material as THREE.MeshBasicMaterial).opacity = 0.45;
    this.anillo = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.72, 28), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, depthWrite: false }));
    this.anillo.rotation.x = -Math.PI / 2;
    this.escena.add(this.anillo);
    this.flecha = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 4), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
    this.flecha.rotation.x = Math.PI;
    this.escena.add(this.flecha);
    this.marcaCambio = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.46, 3), new THREE.MeshBasicMaterial({ color: 0xf4f4ee }));
    this.marcaCambio.rotation.x = Math.PI;
    this.escena.add(this.marcaCambio);

    this.repeticion = new Repeticion(this.todos);
    this.parado = new BalonParado(this);
    this.cinematica = new Cinematica(this);
    this.camaras.cam.aspect = window.innerWidth / window.innerHeight;
  }

  // Si los colores chocan, la visita usa un uniforme alterno (blanco o negro).
  private uniformeVisita(local: Uniforme, rival: Equipo): Uniforme {
    const dif = (a: number, b: number) => {
      const r = ((a >> 16) & 255) - ((b >> 16) & 255);
      const g = ((a >> 8) & 255) - ((b >> 8) & 255);
      const bl = (a & 255) - (b & 255);
      return Math.sqrt(r * r + g * g + bl * bl);
    };
    if (dif(local.camiseta, rival.local.camiseta) > 140) return rival.local;
    const claro = dif(local.camiseta, 0xf2f2f2) > 200;
    return { camiseta: claro ? 0xf2f2f2 : 0x1b1e25, detalle: rival.local.camiseta, short: claro ? 0xf2f2f2 : 0x1b1e25, medias: rival.local.camiseta, numero: claro ? rival.local.camiseta : 0xf2f2f2 };
  }

  iniciar() {
    motor.usar(this.escena, this.camaras.cam);
    audio.tribunaActiva = true;
    audio.emocion(0.3);
    narrador.alSubtitulo = (t) => this.hud.subtitulo(t);
    this.hud.marcador(this);
    this.sacoPrimero = Math.random() < 0.5 ? 0 : 1;
    if (this.cfg.serie) {
      this.serie = new Serie(this, this.cfg.serie);
      this.serie.empezar();
    } else if (this.cfg.cinematica) {
      this.fase = 'cinematica';
      this.cinematica.empezar();
    } else {
      this.saqueInicial(this.sacoPrimero);
      audio.pito('largo');
      narrador.decir('inicio', this.vars(), 3);
    }
  }

  vars(j?: Jugador | null, j2?: Jugador | null, eq?: number): Record<string, string> {
    const e = eq ?? j?.eq ?? 0;
    const [a, b] = this.equipos;
    return {
      j: j?.d.apodo ?? '', j2: j2?.d.apodo ?? '', e: this.equipos[e]?.datos.nombre ?? '', r: this.equipos[1 - e]?.datos.nombre ?? '',
      est: this.sede.estadio, m: `${a.datos.nombre} ${a.goles}, ${b.datos.nombre} ${b.goles}`, min: String(this.minuto),
    };
  }

  get minuto() {
    return Math.floor(this.reloj / 60) + 1;
  }

  // ------------------------------------------------------------------ ciclo
  actualizar(dtReal: number) {
    if (this.pausado) return;
    const dt = Math.min(0.05, dtReal);
    this.acum += dt;
    let pasos = 0;
    while (this.acum >= 1 / 60 && pasos < 4) {
      this.paso(1 / 60);
      this.acum -= 1 / 60;
      pasos++;
    }
    if (pasos === 4) this.acum = 0;
    this.visual(dt);
  }

  // Cortinilla con el logo de la liga; la acción corre cuando la pantalla está tapada.
  pedirCortina(accion: () => void) {
    this.cortina = { t: 0, accion };
    this.hud.cortinilla(this.liga);
  }

  private paso(dt: number) {
    this.tFase += dt;
    if (this.cortina) {
      this.cortina.t += dt;
      if (this.cortina.t >= 0.44) {
        const a = this.cortina.accion;
        this.cortina = null;
        a();
      }
    }
    this.clima.actualizar(dt, this.camaras.mira);
    this.estadio.mojado(this.clima.mojado, this.clima.nevado);
    this.estadio.luces(this.clima.luces);
    this.estadio.actualizar(dt);
    switch (this.fase) {
      case 'cinematica':
        this.cinematica.actualizar(dt);
        this.separar(0.55);
        break;
      case 'juego':
        if (this.serie) {
          this.serie.vigilar(dt);
          this.separar();
          break;
        }
        this.reloj += dt * this.escalaReloj;
        this.simular(dt, true);
        this.chequearTiempo();
        break;
      case 'parado':
        this.simular(dt, false);
        this.parado.actualizarParado(dt);
        break;
      case 'especial':
        this.parado.actualizarEspecial(dt);
        this.separar(0.55);
        this.simularFisica(dt);
        break;
      case 'gol':
        this.celebrar(dt);
        for (let it = 0; it < 4; it++) this.separar(0.62); // en el abrazo se juntan, pero no se atraviesan (varias pasadas: llegan muchos al mismo punto)
        this.simularFisica(dt);
        if (this.tFase > 6.2) {
          this.fase = 'transicion';
          this.pedirCortina(() => this.empezarRepeticion());
        }
        break;
      case 'falta':
        this.quietos(dt);
        this.simularFisica(dt);
        this.arbitroAlPunto(dt);
        if (this.tFase > 1.4 || (this.tFase > 0.5 && this.saltar())) {
          this.fase = 'transicion';
          this.pedirCortina(() => this.repeticionFalta());
        }
        break;
      case 'tarjeta':
        this.escenaTarjeta(dt);
        break;
      case 'transicion':
        this.quietos(dt);
        break;
      case 'repeticion':
        if (this.repManual) break;
        if (!this.repeticion.avanzar(dt, this.pelota) || this.saltar()) this.finRepeticion();
        else this.camaraRepeticion(dt);
        break;
      case 'entretiempo':
      case 'final':
        for (const j of this.todos) {
          j.mover(0, 0, 0, dt);
          j.integrar(dt);
        }
        break;
    }
    if (this.fase === 'juego' || this.fase === 'parado' || this.fase === 'especial' || this.fase === 'gol' || this.fase === 'falta') this.repeticion.grabar(dt, this.pelota);
  }

  private saltar() {
    return this.hud.saltarPedido();
  }

  // Simulación completa del juego.
  private simular(dt: number, enJuego: boolean) {
    const p = this.pelota;
    if (!this.dueno) predecir(p.pos, p.vel, p.giro, this.clima.mojado, this.tray);
    pensarEquipo(this, 0, dt);
    pensarEquipo(this, 1, dt);
    if ((enJuego || this.parado.permiteControl) && !this.demo) controlarUsuario(this, dt);
    for (const eq of this.equipos) {
      arqueroPensar(this, eq.arquero, dt);
      if (enJuego && this.dueno && this.dueno.eq === eq.idx && !this.dueno.controlado) decidirPortador(this, this.dueno, dt);
    }
    if (this.centroAereo) {
      this.centroAereo.t += dt;
      if (this.centroAereo.t > 2.6 || this.dueno || (this.ultimoToque && this.ultimoToque !== this.ultimoPase?.de && this.centroAereo.t > 0.2)) {
        if (this.centroAereo && !this.demo) this.hud.ayuda(null);
        this.centroAereo = null;
      }
    }
    for (const j of this.campo) if (j.lujo) this.actualizarLujo(j, dt);
    for (const j of this.campo) if (!j.expulsado) j.integrar(dt);
    this.separar();
    this.moverArbitro(dt);
    this.arbitro.integrar(dt);
    if (enJuego) {
      this.simularPelota(dt);
      this.disputas(dt);
      this.cabezazos(dt);
      this.reglas();
      this.equipos[this.dueno ? this.dueno.eq : this.ultimoToque?.eq ?? 0].stats.posesion += dt;
      this.narrarAmbiente(dt);
    } else {
      this.pelotaConDueno(dt);
    }
    this.tToque += dt;
  }

  // Solo física (pelota y cuerpos), para tiros libres, penales y festejos.
  simularFisica(dt: number) {
    this.simularPelota(dt, false);
    for (const j of this.campo) if (!j.expulsado) j.integrar(dt);
    this.arbitro.integrar(dt);
    if (!this.dueno) predecir(this.pelota.pos, this.pelota.vel, this.pelota.giro, this.clima.mojado, this.tray);
  }

  private pelotaConDueno(dt: number) {
    const j = this.dueno;
    const p = this.pelota;
    if (!j) {
      p.paso(dt, this.clima.mojado);
      return;
    }
    if (this.enManos) {
      // la pelota va en las manos del modelo: entre las dos, o en la que lanza
      const fr = j.frente;
      if (j.estado === 'lanza') {
        j.modelo.puntoMano(false, p.pos);
        p.pos.y -= 0.08;
        p.pos.x += fr.x * 0.06;
        p.pos.z += fr.z * 0.06;
      }
      else {
        j.modelo.puntoMano(true, p.pos).add(j.modelo.puntoMano(false, manoTmp)).multiplyScalar(0.5);
        p.pos.x += fr.x * 0.13;
        p.pos.z += fr.z * 0.13;
        if (j.estado === 'lateral') p.pos.y += 0.06;
      }
      // la malla todavía no se armó: en el pecho
      if (Math.hypot(p.pos.x - j.pos.x, p.pos.z - j.pos.z) > 1.5) p.pos.set(j.pos.x + fr.x * 0.35, 1.1 + j.salto, j.pos.z + fr.z * 0.35);
      p.pos.y = Math.max(p.pos.y, R);
      p.vel.set(0, 0, 0);
      const sp = this.saquePendiente;
      if (sp && sp.arq === j) {
        sp.t -= dt;
        if (sp.t <= 0) this.soltarSaqueMano();
      }
      return;
    }
    if (j.lujo) {
      const L = j.lujo;
      const u = Math.min(1, L.t / L.dur);
      const fr = j.frente;
      const lat = new THREE.Vector3(fr.z, 0, -fr.x);
      let meta: THREE.Vector3;
      if (L.tipo === 'huacha') meta = L.inicio.clone().addScaledVector(L.fr, Math.min(3.8, u * 4.6)); // por entre las piernas
      else {
        let ad = 0.45, cos = 0;
        if (L.tipo === 'elastica') { cos = u < 0.35 ? -L.lado * 0.38 * (u / 0.35) : L.lado * 0.4; ad = 0.5; }
        if (L.tipo === 'ruleta') { ad = 0.28; }
        if (L.tipo === 'autopase') ad = 0.45 + Math.sin(Math.PI * u) * 1.5;
        if (L.tipo === 'bicicleta') ad = 0.5;
        meta = new THREE.Vector3(j.pos.x + fr.x * ad + lat.x * cos, R, j.pos.z + fr.z * ad + lat.z * cos);
      }
      meta.y = R;
      const k = L.tipo === 'elastica' ? 30 : 18;
      const prev = p.pos.clone();
      p.pos.lerp(meta, 1 - Math.exp(-k * dt));
      p.pos.y = R;
      p.vel.copy(p.pos).sub(prev).divideScalar(Math.max(dt, 0.001));
      return;
    }
    // conducción: la pelota va un poquito delante del pie
    const h = Math.hypot(j.vel.x, j.vel.z);
    const adelante = 0.42 + Math.min(0.5, h * 0.06);
    const meta = new THREE.Vector3(j.pos.x + j.frente.x * adelante, R, j.pos.z + j.frente.z * adelante);
    p.vel.set((meta.x - p.pos.x) / Math.max(dt, 0.001) * 0.35 + j.vel.x * 0.65, 0, (meta.z - p.pos.z) / Math.max(dt, 0.001) * 0.35 + j.vel.z * 0.65);
    p.pos.lerp(meta, 1 - Math.exp(-14 * dt));
    p.pos.y = R;
  }

  private simularPelota(dt: number, conReglas = true) {
    const p = this.pelota;
    if (this.dueno) {
      this.pelotaConDueno(dt);
      return;
    }
    const ev = p.paso(dt, this.clima.mojado);
    if (ev.poste) {
      audio.poste();
      if (conReglas && this.tiroEnCurso) {
        narrador.decir('poste', this.vars(this.tiroEnCurso.de), 3);
        audio.lamento();
        this.tiroEnCurso.alArco = false;
      }
    }
    if (ev.red) audio.red();
    if (ev.bote && p.vel.y > 2) audio.patada(0.15);
    // tomar la pelota suelta
    if (!this.dueno) this.recoger();
    this.resolverAtajada();
  }

  // ------------------------------------------------------------------ posesión
  private recoger() {
    const p = this.pelota;
    let mejor: Jugador | null = null;
    let md = 9;
    for (const j of this.campo) {
      if (j.expulsado || j.cdToque > 0 || !j.libre || j.aturdido > 0.3) continue;
      const manos = j.arquero && enArea(p.pos.x, p.pos.z, arcoPropioX(j.eq)) && !this.paseAtras(j);
      const radio = manos ? 1.1 : 0.72;
      const alto = manos ? 2.5 : 0.75;
      if (p.pos.y > alto + j.salto) continue;
      const d = dist2(j.pos.x, j.pos.z, p.pos.x, p.pos.z);
      if (d < radio && d < md) {
        md = d;
        mejor = j;
      }
    }
    if (!mejor) return;
    const rap = p.vel.length();
    const manos = mejor.arquero && enArea(p.pos.x, p.pos.z, arcoPropioX(mejor.eq)) && !this.paseAtras(mejor);
    // pelotas muy fuertes pueden rebotar en el cuerpo
    const esperado = this.ultimoPase?.a === mejor;
    const control = manos ? 1 : esperado ? clamp(1.45 - (rap - 15) / 18, 0.6, 1) : clamp(1.25 - (rap - 11) / 14, 0.35, 1) * (0.8 + mejor.d.regate / 500);
    if (!prob(control)) {
      p.vel.multiplyScalar(-0.25);
      p.vel.x += azar(-2, 2);
      p.vel.z += azar(-2, 2);
      p.vel.y = Math.abs(p.vel.y) * 0.3 + 1;
      mejor.cdToque = 0.35;
      this.ultimoToque = mejor;
      audio.patada(0.25);
      return;
    }
    this.darPelota(mejor, manos);
  }

  // Pase atrás: el último que tocó es un compañero del arquero (no puede usar las manos).
  paseAtras(arq: Jugador): boolean {
    const u = this.ultimoToque;
    return !!u && u !== arq && u.eq === arq.eq;
  }

  darPelota(j: Jugador, manos = false) {
    this.saquePendiente = null;
    if (this.pasoAtras && this.pasoAtras !== j) this.pasoAtras = null;
    const antes = this.ultimoToque;
    this.dueno = j;
    this.enManos = manos;
    for (const o of this.campo) o.esperaPase = false;
    this.ultimoToque = j;
    this.tToque = 0;
    this.decision = null;
    this.pelota.giro.set(0, 0, 0);
    if (this.tiroEnCurso && j.eq !== this.tiroEnCurso.de.eq && j.arquero && this.tiroEnCurso.alArco) {
      narrador.decir('atrapa', this.vars(j), 2);
    }
    this.tiroEnCurso = null;
    if (manos) {
      j.cambiar('atajada');
      j.vel.set(0, 0, 0);
      j.cdAccion = 1.0 + azar(0, 0.6);
    }
    // si recupera mi equipo, controlo al que la tiene
    if (j.eq === 0 && !j.arquero && !this.demo) this.cambiarControl(j);
    if (antes && antes.eq !== j.eq && !manos && this.ultimoPase && this.ultimoPase.de.eq !== j.eq && this.tToque < 0.1) {
      narrador.decir('quite', this.vars(j), 1, 8);
    }
    this.ultimoPase = null;
  }

  soltarPelota() {
    this.saquePendiente = null;
    this.dueno = null;
    this.enManos = false;
  }

  // Robos de pelota cuando un rival está pegado al que conduce.
  private disputas(dt: number) {
    const d = this.dueno;
    if (!d || this.enManos) return;
    if (d.lujo && d.lujo.exito) return;
    const p = this.pelota;
    for (const j of this.campo) {
      if (j.eq === d.eq || j.expulsado || !j.libre || j.cdDisputa > 0 || j.aturdido > 0) continue;
      const dist = dist2(j.pos.x, j.pos.z, p.pos.x, p.pos.z);
      if (dist > 1.1) continue;
      j.cdDisputa = 0.4;
      const h = Math.hypot(d.vel.x, d.vel.z);
      let ch = 0.12 * (j.d.defensa / Math.max(30, d.d.regate));
      if (h > d.vmax * 1.05) ch *= 1.4; // a full velocidad la pelota va más suelta
      if (d.controlado && this.hud.teclaLenta()) ch *= 0.55; // conducción lenta = protege
      if (j.controlado) ch *= 1.35;
      if (!j.controlado && j.eq === 1) ch *= { facil: 0.6, normal: 1, dificil: 1.35 }[this.dificultad];
      if (prob(ch)) {
        this.soltarPelota();
        const fr = j.frente;
        p.vel.set(fr.x * 3 + d.vel.x * 0.3, 0, fr.z * 3 + d.vel.z * 0.3);
        d.cdToque = 0.5;
        d.aturdido = 0.3;
        this.ultimoToque = j;
        audio.patada(0.3);
        break;
      }
    }
  }

  // Cabezazos: la pelota alta cerca de varios jugadores; gana el que salta mejor (o machaca D).
  private cabezazos(dt: number) {
    const p = this.pelota;
    if (this.dueno || p.pos.y < 1.2 || p.pos.y > 3.2 || p.vel.y > 3) return;
    const cand: { j: Jugador; s: number }[] = [];
    for (const j of this.campo) {
      if (j.expulsado || j.cdToque > 0 || j.arquero) continue;
      if (!(j.libre || j.estado === 'cabezazo')) continue;
      const alcance = 1.0 + j.insistencia * 0.35;
      const d = dist2(j.pos.x, j.pos.z, p.pos.x, p.pos.z);
      if (d > alcance) continue;
      const salto = 2.45 + j.insistencia * 0.25 + (j.d.defensa + j.d.tiro) / 400;
      if (p.pos.y > salto) continue;
      if (j.controlado && j.tUltimoD > 0.7) continue; // el jugador del usuario cabecea solo si presiona D
      const esCentro = this.centroAereo && this.centroAereo.a === j;
      // en un centro el defensa llega menos (va de espaldas al arco) y el cabeceador elegido llega más
      const defCentro = this.centroAereo && this.centroAereo.a && this.centroAereo.a.eq !== j.eq;
      if (!j.controlado && !prob(esCentro ? 0.35 : defCentro ? 0.035 : 0.12)) continue;
      const s = Math.random() * 0.6 + j.insistencia * 0.45 + (j.controlado ? 0.25 : 0) + (esCentro ? (j.controlado && j.insistencia > 0.3 ? 0.75 : 0.3) : 0) + (j.d.defensa + j.d.tiro) / 400 - d * 0.2;
      cand.push({ j, s });
    }
    if (!cand.length) return;
    cand.sort((a, b) => b.s - a.s);
    this.cabecear(cand[0].j);
  }

  cabecear(j: Jugador) {
    const p = this.pelota;
    j.cambiar('cabezazo');
    j.saltar(3.2);
    const ataque = direccion(j.eq);
    const distArco = Math.abs(arcoRivalX(j.eq) - p.pos.x);
    const vel = new THREE.Vector3();
    if (distArco < 22 && Math.abs(p.pos.z) < 22) {
      // cabezazo al arco
      let z = elegir([-1, 1]) * azar(0.5, ARCO_MEDIO - 0.4);
      if (j.controlado) {
        const f = this.hud.flechasMundo(this);
        if (Math.abs(f.z) > 0.3) z = Math.sign(f.z) * azar(1.2, ARCO_MEDIO - 0.3);
      }
      const err = (1.6 - j.d.tiro / 100) * 1.4 * (1 - j.insistencia * 0.2);
      const obj = new THREE.Vector3(arcoRivalX(j.eq), clamp(azar(0.2, 2.0) + gauss() * err * 0.5, 0.1, 3.4), z + gauss() * err);
      const v = resolverTiro(p.pos, obj, 15 + j.insistencia * 2 + j.d.tiro / 25, new THREE.Vector3(), this.clima.mojado);
      vel.copy(v);
      this.registrarTiro(j, obj);
      narrador.decir('cabezazo', this.vars(j), 3, 3);
    } else {
      // despeje o pase de cabeza hacia adelante
      const f = j.controlado ? this.hud.flechasMundo(this) : new THREE.Vector3(ataque, 0, 0);
      if (f.lengthSq() < 0.01) f.set(ataque, 0, 0);
      f.normalize();
      vel.set(f.x * 11, 5.5, f.z * 11);
    }
    this.soltarPelota();
    p.vel.copy(vel);
    p.giro.set(0, 0, 0);
    j.cdToque = 0.3;
    this.ultimoToque = j;
    this.tToque = 0;
    j.insistencia = 0;
    audio.patada(0.5);
  }

  // Separa a los jugadores que se pisan.
  // Nadie se mete dentro de otro: se empujan hasta quedar a la distancia de un cuerpo (también el árbitro).
  private separar(min = 0.6) {
    const c = this.campo;
    const m2 = min * min;
    for (let i = 0; i < c.length; i++) {
      const a = c[i];
      if (a.expulsado) continue;
      for (let k = i + 1; k < c.length; k++) {
        const b = c[k];
        if (b.expulsado) continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < m2 && d2 > 1e-6) {
          const d = Math.sqrt(d2);
          const em = (min - d) / 2;
          a.pos.x -= (dx / d) * em;
          a.pos.z -= (dz / d) * em;
          b.pos.x += (dx / d) * em;
          b.pos.z += (dz / d) * em;
        }
      }
      // el árbitro se hace a un lado (no empuja a los jugadores)
      const r = this.arbitro;
      const rx = r.pos.x - a.pos.x, rz = r.pos.z - a.pos.z, r2 = rx * rx + rz * rz;
      if (r2 < m2 && r2 > 1e-6) {
        const d = Math.sqrt(r2);
        r.pos.x += (rx / d) * (min - d);
        r.pos.z += (rz / d) * (min - d);
      }
    }
  }

  private moverArbitro(dt: number) {
    const a = this.arbitro;
    const p = this.pelota.pos;
    const mx = clamp(p.x - 7, -HL + 6, HL - 6);
    const mz = clamp(p.z - 11, -HW + 3, HW - 3);
    const dx = mx - a.pos.x;
    const dz = mz - a.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 1.5) a.mover(dx / d, dz / d, Math.min(6.5, d * 0.8), dt, p);
    else a.mover(0, 0, 0, dt, p);
  }

  // ------------------------------------------------------------------ acciones
  patear(j: Jugador, vel: THREE.Vector3, giro: THREE.Vector3, fuerza = 0.6) {
    const p = this.pelota;
    this.soltarPelota();
    p.vel.copy(vel);
    p.giro.copy(giro);
    if (p.pos.y < R + 0.01 && vel.y < 0) p.vel.y = 0;
    j.cdToque = 0.32;
    j.cambiar('patada');
    j.pose.lado = j.d.pie === 'izq' ? -1 : 1;
    j.ang = Math.atan2(vel.x, vel.z);
    this.ultimoToque = j;
    this.tToque = 0;
    this.decision = null;
    audio.patada(fuerza);
  }

  // Pase a un compañero. tipo: raso (Q), largo (A), curva (S).
  pasarA(j: Jugador, obj: Jugador, tipo: 'raso' | 'largo' | 'curva', narrar = true) {
    const p = this.pelota;
    const pase = j.d.pase / 100;
    let destino = obj.pos.clone();
    const d0 = dist2(p.pos.x, p.pos.z, destino.x, destino.z);
    let vel: THREE.Vector3;
    let giro = new THREE.Vector3();
    if (tipo === 'raso') {
      const D = 3.6 - this.clima.mojado * 1.0;
      let v0 = 0;
      for (let it = 0; it < 2; it++) {
        const d = dist2(p.pos.x, p.pos.z, destino.x, destino.z);
        v0 = d < 4 ? 5 : clamp(Math.sqrt(110 + 2 * D * d), 11, 30);
        const t = d / ((v0 + 8) / 2);
        destino = obj.pos.clone().addScaledVector(obj.vel, t * 0.35);
      }
      const err = (1 - pase) * 0.12 + (this.presion(j) < 1.5 ? 0.05 : 0);
      const a = Math.atan2(destino.x - p.pos.x, destino.z - p.pos.z) + gauss() * err;
      vel = new THREE.Vector3(Math.sin(a) * v0, 0, Math.cos(a) * v0);
    } else {
      const T = tipo === 'largo' ? 0.9 + d0 * 0.032 : 1.15 + d0 * 0.035;
      destino = obj.pos.clone().addScaledVector(obj.vel, T * 0.85);
      destino.x = clamp(destino.x, -HL + 1, HL - 1);
      destino.z = clamp(destino.z, -HW + 1, HW - 1);
      if (tipo === 'curva') {
        // efecto hacia el lado donde no hay rivales en la línea
        const lado = this.ladoLibre(j, destino);
        giro = new THREE.Vector3(0, lado * clamp(18 + d0 * 0.4, 18, 34), 0);
      }
      const err = (1 - pase) * 0.06 * d0;
      destino.x += gauss() * err;
      destino.z += gauss() * err;
      vel = resolverGlobo(p.pos, destino, T, giro, this.clima.mojado);
    }
    this.patear(j, vel, giro, tipo === 'raso' ? 0.45 : 0.7);
    this.ultimoPase = { de: j, a: obj, t: 0 };
    obj.cdToque = 0;
    obj.esperaPase = true;
    // el usuario pasa a controlar al que recibe
    if (j.eq === 0 && !obj.arquero && !this.demo) this.cambiarControl(obj);
    if (narrar) {
      if (tipo === 'largo' && d0 > 28) narrador.decir('pase_largo', this.vars(j, obj), 2, 6);
      else if (tipo === 'curva') narrador.decir('pase_curva', this.vars(j, obj), 2, 6);
      else narrador.decir('pase', this.vars(j, obj), 1, 7);
    }
  }

  // ¿Está por la banda en el último tercio? Ahí la A (pase largo) se vuelve centro.
  enZonaCentro(j: Jugador) {
    const s = direccion(j.eq);
    const aLinea = (arcoRivalX(j.eq) - j.pos.x) * s;
    return aLinea < 30 && aLinea > -1 && Math.abs(j.pos.z) > AREA_MEDIO - 3;
  }

  // Compañero que mejor puede cabecear dentro del área (las flechas eligen primer o segundo palo).
  mejorCabeceador(j: Jugador, aim?: THREE.Vector3): Jugador | null {
    const gx = arcoRivalX(j.eq);
    let mejor: Jugador | null = null;
    let ms = -1e9;
    for (const o of this.equipos[j.eq].jugadores) {
      if (o === j || o.expulsado || o.arquero) continue;
      const ax = Math.abs(gx - o.pos.x);
      if (ax > 20 || Math.abs(o.pos.z) > AREA_MEDIO + 1) continue;
      let s = (o.d.tiro + o.d.defensa) / 120 - Math.abs(ax - 9) * 0.06;
      for (const r of this.equipos[1 - j.eq].jugadores) if (!r.expulsado && dist2(r.pos.x, r.pos.z, o.pos.x, o.pos.z) < 2) s -= 0.35;
      if (aim && aim.lengthSq() > 0.01) {
        const v = new THREE.Vector3(o.pos.x - j.pos.x, 0, o.pos.z - j.pos.z).normalize();
        s += v.dot(aim.clone().normalize()) * 1.2;
      }
      if (s > ms) { ms = s; mejor = o; }
    }
    return mejor;
  }

  // Centro al área: la pelota llega a la altura de la cabeza del compañero.
  centro(j: Jugador, obj: Jugador | null, rasante = false) {
    const p = this.pelota;
    const s = direccion(j.eq);
    const gx = arcoRivalX(j.eq);
    const base = obj ? obj.pos.clone().addScaledVector(obj.vel, 0.3) : new THREE.Vector3(gx - s * 9, 0, -Math.sign(j.pos.z) * 1.5);
    base.x = clamp(base.x, -HL + 2, HL - 2);
    base.z = clamp(base.z, -AREA_MEDIO, AREA_MEDIO);
    const d = dist2(p.pos.x, p.pos.z, base.x, base.z);
    const T = clamp(1.3 + d * 0.022, 1.5, 2.1);
    const dirH = new THREE.Vector3(base.x - p.pos.x, 0, base.z - p.pos.z).normalize();
    // se pasa un poco del cabeceador para que le llegue a la cabeza y no a los pies
    const destino = base.clone().addScaledVector(dirH, (d / T) * 0.24);
    const err = (1 - j.d.pase / 100) * 0.05 * d;
    destino.x += gauss() * err;
    destino.z += gauss() * err;
    const giro = new THREE.Vector3(0, -Math.sign(j.pos.z) * s * 12, 0); // con efecto hacia el arco
    const vel = resolverGlobo(p.pos, destino, rasante ? T * 0.7 : T, giro, this.clima.mojado);
    this.patear(j, vel, giro, 0.7);
    this.ultimoPase = { de: j, a: obj, t: 0 };
    this.centroAereo = { a: obj, base, t: 0 };
    if (obj) {
      obj.cdToque = 0;
      obj.esperaPase = true;
      if (j.eq === 0 && !this.demo) this.cambiarControl(obj);
    }
    narrador.decir('centro', this.vars(j, obj ?? j), 3, 3);
    if (j.eq === 0 && !this.demo) this.hud.ayuda('¡CENTRO! Machaca D para cabecear · flechas: a qué palo');
  }

  // Pase al espacio (sin compañero en esa dirección).
  pasarEspacio(j: Jugador, dir: THREE.Vector3, tipo: 'raso' | 'largo' | 'curva') {
    const p = this.pelota;
    const d = tipo === 'raso' ? 14 : 28;
    const destino = new THREE.Vector3(p.pos.x + dir.x * d, 0, p.pos.z + dir.z * d);
    if (tipo === 'raso') {
      const v0 = 15;
      this.patear(j, new THREE.Vector3(dir.x * v0, 0, dir.z * v0), new THREE.Vector3(), 0.45);
    } else {
      const giro = tipo === 'curva' ? new THREE.Vector3(0, 22, 0) : new THREE.Vector3();
      this.patear(j, resolverGlobo(p.pos, destino, tipo === 'largo' ? 1.8 : 2.0, giro, this.clima.mojado), giro, 0.7);
    }
    this.ultimoPase = { de: j, a: null, t: 0 };
  }

  private ladoLibre(j: Jugador, destino: THREE.Vector3): number {
    const ax = destino.x - j.pos.x;
    const az = destino.z - j.pos.z;
    let izq = 0;
    let der = 0;
    for (const o of this.equipos[1 - j.eq].jugadores) {
      const ox = o.pos.x - j.pos.x;
      const oz = o.pos.z - j.pos.z;
      const t = (ox * ax + oz * az) / (ax * ax + az * az);
      if (t < 0 || t > 1) continue;
      const cruz = ax * oz - az * ox;
      if (cruz > 0) izq++;
      else der++;
    }
    return izq > der ? -1 : 1;
  }

  // Remate al arco (R): potencia 0–1; ladoZ elegido con las flechas (o null = al lado contrario del arquero).
  rematar(j: Jugador, potencia: number, ladoZ: number | null) {
    const p = this.pelota;
    const gx = arcoRivalX(j.eq);
    const arq = this.equipos[1 - j.eq].arquero;
    const dist = dist2(p.pos.x, p.pos.z, gx, 0);
    let z = ladoZ !== null ? ladoZ : arq.pos.z > p.pos.z * 0.2 ? -azar(1.2, ARCO_MEDIO - 0.45) : azar(1.2, ARCO_MEDIO - 0.45);
    const tiro = j.d.tiro / 100;
    const presion = this.presion(j) < 1.6 ? 1.4 : 1;
    const err = (0.25 + (1 - tiro) * 1.6 + dist * 0.035) * presion;
    let y = 0.35 + potencia * potencia * 1.5;
    if (potencia > 0.92) y += (potencia - 0.92) * 14; // demasiada fuerza: se va por arriba
    z += gauss() * err;
    y = Math.max(0.12, y + gauss() * err * 0.5);
    const obj = new THREE.Vector3(gx, y, z);
    const rapidez = 15 + potencia * 17 + tiro * 3;
    const giro = new THREE.Vector3(0, (j.d.pie === 'izq' ? -1 : 1) * azar(0, 10), 0);
    const vel = resolverTiro(p.pos, obj, rapidez, giro, this.clima.mojado);
    this.patear(j, vel, giro, 0.6 + potencia * 0.5);
    this.registrarTiro(j, obj);
    narrador.decir('tiro', this.vars(j), 2, 2);
  }

  registrarTiro(j: Jugador, obj: THREE.Vector3) {
    const alArco = Math.abs(obj.z) < ARCO_MEDIO && obj.y < ARCO_ALTO;
    this.equipos[j.eq].stats.tiros++;
    if (alArco) this.equipos[j.eq].stats.alArco++;
    this.tiroEnCurso = { de: j, t: 0, alArco };
    this.decision = null;
    audio.emocion(0.9);
  }

  // Tiro dirigido (E): fuerte hacia donde apuntan las flechas.
  tiroDirigido(j: Jugador, dir: THREE.Vector3) {
    const gx = arcoRivalX(j.eq);
    const haciaArco = Math.sign(dir.x) === Math.sign(gx) && Math.abs(gx - j.pos.x) < 30;
    if (haciaArco) {
      // apunta al arco por el lado que marcan las flechas
      const z = clamp(j.pos.z + dir.z * 40, -ARCO_MEDIO + 0.4, ARCO_MEDIO - 0.4);
      this.rematar(j, 0.75, z);
      return;
    }
    const v = 22;
    this.patear(j, new THREE.Vector3(dir.x * v, 3.5, dir.z * v), new THREE.Vector3(), 0.8);
    this.ultimoPase = { de: j, a: null, t: 0 };
  }

  // Jugadas de lujo con la pelota. Según las flechas respecto a hacia dónde mira:
  // sin flecha = bicicleta, al costado = elástica, atrás = ruleta, adelante = huacha (caño) si hay rival al frente, si no autopase.
  hacerLujo(j: Jugador, flechas: THREE.Vector3, forzar?: TipoLujo) {
    if (j.cdAccion > 0 || !j.libre || this.dueno !== j || this.enManos) return;
    const fr = j.frente.clone();
    const lat = new THREE.Vector3(fr.z, 0, -fr.x);
    const hay = flechas.lengthSq() > 0.01;
    const f = hay ? flechas.clone().normalize() : new THREE.Vector3();
    // rival al frente (para la huacha)
    let rival: Jugador | null = null;
    for (const o of this.equipos[1 - j.eq].jugadores) {
      if (o.expulsado || o.arquero) continue;
      const dx = o.pos.x - j.pos.x, dz = o.pos.z - j.pos.z;
      const ad = dx * fr.x + dz * fr.z;
      if (ad > 0.6 && ad < 3.2 && Math.abs(dx * lat.x + dz * lat.z) < 1.2) rival = o;
    }
    let tipo: TipoLujo = 'bicicleta';
    if (forzar) tipo = forzar;
    else if (hay) {
      const ad = f.dot(fr);
      tipo = ad < -0.45 ? 'ruleta' : ad > 0.6 ? (rival ? 'huacha' : 'autopase') : 'elastica';
    }
    const lado = hay && Math.abs(f.dot(lat)) > 0.15 ? Math.sign(f.dot(lat)) : prob(0.5) ? 1 : -1;
    const dur = { bicicleta: 0.75, elastica: 0.55, ruleta: 0.8, huacha: 0.7, autopase: 0.45 }[tipo];
    const exito = prob(clamp(0.55 + j.d.regate / 230 - (tipo === 'huacha' ? 0.12 : 0) - (j.energia < 0.15 ? 0.2 : 0), 0.35, 0.95));
    j.lujo = { tipo, t: 0, dur, lado, fr, lat, ang0: j.ang, inicio: this.pelota.pos.clone(), exito, hecho: false };
    j.durFinta = dur;
    j.cambiar('finta');
    j.pose.lado = lado;
    j.cdAccion = dur + 0.45;
    audio.patada(0.1);
  }

  // Mueve al jugador y decide el efecto de la jugada (lo llama simular cada paso).
  private actualizarLujo(j: Jugador, dt: number) {
    const L = j.lujo!;
    if (this.dueno !== j || j.estado !== 'finta') {
      j.lujo = null;
      return;
    }
    L.t += dt;
    const u = Math.min(1, L.t / L.dur);
    const v = new THREE.Vector3();
    const dirLado = L.fr.clone().multiplyScalar(0.65).addScaledVector(L.lat, L.lado).normalize();
    switch (L.tipo) {
      case 'bicicleta': v.copy(u < 0.68 ? L.fr.clone().multiplyScalar(2.0) : dirLado.multiplyScalar(7.2)); break;
      case 'elastica': v.copy(u < 0.35 ? L.fr.clone().multiplyScalar(1.8).addScaledVector(L.lat, -L.lado * 1.6) : dirLado.multiplyScalar(7.8)); break;
      case 'ruleta':
        j.ang = L.ang0 + L.lado * Math.PI * 2 * Math.min(1, u / 0.92);
        v.copy(L.lat).multiplyScalar(L.lado * 3.2).addScaledVector(L.fr, 2.0);
        break;
      case 'huacha': v.copy(L.fr).addScaledVector(L.lat, L.lado * 1.3 * Math.cos(Math.PI * u)).normalize().multiplyScalar(7.6); break;
      case 'autopase': v.copy(L.fr).multiplyScalar(8.6); break;
    }
    j.vel.copy(v);
    // en la elástica y la bicicleta sigue mirando al frente; en la huacha y el autopase, hacia donde corre
    if (L.tipo === 'elastica' || L.tipo === 'bicicleta') j.ang = L.ang0;
    else if (L.tipo !== 'ruleta') j.ang = Math.atan2(v.x, v.z);
    // momento clave: ¿le salió?
    if (!L.hecho && u >= 0.5) {
      L.hecho = true;
      if (!L.exito) {
        // se le fue larga
        this.soltarPelota();
        this.pelota.vel.set(L.fr.x * 4 + azar(-1.5, 1.5), 0, L.fr.z * 4 + azar(-1.5, 1.5));
        j.cdToque = 0.4;
        j.lujo = null;
        narrador.decir('lujo_falla', this.vars(j), 2, 6);
        return;
      }
      let alguno = false;
      for (const o of this.equipos[1 - j.eq].jugadores) {
        if (o.expulsado || o.arquero) continue;
        if (dist2(o.pos.x, o.pos.z, j.pos.x, j.pos.z) < 3.4 && prob(0.55 + j.d.regate / 300 - o.d.defensa / 450 + (L.tipo === 'huacha' ? 0.25 : 0))) {
          o.aturdido = 0.9;
          o.vel.multiplyScalar(0.15);
          alguno = true;
        }
      }
      if (alguno || L.tipo === 'huacha') {
        narrador.decir('lujo_' + L.tipo, this.vars(j), 2, 5);
        audio.grito(0.5, 1.5);
      }
    }
    if (u >= 1) {
      j.lujo = null;
      if (L.tipo === 'ruleta') j.ang = L.ang0;
    }
  }

  finta(j: Jugador, dir: THREE.Vector3) {
    // la IA también hace jugadas: elige una según el espacio
    if (this.dueno === j) {
      this.hacerLujo(j, prob(0.35) ? new THREE.Vector3() : dir, elegir(['bicicleta', 'elastica', 'elastica', 'ruleta'] as TipoLujo[]));
      return;
    }
    if (j.cdAccion > 0) return;
    j.cdAccion = 1.1;
    j.cambiar('finta');
    // amague lateral: se mueve de costado y deja parados a los que marcan
    const lado = new THREE.Vector3(-j.frente.z, 0, j.frente.x).multiplyScalar(prob(0.5) ? 1 : -1);
    const d = dir.lengthSq() > 0.01 ? dir.clone().normalize() : lado;
    j.vel.set(d.x * 7.5, 0, d.z * 7.5);
    // hacia qué lado se tira (para la pose)
    const fr = j.frente;
    j.pose.lado = fr.x * d.z - fr.z * d.x >= 0 ? 1 : -1;
    audio.patada(0.12);
    let alguno = false;
    for (const o of this.equipos[1 - j.eq].jugadores) {
      if (dist2(o.pos.x, o.pos.z, j.pos.x, j.pos.z) < 3.2 && prob(0.45 + j.d.regate / 250 - o.d.defensa / 400)) {
        o.aturdido = 0.8;
        o.vel.multiplyScalar(0.2);
        alguno = true;
      }
    }
    if (alguno) narrador.decir('finta', this.vars(j), 2, 6);
  }

  // Arquero con la pelota en las manos: la lanza con la mano a un compañero (rasante, a los pies).
  saqueMano(arq: Jugador, obj: Jugador) {
    if (this.saquePendiente) return;
    arq.ang = Math.atan2(obj.pos.x - arq.pos.x, obj.pos.z - arq.pos.z); // de frente al compañero
    arq.vel.set(0, 0, 0);
    arq.cambiar('lanza');
    arq.cdAccion = 1;
    this.saquePendiente = { arq, obj, t: 0.3 };
  }

  private soltarSaqueMano() {
    const { arq, obj } = this.saquePendiente!;
    this.saquePendiente = null;
    const p = this.pelota;
    const desde = p.pos.clone();
    const d = dist2(desde.x, desde.z, obj.pos.x, obj.pos.z);
    const T = 0.45 + d * 0.03;
    const v = resolverGlobo(desde, obj.pos.clone().addScaledVector(obj.vel, T * 0.5), T, new THREE.Vector3(), this.clima.mojado);
    this.soltarPelota();
    p.vel.copy(v);
    arq.cdToque = 0.5;
    this.ultimoToque = arq;
    this.tToque = 0;
    this.ultimoPase = { de: arq, a: obj, t: 0 };
    obj.esperaPase = true;
    if (arq.eq === 0 && !this.demo) this.cambiarControl(obj);
    audio.patada(0.2);
  }

  // Arquero: despeje largo de volea hasta la media cancha (o al compañero elegido).
  despejeArquero(arq: Jugador, dir: THREE.Vector3, obj: Jugador | null) {
    const p = this.pelota;
    const s = direccion(arq.eq);
    const d = dir.clone();
    if (d.x * s < 0.3) d.set(s, 0, d.z * 0.6); // siempre hacia adelante
    d.normalize();
    let destino: THREE.Vector3;
    // al compañero elegido solo si está lejos (de media cancha para adelante); si no, a la media cancha
    if (obj && (obj.pos.x - arq.pos.x) * s > 38) destino = obj.pos.clone().addScaledVector(obj.vel, 1.6);
    else destino = new THREE.Vector3(arq.pos.x + d.x * 52, 0, arq.pos.z + d.z * 52);
    destino.x = clamp(destino.x, -HL + 3, HL - 3);
    destino.z = clamp(destino.z + gauss() * 3, -HW + 3, HW - 3);
    p.pos.set(arq.pos.x + arq.frente.x * 0.6, 0.7, arq.pos.z + arq.frente.z * 0.6);
    this.enManos = false;
    arq.cambiar('libre');
    const vel = resolverGlobo(p.pos, destino, 2.5, new THREE.Vector3(), this.clima.mojado);
    this.patear(arq, vel, new THREE.Vector3(), 0.9);
    this.ultimoPase = { de: arq, a: obj, t: 0 };
    if (obj) obj.esperaPase = true;
    narrador.decir('pase_largo', this.vars(arq, obj ?? undefined), 1, 10);
    // tomo al compañero que mejor llega a la caída
    if (arq.eq === 0 && !this.demo) {
      let mejor: Jugador | null = null;
      let md = 1e9;
      for (const j of this.equipos[0].jugadores) {
        if (j.expulsado || j.arquero) continue;
        const dd = dist2(j.pos.x, j.pos.z, destino.x, destino.z);
        if (dd < md) { md = dd; mejor = j; }
      }
      if (mejor) this.cambiarControl(mejor);
    }
  }

  // Quite de pie (W, toque corto): si el rival está cerca, mete el pie; si está lejos, corre a presionar o a cortar el pase.
  quitar(j: Jugador) {
    if (!j.libre || j.cdAccion > 0) return;
    const d = this.dueno;
    const b = this.pelota.pos;
    const dist = dist2(j.pos.x, j.pos.z, b.x, b.z);
    if (d && d.eq !== j.eq && dist < 2.0) {
      j.cdAccion = 0.7;
      j.ang = Math.atan2(b.x - j.pos.x, b.z - j.pos.z);
      j.cambiar('patada');
      j.pose.lado = 1;
      j.vel.set(Math.sin(j.ang) * 4.5, 0, Math.cos(j.ang) * 4.5);
      const detras = Math.abs(Math.atan2(Math.sin(d.ang - j.ang), Math.cos(d.ang - j.ang))) < 0.9;
      if (detras && prob(0.3)) {
        d.cambiar('caido');
        d.vel.multiplyScalar(0.3);
        this.cobrarFalta(j, d, false);
        return;
      }
      let ch = 0.52 + (j.d.defensa - d.d.regate) / 200;
      if (detras) ch *= 0.6;
      if (d.controlado && this.hud.teclaLenta()) ch *= 0.7; // conducción lenta protege
      if (prob(clamp(ch, 0.2, 0.82))) {
        this.soltarPelota();
        d.cdToque = 0.5;
        d.aturdido = 0.3;
        if (prob(0.55)) {
          this.pelota.colocar(j.pos.x + Math.sin(j.ang) * 0.5, j.pos.z + Math.cos(j.ang) * 0.5);
          this.darPelota(j);
        } else {
          this.pelota.vel.set(Math.sin(j.ang) * 4 + azar(-1.5, 1.5), 0, Math.cos(j.ang) * 4 + azar(-1.5, 1.5));
          this.ultimoToque = j;
          this.tToque = 0;
        }
        audio.patada(0.35);
        narrador.decir('quite', this.vars(j), 1, 8);
      } else j.aturdido = 0.35; // se quedó corto
      return;
    }
    j.presionAuto = 0.9;
  }

  // Barrida (W sin pelota): se lanza; si toca la pelota primero, la gana; si toca al rival, falta.
  barrer(j: Jugador) {
    if (!j.libre || j.cdAccion > 0) return;
    j.cdAccion = 1.4;
    j.cambiar('barrida');
    const p = this.pelota;
    const d = this.dueno;
    // se lanza hacia la pelota
    j.ang = Math.atan2(p.pos.x - j.pos.x, p.pos.z - j.pos.z);
    this.revisarBarrida(j, d);
  }

  private barridas: { j: Jugador; rival: Jugador | null; t: number; hecho: boolean }[] = [];
  private revisarBarrida(j: Jugador, rival: Jugador | null) {
    this.barridas.push({ j, rival, t: 0, hecho: false });
  }

  private procesarBarridas(dt: number) {
    const p = this.pelota;
    for (const b of this.barridas) {
      b.t += dt;
      if (b.hecho || b.t > 0.6) {
        b.hecho = true;
        continue;
      }
      const j = b.j;
      const pie = new THREE.Vector3(j.pos.x + j.frente.x * 0.9, 0, j.pos.z + j.frente.z * 0.9);
      const dBal = dist2(pie.x, pie.z, p.pos.x, p.pos.z);
      const rival = this.dueno && this.dueno.eq !== j.eq ? this.dueno : null;
      if (dBal < 0.95 && p.pos.y < 0.6) {
        // por detrás es más difícil sacarla limpia
        const detras = rival ? Math.abs(Math.atan2(Math.sin(rival.ang - j.ang), Math.cos(rival.ang - j.ang))) < 0.9 : false;
        if (prob(detras ? 0.45 : 0.82)) {
          if (rival) {
            rival.cdToque = 0.6;
            rival.aturdido = 0.4;
          }
          this.soltarPelota();
          p.vel.set(j.frente.x * 6 + azar(-1, 1), 0, j.frente.z * 6 + azar(-1, 1));
          this.ultimoToque = j;
          this.tToque = 0;
          audio.patada(0.5);
          narrador.decir('barrida_ok', this.vars(j), 2, 5);
          b.hecho = true;
          continue;
        }
      }
      // choca con un rival antes que con la pelota: falta
      for (const o of this.equipos[1 - j.eq].jugadores) {
        if (o.expulsado || !o.libre) continue;
        if (dist2(pie.x, pie.z, o.pos.x, o.pos.z) < 0.75 && (dBal > 0.9 || o !== this.dueno)) {
          o.cambiar('caido');
          o.vel.multiplyScalar(0.3);
          b.hecho = true;
          const detras = Math.abs(Math.atan2(Math.sin(o.ang - j.ang), Math.cos(o.ang - j.ang))) < 1.0;
          this.cobrarFalta(j, o, detras);
          return;
        }
      }
    }
    this.barridas = this.barridas.filter((b) => !b.hecho);
  }

  cambiarControl(j: Jugador | null) {
    if (this.controlado) this.controlado.controlado = false;
    this.controlado = j;
    if (j) j.controlado = true;
  }

  // Cuántos metros hay hasta el rival más cercano.
  presion(j: Jugador): number {
    let m = 99;
    for (const o of this.equipos[1 - j.eq].jugadores) {
      if (o.expulsado) continue;
      m = Math.min(m, dist2(o.pos.x, o.pos.z, j.pos.x, j.pos.z));
    }
    return m;
  }

  // ------------------------------------------------------------------ arquero
  private resolverAtajada() {
    const dcs = this.decision;
    if (!dcs || dcs.resuelta || this.dueno) return;
    const p = this.pelota;
    const eqDef = p.vel.x > 0 ? 1 : 0; // la pelota va hacia el arco del equipo que defiende ese lado
    const arq = this.equipos[eqDef].arquero;
    const mano = new THREE.Vector3(arq.pos.x, 0.9 + arq.salto, arq.pos.z);
    if (arq.estado === 'estirada') mano.z += 0; // ya se movió con la estirada
    const d = Math.hypot(p.pos.x - mano.x, p.pos.z - mano.z, (p.pos.y - mano.y) * 0.6);
    const pasando = Math.abs(p.pos.x - arq.pos.x) < 0.6;
    if (!pasando) return;
    dcs.resuelta = true;
    if (!dcs.salvar || d > 2.6) return;
    this.equipos[eqDef].stats.atajadas++;
    if (dcs.atrapa && p.vel.length() < 24) {
      this.darPelota(arq, true);
      narrador.decir('atajada', this.vars(arq), 3);
      audio.grito(0.6, 2);
    } else {
      // rechazo: la manda al costado o al córner
      const s = -Math.sign(p.vel.x);
      const lado = Math.sign(p.pos.z - arq.pos.z) || 1;
      p.vel.set(s * azar(3, 7), azar(2, 6), lado * azar(5, 10));
      p.giro.set(0, 0, 0);
      this.ultimoToque = arq;
      this.tToque = 0;
      arq.cdToque = 0.5;
      audio.patada(0.7);
      narrador.decir('atajada', this.vars(arq), 3);
      audio.grito(0.7, 2.2);
      if (this.tiroEnCurso) this.tiroEnCurso.alArco = false;
    }
  }

  // ------------------------------------------------------------------ reglas
  private reglas() {
    this.procesarBarridas(1 / 60);
    if (this.ultimoPase) this.ultimoPase.t += 1 / 60;
    if (this.tiroEnCurso) this.tiroEnCurso.t += 1 / 60;
    const p = this.pelota.pos;
    // gol
    if (Math.abs(p.x) > HL + R && Math.abs(p.z) < ARCO_MEDIO && p.y < ARCO_ALTO) {
      const eqGol = p.x > 0 ? 0 : 1;
      this.gol(eqGol);
      return;
    }
    if (this.dueno && !this.enManos) {
      // con dueño, el que conduce no puede salir del todo
      if (Math.abs(p.z) > HW + R || Math.abs(p.x) > HL + R) this.fueraDeJuego(p);
      return;
    }
    if (Math.abs(p.z) > HW + R || (Math.abs(p.x) > HL + R && !(Math.abs(p.z) < ARCO_MEDIO && p.y < ARCO_ALTO))) this.fueraDeJuego(p);
  }

  private fueraDeJuego(p: THREE.Vector3) {
    const ult = this.ultimoToque;
    const eqUlt = ult ? ult.eq : 0;
    if (this.tiroEnCurso && Math.abs(p.x) > HL) {
      narrador.decir('tiro_fuera', this.vars(this.tiroEnCurso.de), 3);
      audio.lamento();
    }
    this.tiroEnCurso = null;
    if (Math.abs(p.z) > HW + R && Math.abs(p.x) <= HL) {
      this.parado.preparar('lateral', 1 - eqUlt, clamp(p.x, -HL + 1, HL - 1), Math.sign(p.z) * HW);
      return;
    }
    // salió por la línea de fondo
    const ladoArco = Math.sign(p.x); // +1 arco del equipo 1
    const defensor = ladoArco > 0 ? 1 : 0;
    if (eqUlt === defensor) this.parado.preparar('corner', 1 - defensor, ladoArco * HL, Math.sign(p.z) * HW);
    else this.parado.preparar('arco', defensor, ladoArco * (HL - 5.5), 0);
  }

  cobrarFalta(infractor: Jugador, victima: Jugador, fuerte: boolean) {
    this.equipos[infractor.eq].stats.faltas++;
    audio.pito('corto');
    const p = victima.pos;
    const eq = victima.eq;
    narrador.decir('falta', this.vars(infractor), 3);
    // tarjeta (se muestra después de la repetición)
    let tarjeta: 'amarilla' | 'roja' | null = null;
    if (prob(fuerte ? 0.5 : 0.12)) {
      infractor.amarillas++;
      this.equipos[infractor.eq].stats.amarillas++;
      tarjeta = infractor.amarillas >= 2 ? 'roja' : 'amarilla';
    }
    this.hud.aviso('FALTA', infractor.d.apellido, 'normal');
    this.auspiciar('falta', 1, 3);
    this.hud.ayuda(null);
    this.faltaPend = { infractor, victima, tarjeta, punto: p.clone(), eq };
    // la víctima se queda en el piso con dolor (más si fue fuerte o hubo tarjeta)
    if (victima.estado !== 'caido') victima.cambiar('caido');
    victima.dolor = (fuerte || tarjeta ? azar(8, 11) : azar(5, 7));
    setTimeout(() => narrador.decir('dolor', this.vars(victima), 2, 8), 1800);
    this.soltarPelota();
    this.carga = 0;
    this.fase = 'falta';
    this.tFase = 0;
  }

  // Todos frenan (pausas entre jugadas).
  private quietos(dt: number) {
    for (const j of this.todos) {
      if (j.expulsado) continue;
      j.mover(0, 0, 0, dt);
      j.integrar(dt);
    }
  }

  private arbitroAlPunto(dt: number) {
    const f = this.faltaPend;
    if (!f) return;
    const a = this.arbitro;
    const dx = f.punto.x - a.pos.x;
    const dz = f.punto.z + 2.5 - a.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 1) a.mover(dx / d, dz / d, Math.min(7, d * 1.5), dt, f.punto);
  }

  // Repetición de la falta en cámara lenta.
  private repeticionFalta() {
    if (this.sinRepeticion || !this.repeticion.empezar(4.2, 0.5)) {
      this.trasRepeticion();
      return;
    }
    this.fase = 'repeticion';
    this.tFase = 0;
    this.hud.repeticion(true);
    this.dueno = null;
  }

  // Después de la repetición: la tarjeta (si hay) y luego el cobro.
  private escenaFalta() {
    const f = this.faltaPend!;
    if (!f.tarjeta) {
      this.cobrarPendiente();
      return;
    }
    const inf = f.infractor;
    const a = this.arbitro;
    inf.cambiar('libre');
    inf.estadoForzado = null;
    inf.vel.set(0, 0, 0);
    inf.salto = 0;
    inf.pos.set(clamp(f.punto.x, -HL + 3, HL - 3), 0, clamp(f.punto.z - 1.2, -HW + 3, HW - 3));
    a.pos.set(inf.pos.x + 0.6, 0, inf.pos.z + 1.9);
    a.vel.set(0, 0, 0);
    inf.ang = Math.atan2(a.pos.x - inf.pos.x, a.pos.z - inf.pos.z);
    a.ang = Math.atan2(inf.pos.x - a.pos.x, inf.pos.z - a.pos.z);
    // nadie encima de la escena
    for (const j of this.campo) {
      if (j === inf || j.expulsado) continue;
      const d = dist2(j.pos.x, j.pos.z, a.pos.x, a.pos.z);
      if (d < 3.5) j.pos.x += (j.pos.x >= a.pos.x ? 1 : -1) * (3.5 - d + 0.5);
    }
    this.fase = 'tarjeta';
    this.tFase = 0;
    this.camaras.libre = true;
  }

  private escenaTarjeta(dt: number) {
    const f = this.faltaPend!;
    const a = this.arbitro;
    const inf = f.infractor;
    this.quietos(dt);
    a.ang = Math.atan2(inf.pos.x - a.pos.x, inf.pos.z - a.pos.z);
    inf.ang = Math.atan2(a.pos.x - inf.pos.x, a.pos.z - inf.pos.z);
    const t = this.tFase;
    if (t > 0.55 && a.estadoForzado !== POSE.tarjeta) {
      a.estadoForzado = POSE.tarjeta;
      a.pose.t = 0;
      a.modelo.mostrarTarjeta(f.tarjeta);
      audio.pito('corto');
      narrador.decir(f.tarjeta!, this.vars(inf), 3);
      this.hud.aviso(f.tarjeta === 'roja' ? 'TARJETA ROJA' : 'TARJETA AMARILLA', inf.d.nombre + ' ' + inf.d.apellido, f.tarjeta === 'roja' ? 'rojo' : 'amarillo');
      this.auspiciar('tarjeta', 1, 3);
    }
    if (f.tarjeta === 'roja' && t > 2.2) {
      // se va de la cancha
      inf.ang = Math.atan2(0, 1);
      inf.mover(0, 1, 2.2, dt);
    }
    // cámara: primero el árbitro de cerca, luego se abre para ver al jugador
    const centro = a.pos.clone().lerp(inf.pos, t < 1.6 ? 0.2 : 0.5).setY(t < 1.6 ? 2.05 : 1.45);
    const lado = new THREE.Vector3(inf.pos.z - a.pos.z, 0, -(inf.pos.x - a.pos.x)).normalize();
    const pos = a.pos.clone().addScaledVector(lado, t < 1.6 ? 3.4 : 5.0).add(new THREE.Vector3(0, t < 1.6 ? 1.6 : 2.0, 0)).addScaledVector(new THREE.Vector3(a.pos.x - inf.pos.x, 0, a.pos.z - inf.pos.z).normalize(), 1.4);
    if (t < 0.05) this.camaras.cortar(pos, centro, 34);
    this.camaras.pos.lerp(pos, 1 - Math.exp(-3 * dt));
    this.camaras.mira.lerp(centro, 1 - Math.exp(-5 * dt));
    this.camaras.fov = 34;
    if (t > 3.6 || (t > 1.2 && this.saltar())) {
      a.estadoForzado = null;
      a.modelo.mostrarTarjeta(null);
      if (f.tarjeta === 'roja') {
        inf.expulsado = true;
        inf.modelo.raiz.visible = false;
        inf.pos.set(0, 0, HW + 30);
        if (inf === this.controlado) this.cambiarControl(null);
      }
      this.fase = 'transicion';
      this.pedirCortina(() => this.cobrarPendiente());
    }
  }

  private cobrarPendiente() {
    const f = this.faltaPend!;
    this.faltaPend = null;
    this.camaras.libre = false;
    for (const j of this.campo) if (!j.expulsado && j.estado === 'caido') { j.dolor = 0; j.cambiar('libre'); }
    const p = f.punto;
    const eq = f.eq;
    const victima = f.victima;
    const gx = arcoRivalX(eq);
    if (enArea(p.x, p.z, gx)) {
      this.parado.prepararPenal(eq, victima);
      return;
    }
    const distArco = dist2(p.x, p.z, gx, 0);
    if (distArco < 31 && Math.abs(p.z) < 24) this.parado.prepararLibreDirecto(eq, p.x, p.z, victima);
    else this.parado.preparar('libre', eq, p.x, p.z);
  }

  gol(eq: number) {
    const autor = this.ultimoToque;
    const autogol = !!autor && autor.eq !== eq;
    const e = this.equipos[eq];
    e.goles++;
    if (autor && !autogol) autor.goles++;
    e.goleadores.push({ nombre: (autor ? autor.d.apellido : '—') + (autogol ? ' (e/c)' : ''), minuto: this.minuto });
    this.ultimoGol = { eq, autor };
    this.fase = 'gol';
    this.tFase = 0;
    this.tiroEnCurso = null;
    this.decision = null;
    audio.red();
    audio.grito(1.3, 6);
    audio.emocion(1);
    this.estadio.festejo(6);
    this.camaras.sacudir(0.5);
    narrador.decir(autogol ? 'autogol' : 'gol', this.vars(autor, null, eq), 4);
    setTimeout(() => narrador.decir('gol_marcador', this.vars(null, null, eq), 3), 5200);
    // el marcador que anuncia el gol lo presenta PJG System
    const quien = (autor ? autor.d.apellido : '') + (autogol ? ' (en contra)' : '') + ` · ${this.minuto}'`;
    setTimeout(() => this.fase === 'gol' && this.hud.marcadorGol(this, eq, quien), 2600);
    this.hud.aviso('¡GOOOL!', (autor ? autor.d.nombre + ' ' + autor.d.apellido : '') + (autogol ? ' (en contra)' : '') + ' · ' + this.minuto + "'", 'gol');
    this.hud.marcador(this);
    for (const j of this.campo) {
      if (j.eq === eq && !j.arquero) j.cambiar('celebra');
    }
    if (autor && !autogol) autor.cambiar('celebra');
    const lista = ['rodillas', 'avion', 'cielo', 'giro', 'puno', 'baile'] as const;
    this.festejo = lista[Math.floor(Math.random() * lista.length)];
    this.festejoFase = 0;
    this.giroHecho = false;
  }

  private celebrar(dt: number) {
    const g = this.ultimoGol;
    if (!g) return;
    const autor = g.autor && g.autor.eq === g.eq ? g.autor : this.equipos[g.eq].jugadores[9];
    // corre unos segundos hacia la tribuna y luego hace su gesto
    const esquina = new THREE.Vector3(arcoRivalX(g.eq) * 0.85, 0, HW - 4);
    const camara = this.camaras.pos;
    const haciaCam = Math.atan2(camara.x - autor.pos.x, camara.z - autor.pos.z);
    if (this.festejoFase === 0 && (this.tFase > 1.9 || autor.pos.distanceTo(esquina) < 2)) this.festejoFase = 1;
    const enGesto = this.festejoFase === 1;
    const tG = this.tFase - 1.9;
    for (const j of this.campo) {
      if (j.expulsado) continue;
      let meta: THREE.Vector3;
      if (j === autor) {
        if (!enGesto) meta = esquina;
        else if (this.festejo === 'avion') meta = autor.pos.clone().add(new THREE.Vector3(Math.cos(this.tFase * 1.6) * 3, 0, Math.sin(this.tFase * 1.6) * 3));
        else meta = autor.pos;
      } else if (j.eq === g.eq && !j.arquero) meta = autor.pos.clone().add(new THREE.Vector3(azar(-2, 2), 0, azar(-2, 2)));
      else meta = j.pos;
      const dx = meta.x - j.pos.x;
      const dz = meta.z - j.pos.z;
      const d = Math.hypot(dx, dz);
      if (j.estado === 'celebra') {
        const v = j === autor && enGesto && this.festejo !== 'avion' ? 0 : d > 1.5 ? Math.min(7, d) : 0;
        if (j === autor && enGesto && this.festejo === 'rodillas') j.vel.multiplyScalar(Math.exp(-1.6 * dt)); // se desliza de rodillas
        else if (d > 0.1) {
          j.vel.set((dx / d) * v, 0, (dz / d) * v);
          if (v > 0.5) j.ang = Math.atan2(dx, dz);
        } else j.vel.set(0, 0, 0);
        // los compañeros que llegan lo abrazan
        if (j !== autor) j.estadoForzado = enGesto && j.pos.distanceTo(autor.pos) < 2.6 ? POSE.abrazo : null;
      } else j.mover(0, 0, 0, dt);
    }
    if (autor.estado === 'celebra') {
      if (!enGesto) autor.estadoForzado = this.festejo === 'avion' ? POSE.avion : null;
      else {
        const pose = { rodillas: POSE.rodillas, avion: POSE.avion, cielo: POSE.cielo, giro: POSE.giro, puno: POSE.puno, baile: POSE.baile }[this.festejo];
        autor.estadoForzado = pose;
        if (this.festejo === 'giro') {
          // de espaldas, salta y gira media vuelta en el aire para caer mirando a la cámara
          if (!this.giroHecho) {
            this.giroHecho = true;
            autor.ang = haciaCam + Math.PI;
            autor.saltar(4.4);
          } else if (autor.salto > 0) autor.ang = haciaCam + Math.PI * (1 - Math.min(1, tG / 0.75));
          else autor.ang = haciaCam;
        } else if (this.festejo !== 'avion') {
          autor.ang += anguloDif(autor.ang, haciaCam) * (1 - Math.exp(-5 * dt));
        }
      }
    }
    // cámara de festejo
    this.camaras.libre = true;
    const c = autor.pos.clone().add(new THREE.Vector3(0, 1.4, 0));
    this.camaras.pos.lerp(c.clone().add(new THREE.Vector3(-direccion(g.eq) * 4, 1.2, 5)), 1 - Math.exp(-2 * dt));
    this.camaras.mira.lerp(c, 1 - Math.exp(-5 * dt));
    this.camaras.fov += (35 - this.camaras.fov) * 0.05;
  }

  private empezarRepeticion() {
    for (const j of this.campo) j.estadoForzado = null;
    if (this.sinRepeticion || !this.repeticion.empezar(7.5, 0.55)) {
      this.finRepeticion(false);
      return;
    }
    this.fase = 'repeticion';
    this.tFase = 0;
    this.hud.repeticion(true);
    this.dueno = null;
  }

  private camaraRepeticion(dt: number) {
    const p = this.pelota.pos;
    if (this.faltaPend) {
      // la falta: cámara baja que gira despacio alrededor de la jugada
      const f = this.faltaPend;
      const ang = 0.6 + this.repeticion.progreso * 0.9;
      const c = f.punto.clone().setY(0.8);
      const pos = c.clone().add(new THREE.Vector3(Math.sin(ang) * 8, 2.6, Math.cos(ang) * 8));
      if (this.tFase < 0.05) this.camaras.cortar(pos, c, 36);
      this.camaras.pos.lerp(pos, 1 - Math.exp(-3 * dt));
      this.camaras.mira.lerp(c, 1 - Math.exp(-3 * dt));
      this.camaras.fov = 36;
      this.camaras.aplicar(dt);
      for (const j of this.todos) {
        j.modelo.posar(j.pose, dt);
        j.modelo.raiz.position.set(j.pos.x, 0, j.pos.z);
        j.modelo.raiz.rotation.y = j.ang;
      }
      return;
    }
    const g = this.ultimoGol;
    const s = g ? direccion(g.eq) : 1;
    const prog = this.repeticion.progreso;
    this.camaras.libre = true;
    if (prog < 0.55) {
      // detrás del arco, a ras
      const pos = new THREE.Vector3(s * (HL + 6.5), 2.3, p.z * 0.4 + 3);
      this.camaras.cortar(pos, new THREE.Vector3(p.x, p.y * 0.6 + 0.5, p.z), 38);
    } else {
      const pos = new THREE.Vector3(p.x - s * 6, 3.2, p.z + 11);
      this.camaras.pos.lerp(pos, 1 - Math.exp(-4 * dt));
      this.camaras.mira.lerp(p, 1 - Math.exp(-6 * dt));
      this.camaras.fov = 30;
      this.camaras.aplicar(dt);
    }
    for (const j of this.todos) {
      j.modelo.posar(j.pose, dt);
      j.modelo.raiz.position.set(j.pos.x, 0, j.pos.z);
      j.modelo.raiz.rotation.y = j.ang;
    }
  }

  private finRepeticion(conCortina = true) {
    this.hud.repeticion(false);
    this.repeticion.reproduciendo = false;
    if (conCortina) {
      this.fase = 'transicion';
      this.pedirCortina(() => this.trasRepeticion());
    } else this.trasRepeticion();
  }

  private trasRepeticion() {
    this.camaras.libre = false;
    if (this.faltaPend) {
      this.escenaFalta();
      return;
    }
    const g = this.ultimoGol;
    for (const j of this.campo) {
      j.estadoForzado = null;
      if (j.estado === 'celebra') j.cambiar('libre');
    }
    if (this.chequearTiempo(true)) return;
    this.saqueInicial(g ? 1 - g.eq : 0);
  }

  // Ver la repetición desde la pausa.
  verRepeticionManual() {
    if (this.fase !== 'juego' && this.fase !== 'parado') return;
    if (!this.repeticion.empezar(8, 0.6)) return;
    this.faseAntesRep = this.fase;
    this.estadoAntesRep = this.capturar();
    this.fase = 'repeticion';
    this.ultimoGol = null;
    this.hud.repeticion(true);
    this.repManual = true;
  }
  private repManual = false;
  private faseAntesRep: Fase = 'juego';
  private estadoAntesRep: ReturnType<Partido['capturar']> | null = null;
  private capturar() {
    return {
      pelota: [this.pelota.pos.clone(), this.pelota.vel.clone(), this.pelota.giro.clone()] as const,
      cuerpos: this.todos.map((j) => ({ pos: j.pos.clone(), vel: j.vel.clone(), ang: j.ang, salto: j.salto })),
    };
  }

  // Sobrescribe el fin de repetición si fue manual.
  private finRepeticionManual() {
    const e = this.estadoAntesRep!;
    this.pelota.pos.copy(e.pelota[0]);
    this.pelota.vel.copy(e.pelota[1]);
    this.pelota.giro.copy(e.pelota[2]);
    this.todos.forEach((j, i) => {
      j.pos.copy(e.cuerpos[i].pos);
      j.vel.copy(e.cuerpos[i].vel);
      j.ang = e.cuerpos[i].ang;
      j.salto = e.cuerpos[i].salto;
    });
    this.fase = this.faseAntesRep;
    this.repManual = false;
    this.hud.repeticion(false);
    this.camaras.libre = false;
  }

  // ------------------------------------------------------------------ tiempos
  // Cada parada tiene su auspiciador: cintillo en pantalla y, a veces, el narrador lo menciona.
  auspiciar(ev: EventoAuspicio, voz = 1, retraso = 2.2) {
    if (this.demo) return;
    const ahora = performance.now() / 1000;
    if (ahora - (this.tAuspicio[ev] ?? -99) < (ev === 'lateral' ? 25 : 8)) return;
    this.tAuspicio[ev] = ahora;
    this.hud.auspicio(ev);
    if (Math.random() < voz) setTimeout(() => !this.terminado && narrador.decirAuspicio(elegir(AUSPICIO[ev].frases)), retraso * 1000);
  }

  private pelotaAnunciada = false;

  saqueInicial(eq: number) {
    if (!this.pelotaAnunciada && !this.serie && !this.demo) {
      this.pelotaAnunciada = true;
      setTimeout(() => narrador.decirAuspicio(`Hoy se juega con la pelota ${this.nombrePelota}.`), 5200);
    }
    this.parado.preparar('saque', eq, 0, 0);
  }

  private chequearTiempo(forzado = false): boolean {
    if (this.periodo === 1 && this.reloj >= 45 * 60 && (forzado || this.fase === 'juego')) {
      this.reloj = 45 * 60;
      this.fase = 'entretiempo';
      this.tFase = 0;
      audio.pito('largo');
      setTimeout(() => audio.pito('largo'), 900);
      narrador.decir('medio_tiempo', this.vars(), 4);
      this.camaras.libre = false;
      setTimeout(() => this.auspiciar('entretiempo', 1, 0.5), 900);
      this.hud.entretiempo(this, () => {
        this.periodo = 2;
        this.saqueInicial(1 - this.sacoPrimero);
        audio.pito('largo');
        narrador.decir('segundo_tiempo', this.vars(), 3);
      });
      return true;
    }
    if (this.periodo === 2 && this.reloj >= 90 * 60 && (forzado || this.fase === 'juego')) {
      this.reloj = 90 * 60;
      this.fase = 'final';
      this.tFase = 0;
      this.terminado = true;
      audio.pito('final');
      audio.grito(0.8, 4);
      narrador.decir('final', this.vars(), 4);
      this.camaras.libre = false;
      this.hud.final(this);
      return true;
    }
    return false;
  }

  // ------------------------------------------------------------------ clima y ambiente
  private alCambiarClima(c: string, antes: string) {
    const precipita = (t: string) => t === 'lluvia' || t === 'tormenta' || t === 'nieve' || t === 'aguanieve';
    // de día, cuando empieza a llover o nevar se prenden los reflectores
    if (!this.clima.esNoche && precipita(c) && !precipita(antes)) setTimeout(() => {
      if (!precipita(this.clima.actual) || this.fase === 'final') return;
      narrador.decir('luces', this.vars(), 2);
    }, 4500);
    if (c === 'aguanieve') {
      narrador.decir('aguanieve', this.vars(), 3);
    } else if (c === 'nieve' && antes === 'aguanieve') {
      narrador.decir('nieve', this.vars(), 3);
    } else if (c === 'lluvia' && antes !== 'tormenta') {
      narrador.decir('lluvia_inicio', this.vars(), 3);
    } else if (c === 'tormenta') {
      narrador.decir('tormenta', this.vars(), 3);
    } else if (c === 'nieve') {
      narrador.decir('nieve', this.vars(), 3);
    } else if ((antes === 'nieve' || antes === 'aguanieve') && c === 'nublado') {
      narrador.decir('para_nieve', this.vars(), 2);
    } else if (precipita(antes) && c === 'nublado') {
      narrador.decir('despeja', this.vars(), 2);
    } else if (antes === 'nublado' && c === 'soleado') {
      narrador.decir('sale_sol', this.vars(), 1);
    }
    this.hud.clima(c);
  }

  private narrarAmbiente(dt: number) {
    this.tRelleno -= dt;
    this.tPeligro -= dt;
    const d = this.dueno;
    const p = this.pelota.pos;
    // emoción de la tribuna según dónde está la pelota
    const cerca = Math.max(0, (Math.abs(p.x) - 20) / 32);
    audio.emocion(0.25 + cerca * 0.55);
    if (d && this.tPeligro <= 0) {
      const gx = arcoRivalX(d.eq);
      if (Math.abs(gx - d.pos.x) < 24 && Math.abs(d.pos.z) < 20) {
        narrador.decir('peligro', this.vars(d), 2, 10);
        this.tPeligro = 12;
      }
    }
    if (this.tRelleno <= 0 && narrador.libre) {
      this.tRelleno = azar(14, 22);
      if (this.clima.llueve && prob(0.4)) narrador.decir('lluvia_sigue', this.vars(), 1, 30);
      else if (this.clima.nieva && prob(0.35)) narrador.decir('nieve_sigue', this.vars(), 1, 30);
      else if (d) narrador.decir('relleno', this.vars(d, null, d.eq), 1, 15);
    }
  }

  // ------------------------------------------------------------------ dibujo
  private visual(dt: number) {
    if (this.fase === 'repeticion') {
      if (this.repManual && !this.repeticion.reproduciendo) this.finRepeticionManual();
      this.pelota.visual(dt);
      this.anillo.visible = false;
      this.flecha.visible = false;
      this.marcaCambio.visible = false;
      this.hud.actualizar(this);
      return;
    }
    const mirar = this.pelota.pos;
    for (const j of this.todos) if (!j.expulsado) j.sincronizar(dt, mirar);
    this.pelota.visual(dt);
    const c = this.controlado;
    const mostrar = (this.fase === 'juego' || this.fase === 'parado') && !!c;
    this.anillo.visible = mostrar;
    if (c && mostrar) {
      this.anillo.position.set(c.pos.x, 0.04, c.pos.z);
      const e = c.energia;
      (this.anillo.material as THREE.MeshBasicMaterial).color.setHex(e > 0.35 ? 0xffd23f : 0xff8a1f);
    }
    const obj = this.objetivoPase;
    const arqMio = !!this.dueno && this.dueno.arquero && this.enManos && this.dueno.eq === 0;
    this.flecha.visible = mostrar && !!obj && (this.dueno === c || arqMio);
    if (obj && this.flecha.visible) {
      this.flecha.position.set(obj.pos.x, 2.55 + Math.sin(performance.now() / 160) * 0.12, obj.pos.z);
      this.flecha.rotation.y += dt * 3;
    }
    const cc = this.candidatoCambio;
    this.marcaCambio.visible = this.fase === 'juego' && !!c && !!cc && this.dueno !== c && !cc.expulsado;
    if (cc && this.marcaCambio.visible) this.marcaCambio.position.set(cc.pos.x, 2.45, cc.pos.z);
    const at = this.controlado ? direccion(this.controlado.eq) : 1;
    if (this.fase !== 'cinematica' && this.fase !== 'gol' && this.fase !== 'especial') this.camaras.seguir(dt, this.pelota.pos, c ? c.pos : null, at);
    else this.camaras.aplicar(dt);
    audio.actualizar(dt);
    this.hud.actualizar(this);
  }

  // Datos para el radar del HUD.
  radar() {
    return {
      jugadores: this.campo.filter((j) => !j.expulsado).map((j) => ({ x: j.pos.x, z: j.pos.z, eq: j.eq, yo: j === this.controlado })),
      pelota: { x: this.pelota.pos.x, z: this.pelota.pos.z },
      colores: [this.equipos[0].uni.camiseta, this.equipos[1].uni.camiseta],
    };
  }

  // Intersección más temprana de un jugador con la trayectoria de la pelota.
  intercepcion(j: Jugador, altoMax = 1.0): { t: number; x: number; z: number } {
    if (this.dueno) return { t: j.tiempoA(this.pelota.pos.x, this.pelota.pos.z), x: this.pelota.pos.x, z: this.pelota.pos.z };
    for (let i = 0; i < PASOS_PRED; i += 2) {
      const x = this.tray[i * 3];
      const y = this.tray[i * 3 + 1];
      const z = this.tray[i * 3 + 2];
      if (y > altoMax) continue;
      const t = (i + 1) * DT_PRED;
      if (j.tiempoA(x, z) <= t) return { t, x, z };
    }
    const u = (PASOS_PRED - 1) * 3;
    return { t: 6, x: this.tray[u], z: this.tray[u + 2] };
  }

  // Dónde cae la pelota (primer punto bajo 1.8 m de la trayectoria).
  puntoCaida(): THREE.Vector3 {
    for (let i = 0; i < PASOS_PRED; i++) {
      if (this.tray[i * 3 + 1] < 2.2 && this.tray[i * 3 + 4] !== undefined && this.tray[i * 3 + 4] < this.tray[i * 3 + 1]) {
        return new THREE.Vector3(this.tray[i * 3], 0, this.tray[i * 3 + 2]);
      }
    }
    return new THREE.Vector3(this.pelota.pos.x, 0, this.pelota.pos.z);
  }

  destruir() {
    this.serie?.destruir();
    narrador.callar();
    audio.tribunaActiva = false;
    audio.lluvia(0);
    motor.usar(null, null);
    this.escena.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry.type !== 'BoxGeometry') m.geometry.dispose?.();
    });
  }

  pausar(v: boolean) {
    this.pausado = v;
    narrador.pausar(v);
  }
}

