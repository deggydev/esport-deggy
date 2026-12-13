import { h, icono, boton, capa, limpiarCapa, escudo, hexCss } from './dom';
import { FORMACIONES, equipoPorId, equiposDeLiga } from '../datos/equipos';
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

export interface App {
  irA: (p: 'titulo' | 'ligas' | 'equipos' | 'alineacion' | 'previa' | 'creador' | 'ajustes' | 'controles', extra?: unknown) => void;
  jugar: () => void;
  teclasMenu: ((dt: number) => void) | null;
  vitrina: Vitrina;
}

const media = (j: DatosJugador) => (j.pos === 'POR' ? Math.round(j.porteria * 0.8 + j.vel * 0.2) : Math.round((j.vel + j.pase + j.tiro + j.defensa + j.regate) / 5));

// Encabezado con botón de volver (también ESC).
function cabecera(titulo: string, sub: string, atras: () => void) {
  return h('div', { class: 'cabecera' },
    boton('', atras, { icono: 'atras', titulo: 'Volver (ESC)' }),
    h('div', {}, h('h1', {}, titulo), h('div', { class: 'sub' }, sub)),
  );
}

// Barra de teclas al pie, igual en todos los menús.
function ayudaTeclas(extra: [string, string][] = []) {
  const t = (k: string, d: string) => h('span', {}, h('kbd', {}, k), d);
  return h('div', { class: 'ayuda-teclas' },
    t('Flechas', 'moverse'), t('ENTER', 'aceptar'), t('ESC', 'volver'), ...extra.map(([k, d]) => t(k, d)), t('M', 'música'),
  );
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

// ------------------------------------------------------------------ título
export function pantallaTitulo(app: App) {
  limpiarCapa();
  app.vitrina.portada(datos.config.local);
  const m = h('div', { class: 'menu transparente' });
  const jugar = boton('Jugar partido', () => app.irA('ligas'), { icono: 'jugar', clase: 'primario' });
  jugar.dataset.inicial = '';
  const caja = h('div', { class: 'menu-principal' },
    h('div', {},
      logoSportDeggy(92),
      h('div', { class: 'lema' }, 'Fútbol en el navegador · tu jugador, tu equipo, tu voz'),
    ),
    h('div', { class: 'columna opciones-titulo' },
      jugar,
      boton('Crear jugador', () => app.irA('creador'), { icono: 'crear' }),
      boton('Controles', () => app.irA('controles'), { icono: 'teclado' }),
      boton('Ajustes', () => app.irA('ajustes'), { icono: 'ajustes' }),
    ),
  );
  const creado = datos.creados.find((c) => c.id === datos.creadoActivo);
  m.append(caja, h('div', { class: 'pie' }, creado ? `Tu jugador: ${creado.nombre} ${creado.apellido} (#${creado.numero}) · ` : '', 'Sport Deggy · un juego de Deggy Labs · v0.3'), ayudaTeclas());
  capa().append(m);
  app.teclasMenu = null;
}

// ------------------------------------------------------------------ liga
export function pantallaLigas(app: App) {
  limpiarCapa();
  app.vitrina.portada(datos.config.local);
  const m = h('div', { class: 'menu' });
  const fila = h('div', { class: 'ligas' });
  for (const l of LIGAS) {
    const equipos = equiposDeLiga(l.id);
    const logo = h('div', { class: 'logo' });
    logo.innerHTML = svgLiga(l, 110);
    const esc = h('div', { class: 'mini-escudos' }, ...equipos.map((e) => escudo(e.escudo, e.corto + l.id, 26)));
    const carta = h('div', {
      class: 'carta-liga navegable', style: { borderColor: hexCss(l.color) },
      onclick: () => {
        audio.clic();
        datos.config.liga = l.id;
        guardar();
        app.irA('equipos');
      },
    }, logo, h('h2', {}, l.nombre), h('div', { class: 'sub' }, l.lema), esc, h('div', { class: 'cuantos' }, `${equipos.length} equipos`));
    if (l.id === (datos.config.liga ?? 'andina')) carta.dataset.inicial = '';
    fila.append(carta);
  }
  m.append(cabecera('ELIGE LA LIGA', 'Cada liga tiene sus propios equipos', () => app.irA('titulo')), fila, ayudaTeclas());
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('titulo');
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
    info(infoL, vistaL, 'TU EQUIPO');
    info(infoR, vistaR, 'RIVAL (CPU)');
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
  const logo = h('span', { class: 'liga-ic' });
  logo.innerHTML = svgLiga(liga, 30);
  const seguir = boton('Alineación', () => app.irA('alineacion'), { icono: 'camiseta', clase: 'primario' });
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
    cabecera('ELIGE LOS EQUIPOS', `${liga.nombre} · ENTER sobre un escudo lo elige`, () => app.irA('ligas')),
    h('div', { class: 'versus3d' },
      h('div', { class: 'lado' }, h('div', { class: 'titulo-lado' }, 'TU EQUIPO'), rejillas.local, infoL),
      h('div', { class: 'centro' }, h('div', { class: 'vs' }, 'VS')),
      h('div', { class: 'lado' }, h('div', { class: 'titulo-lado' }, 'RIVAL'), rejillas.rival, infoR),
    ),
    h('div', { class: 'fila', style: { justifyContent: 'flex-end' } }, azar, seguir),
    ayudaTeclas(),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('ligas');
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
      cabecera('ALINEACIÓN', `${eq.nombre} · ENTER en un jugador y luego en otro para cambiarlos`, () => app.irA('equipos')),
      h('div', { class: 'fila' }, h('span', { style: { color: 'var(--tenue)' } }, 'Formación'), formBtns),
      panel,
      h('div', { class: 'fila' },
        boton('Crear jugador', () => app.irA('creador'), { icono: 'crear' }),
        boton('Restablecer', () => { delete datos.config.orden[eq.id]; guardar(); lista = plantelOrdenado(eq, true); pintar(); }, { icono: 'reiniciar' }),
        h('div', { class: 'espaciador' }),
        boton('Siguiente', () => app.irA('previa'), { icono: 'der', clase: 'primario' }),
      ),
    ),
    ayudaTeclas(),
  );
  capa().append(m);
  const pos = { x: 0, y: 0, visible: false };
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('equipos');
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

// ------------------------------------------------------------------ opciones del partido (duración, dificultad)
export function pantallaPrevia(app: App) {
  limpiarCapa();
  const c = datos.config;
  const l = equipoPorId(c.local);
  const r = equipoPorId(c.rival);
  app.vitrina.equipos(l, r);
  const m = h('div', { class: 'menu transparente-medio' });
  const fila = (titulo: string, el: HTMLElement) => h('div', { class: 'opcion' }, h('label', {}, titulo), el);
  const duracion = selector([2, 3, 4, 5, 8].map((d) => ({ id: d, nombre: `${d} minutos por tiempo` })), () => c.duracion, (v) => { c.duracion = v; guardar(); });
  duracion.dataset.inicial = '';
  const cuerpo = h('div', { class: 'panel columna opciones-partido' },
    h('div', { class: 'cartel-partido' }, escudo(l.escudo, l.corto + 'p', 64), h('div', { class: 'vs' }, 'VS'), escudo(r.escudo, r.corto + 'p', 64)),
    h('div', { class: 'sub', style: { textAlign: 'center' } }, `${l.nombre} vs ${r.nombre} · ${l.estadio}`),
    fila('DURACIÓN', duracion),
    fila('DIFICULTAD', selector((['facil', 'normal', 'dificil'] as Dificultad[]).map((d) => ({ id: d, nombre: { facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' }[d] })), () => c.dificultad, (v) => { c.dificultad = v; guardar(); })),
    fila('PREVIA', selector([{ id: true, nombre: 'Con previa (túnel, presentación, sorteo)' }, { id: false, nombre: 'Directo al pitazo' }], () => datos.ajustes.cinematicas, (v) => { datos.ajustes.cinematicas = v; guardar(); })),
    h('div', { class: 'nota-clima' }, icono('cambiante', 16), h('span', {}, 'El clima es sorpresa: puede salir sol, llover, caer tormenta o nevar, y cambiar en pleno partido.')),
    h('div', { class: 'fila', style: { justifyContent: 'center', marginTop: '6px' } }, boton('¡A jugar!', () => app.jugar(), { icono: 'play', clase: 'primario grande' })),
  );
  m.append(cabecera('OPCIONES DEL PARTIDO', 'Izquierda y derecha cambian cada opción', () => app.irA('alineacion')), h('div', { class: 'centrado' }, cuerpo), ayudaTeclas([['← →', 'cambiar']]));
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('alineacion');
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
    h('span', { class: 'etq' }, 'Banco de voz clonada'), h('span', {}, narrador.tieneBanco ? 'Listo: se usan tus frases grabadas (y la voz del sistema para los nombres).' : 'Todavía no hay frases generadas: narra la voz del sistema.'),
    h('span', { class: 'etq' }, 'Subtítulos del narrador'), selector([{ id: true, nombre: 'Activados' }, { id: false, nombre: 'Desactivados' }], () => a.subtitulos, (v) => { a.subtitulos = v; guardar(); }),
    h('span', { class: 'etq' }, 'Calidad gráfica'), selector([{ id: 'alta', nombre: 'Alta' }, { id: 'media', nombre: 'Media' }, { id: 'baja', nombre: 'Baja' }] as const, () => a.calidad, (q) => { a.calidad = q; motor.calidad(q); guardar(); }),
    h('span', { class: 'etq' }, 'Probar la voz'), boton('Escuchar al narrador', () => narrador.decir('gol', { j: 'Quispe', e: 'Deggy Labs FC' }, 4), { icono: 'voz', clase: 'chico' }),
  );
  cuerpo.append(op);
  m.append(cabecera('AJUSTES', 'Sonido, narrador y gráficos', () => app.irA('titulo')), cuerpo, ayudaTeclas([['← →', 'cambiar']]));
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('titulo');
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
  m.append(cabecera('CONTROLES', 'Teclado (estilo LoL: Q W E R con la mano izquierda, flechas con la derecha)', () => app.irA('titulo')), panelControles(() => app.irA('titulo')), ayudaTeclas());
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('titulo');
  };
}

export { icono };
