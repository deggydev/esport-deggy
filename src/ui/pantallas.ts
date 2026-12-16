import { h, icono, boton, capa, limpiarCapa, escudo, hexCss } from './dom';
import { FORMACIONES, equipoPorId, equiposDeLiga } from '../datos/equipos';
import { VERSION, VERSION_LARGA } from '../version';
import type { DatosJugador, Dificultad, Equipo } from '../datos/tipos';
import { datos, guardar } from '../nucleo/guardado';
import { LIGAS, ligaPorId, svgLiga } from '../datos/ligas';
import { plantelOrdenado, guardarOrden } from './plantel';
import { tecla } from '../nucleo/entrada';
import { narrador } from '../juego/narrador';
import { audio } from '../nucleo/audio';
import { motor } from '../nucleo/motor';
import type { Vitrina } from '../mundo/vitrina';
import { logoSportDeggy } from './marca';
import { nuevoTorneo, miPartido, tabla, terminado } from '../datos/torneo';

export type Pagina =
  | 'titulo' | 'ligas' | 'menu' | 'modos' | 'lado' | 'equipos' | 'planteles' | 'alineacion' | 'previa'
  | 'torneo' | 'creador' | 'ajustes' | 'controles' | 'novedades' | 'acerca' | 'epicas';

export interface App {
  irA: (p: Pagina, extra?: unknown) => void;
  jugar: () => void;
  verEpica: (id: string) => void;
  teclasMenu: ((dt: number) => void) | null;
  vitrina: Vitrina;
}

const media = (j: DatosJugador) => (j.pos === 'POR' ? Math.round(j.porteria * 0.8 + j.vel * 0.2) : Math.round((j.vel + j.pase + j.tiro + j.defensa + j.regate) / 5));

// Encabezado inclinado con botón de volver (también ESC).
function cabecera(titulo: string, sub: string, atras: (() => void) | null) {
  const b = atras ? boton('', atras, { icono: 'atras', titulo: 'Volver (ESC)' }) : null;
  return h('div', { class: 'cabecera' }, b,
    h('div', { class: 'titulos' }, h('h1', {}, titulo), sub ? h('div', { class: 'sub' }, sub) : null),
  );
}

// Barra de teclas al pie, igual en todos los menús.
function ayudaTeclas(extra: [string, string][] = [], base = true) {
  const t = (k: string, d: string) => h('span', {}, h('kbd', {}, k), d);
  return h('div', { class: 'ayuda-teclas' },
    ...(base ? [t('Flechas', 'moverse'), t('ENTER', 'aceptar'), t('ESC', 'volver')] : []), ...extra.map(([k, d]) => t(k, d)), t('M', 'música'),
  );
}

// Fondo con franjas que se mueven: le da movimiento a los menús (colores planos).
function fondoEnergia(color = 'var(--acento)') {
  const f = h('div', { class: 'fondo-energia' });
  f.style.setProperty('--franja', color);
  for (let i = 0; i < 5; i++) f.append(h('i', { style: { animationDelay: `${-i * 2.3}s` } }));
  return f;
}

// Selector ‹ valor › que se cambia con izquierda/derecha cuando tiene el foco.
function selector<T>(ops: readonly { id: T; nombre: string }[], actual: () => T, poner: (v: T) => void) {
  const valor = h('div', { class: 'valor' });
  const pintarV = () => (valor.textContent = ops.find((o) => o.id === actual())?.nombre ?? '');
  const mover = (d: number) => {
    const i = ops.findIndex((o) => o.id === actual());
    poner(ops[(i + d + ops.length) % ops.length].id);
    pintarV();
  };
  pintarV();
  const izq = boton('', () => mover(-1), { icono: 'izq' });
  const der = boton('', () => mover(1), { icono: 'der' });
  izq.dataset.sinNav = '';
  der.dataset.sinNav = '';
  return h('div', { class: 'selector navegable' }, izq, valor, der);
}

function nivelBarras(n: number) {
  const niv = h('div', { class: 'nivel' });
  for (let i = 0; i < 6; i++) niv.append(h('i', { class: n >= 70 + i * 2 ? 'on' : '' }));
  return niv;
}

function insigniaLiga(id: string, tam = 34) {
  const s = h('span', { class: 'liga-ic' });
  s.innerHTML = svgLiga(ligaPorId(id), tam);
  return s;
}

// ------------------------------------------------------------------ elegir liga (carrusel)
export function pantallaLigas(app: App) {
  limpiarCapa();
  let i = Math.max(0, LIGAS.findIndex((l) => l.id === datos.config.liga));
  const m = h('div', { class: 'menu pantalla-ligas' });
  const pista = h('div', { class: 'carrusel' });
  const nombre = h('div', { class: 'liga-grande' });
  const escudos = h('div', { class: 'escudos-liga' });
  const elegir = () => {
    datos.config.liga = LIGAS[i].id;
    guardar();
    audio.confirmar();
    app.irA('menu');
  };
  const mover = (d: number) => {
    i = (i + d + LIGAS.length) % LIGAS.length;
    pintar();
    audio.tic();
  };
  const cartas = LIGAS.map((l, k) => {
    const logo = h('div', { class: 'logo' });
    logo.innerHTML = svgLiga(l, 150);
    const c = h('div', { class: 'carta-carrusel', onclick: () => (k === i ? elegir() : mover(((k - i + LIGAS.length + 2) % LIGAS.length) - 2)) },
      h('div', { class: 'franja-carta' }), logo, h('h2', {}, l.nombre), h('div', { class: 'lema' }, l.lema), h('div', { class: 'cuantos' }, `${equiposDeLiga(l.id).length} EQUIPOS`));
    c.style.setProperty('--color', hexCss(l.color));
    pista.append(c);
    return c;
  });
  const pintar = () => {
    const n = LIGAS.length;
    cartas.forEach((c, k) => {
      let d = k - i;
      if (d > n / 2) d -= n;
      if (d < -n / 2) d += n;
      c.style.transform = `translateX(${d * 300}px) translateZ(${-Math.abs(d) * 260}px) rotateY(${-d * 32}deg)`;
      c.style.zIndex = String(10 - Math.abs(d));
      c.classList.toggle('centro', d === 0);
    });
    const l = LIGAS[i];
    m.style.setProperty('--liga', hexCss(l.color));
    nombre.textContent = l.nombre.toUpperCase();
    escudos.innerHTML = '';
    for (const e of equiposDeLiga(l.id)) escudos.append(h('div', { class: 'mini' }, escudo(e.escudo, e.corto + 'c', 40), h('span', {}, e.corto)));
    app.vitrina.portada(equiposDeLiga(l.id)[0].id);
  };
  const izq = boton('', () => mover(-1), { icono: 'izq', clase: 'flecha-carrusel izq' });
  const der = boton('', () => mover(1), { icono: 'der', clase: 'flecha-carrusel der' });
  for (const b of [izq, der]) b.dataset.sinNav = '';
  m.append(
    fondoEnergia('var(--liga)'),
    h('div', { class: 'marca-esquina' }, logoSportDeggy(40)),
    cabecera('ELIGE TU LIGA', 'Cada liga tiene sus propios equipos y su propia hinchada', null),
    h('div', { class: 'escenario-carrusel' }, izq, pista, der),
    nombre, escudos,
    ayudaTeclas([['← →', 'cambiar de liga'], ['ENTER', 'elegir']], false),
  );
  capa().append(m);
  pintar();
  app.teclasMenu = () => {
    if (tecla.pulsada('ArrowLeft')) mover(-1);
    if (tecla.pulsada('ArrowRight')) mover(1);
    if (tecla.pulsada('Enter') || tecla.pulsada('NumpadEnter') || tecla.pulsada('Space')) elegir();
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

// ------------------------------------------------------------------ menú principal
interface OpcionMenu { texto: string; icono: string; titulo: string; detalle: string; ir: () => void; etiqueta?: string }

export function pantallaMenu(app: App) {
  limpiarCapa();
  const liga = ligaPorId(datos.config.liga);
  const ligaEquipos = equiposDeLiga(liga.id);
  const t = datos.torneo && datos.torneo.liga === liga.id ? datos.torneo : null;
  app.vitrina.portada(ligaEquipos.some((e) => e.id === datos.config.local) ? datos.config.local : ligaEquipos[0].id);
  const m = h('div', { class: 'menu transparente menu-hub' });
  m.style.setProperty('--liga', hexCss(liga.color));
  const fechaT = t ? Math.min(t.fecha + 1, t.fechas.length) : 0;
  const ops: OpcionMenu[] = [
    { texto: 'Partido rápido', icono: 'rapido', titulo: 'PARTIDO RÁPIDO', detalle: 'Eliges si juegas de local o de visitante, tu equipo y el rival, y a la cancha.', ir: () => { datos.config.modo = 'rapido'; app.irA('lado'); } },
    { texto: 'Mi Pichanga 2026', icono: 'copa', titulo: 'MI PICHANGA 2026', detalle: t ? `Vas en la fecha ${fechaT} de ${t.fechas.length} con ${equipoPorId(t.equipo).nombre}. Todos contra todos: el que suma más puntos se lleva la copa.` : 'Elige un equipo de la liga y juega todos contra todos. Tabla de posiciones, fechas y copa para el campeón.', etiqueta: t ? `FECHA ${fechaT}` : 'NUEVO', ir: () => { datos.config.modo = 'torneo'; app.irA('torneo'); } },
    { texto: 'Repeticiones épicas', icono: 'repeticion', titulo: 'REPETICIONES ÉPICAS', detalle: 'Jugadas que hicieron historia, recreadas en la cancha del juego con cámaras de tele.', etiqueta: 'NUEVO', ir: () => app.irA('epicas') },
    { texto: 'Modos de juego', icono: 'modos', titulo: 'MODOS DE JUEGO', detalle: 'Todos los modos en un solo lugar: los que ya están y los que vienen.', ir: () => app.irA('modos') },
    { texto: 'Crear jugador', icono: 'crear', titulo: 'CREA TU JUGADOR', detalle: 'Tu cara, tu pelo, tu número y tu apellido en la camiseta. Luego lo metes a tu equipo.', ir: () => app.irA('creador') },
    { texto: 'Cómo jugar', icono: 'libro', titulo: 'CÓMO JUGAR', detalle: 'Todas las teclas: pases, tiros, fintas, barridas, penales y cámaras.', ir: () => app.irA('controles') },
    { texto: 'Novedades', icono: 'novedades', titulo: 'NOVEDADES', detalle: 'Lo nuevo de esta versión de eSport Deggy.', etiqueta: VERSION, ir: () => app.irA('novedades') },
    { texto: 'Ajustes', icono: 'ajustes', titulo: 'AJUSTES', detalle: 'Volumen, música, narrador, subtítulos y calidad gráfica.', ir: () => app.irA('ajustes') },
    { texto: 'Acerca de', icono: 'info', titulo: 'ACERCA DE', detalle: 'Quién hizo el juego y con qué.', ir: () => app.irA('acerca') },
  ];
  const detalle = h('div', { class: 'detalle-menu' });
  const pintarDetalle = (o: OpcionMenu) => {
    detalle.innerHTML = '';
    detalle.append(h('div', { class: 'icono-grande' }, icono(o.icono, 46)), h('h2', {}, o.titulo), h('p', {}, o.detalle));
    detalle.classList.remove('entra');
    void detalle.offsetWidth;
    detalle.classList.add('entra');
  };
  const lista = h('div', { class: 'lista-menu' });
  ops.forEach((o, k) => {
    const b = h('div', { class: 'opcion-menu navegable', onclick: () => { audio.confirmar(); o.ir(); } },
      h('span', { class: 'num' }, String(k + 1).padStart(2, '0')), icono(o.icono, 22), h('span', { class: 'txt' }, o.texto), o.etiqueta ? h('span', { class: 'etiqueta' }, o.etiqueta) : null);
    b.addEventListener('enfocado', () => pintarDetalle(o));
    if (k === 0) b.dataset.inicial = '';
    lista.append(b);
  });
  pintarDetalle(ops[0]);
  const cambiarLiga = h('div', { class: 'chip-liga navegable', onclick: () => app.irA('ligas') }, insigniaLiga(liga.id, 30), h('div', {}, h('b', {}, liga.nombre), h('span', {}, 'Cambiar de liga')));
  cambiarLiga.addEventListener('enfocado', () => pintarDetalle({ texto: '', icono: 'equipo', titulo: liga.nombre.toUpperCase(), detalle: `${liga.lema}. ${ligaEquipos.length} equipos: ${ligaEquipos.map((e) => e.nombre).join(', ')}.`, ir: () => {} }));
  const creado = datos.creados.find((c) => c.id === datos.creadoActivo);
  m.append(
    fondoEnergia('var(--liga)'),
    h('div', { class: 'columna-hub' }, logoSportDeggy(70), cambiarLiga, lista),
    detalle,
    h('div', { class: 'pie' }, creado ? `Tu jugador: ${creado.nombre} ${creado.apellido} (#${creado.numero}) · ` : '', `eSport Deggy · un juego de Deggy Labs · ${VERSION_LARGA}`),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('ligas');
  };
}

// ------------------------------------------------------------------ modos de juego
export function pantallaModos(app: App) {
  limpiarCapa();
  const m = h('div', { class: 'menu' });
  const carta = (ic: string, titulo: string, texto: string, ir: (() => void) | null) =>
    h('div', { class: 'carta-modo navegable' + (ir ? '' : ' bloqueado'), onclick: () => { if (ir) { audio.confirmar(); ir(); } else audio.tic(); } },
      h('div', { class: 'icono-modo' }, icono(ic, 54)), h('h2', {}, titulo), h('p', {}, texto), h('div', { class: 'estado' }, ir ? 'JUGAR' : 'PRÓXIMAMENTE'));
  const primero = carta('rapido', 'PARTIDO RÁPIDO', 'Un partido suelto: local o visitante, tú eliges los equipos.', () => { datos.config.modo = 'rapido'; app.irA('lado'); });
  primero.dataset.inicial = '';
  m.append(
    fondoEnergia(),
    cabecera('MODOS DE JUEGO', 'Elige cómo quieres jugar', () => app.irA('menu')),
    h('div', { class: 'rejilla-modos' },
      primero,
      carta('copa', 'MI PICHANGA 2026', 'Torneo todos contra todos en tu liga, con tabla de posiciones.', () => { datos.config.modo = 'torneo'; app.irA('torneo'); }),
      carta('fuego', 'TANDA DE PENALES', 'Cinco penales por lado y muerte súbita. Tú pateas y tú atajas.', () => { datos.config.modo = 'penales'; app.irA('equipos'); }),
      carta('estrella', 'PENAL ESTELAR', 'Un penal con todas las marcas: Pragmatic, Holistec, PJG System y Benchips. Graba y comparte tu gol.', () => { datos.config.modo = 'estelar'; app.jugar(); }),
      carta('pelota', 'TIROS LIBRES', 'Cinco tiros libres de lejos con barrera. ¿Cuántos clavas?', () => { datos.config.modo = 'libres'; app.irA('equipos'); }),
    ),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

// ------------------------------------------------------------------ repeticiones épicas
const EPICAS = [
  { id: 'pasadena', titulo: 'EL PENAL DE PASADENA', anio: '1994', texto: 'Final del Mundial, tanda de penales. El Divino Codino frente al arco: si falla, se acaba todo.' },
];

export function pantallaEpicas(app: App) {
  limpiarCapa();
  const m = h('div', { class: 'menu' });
  const cartas = EPICAS.map((e, i) => {
    const c = h('div', { class: 'carta-modo carta-epica navegable', onclick: () => { audio.confirmar(); app.verEpica(e.id); } },
      h('div', { class: 'anio-epica' }, e.anio), h('div', { class: 'icono-modo' }, icono('repeticion', 54)), h('h2', {}, e.titulo), h('p', {}, e.texto), h('div', { class: 'estado' }, 'VER'));
    if (i === 0) c.dataset.inicial = '';
    return c;
  });
  m.append(
    fondoEnergia(),
    cabecera('REPETICIONES ÉPICAS', 'Jugadas que hicieron historia', () => app.irA('menu')),
    h('div', { class: 'rejilla-modos' }, ...cartas,
      h('div', { class: 'carta-modo navegable bloqueado', onclick: () => audio.tic() }, h('div', { class: 'icono-modo' }, icono('candado', 54)), h('h2', {}, 'PRÓXIMAMENTE'), h('p', {}, 'Más jugadas en camino.'), h('div', { class: 'estado' }, 'PRÓXIMAMENTE')),
    ),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

// ------------------------------------------------------------------ ¿local o visitante?
export function pantallaLado(app: App) {
  limpiarCapa();
  const m = h('div', { class: 'menu pantalla-lado' });
  const lado = (visita: boolean) => {
    const c = h('div', { class: `carta-lado navegable ${visita ? 'visita' : 'local'}`, onclick: () => { datos.config.visitante = visita; guardar(); audio.confirmar(); app.irA('equipos'); } },
      h('div', { class: 'contenido' },
        icono(visita ? 'avion' : 'inicio', 70),
        h('h2', {}, visita ? 'VISITANTE' : 'LOCAL'),
        h('p', {}, visita ? 'Cancha ajena y la tribuna en contra. Si los colores chocan, sales con la camiseta alterna.' : 'Tu estadio, tu hinchada y tu camiseta. La tribuna te empuja.'),
      ),
    );
    if (datos.config.visitante === visita) c.dataset.inicial = '';
    return c;
  };
  m.append(
    cabecera('¿DÓNDE JUEGAS?', 'Partido rápido', () => app.irA('menu')),
    h('div', { class: 'lados' }, lado(false), h('div', { class: 'o' }, 'O'), lado(true)),
    ayudaTeclas([['← →', 'elegir']]),
  );
  capa().append(m);
  app.vitrina.portada(datos.config.local);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

// ------------------------------------------------------------------ equipos de la liga
export function pantallaEquipos(app: App) {
  limpiarCapa();
  const liga = ligaPorId(datos.config.liga);
  const equipos = equiposDeLiga(liga.id);
  const c = datos.config;
  // si tus equipos guardados no son de esta liga, se toman los dos primeros
  if (!equipos.some((e) => e.id === c.local)) c.local = equipos[0].id;
  if (!equipos.some((e) => e.id === c.rival) || c.rival === c.local) c.rival = equipos.find((e) => e.id !== c.local)!.id;
  let vistaL = equipoPorId(c.local);
  let vistaR = equipoPorId(c.rival);
  const m = h('div', { class: 'menu transparente-medio' });
  const infoL = h('div', { class: 'info-equipo' });
  const infoR = h('div', { class: 'info-equipo der' });
  const info = (el: HTMLElement, eq: Equipo, etq: string) => {
    el.innerHTML = '';
    el.append(
      h('div', { class: 'etq' }, etq),
      h('h2', {}, eq.nombre),
      h('div', { class: 'sub' }, `${eq.ciudad} · ${eq.estadio}`),
      h('div', { class: 'fila' }, h('div', { class: 'colores' }, ...[eq.local.camiseta, eq.local.short, eq.local.medias].map((x) => h('b', { style: { background: hexCss(x) } }))), nivelBarras(eq.nivel), h('b', { class: 'num-nivel' }, String(eq.nivel))),
    );
  };
  const refrescar = () => {
    info(infoL, vistaL, c.visitante ? 'TU EQUIPO · VISITANTE' : 'TU EQUIPO · LOCAL');
    info(infoR, vistaR, c.visitante ? 'RIVAL · LOCAL' : 'RIVAL · VISITANTE');
    app.vitrina.equipos(vistaL, vistaR);
  };
  const volverALoElegido = () => {
    vistaL = equipoPorId(c.local);
    vistaR = equipoPorId(c.rival);
    refrescar();
  };
  const rejillas: Record<'local' | 'rival', HTMLElement> = { local: h('div'), rival: h('div') };
  const marcarElegidos = () => {
    for (const lado of ['local', 'rival'] as const) {
      for (const el of rejillas[lado].children) el.classList.toggle('elegido', (el as HTMLElement).dataset.id === c[lado]);
    }
  };
  for (const lado of ['local', 'rival'] as const) {
    const g = h('div', { class: 'rejilla-equipos' });
    for (const eq of equipos) {
      const carta = h('div', {
        class: 'carta-equipo navegable', 'data-id': eq.id,
        onclick: () => {
          audio.clic();
          // elegir el equipo que ya tiene el otro lado los intercambia
          if (lado === 'local') {
            if (eq.id === c.rival) c.rival = c.local;
            c.local = eq.id;
          } else {
            if (eq.id === c.local) c.local = c.rival;
            c.rival = eq.id;
          }
          guardar();
          marcarElegidos();
          volverALoElegido();
          // después de elegir tu equipo, el foco pasa al rival
          if (lado === 'local') rejillas.rival.querySelector('.elegido')?.dispatchEvent(new Event('mouseover', { bubbles: true }));
        },
      }, escudo(eq.escudo, eq.corto + lado, 54), h('span', {}, eq.corto));
      carta.addEventListener('enfocado', () => {
        if (lado === 'local') vistaL = eq;
        else vistaR = eq;
        refrescar();
      });
      if (lado === 'local' && eq.id === c.local) carta.dataset.inicial = '';
      g.append(carta);
    }
    rejillas[lado] = g;
  }
  marcarElegidos();
  refrescar();
  const serie = c.modo === 'penales' || c.modo === 'libres';
  // en penales y tiros libres se va directo a la cancha
  const seguir = boton(serie ? '¡A la cancha!' : 'Siguiente', () => (serie ? app.jugar() : app.irA('planteles')), { icono: 'der', clase: 'primario' });
  seguir.addEventListener('enfocado', volverALoElegido);
  const azar = boton('Al azar', () => {
    const a = Math.floor(Math.random() * equipos.length);
    let b = a;
    while (b === a) b = Math.floor(Math.random() * equipos.length);
    c.local = equipos[a].id;
    c.rival = equipos[b].id;
    guardar();
    marcarElegidos();
    volverALoElegido();
  }, { icono: 'azar' });
  azar.addEventListener('enfocado', volverALoElegido);
  m.append(
    cabecera('ELIGE LOS EQUIPOS', `${liga.nombre} · ${serie ? (c.modo === 'penales' ? 'TANDA DE PENALES' : 'TIROS LIBRES') : `juegas de ${c.visitante ? 'VISITANTE' : 'LOCAL'}`} · ENTER sobre un escudo lo elige`, () => app.irA(serie ? 'modos' : 'lado')),
    h('div', { class: 'versus3d' },
      h('div', { class: 'lado' }, h('div', { class: 'titulo-lado' }, 'TU EQUIPO'), rejillas.local, infoL),
      h('div', { class: 'centro' }, h('div', { class: 'vs' }, 'VS')),
      h('div', { class: 'lado' }, h('div', { class: 'titulo-lado rival' }, 'RIVAL'), rejillas.rival, infoR),
    ),
    h('div', { class: 'fila', style: { justifyContent: 'flex-end' } }, azar, seguir),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA(c.modo === 'penales' || c.modo === 'libres' ? 'modos' : 'lado');
  };
}

// ------------------------------------------------------------------ planteles de ambos equipos
export function pantallaPlanteles(app: App) {
  limpiarCapa();
  const c = datos.config;
  const yo = equipoPorId(c.local);
  const rival = equipoPorId(c.rival);
  const torneo = c.modo === 'torneo' ? datos.torneo : null;
  // a la izquierda siempre va el equipo de la casa
  const [eqL, eqV] = c.visitante ? [rival, yo] : [yo, rival];
  const listaDe = (eq: Equipo) => (eq === yo ? plantelOrdenado(eq, true) : eq.plantel);
  app.vitrina.planteles(eqL, eqV, listaDe(eqL), listaDe(eqV));
  const columna = (eq: Equipo, mio: boolean, etq: string) => {
    const form = mio ? c.formacion : '4-4-2';
    const lista = listaDe(eq);
    const puestos = FORMACIONES[form] ?? FORMACIONES['4-4-2'];
    const col = h('div', { class: 'col-plantel' + (mio ? ' mio' : '') });
    col.style.setProperty('--eq', hexCss(eq.local.camiseta));
    col.append(
      h('div', { class: 'cabeza-plantel' }, escudo(eq.escudo, eq.corto + 'pl' + etq, 58),
        h('div', {}, h('div', { class: 'etq' }, etq), h('h2', {}, eq.nombre), h('div', { class: 'sub' }, `${form} · media ${eq.nivel}`))),
    );
    const filas = h('div', { class: 'filas-plantel' });
    lista.slice(0, 11).forEach((j, i) => filas.append(h('div', { class: 'fila-jugador' + (j.creado ? ' creado' : '') },
      h('span', { class: 'pos' }, puestos[i].pos), h('b', {}, String(j.numero)), h('span', { class: 'nom' }, `${j.nombre} ${j.apellido}`), h('span', { class: 'med' }, String(media(j))))));
    col.append(filas, h('div', { class: 'suplentes' }, `Suplentes: ${lista.slice(11).map((j) => j.apellido).join(', ') || 'ninguno'}`));
    return col;
  };
  const m = h('div', { class: 'menu transparente-medio' });
  const editar = boton('Editar mi alineación', () => app.irA('alineacion'), { icono: 'camiseta' });
  const seguir = boton('Siguiente', () => app.irA('previa'), { icono: 'der', clase: 'primario' });
  seguir.dataset.inicial = '';
  const atras = () => app.irA(torneo ? 'torneo' : 'equipos');
  m.append(
    cabecera('PLANTELES', torneo ? `Mi Pichanga 2026 · Fecha ${torneo.fecha + 1}` : `${ligaPorId(c.liga).nombre} · ${eqL.estadio}`, atras),
    h('div', { class: 'planteles' },
      columna(eqL, eqL === yo, eqL === yo ? 'TU EQUIPO · LOCAL' : 'LOCAL'),
      h('div', { class: 'centro-planteles' }, h('div', { class: 'vs' }, 'VS'), h('div', { class: 'sede' }, eqL.estadio)),
      columna(eqV, eqV === yo, eqV === yo ? 'TU EQUIPO · VISITANTE' : 'VISITANTE'),
    ),
    h('div', { class: 'fila', style: { justifyContent: 'flex-end' } }, editar, seguir),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) atras();
  };
}

// ------------------------------------------------------------------ alineación (con los 11 en 3D)
export function pantallaAlineacion(app: App) {
  limpiarCapa();
  const eq = equipoPorId(datos.config.local);
  let lista = plantelOrdenado(eq, true);
  let sel: number | null = null;
  const m = h('div', { class: 'menu transparente' });
  const panel = h('div', { class: 'panel lista lista-alineacion' });
  const formBtns = h('div', { class: 'fila' });
  const etiquetas = h('div', { class: 'etiquetas-3d' });

  const cambiar = (i: number) => {
    if (sel === null) sel = i;
    else if (sel === i) sel = null;
    else {
      [lista[sel], lista[i]] = [lista[i], lista[sel]];
      sel = null;
      guardarOrden(eq, lista);
    }
    pintar(i);
  };

  const pintar = (enfocar?: number) => {
    const form = FORMACIONES[datos.config.formacion] ?? FORMACIONES['4-4-2'];
    formBtns.innerHTML = '';
    for (const f of Object.keys(FORMACIONES)) formBtns.append(boton(f, () => { datos.config.formacion = f; guardar(); pintar(); }, { clase: 'chico ' + (f === datos.config.formacion ? 'activo' : '') }));
    panel.innerHTML = '';
    panel.append(h('div', { class: 'seccion' }, 'TITULARES'));
    lista.forEach((j, i) => {
      if (i === 11) panel.append(h('div', { class: 'seccion' }, 'SUPLENTES'));
      const puesto = i < 11 ? form[i].pos : j.pos;
      const it = h('div', { class: `item navegable ${i < 11 ? 'titular' : ''} ${sel === i ? 'sel' : ''}`, onclick: () => { audio.clic(); cambiar(i); } },
        h('span', { class: 'pos' }, puesto),
        h('b', { style: { font: '15px var(--titulo)' } }, String(j.numero)),
        h('span', {}, `${j.nombre} ${j.apellido}${j.creado ? '  (tú)' : ''}`),
        h('span', { class: 'med' }, String(media(j))),
      );
      it.addEventListener('enfocado', () => (app.vitrina.marcado = i < 11 ? i : -1));
      if (i === (enfocar ?? 0)) it.dataset.inicial = '';
      panel.append(it);
    });
    app.vitrina.alineacion(eq, lista, datos.config.formacion);
    etiquetas.innerHTML = '';
    lista.slice(0, 11).forEach((j) => etiquetas.append(h('div', { class: 'etiqueta-jugador' + (j.creado ? ' creado' : '') }, h('b', {}, String(j.numero)), j.apellido)));
    if (enfocar !== undefined) panel.querySelectorAll<HTMLElement>('.item')[enfocar]?.dispatchEvent(new Event('mouseover', { bubbles: true }));
  };
  pintar();
  m.append(
    etiquetas,
    h('div', { class: 'columna-derecha' },
      cabecera('ALINEACIÓN', `${eq.nombre} · ENTER en un jugador y luego en otro para cambiarlos`, () => app.irA('planteles')),
      h('div', { class: 'fila' }, h('span', { style: { color: 'var(--tenue)' } }, 'Formación'), formBtns),
      panel,
      h('div', { class: 'fila' },
        boton('Crear jugador', () => app.irA('creador'), { icono: 'crear' }),
        boton('Restablecer', () => { delete datos.config.orden[eq.id]; guardar(); lista = plantelOrdenado(eq, true); pintar(); }, { icono: 'reiniciar' }),
        h('div', { class: 'espaciador' }),
        boton('Listo', () => app.irA('planteles'), { icono: 'ok', clase: 'primario' }),
      ),
    ),
    ayudaTeclas(),
  );
  capa().append(m);
  const pos = { x: 0, y: 0, visible: false };
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('planteles');
    // nombres flotando sobre cada jugador
    const hijos = etiquetas.children;
    for (let i = 0; i < hijos.length; i++) {
      const p = app.vitrina.cabezaDe(i);
      const el = hijos[i] as HTMLElement;
      if (!p) continue;
      motor.aPantalla(p, pos);
      el.style.transform = `translate(${pos.x}px, ${pos.y}px) translate(-50%, -100%)`;
      el.style.display = pos.visible ? 'flex' : 'none';
      el.classList.toggle('marcado', i === app.vitrina.marcado);
    }
  };
}

// ------------------------------------------------------------------ antes del partido: indicaciones y opciones
const CONSEJOS = [
  'Con la pelota, mantén R para cargar el remate: más tiempo, más fuerte (y más alto).',
  'W + flecha atrás hace la ruleta: ideal para sacarte de encima al que te marca.',
  'En la banda cerca del área, A manda un centro: llega al área y machaca D para cabecear.',
  'Sin la pelota, F cambia al compañero más cercano. Apriétala otra vez para el siguiente.',
  'Correr con Espacio cansa: mira la barra verde de tu jugador.',
  'Mantén W sin la pelota para meter carretilla. Por detrás es tarjeta.',
  'El clima cambia en pleno partido: con lluvia la pelota corre más y resbala.',
  'S manda un globo con curva por encima de la defensa.',
];

export function pantallaPrevia(app: App) {
  limpiarCapa();
  const c = datos.config;
  const yo = equipoPorId(c.local);
  const rival = equipoPorId(c.rival);
  const [l, r] = c.visitante ? [rival, yo] : [yo, rival];
  const torneo = c.modo === 'torneo' ? datos.torneo : null;
  app.vitrina.equipos(l, r);
  const m = h('div', { class: 'menu transparente-medio pantalla-previa' });
  const fila = (titulo: string, el: HTMLElement) => h('div', { class: 'opcion' }, h('label', {}, titulo), el);
  const duracion = selector([2, 3, 4, 5, 8].map((d) => ({ id: d, nombre: `${d} minutos por tiempo` })), () => c.duracion, (v) => { c.duracion = v; guardar(); });
  const jugar = boton('¡A JUGAR!', () => { audio.confirmar(); app.jugar(); }, { icono: 'play', clase: 'primario grande' });
  jugar.dataset.inicial = '';
  const k = (t: string, txt: string) => h('div', { class: 'k' }, h('kbd', {}, t), h('span', {}, txt));
  const banner = h('div', { class: 'banner-partido' },
    h('div', { class: 'eq' }, escudo(l.escudo, l.corto + 'b', 86), h('b', {}, l.nombre), h('span', {}, l === yo ? 'TÚ · LOCAL' : 'LOCAL')),
    h('div', { class: 'medio' }, h('div', { class: 'vs' }, 'VS'), h('div', { class: 'sede' }, l.estadio), h('div', { class: 'fecha' }, torneo ? `MI PICHANGA 2026 · FECHA ${torneo.fecha + 1}` : 'PARTIDO RÁPIDO')),
    h('div', { class: 'eq' }, escudo(r.escudo, r.corto + 'b', 86), h('b', {}, r.nombre), h('span', {}, r === yo ? 'TÚ · VISITANTE' : 'VISITANTE')),
  );
  banner.style.setProperty('--l', hexCss(l.local.camiseta));
  banner.style.setProperty('--r', hexCss(r.local.camiseta));
  const consejo = CONSEJOS[Math.floor(Math.random() * CONSEJOS.length)];
  m.append(
    cabecera('ANTES DEL PITAZO', 'Repasa los controles y ajusta el partido', () => app.irA('planteles')),
    banner,
    h('div', { class: 'previa-cuerpo' },
      h('div', { class: 'panel controles-rapidos' },
        h('div', { class: 'seccion' }, 'CONTROLES BÁSICOS'),
        h('div', { class: 'teclas-grid' },
          k('Flechas', 'Mover'), k('Espacio', 'Correr'), k('Q', 'Pase raso'), k('S', 'Globo'),
          k('E', 'Tiro'), k('R', 'Remate fuerte'), k('W', 'Finta / quitar'), k('F', 'Cambiar jugador'),
          k('D', 'Cabezazo'), k('A', 'Pase largo'), k('V', 'Cámara'), k('P', 'Pausa'),
        ),
        h('div', { class: 'consejo' }, icono('magia', 18), h('span', {}, h('b', {}, 'CONSEJO: '), consejo)),
      ),
      h('div', { class: 'panel columna opciones-partido' },
        h('div', { class: 'seccion' }, 'EL PARTIDO'),
        fila('DURACIÓN', duracion),
        fila('DIFICULTAD', selector((['facil', 'normal', 'dificil'] as Dificultad[]).map((d) => ({ id: d, nombre: { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' }[d] })), () => c.dificultad, (v) => { c.dificultad = v; guardar(); })),
        fila('PREVIA', selector([{ id: true, nombre: 'Con previa (tribuna, salida, sorteo)' }, { id: false, nombre: 'Directo al pitazo' }], () => datos.ajustes.cinematicas, (v) => { datos.ajustes.cinematicas = v; guardar(); })),
        h('div', { class: 'nota-clima' }, icono('cambiante', 16), h('span', {}, 'El clima es sorpresa: sol, lluvia, tormenta o nieve, y puede cambiar en pleno partido.')),
        jugar,
      ),
    ),
    ayudaTeclas([['← →', 'cambiar opción']]),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('planteles');
  };
}

// ------------------------------------------------------------------ Mi Pichanga 2026
export function pantallaTorneo(app: App) {
  limpiarCapa();
  const liga = ligaPorId(datos.config.liga);
  const m = h('div', { class: 'menu' });
  m.style.setProperty('--liga', hexCss(liga.color));
  const t = datos.torneo && datos.torneo.liga === liga.id ? datos.torneo : null;
  if (!t) {
    // elegir con qué equipo jugar el torneo
    const rejilla = h('div', { class: 'rejilla-torneo' });
    equiposDeLiga(liga.id).forEach((e, i) => {
      const c = h('div', { class: 'carta-equipo grande navegable', onclick: () => { datos.torneo = nuevoTorneo(liga.id, e.id); guardar(); audio.confirmar(); app.irA('torneo'); } },
        escudo(e.escudo, e.corto + 'tor', 78), h('b', {}, e.nombre), h('span', {}, `media ${e.nivel}`));
      c.addEventListener('enfocado', () => app.vitrina.portada(e.id));
      if (i === 0) c.dataset.inicial = '';
      rejilla.append(c);
    });
    m.append(fondoEnergia('var(--liga)'), cabecera('MI PICHANGA 2026', `${liga.nombre} · elige tu equipo para el torneo`, () => app.irA('menu')), rejilla, ayudaTeclas());
    capa().append(m);
    app.teclasMenu = () => {
      if (tecla.pulsada('Escape')) app.irA('menu');
    };
    return;
  }
  const mio = equipoPorId(t.equipo);
  app.vitrina.portada(mio.id);
  const filas = tabla(t);
  const tablaEl = h('table', { class: 'tabla-pos' },
    h('tr', {}, ...['#', 'EQUIPO', 'PJ', 'G', 'E', 'P', 'GF', 'GC', 'DG', 'PTS'].map((x) => h('th', {}, x))),
    ...filas.map((f, i) => {
      const e = equipoPorId(f.id);
      return h('tr', { class: f.id === t.equipo ? 'yo' : '' }, h('td', {}, String(i + 1)), h('td', { class: 'eq' }, escudo(e.escudo, e.corto + 'tb', 22), e.nombre),
        ...[f.pj, f.g, f.e, f.p, f.gf, f.gc, f.gf - f.gc].map((x) => h('td', {}, String(x))), h('td', { class: 'pts' }, String(f.pts)));
    }),
  );
  const lado = h('div', { class: 'columna lado-torneo' });
  if (terminado(t)) {
    const puesto = filas.findIndex((f) => f.id === t.equipo) + 1;
    lado.append(h('div', { class: 'panel campeon' + (puesto === 1 ? ' oro' : '') }, icono('copa', 64), h('h2', {}, puesto === 1 ? '¡CAMPEÓN!' : `TERMINASTE ${puesto}.°`), h('p', {}, puesto === 1 ? `${mio.nombre} levanta la copa de Mi Pichanga 2026.` : `Campeón: ${equipoPorId(filas[0].id).nombre}. La próxima es tuya.`)));
    const nuevo = boton('Nuevo torneo', () => { datos.torneo = null; guardar(); app.irA('torneo'); }, { icono: 'reiniciar', clase: 'primario' });
    nuevo.dataset.inicial = '';
    lado.append(nuevo);
  } else {
    const mp = miPartido(t)!;
    const rival = equipoPorId(mp.rival);
    const jugar = boton(`Jugar fecha ${t.fecha + 1}`, () => {
      datos.config.modo = 'torneo';
      datos.config.local = t.equipo;
      datos.config.rival = mp.rival;
      datos.config.visitante = mp.visitante;
      guardar();
      app.irA('planteles');
    }, { icono: 'play', clase: 'primario grande' });
    jugar.dataset.inicial = '';
    lado.append(
      h('div', { class: 'panel proximo' }, h('div', { class: 'seccion' }, `FECHA ${t.fecha + 1} DE ${t.fechas.length}`),
        h('div', { class: 'cruce' }, escudo(mio.escudo, mio.corto + 'px', 60), h('div', { class: 'vs' }, 'VS'), escudo(rival.escudo, rival.corto + 'px', 60)),
        h('b', {}, `${mio.nombre} vs ${rival.nombre}`), h('span', {}, mp.visitante ? `De visitante · ${rival.estadio}` : `De local · ${mio.estadio}`)),
      jugar,
    );
    // resultados de la fecha anterior
    if (t.fecha > 0) {
      const res = h('div', { class: 'panel resultados' }, h('div', { class: 'seccion' }, `RESULTADOS FECHA ${t.fecha}`));
      for (const [a, b] of t.fechas[t.fecha - 1]) {
        const [ga, gb] = t.resultados[`${a}|${b}`] ?? [0, 0];
        res.append(h('div', { class: 'res' }, h('span', {}, equipoPorId(a).corto), h('b', {}, `${ga} - ${gb}`), h('span', {}, equipoPorId(b).corto)));
      }
      lado.append(res);
    }
  }
  lado.append(boton('Abandonar torneo', () => { datos.torneo = null; guardar(); app.irA('menu'); }, { icono: 'cerrar', clase: 'chico' }));
  m.append(
    fondoEnergia('var(--liga)'),
    cabecera('MI PICHANGA 2026', `${liga.nombre} · juegas con ${mio.nombre}`, () => app.irA('menu')),
    h('div', { class: 'cuerpo-torneo' }, h('div', { class: 'panel' }, h('div', { class: 'seccion' }, 'TABLA DE POSICIONES'), tablaEl), lado),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

// ------------------------------------------------------------------ novedades y acerca de
export function pantallaNovedades(app: App) {
  limpiarCapa();
  const m = h('div', { class: 'menu' });
  const nota = (ver: string, titulo: string, items: string[]) =>
    h('div', { class: 'panel nota-version navegable' }, h('div', { class: 'ver' }, ver), h('h2', {}, titulo), h('ul', {}, ...items.map((x) => h('li', {}, x))));
  const primera = nota('v0.5', 'Penales, tiros libres y Penal Estelar', [
    'Modos Tanda de penales, Tiros libres y Penal Estelar con panel de estadísticas y video para compartir.',
    'El pateador retrocede, se acomoda, da saltitos y corre antes de patear.',
    'Puntero y barra de precisión nuevos.',
    'Pelota distinta en cada partido, más lluvia y nieve.',
    'Auspiciadores en cada parada del partido, también en la voz del narrador.',
    'Hinchada grabada en un estadio de verdad.',
    'Árbitro más real al lanzar la moneda y mirar su reloj.',
  ]);
  primera.dataset.inicial = '';
  const v04 = nota('v0.4', 'Más fútbol, más energía', [
    'Nuevo carrusel para elegir la liga al entrar.',
    'Modo Mi Pichanga 2026: torneo todos contra todos con tabla de posiciones.',
    'Partido rápido de local o de visitante.',
    'Planteles de los dos equipos antes del partido y pantalla de controles.',
    'La previa ahora muestra a la hinchada con banderas.',
    'Música épica de estadio.',
  ]);
  m.append(
    fondoEnergia(),
    cabecera('NOVEDADES', 'Lo último de eSport Deggy', () => app.irA('menu')),
    h('div', { class: 'novedades' },
      primera,
      v04,
      nota('v0.3', 'Nace eSport Deggy', ['Nuevo nombre, logo e intro de la marca.', 'Menús que se manejan solo con el teclado.', '30 equipos en 5 ligas.', 'Clima automático: lluvia, tormenta, nieve y noche.', 'Seis celebraciones de gol.']),
      nota('v0.2', 'Jugadores de verdad', ['Jugadores modelados en Blender con ropa que se arruga.', 'Creador de jugador con tu cara.', 'Narrador con subtítulos.']),
    ),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

export function pantallaAcerca(app: App) {
  limpiarCapa();
  const m = h('div', { class: 'menu' });
  const volver = boton('Volver', () => app.irA('menu'), { icono: 'atras', clase: 'primario' });
  volver.dataset.inicial = '';
  const dato = (ic: string, t: string, d: string) => h('div', { class: 'dato-acerca' }, icono(ic, 26), h('div', {}, h('b', {}, t), h('span', {}, d)));
  m.append(
    fondoEnergia(),
    cabecera('ACERCA DE', '', () => app.irA('menu')),
    h('div', { class: 'acerca' },
      logoSportDeggy(96),
      h('div', { class: 'firma' }, 'Programado por ', h('b', {}, 'Deggy'), ' · Deggy Labs · 2026'),
      h('div', { class: 'datos-acerca' },
        dato('codigo', 'Hecho en el navegador', 'TypeScript, Three.js y Vite. Sin instalar nada.'),
        dato('jugador', 'Jugadores en 3D', 'Modelados y vestidos en Blender, con esqueleto para correr y festejar.'),
        dato('volumen', 'Música y sonidos propios', 'Los genera el mismo juego, nota por nota.'),
        dato('equipo', 'Equipos inventados', 'Ligas, equipos y jugadores ficticios. Las repeticiones épicas son un homenaje a jugadas reales.'),
        dato('copa', 'Hecho para una hackatón', 'Con mucho cariño por la pichanga de barrio.'),
      ),
      volver,
    ),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

// ------------------------------------------------------------------ ajustes
export function pantallaAjustes(app: App) {
  limpiarCapa();
  const a = datos.ajustes;
  const m = h('div', { class: 'menu' });
  const cuerpo = h('div', { class: 'panel' });
  const rango = (v: number, alCambiar: (n: number) => void) => {
    const i = h('input', { type: 'range', min: 0, max: 100, step: 5, value: Math.round(v * 100) });
    i.addEventListener('input', () => { alCambiar(Number(i.value) / 100); guardar(); });
    return i;
  };
  const op = h('div', { class: 'opciones' });
  const volumen = rango(a.volumen, (n) => { a.volumen = n; audio.aplicarVolumen(); });
  volumen.dataset.inicial = '';
  op.append(
    h('span', { class: 'etq' }, 'Volumen general'), volumen,
    h('span', { class: 'etq' }, 'Música de los menús'), rango(a.musica, (n) => { a.musica = n; audio.aplicarVolumen(); }),
    h('span', { class: 'etq' }, 'Volumen de la tribuna'), rango(a.tribuna, (n) => (a.tribuna = n)),
    h('span', { class: 'etq' }, 'Narrador'), selector([{ id: 'clonada', nombre: 'Voz clonada de Deggy' }, { id: 'sistema', nombre: 'Voz del sistema' }, { id: 'apagado', nombre: 'Sin narrador' }] as const, () => a.voz, (v) => { a.voz = v; guardar(); }),
    h('span', { class: 'etq' }, 'Voz de Deggy'), h('span', {}, narrador.vozDeggyLista ? 'Conectada: narra la voz entrenada de Deggy.' : 'Sin conexión: prende el servidor de Voz Deggy (puerto 5633). Mientras tanto narra la voz del sistema.'),
    h('span', { class: 'etq' }, 'Subtítulos del narrador'), selector([{ id: true, nombre: 'Activados' }, { id: false, nombre: 'Desactivados' }], () => a.subtitulos, (v) => { a.subtitulos = v; guardar(); }),
    h('span', { class: 'etq' }, 'Calidad gráfica'), selector([{ id: 'alta', nombre: 'Alta' }, { id: 'media', nombre: 'Media' }, { id: 'baja', nombre: 'Baja' }] as const, () => a.calidad, (q) => { a.calidad = q; motor.calidad(q); guardar(); }),
    h('span', { class: 'etq' }, 'Probar la voz'), boton('Escuchar al narrador', () => narrador.decir('gol', { j: 'Quispe', e: 'Deggy Labs FC' }, 4), { icono: 'voz', clase: 'chico' }),
  );
  cuerpo.append(op);
  m.append(fondoEnergia(), cabecera('AJUSTES', 'Sonido, narrador y gráficos', () => app.irA('menu')), cuerpo, ayudaTeclas([['← →', 'cambiar']]));
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

// ------------------------------------------------------------------ controles
export function panelControles(alVolver?: () => void): HTMLElement {
  const t = (k: string, d: string) => h('div', { class: 'tecla' }, h('kbd', {}, k), h('span', {}, d));
  return h('div', { class: 'panel columna', style: { maxWidth: '980px' } },
    h('div', { class: 'seccion' }, 'CON LA PELOTA'),
    h('div', { class: 'teclas' },
      t('Flechas', 'Mover y apuntar (8 direcciones)'),
      t('Espacio o Shift', 'Correr rápido (cansa)'),
      t('C', 'Conducir despacio (protege la pelota)'),
      t('Q', 'Pase raso al de la flecha amarilla'),
      t('A', 'Pase largo (por la banda cerca del área: centro)'),
      t('S', 'Pase bombeado con curva (por encima)'),
      t('E', 'Tiro dirigido hacia las flechas'),
      t('R', 'Remate al arco (mantén = más fuerza)'),
      t('W', 'Bicicleta (sin flechas)'),
      t('W + flecha al costado', 'Elástica hacia ese lado'),
      t('W + flecha atrás', 'Ruleta: giro de 360 con la pelota'),
      t('W + flecha adelante', 'Huacha (por entre las piernas) si hay un rival al frente; si no, autopase'),
      t('D', 'Cabezazo (machácala en los centros)'),
    ),
    h('div', { class: 'seccion' }, 'SIN LA PELOTA'),
    h('div', { class: 'teclas' },
      t('W (toque)', 'Quitar de pie; si el rival está lejos, corre a presionar o a cortar el pase'),
      t('W (mantener)', 'Carretilla (barrida)'),
      t('F o Q', 'Cambiar de jugador (apriétala otra vez para el siguiente)'),
      t('D', 'Saltar a cabecear (machaca = más chance)'),
      t('Espacio o Shift', 'Correr rápido'),
    ),
    h('div', { class: 'seccion' }, 'PENALES Y TIROS LIBRES'),
    h('div', { class: 'teclas' },
      t('Mouse', 'Mover el puntero en el arco (o flechas)'),
      t('Espacio', 'Fijar el puntero y luego parar la barra en lo verde'),
      t('Flechas', 'Como arquero: elegir lado antes del remate'),
    ),
    h('div', { class: 'seccion' }, 'GENERAL'),
    h('div', { class: 'teclas' },
      t('V', 'Cambiar cámara'),
      t('Esc / P', 'Pausa (repetición, cámara, salir)'),
      t('Enter', 'Saltar la previa o la repetición'),
      t('Menús', 'Flechas para moverse, ENTER acepta, ESC vuelve, M apaga la música'),
    ),
    alVolver ? h('div', { class: 'fila' }, boton('Volver', alVolver, { icono: 'atras', clase: 'primario' })) : null,
  );
}

export function pantallaControles(app: App) {
  limpiarCapa();
  const m = h('div', { class: 'menu' });
  m.append(fondoEnergia(), cabecera('CÓMO JUGAR', 'Teclado: Q W E R con la mano izquierda, flechas con la derecha', () => app.irA('menu')), panelControles(() => app.irA('menu')), ayudaTeclas());
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('menu');
  };
}

export { icono };
