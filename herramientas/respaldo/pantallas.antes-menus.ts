import { h, icono, boton, capa, limpiarCapa, escudo, hexCss } from './dom';
import { EQUIPOS, FORMACIONES, equipoPorId } from '../datos/equipos';
import type { Clima, DatosJugador, Dificultad, Equipo } from '../datos/tipos';
import { datos, guardar } from '../nucleo/guardado';
import { LIGAS, svgLiga } from '../datos/ligas';
import { plantelOrdenado, guardarOrden } from './plantel';
import { tecla } from '../nucleo/entrada';
import { narrador } from '../juego/narrador';
import { audio } from '../nucleo/audio';
import { motor } from '../nucleo/motor';

export interface App {
  irA: (p: 'titulo' | 'equipos' | 'alineacion' | 'previa' | 'creador' | 'ajustes' | 'controles', extra?: unknown) => void;
  jugar: () => void;
  teclasMenu: ((dt: number) => void) | null;
}

const media = (j: DatosJugador) => (j.pos === 'POR' ? Math.round(j.porteria * 0.8 + j.vel * 0.2) : Math.round((j.vel + j.pase + j.tiro + j.defensa + j.regate) / 5));

function cabecera(app: App, titulo: string, sub: string, atras: () => void) {
  return h('div', { class: 'cabecera' },
    boton('', atras, { icono: 'atras', titulo: 'Volver' }),
    h('div', {}, h('h1', {}, titulo), h('div', { class: 'sub' }, sub)),
  );
}

// ------------------------------------------------------------------ título
export function pantallaTitulo(app: App) {
  limpiarCapa();
  const m = h('div', { class: 'menu transparente' });
  const caja = h('div', { class: 'menu-principal' },
    h('div', {},
      h('h1', { class: 'titulo-juego' }, 'PICHANGA', h('br'), h('span', {}, 'PRO 3D')),
      h('div', { class: 'lema' }, 'Fútbol en el navegador · tu jugador, tu equipo, tu voz'),
    ),
    h('div', { class: 'columna' },
      boton('Jugar partido', () => app.irA('equipos'), { icono: 'jugar', clase: 'primario' }),
      boton('Crear jugador', () => app.irA('creador'), { icono: 'crear' }),
      boton('Controles', () => app.irA('controles'), { icono: 'teclado' }),
      boton('Ajustes', () => app.irA('ajustes'), { icono: 'ajustes' }),
    ),
  );
  const creado = datos.creados.find((c) => c.id === datos.creadoActivo);
  m.append(caja, h('div', { class: 'pie' }, creado ? `Tu jugador: ${creado.nombre} ${creado.apellido} (#${creado.numero}) · ` : '', 'Deggy Labs · v0.1'));
  capa().append(m);
  app.teclasMenu = null;
}

// ------------------------------------------------------------------ equipos
export function pantallaEquipos(app: App) {
  limpiarCapa();
  let iL = Math.max(0, EQUIPOS.findIndex((e) => e.id === datos.config.local));
  let iR = Math.max(0, EQUIPOS.findIndex((e) => e.id === datos.config.rival));
  if (iL === iR) iR = (iL + 1) % EQUIPOS.length;
  const m = h('div', { class: 'menu' });
  const cont = h('div', { class: 'versus' });

  const tarjeta = (eq: Equipo, etq: string, cambiar: (d: number) => void) => {
    const niv = h('div', { class: 'nivel' });
    for (let i = 0; i < 6; i++) niv.append(h('i', { class: eq.nivel >= 70 + i * 2 ? 'on' : '' }));
    return h('div', { class: 'panel tarjeta-equipo' },
      h('div', { class: 'etq' }, etq),
      h('div', { class: 'fila' },
        boton('', () => cambiar(-1), { icono: 'izq' }),
        escudo(eq.escudo, eq.corto, 120),
        boton('', () => cambiar(1), { icono: 'der' }),
      ),
      h('h2', {}, eq.nombre),
      h('div', { class: 'sub', style: { color: 'var(--tenue)' } }, `${eq.ciudad} · ${eq.estadio}`),
      h('div', { class: 'colores' }, ...[eq.local.camiseta, eq.local.short, eq.local.medias].map((c) => h('b', { style: { background: hexCss(c) } }))),
      h('div', { class: 'fila' }, h('span', { style: { color: 'var(--tenue)' } }, 'Nivel'), niv, h('b', { style: { font: '18px var(--titulo)', color: 'var(--acento)' } }, String(eq.nivel))),
    );
  };
  const pintar = () => {
    cont.innerHTML = '';
    cont.append(
      tarjeta(EQUIPOS[iL], 'TU EQUIPO (LOCAL)', (d) => { iL = (iL + d + EQUIPOS.length) % EQUIPOS.length; if (iL === iR) iL = (iL + d + EQUIPOS.length) % EQUIPOS.length; pintar(); }),
      h('div', { class: 'vs' }, 'VS'),
      tarjeta(EQUIPOS[iR], 'RIVAL (CPU)', (d) => { iR = (iR + d + EQUIPOS.length) % EQUIPOS.length; if (iL === iR) iR = (iR + d + EQUIPOS.length) % EQUIPOS.length; pintar(); }),
    );
  };
  pintar();
  const seguir = () => {
    datos.config.local = EQUIPOS[iL].id;
    datos.config.rival = EQUIPOS[iR].id;
    guardar();
    app.irA('alineacion');
  };
  m.append(
    cabecera(app, 'ELIGE LOS EQUIPOS', 'Flechas izquierda/derecha cambian tu equipo · A/D cambian el rival · ENTER sigue', () => app.irA('titulo')),
    cont,
    h('div', { class: 'fila', style: { justifyContent: 'flex-end' } },
      boton('Al azar', () => { iL = Math.floor(Math.random() * EQUIPOS.length); do iR = Math.floor(Math.random() * EQUIPOS.length); while (iR === iL); pintar(); }, { icono: 'azar' }),
      boton('Alineación', seguir, { icono: 'camiseta', clase: 'primario' }),
    ),
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('ArrowLeft')) { iL = (iL - 1 + EQUIPOS.length) % EQUIPOS.length; if (iL === iR) iL = (iL - 1 + EQUIPOS.length) % EQUIPOS.length; pintar(); }
    if (tecla.pulsada('ArrowRight')) { iL = (iL + 1) % EQUIPOS.length; if (iL === iR) iL = (iL + 1) % EQUIPOS.length; pintar(); }
    if (tecla.pulsada('KeyA')) { iR = (iR - 1 + EQUIPOS.length) % EQUIPOS.length; if (iL === iR) iR = (iR - 1 + EQUIPOS.length) % EQUIPOS.length; pintar(); }
    if (tecla.pulsada('KeyD')) { iR = (iR + 1) % EQUIPOS.length; if (iL === iR) iR = (iR + 1) % EQUIPOS.length; pintar(); }
    if (tecla.pulsada('Enter')) seguir();
    if (tecla.pulsada('Escape')) app.irA('titulo');
  };
}

// ------------------------------------------------------------------ alineación
export function pantallaAlineacion(app: App) {
  limpiarCapa();
  const eq = equipoPorId(datos.config.local);
  let lista = plantelOrdenado(eq, true);
  let sel: number | null = null;
  const m = h('div', { class: 'menu' });
  const cuerpo = h('div', { class: 'alineacion' });
  const formBtns = h('div', { class: 'fila' });

  const cambiar = (i: number) => {
    if (sel === null) sel = i;
    else if (sel === i) sel = null;
    else {
      [lista[sel], lista[i]] = [lista[i], lista[sel]];
      sel = null;
      guardarOrden(eq, lista);
    }
    pintar();
  };

  const pintar = () => {
    const form = FORMACIONES[datos.config.formacion] ?? FORMACIONES['4-4-2'];
    formBtns.innerHTML = '';
    for (const f of Object.keys(FORMACIONES)) formBtns.append(boton(f, () => { datos.config.formacion = f; guardar(); pintar(); }, { clase: 'chico ' + (f === datos.config.formacion ? 'activo' : '') }));
    cuerpo.innerHTML = '';
    const cancha = h('div', { class: 'cancha2d panel', style: { padding: '0' } });
    cancha.append(
      h('div', { class: 'linea', style: { left: '0', right: '0', top: '50%', height: '0', borderWidth: '2px 0 0 0' } }),
      h('div', { class: 'linea', style: { left: '30%', right: '30%', top: '-2px', height: '16%' } }),
      h('div', { class: 'linea', style: { left: '30%', right: '30%', bottom: '-2px', height: '16%' } }),
      h('div', { class: 'linea', style: { left: '42%', width: '16%', top: '42%', height: '16%', borderRadius: '50%' } }),
    );
    form.forEach((p, i) => {
      const j = lista[i];
      if (!j) return;
      const top = 50 - p.x * 44;
      const left = 50 + p.z * 42;
      const arq = i === 0;
      const color = arq ? eq.arquero : eq.local;
      cancha.append(h('div', { class: `ficha ${sel === i ? 'sel' : ''} ${j.creado ? 'creado' : ''}`, style: { top: top + '%', left: left + '%' }, onclick: () => cambiar(i) },
        h('div', { class: 'num', style: { background: hexCss(color.camiseta), color: hexCss(color.numero) } }, String(j.numero)),
        h('div', { class: 'nom' }, j.apellido),
      ));
    });
    const l = h('div', { class: 'panel lista' });
    l.append(h('div', { class: 'seccion' }, 'TITULARES'));
    lista.forEach((j, i) => {
      if (i === 11) l.append(h('div', { class: 'seccion' }, 'SUPLENTES'));
      const puesto = i < 11 ? form[i].pos : j.pos;
      l.append(h('div', { class: `item ${i < 11 ? 'titular' : ''} ${sel === i ? 'sel' : ''}`, onclick: () => cambiar(i) },
        h('span', { class: 'pos' }, puesto),
        h('b', { style: { font: '15px var(--titulo)' } }, String(j.numero)),
        h('span', {}, `${j.nombre} ${j.apellido}${j.creado ? '  (tú)' : ''}`),
        h('span', { class: 'med' }, String(media(j))),
      ));
    });
    cuerpo.append(cancha, l);
  };
  pintar();
  m.append(
    cabecera(app, 'ALINEACIÓN', `${eq.nombre} · toca un jugador y luego otro para cambiarlos`, () => app.irA('equipos')),
    h('div', { class: 'fila' }, h('span', { style: { color: 'var(--tenue)' } }, 'Formación'), formBtns, h('div', { class: 'espaciador' }),
      boton('Crear jugador', () => app.irA('creador'), { icono: 'crear' }),
      boton('Restablecer', () => { delete datos.config.orden[eq.id]; guardar(); lista = plantelOrdenado(eq, true); pintar(); }, { icono: 'reiniciar' }),
      boton('Siguiente', () => app.irA('previa'), { icono: 'der', clase: 'primario' }),
    ),
    cuerpo,
  );
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Enter')) app.irA('previa');
    if (tecla.pulsada('Escape')) app.irA('equipos');
  };
}

// ------------------------------------------------------------------ previa (clima, duración, dificultad)
export function pantallaPrevia(app: App) {
  limpiarCapa();
  const c = datos.config;
  const m = h('div', { class: 'menu' });
  const cuerpo = h('div', { class: 'panel columna', style: { maxWidth: '900px' } });
  const climas: { id: Clima; n: string }[] = [
    { id: 'soleado', n: 'Soleado' }, { id: 'nublado', n: 'Nublado' }, { id: 'lluvia', n: 'Lluvia' },
    { id: 'tormenta', n: 'Tormenta' }, { id: 'noche', n: 'Noche' }, { id: 'cambiante', n: 'Cambiante' },
  ];
  const pintar = () => {
    cuerpo.innerHTML = '';
    const fila = (titulo: string, ...hijos: HTMLElement[]) => h('div', { class: 'campo' }, h('label', {}, titulo), h('div', { class: 'fila' }, ...hijos));
    const botonLiga = (l: (typeof LIGAS)[number]) => {
      const b = boton(l.nombre, () => { c.liga = l.id; guardar(); pintar(); }, { clase: 'liga ' + ((c.liga ?? 'andina') === l.id ? 'activo' : '') });
      const ic = h('span', { class: 'liga-ic' });
      ic.innerHTML = svgLiga(l, 22);
      b.prepend(ic);
      return b;
    };
    cuerpo.append(
      fila('LIGA', ...LIGAS.map(botonLiga)),
      fila('CLIMA', ...climas.map((x) => boton(x.n, () => { c.clima = x.id; guardar(); pintar(); }, { icono: x.id, clase: c.clima === x.id ? 'activo' : '' }))),
      fila('MINUTOS REALES POR TIEMPO', ...[2, 3, 5, 8].map((d) => boton(`${d} min`, () => { c.duracion = d; guardar(); pintar(); }, { icono: 'tiempo', clase: c.duracion === d ? 'activo' : '' }))),
      fila('DIFICULTAD', ...(['facil', 'normal', 'dificil'] as Dificultad[]).map((d) => boton({ facil: 'Fácil', normal: 'Normal', dificil: 'Difícil' }[d], () => { c.dificultad = d; guardar(); pintar(); }, { icono: 'dificultad', clase: c.dificultad === d ? 'activo' : '' }))),
      fila('PREVIA DEL PARTIDO', boton(datos.ajustes.cinematicas ? 'Con previa (túnel, presentación, sorteo)' : 'Sin previa: directo al pitazo', () => { datos.ajustes.cinematicas = !datos.ajustes.cinematicas; guardar(); pintar(); }, { icono: 'repeticion', clase: datos.ajustes.cinematicas ? 'activo' : '' })),
      h('div', { class: 'fila', style: { marginTop: '8px' } }, boton('¡A jugar!', () => app.jugar(), { icono: 'play', clase: 'primario' })),
    );
  };
  pintar();
  const l = equipoPorId(c.local);
  const r = equipoPorId(c.rival);
  m.append(cabecera(app, 'PREVIA DEL PARTIDO', `${l.nombre} vs ${r.nombre} · ${l.estadio}`, () => app.irA('alineacion')), cuerpo);
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Enter')) app.jugar();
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
    const i = h('input', { type: 'range', min: 0, max: 100, value: Math.round(v * 100) });
    i.addEventListener('input', () => { alCambiar(Number(i.value) / 100); guardar(); });
    return i;
  };
  const pintar = () => {
    cuerpo.innerHTML = '';
    const op = h('div', { class: 'opciones' });
    const voz = (id: typeof a.voz, n: string) => boton(n, () => { a.voz = id; guardar(); pintar(); }, { clase: 'chico ' + (a.voz === id ? 'activo' : '') });
    op.append(
      h('span', { class: 'etq' }, 'Volumen general'), rango(a.volumen, (n) => { a.volumen = n; audio.aplicarVolumen(); }),
      h('span', { class: 'etq' }, 'Volumen de la tribuna'), rango(a.tribuna, (n) => (a.tribuna = n)),
      h('span', { class: 'etq' }, 'Narrador'), h('div', { class: 'fila' }, voz('clonada', 'Voz clonada de Deggy'), voz('sistema', 'Voz del sistema'), voz('apagado', 'Sin narrador')),
      h('span', { class: 'etq' }, 'Banco de voz clonada'), h('span', {}, narrador.tieneBanco ? 'Listo: se usan tus frases grabadas (y la voz del sistema para los nombres).' : 'Todavía no hay frases generadas: narra la voz del sistema.'),
      h('span', { class: 'etq' }, 'Subtítulos del narrador'), boton(a.subtitulos ? 'Activados' : 'Desactivados', () => { a.subtitulos = !a.subtitulos; guardar(); pintar(); }, { clase: 'chico ' + (a.subtitulos ? 'activo' : '') }),
      h('span', { class: 'etq' }, 'Calidad gráfica'), h('div', { class: 'fila' }, ...(['alta', 'media', 'baja'] as const).map((q) => boton(q[0].toUpperCase() + q.slice(1), () => { a.calidad = q; motor.calidad(q); guardar(); pintar(); }, { clase: 'chico ' + (a.calidad === q ? 'activo' : '') }))),
      h('span', { class: 'etq' }, 'Probar la voz'), boton('Escuchar al narrador', () => narrador.decir('gol', { j: 'Quispe', e: 'Deggy Labs FC' }, 4), { icono: 'voz', clase: 'chico' }),
    );
    cuerpo.append(op);
  };
  pintar();
  m.append(cabecera(app, 'AJUSTES', 'Sonido, narrador y gráficos', () => app.irA('titulo')), cuerpo);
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
    ),
    alVolver ? h('div', { class: 'fila' }, boton('Volver', alVolver, { icono: 'atras' })) : null,
  );
}

export function pantallaControles(app: App) {
  limpiarCapa();
  const m = h('div', { class: 'menu' });
  m.append(cabecera(app, 'CONTROLES', 'Teclado (estilo LoL: Q W E R con la mano izquierda, flechas con la derecha)', () => app.irA('titulo')), panelControles());
  capa().append(m);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) app.irA('titulo');
  };
}

export { icono };
