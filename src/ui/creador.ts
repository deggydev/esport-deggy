import { h, boton, capa, limpiarCapa, hexCss } from './dom';
import type { App } from './pantallas';
import type { Vitrina } from '../mundo/vitrina';
import type { Apariencia, DatosJugador, Posicion } from '../datos/tipos';
import {
  aparienciaBase, PIELES, COLORES_CABELLO, COLORES_OJOS, COLORES_ACCESORIO, COLORES_BOTINES,
  OP_CABELLO, OP_BARBA, OP_ADORNO, OP_ROSTRO, OP_CEJAS, OP_LENTES, OP_ACCESORIO, CH38_PIEL, CH38_OJOS, CH38_CABELLO, OP_BOTIN,
} from '../datos/apariencia';
import { esModeloCh38 } from '../mundo/jugador3d';
import { datos, guardar } from '../nucleo/guardado';
import { equipoPorId } from '../datos/equipos';
import { cargarFoto } from '../mundo/cara';
import { tecla } from '../nucleo/entrada';

const ESTILOS: Record<string, { n: string; s: Pick<DatosJugador, 'vel' | 'pase' | 'tiro' | 'defensa' | 'regate' | 'porteria'> }> = {
  goleador: { n: 'Goleador', s: { vel: 82, pase: 72, tiro: 90, defensa: 40, regate: 82, porteria: 30 } },
  velocista: { n: 'Velocista', s: { vel: 93, pase: 70, tiro: 76, defensa: 45, regate: 86, porteria: 30 } },
  creativo: { n: 'Creativo', s: { vel: 76, pase: 91, tiro: 77, defensa: 55, regate: 88, porteria: 30 } },
  muro: { n: 'Muro', s: { vel: 74, pase: 70, tiro: 55, defensa: 91, regate: 60, porteria: 30 } },
  arquero: { n: 'Arquero', s: { vel: 60, pase: 66, tiro: 45, defensa: 50, regate: 45, porteria: 88 } },
};

function nuevo(): DatosJugador {
  return {
    id: 'creado-' + Date.now().toString(36), nombre: 'Deggy', apellido: 'Labs', apodo: 'Deggy', numero: 27, pos: 'DEL', pie: 'der',
    ...ESTILOS.goleador.s, apariencia: aparienciaBase(), creado: true,
  };
}

export function pantallaCreador(app: App, vitrina: Vitrina) {
  limpiarCapa();
  const existente = datos.creados.find((c) => c.id === datos.creadoActivo);
  const j: DatosJugador = existente ? JSON.parse(JSON.stringify(existente)) : nuevo();
  let estilo = Object.keys(ESTILOS).find((k) => ESTILOS[k].s.tiro === j.tiro && ESTILOS[k].s.vel === j.vel) ?? 'goleador';
  let pestana: 'datos' | 'cara' | 'cabello' | 'cuerpo' = 'datos';
  const eq = equipoPorId(datos.config.local);
  const ap = j.apariencia;
  // con el futbolista Ch38 se arranca con él tal cual y los cambios se hacen encima (sin tocar el modelo)
  const ch38 = esModeloCh38();
  if (ch38 && !ap.personalizada) {
    Object.assign(ap, { personalizada: true, piel: -1, ojos: -1, colorCabello: -1, cabello: 'original', barba: 'ninguna', adorno: 'ninguno', lentes: 'ninguno', accesorio: 'ninguno' });
    delete ap.foto;
  }

  const refrescar = () => {
    const uni = j.pos === 'POR' ? eq.arquero : eq.local;
    vitrina.mostrarModelo(ap, uni, j.numero, j.apellido);
  };
  refrescar();
  vitrina.verCara = false;

  const raiz = h('div', { class: 'creador' });
  const tabs = h('div', { class: 'pestanas' });
  const cuerpo = h('div', { class: 'panel' });

  const selector = <T extends string>(ops: { id: T; nombre: string }[], actual: () => T, poner: (v: T) => void) => {
    const valor = h('div', { class: 'valor' });
    const pintarV = () => (valor.textContent = ops.find((o) => o.id === actual())?.nombre ?? '');
    const mover = (d: number) => {
      const i = ops.findIndex((o) => o.id === actual());
      poner(ops[(i + d + ops.length) % ops.length].id);
      pintarV();
      refrescar();
    };
    pintarV();
    const izq = boton('', () => mover(-1), { icono: 'izq' });
    const der = boton('', () => mover(1), { icono: 'der' });
    izq.dataset.sinNav = '';
    der.dataset.sinNav = '';
    return h('div', { class: 'selector navegable' }, izq, valor, der);
  };
  const paleta = (colores: number[], actual: () => number, poner: (i: number) => void) => {
    const p = h('div', { class: 'paleta' });
    const pintarP = () => {
      p.innerHTML = '';
      colores.forEach((c, i) => p.append(h('button', { class: actual() === i ? 'sel' : '', style: { background: hexCss(c) }, onclick: () => { poner(i); pintarP(); refrescar(); } })));
    };
    pintarP();
    return p;
  };
  // paleta con una primera muestra "original" (valor -1 = el color propio de Ch38)
  const paletaConOriginal = (original: number, colores: number[], actual: () => number, poner: (i: number) => void) =>
    paleta([original, ...colores], () => actual() + 1, (i) => poner(i - 1));
  const campo = (titulo: string, ...hijos: (HTMLElement | string)[]) => h('div', { class: 'campo' }, h('label', {}, titulo), ...hijos);
  const texto = (valor: string, poner: (v: string) => void, max = 16) => {
    const i = h('input', { type: 'text', value: valor, maxlength: max });
    i.addEventListener('input', () => { poner(i.value.trim()); });
    i.addEventListener('change', refrescar);
    return i;
  };
  const rango = (min: number, max: number, paso: number, v: number, poner: (n: number) => void) => {
    const i = h('input', { type: 'range', min, max, step: paso, value: v });
    i.addEventListener('input', () => { poner(Number(i.value)); refrescar(); });
    return i;
  };

  const pintar = () => {
    tabs.innerHTML = '';
    for (const [id, n] of [['datos', 'Datos'], ['cara', 'Cara'], ['cabello', 'Cabello y barba'], ['cuerpo', 'Cuerpo y extras']] as const) {
      {
        const t = boton(n, () => { pestana = id; vitrina.verCara = id === 'cara' || id === 'cabello'; pintar(); }, { clase: 'chico ' + (pestana === id ? 'activo' : '') });
        if (pestana === id) t.dataset.inicial = '';
        tabs.append(t);
      }
    }
    cuerpo.innerHTML = '';
    if (pestana === 'datos') {
      const posiciones: { id: Posicion; nombre: string }[] = [{ id: 'POR', nombre: 'Arquero' }, { id: 'DEF', nombre: 'Defensa' }, { id: 'MED', nombre: 'Volante' }, { id: 'DEL', nombre: 'Delantero' }];
      const num = h('input', { type: 'number', min: 1, max: 99, value: j.numero });
      num.addEventListener('input', () => { j.numero = Math.max(1, Math.min(99, Number(num.value) || 1)); });
      num.addEventListener('change', refrescar);
      const stats = h('div', { class: 'estadisticas' });
      const pintarStats = () => {
        stats.innerHTML = '';
        const lista: [string, number][] = j.pos === 'POR' ? [['ARQ', j.porteria], ['VEL', j.vel], ['PAS', j.pase], ['DEF', j.defensa], ['TIR', j.tiro]] : [['VEL', j.vel], ['PAS', j.pase], ['TIR', j.tiro], ['DEF', j.defensa], ['REG', j.regate]];
        for (const [n, v] of lista) stats.append(h('div', {}, h('b', {}, String(v)), h('span', {}, n)));
      };
      pintarStats();
      cuerpo.append(
        h('div', { class: 'dos' },
          campo('NOMBRE', texto(j.nombre, (v) => (j.nombre = v || 'Jugador'))),
          campo('APELLIDO (va en la camiseta)', texto(j.apellido, (v) => (j.apellido = v || 'Creado'))),
        ),
        h('div', { class: 'dos' },
          campo('CÓMO TE NOMBRA EL NARRADOR', texto(j.apodo, (v) => (j.apodo = v || j.apellido), 20)),
          campo('NÚMERO', num),
        ),
        campo('POSICIÓN', selector(posiciones, () => j.pos, (v) => { j.pos = v; if (v === 'POR') { estilo = 'arquero'; Object.assign(j, ESTILOS.arquero.s); } else if (estilo === 'arquero') { estilo = 'goleador'; Object.assign(j, ESTILOS.goleador.s); } pintarStats(); })),
        campo('PIE HÁBIL', selector([{ id: 'der', nombre: 'Derecho' }, { id: 'izq', nombre: 'Zurdo' }], () => j.pie, (v) => (j.pie = v))),
        campo('ESTILO DE JUEGO', selector(Object.entries(ESTILOS).map(([id, e]) => ({ id, nombre: e.n })), () => estilo, (v) => { estilo = v; Object.assign(j, ESTILOS[v].s); pintarStats(); })),
        stats,
      );
    } else if (pestana === 'cara' && ch38) {
      cuerpo.append(
        campo('TONO DE PIEL (el primero es el original)', paletaConOriginal(CH38_PIEL, PIELES, () => ap.piel, (i) => (ap.piel = i))),
        campo('COLOR DE OJOS (el primero es el original)', paletaConOriginal(CH38_OJOS, COLORES_OJOS, () => ap.ojos, (i) => (ap.ojos = i))),
        campo('ADORNOS EN LA CARA', selector(OP_ADORNO, () => ap.adorno ?? 'ninguno', (v) => (ap.adorno = v))),
      );
    } else if (pestana === 'cabello' && ch38) {
      cuerpo.append(
        campo('PEINADO', selector(OP_CABELLO, () => ap.cabello, (v) => (ap.cabello = v))),
        campo('COLOR DE CABELLO (el primero es el original)', paletaConOriginal(CH38_CABELLO, COLORES_CABELLO, () => ap.colorCabello, (i) => (ap.colorCabello = i))),
        campo('BARBA (del color del cabello)', selector(OP_BARBA, () => ap.barba, (v) => (ap.barba = v))),
      );
    } else if (pestana === 'cuerpo' && ch38) {
      cuerpo.append(
        campo('ESTATURA', rango(0.92, 1.08, 0.01, ap.altura, (n) => (ap.altura = n))),
        campo('ESTILO DE LOS CHIMPUNES', selector(OP_BOTIN.map((o) => ({ id: String(o.id), nombre: o.nombre })), () => String(ap.estiloBotin ?? 0), (v) => (ap.estiloBotin = Number(v)))),
        campo('COLOR DE LOS CHIMPUNES', paleta(COLORES_BOTINES, () => ap.botines, (i) => (ap.botines = i))),
      );
    } else if (pestana === 'cara') {
      const archivo = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
      archivo.addEventListener('change', () => {
        const f = archivo.files?.[0];
        if (!f) return;
        const lector = new FileReader();
        lector.onload = () => recortar(String(lector.result), (url) => { ap.foto = url; cargarFoto(url).then(refrescar); pintar(); });
        lector.readAsDataURL(f);
      });
      cuerpo.append(
        campo('TU CARA (FOTO)',
          h('div', { class: 'fila' },
            boton(ap.foto ? 'Cambiar foto' : 'Subir foto de mi cara', () => archivo.click(), { icono: 'subir', clase: 'primario' }),
            ap.foto ? boton('Quitar foto', () => { delete ap.foto; refrescar(); pintar(); }, { icono: 'cerrar' }) : null,
          ),
          h('span', { style: { color: 'var(--tenue)', fontSize: '13px' } }, 'De frente, con buena luz y fondo liso. Encuadra la cara en el óvalo.'),
          archivo,
        ),
        campo('FORMA DE LA CARA', selector(OP_ROSTRO, () => ap.rostro, (v) => (ap.rostro = v))),
        campo('TONO DE PIEL', paleta(PIELES, () => ap.piel, (i) => (ap.piel = i))),
        campo('COLOR DE OJOS', paleta(COLORES_OJOS, () => ap.ojos, (i) => (ap.ojos = i))),
        campo('CEJAS', selector(OP_CEJAS, () => ap.cejas, (v) => (ap.cejas = v))),
      );
    } else if (pestana === 'cabello') {
      cuerpo.append(
        campo('PEINADO', selector(OP_CABELLO, () => ap.cabello, (v) => (ap.cabello = v))),
        campo('COLOR DE CABELLO', paleta(COLORES_CABELLO, () => ap.colorCabello, (i) => (ap.colorCabello = i))),
        campo('BARBA', selector(OP_BARBA, () => ap.barba, (v) => (ap.barba = v))),
        campo('ADORNOS EN LA CARA', selector(OP_ADORNO, () => ap.adorno ?? 'ninguno', (v) => (ap.adorno = v))),
        campo('VINCHA O CINTILLO', selector(OP_ACCESORIO, () => ap.accesorio, (v) => (ap.accesorio = v))),
        campo('COLOR DE LA VINCHA', paleta(COLORES_ACCESORIO, () => ap.colorAccesorio, (i) => (ap.colorAccesorio = i))),
      );
    } else {
      cuerpo.append(
        campo('ESTATURA', rango(0.92, 1.08, 0.01, ap.altura, (n) => (ap.altura = n))),
        campo('CONTEXTURA', rango(0.9, 1.15, 0.01, ap.contextura, (n) => (ap.contextura = n))),
        campo('LENTES', selector(OP_LENTES, () => ap.lentes, (v) => (ap.lentes = v))),
        campo('COLOR DE LOS CHIMPUNES', paleta(COLORES_BOTINES, () => ap.botines, (i) => (ap.botines = i))),
      );
    }
  };
  pintar();

  const salir = () => {
    vitrina.mostrarModelo(null);
    app.irA('titulo');
  };
  const guardarJugador = () => {
    j.creado = true;
    const i = datos.creados.findIndex((c) => c.id === j.id);
    if (i >= 0) datos.creados[i] = j;
    else datos.creados.push(j);
    datos.creadoActivo = j.id;
    // que entre de titular en su posición
    delete datos.config.orden[datos.config.local];
    guardar();
    vitrina.mostrarModelo(null);
    app.irA('alineacion');
  };
  raiz.append(
    h('div', { class: 'fila' }, boton('', salir, { icono: 'atras', titulo: 'Volver' }), h('h1', { style: { font: '26px var(--titulo)', margin: 0 } }, 'CREA TU JUGADOR')),
    tabs,
    cuerpo,
    h('div', { class: 'fila' },
      boton(vitrina.verCara ? 'Ver cuerpo' : 'Ver cara', () => { vitrina.verCara = !vitrina.verCara; }, { icono: 'jugador' }),
      h('div', { class: 'espaciador' }),
      boton('Guardar y meterlo a mi equipo', guardarJugador, { icono: 'guardar', clase: 'primario' }),
    ),
  );
  capa().append(raiz);
  app.teclasMenu = () => {
    if (tecla.pulsada('Escape')) salir();
  };
}

// Recorte de la foto: arrastrar para mover, rueda o barra para acercar.
function recortar(url: string, listo: (dataUrl: string) => void) {
  const img = new Image();
  img.onload = () => {
    const marco = h('div', { class: 'marco' });
    const el = h('img', { src: url, draggable: 'false' });
    marco.append(el, h('div', { class: 'ovalo' }));
    let esc = Math.max(340 / img.width, 340 / img.height);
    let x = (340 - img.width * esc) / 2;
    let y = (340 - img.height * esc) / 2;
    const aplicar = () => {
      el.style.width = img.width * esc + 'px';
      el.style.height = img.height * esc + 'px';
      el.style.left = x + 'px';
      el.style.top = y + 'px';
    };
    aplicar();
    let arrastre: { x: number; y: number } | null = null;
    marco.addEventListener('pointerdown', (e) => { arrastre = { x: e.clientX - x, y: e.clientY - y }; marco.setPointerCapture(e.pointerId); });
    marco.addEventListener('pointermove', (e) => { if (arrastre) { x = e.clientX - arrastre.x; y = e.clientY - arrastre.y; aplicar(); } });
    marco.addEventListener('pointerup', () => (arrastre = null));
    const zoom = (f: number) => {
      const cx = 170;
      const cy = 170;
      x = cx - (cx - x) * f;
      y = cy - (cy - y) * f;
      esc *= f;
      aplicar();
    };
    marco.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY < 0 ? 1.06 : 1 / 1.06); });
    const capaR = h('div', { class: 'recorte' });
    const terminar = () => {
      // recorta el óvalo (200x260 en el marco) a 120x156
      const cv = document.createElement('canvas');
      cv.width = 120;
      cv.height = 156;
      const c = cv.getContext('2d')!;
      const k = 120 / 200;
      c.drawImage(img, (70 - x) / esc, (40 - y) / esc, 200 / esc, 260 / esc, 0, 0, 200 * k, 260 * k);
      capaR.remove();
      listo(cv.toDataURL('image/jpeg', 0.85));
    };
    capaR.append(h('div', { class: 'panel columna', style: { alignItems: 'center' } },
      h('h2', { style: { font: '22px var(--titulo)', margin: 0 } }, 'ENCUADRA TU CARA'),
      h('span', { style: { color: 'var(--tenue)' } }, 'Arrastra la foto y usa la rueda del mouse o los botones para acercar'),
      marco,
      h('div', { class: 'fila' },
        boton('Alejar', () => zoom(1 / 1.1), { icono: 'izq', clase: 'chico' }),
        boton('Acercar', () => zoom(1.1), { icono: 'der', clase: 'chico' }),
        boton('Cancelar', () => capaR.remove(), { icono: 'cerrar' }),
        boton('Usar esta cara', terminar, { icono: 'ok', clase: 'primario' }),
      ),
    ));
    capa().append(capaR);
  };
  img.src = url;
}

export type { Apariencia };
