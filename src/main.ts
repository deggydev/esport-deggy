import '@fontsource/bungee';
import '@fontsource/chakra-petch/400.css';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/share-tech-mono';
import './ui/estilos.css';
import { crearMotor, motor } from './nucleo/motor';
import { grabador } from './nucleo/grabador';
import { audio } from './nucleo/audio';
import { datos } from './nucleo/guardado';
import { tecla, limpiarEntrada } from './nucleo/entrada';
import { Vitrina } from './mundo/vitrina';
import { cargarModeloJugador } from './mundo/jugador3d';
import { Partido } from './juego/partido';
import { Hud } from './ui/hud';
import { narrador } from './juego/narrador';
import { equipoPorId } from './datos/equipos';
import { plantelOrdenado } from './ui/plantel';
import { pantallaLigas, pantallaMenu, pantallaModos, pantallaLado, pantallaEquipos, pantallaPlanteles, pantallaAlineacion, pantallaPrevia, pantallaTorneo, pantallaNovedades, pantallaAcerca, pantallaEpicas, pantallaAjustes, pantallaControles, panelControles, type App } from './ui/pantallas';
import { cerrarFecha } from './datos/torneo';
import { guardar } from './nucleo/guardado';
import { pantallaCreador } from './ui/creador';
import { limpiarCapa } from './ui/dom';
import { actualizarNavegacion } from './ui/navegacion';
import { introMarca, ponerFavicon } from './ui/marca';
import type { Clima } from './datos/tipos';
import { RepeticionEpica } from './juego/epica';

// Cortina inclinada que cruza la pantalla al cambiar de menú (colores planos).
function cortina() {
  const capaEl = document.getElementById('pantalla');
  if (!capaEl || document.querySelector('.intro-marca')) return;
  const c = document.createElement('div');
  c.className = 'cortina';
  c.innerHTML = '<i></i><i></i>';
  capaEl.append(c);
  audio.barrido();
  setTimeout(() => c.remove(), 650);
}

async function iniciar() {
  try {
    await Promise.all([
      document.fonts.load('12px Bungee', 'AÁÉÍÓÚÑ¡¿'),
      document.fonts.load('600 12px "Chakra Petch"', 'aáéíóúñ¡¿'),
      document.fonts.load('12px "Share Tech Mono"', '0123'),
    ]);
  } catch {
    // sin fuentes igual arranca
  }
  crearMotor(document.getElementById('lienzo3d') as HTMLCanvasElement);
  motor.calidad(datos.ajustes.calidad);
  narrador.iniciar();
  await cargarModeloJugador();
  const vitrina = new Vitrina();
  let partido: Partido | null = null;
  let hud: Hud | null = null;
  let epica: RepeticionEpica | null = null;

  // clima solo para pruebas (?clima=lluvia); en el juego normal es automático
  let climaPrueba: Clima | null = null;
  const app: App = {
    teclasMenu: null,
    vitrina,
    irA(p) {
      if (partido) terminarPartido();
      if (epica) {
        epica.destruir();
        epica = null;
      }
      vitrina.activar();
      audio.musica(true);
      cortina();
      limpiarEntrada(); // la tecla que abrió esta pantalla no debe usarse también en ella
      if (p !== 'creador') vitrina.mostrarModelo(null);
      switch (p) {
        case 'titulo':
        case 'menu': pantallaMenu(app); break;
        case 'ligas': pantallaLigas(app); break;
        case 'modos': pantallaModos(app); break;
        case 'lado': pantallaLado(app); break;
        case 'equipos': pantallaEquipos(app); break;
        case 'planteles': pantallaPlanteles(app); break;
        case 'torneo': pantallaTorneo(app); break;
        case 'novedades': pantallaNovedades(app); break;
        case 'acerca': pantallaAcerca(app); break;
        case 'epicas': pantallaEpicas(app); break;
        case 'alineacion': pantallaAlineacion(app); break;
        case 'previa': pantallaPrevia(app); break;
        case 'creador': pantallaCreador(app, vitrina); break;
        case 'ajustes': pantallaAjustes(app); break;
        case 'controles': pantallaControles(app); break;
      }
    },
    verEpica(id) {
      void id; // por ahora hay una sola: el penal de Pasadena
      if (epica) epica.destruir();
      limpiarCapa();
      app.teclasMenu = null;
      cortina();
      limpiarEntrada();
      epica = new RepeticionEpica(() => app.irA('epicas'), () => app.verEpica(id));
    },
    jugar() {
      limpiarCapa();
      app.teclasMenu = null;
      audio.musica(false);
      const c = datos.config;
      const local = equipoPorId(c.local);
      const rival = equipoPorId(c.rival);
      const titLocal = plantelOrdenado(local, true).slice(0, 11);
      const titRival = rival.plantel.slice(0, 11);
      hud = new Hud();
      partido = new Partido({
        local, rival, titulares: [titLocal, titRival], formaciones: [c.formacion, '4-4-2'],
        clima: climaPrueba ?? 'cambiante', duracion: c.duracion, dificultad: c.dificultad, cinematica: datos.ajustes.cinematicas,
        visitante: c.visitante,
        serie: c.modo === 'penales' || c.modo === 'libres' || c.modo === 'estelar' ? c.modo : undefined,
      }, hud);
      hud.conectar(partido);
      if (new URLSearchParams(location.search).get('demo') === '1') partido.demo = true;
      const enTorneo = c.modo === 'torneo' && datos.torneo !== null;
      const enSerie = c.modo === 'penales' || c.modo === 'libres' || c.modo === 'estelar';
      hud.alSalir = () => app.irA(enTorneo ? 'torneo' : enSerie ? 'modos' : 'menu');
      hud.alRevancha = enTorneo ? () => app.irA('torneo') : () => app.jugar();
      if (enSerie) hud.textoRevancha = 'Otra vez';
      if (enTorneo) {
        hud.textoRevancha = 'Ver la tabla';
        hud.alFinal = (mios, rival) => {
          if (datos.torneo) cerrarFecha(datos.torneo, mios, rival);
          guardar();
        };
      }
      partido.iniciar();
      (window as unknown as { partido: Partido }).partido = partido;
    },
  };

  function terminarPartido() {
    partido?.destruir();
    hud?.destruir();
    partido = null;
    hud = null;
  }

  // Atajo de prueba: ?ir=partido salta directo al partido.
  const q = new URLSearchParams(location.search);
  if (q.get('ir') === 'partido') {
    if (q.get('clima')) climaPrueba = q.get('clima') as Clima;
    if (q.get('previa') === '0') datos.ajustes.cinematicas = false;
    if (q.get('previa') === '1') datos.ajustes.cinematicas = true;
    const serieQ = q.get('serie');
    datos.config.modo = serieQ === 'penales' || serieQ === 'libres' || serieQ === 'estelar' ? serieQ : 'rapido';
    app.jugar();
  } else if (q.get('ir') === 'creador') app.irA('creador');
  else if (q.get('ir') === 'epica') app.verEpica('pasadena');
  else if (q.get('ir') === 'modos') app.irA('modos');
  else if (q.get('ir') === 'planteles') app.irA('planteles');
  else if (q.get('intro') === '0') app.irA('titulo');
  else {
    // cada vez que se entra: "presiona ENTER", la intro de la marca y luego elegir la liga
    app.irA('ligas');
    const pasoLigas = app.teclasMenu;
    app.teclasMenu = introMarca(() => (app.teclasMenu = pasoLigas));
  }
  ponerFavicon();
  document.getElementById('cargando')?.remove();

  const desbloquear = () => audio.iniciar();
  window.addEventListener('pointerdown', desbloquear);
  window.addEventListener('keydown', desbloquear);

  let antes = performance.now();
  const ciclo = (ahora: number) => {
    requestAnimationFrame(ciclo); // primero: un error en un cuadro nunca congela el juego
    const dt = Math.min(0.1, (ahora - antes) / 1000);
    antes = ahora;
    try {
      cuadro(dt);
    } catch (e) {
      console.error(e);
    }
    motor.render();
    grabador.cuadro(); // si se está grabando el gol, copia este cuadro
    limpiarEntrada();
  };
  const cuadro = (dt: number) => {
    if (epica) {
      const e = epica;
      if (!actualizarNavegacion()) e.actualizar(dt, tecla);
      audio.actualizar(dt);
      return;
    }
    if (partido && hud) {
      // ESC dentro de Controles vuelve al menú de pausa
      if (tecla.pulsada('Escape') && hud.atras()) return;
      if ((tecla.pulsada('Escape') || tecla.pulsada('KeyP')) && partido.fase !== 'cinematica' && partido.fase !== 'repeticion' && partido.fase !== 'falta' && partido.fase !== 'tarjeta' && partido.fase !== 'transicion' && partido.fase !== 'entretiempo' && partido.fase !== 'final') {
        hud.pausa(partido, (volver) => panelControles(volver));
      }
      if (tecla.pulsada('KeyV')) partido.camaras.siguiente();
      if (tecla.pulsada('Equal') || tecla.pulsada('NumpadAdd')) partido.camaras.zoom = Math.min(1.6, partido.camaras.zoom + 0.1);
      if (tecla.pulsada('Minus') || tecla.pulsada('NumpadSubtract')) partido.camaras.zoom = Math.max(0.6, partido.camaras.zoom - 0.1);
      if (tecla.pulsada('KeyH')) hud.alternarLeyenda();
      // en la pausa, el entretiempo y el final también se navega con flechas y ENTER
      if (!(hud.hayModal && actualizarNavegacion())) hud?.teclaModal();
      // un botón (Salir al menú, Revancha) pudo cerrar o cambiar el partido en este mismo cuadro
      partido?.actualizar(dt);
    } else {
      if (tecla.pulsada('KeyM') && !(document.activeElement instanceof HTMLInputElement)) audio.alternarMusica();
      if (!document.querySelector('.intro-marca')) actualizarNavegacion();
      app.teclasMenu?.(dt);
      vitrina.actualizar(dt);
      audio.actualizar(dt);
    }
  };
  requestAnimationFrame(ciclo);
}

iniciar();
