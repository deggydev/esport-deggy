import type { DatosJugador, DisenoCamiseta, DisenoMedias, DisenoShort, Equipo, Posicion, Uniforme } from './tipos';
import { aparienciaAzar } from './apariencia';
import { semilla } from '../nucleo/util';

// Equipos y jugadores 100 % ficticios.
const NOMBRES = [
  'Jefferson', 'Kevin', 'Brayan', 'Luis', 'Miguel', 'Josué', 'Diego', 'Jair', 'Erick', 'Franco', 'Jhon', 'Willy',
  'Marco', 'Rodrigo', 'Cristian', 'Jean', 'Anderson', 'Elvis', 'Frank', 'Wilmer', 'Ronald', 'Hugo', 'Junior',
  'Alonso', 'Mathías', 'Thiago', 'Sebastián', 'Fabricio', 'Gerson', 'Hernán', 'Óscar', 'Rubén', 'Iván', 'Nilton',
];
const APELLIDOS = [
  'Quispe', 'Mamani', 'Huamán', 'Condori', 'Ccori', 'Vilca', 'Chávez', 'Rojas', 'Torres', 'Ramos', 'Salazar',
  'Paredes', 'Ticona', 'Apaza', 'Choque', 'Huanca', 'Cusi', 'Yupanqui', 'Pari', 'Layme', 'Gonzales', 'Mendoza',
  'Castillo', 'Vargas', 'Huerta', 'Saldaña', 'Ñique', 'Ccahuana', 'Tupa', 'Inga', 'Chumpitaz', 'Llanos', 'Arévalo',
  'Soto', 'Medina', 'Cárdenas', 'Pacheco', 'Rivas', 'Zegarra', 'Olivares', 'Benites', 'Cahuana', 'Lázaro', 'Puma',
];

// Plantel: 16 jugadores en el orden en que se presentan (titulares 4-4-2 primero).
const MOLDE: Posicion[] = ['POR', 'DEF', 'DEF', 'DEF', 'DEF', 'MED', 'MED', 'MED', 'MED', 'DEL', 'DEL', 'POR', 'DEF', 'MED', 'MED', 'DEL'];
const NUMEROS = [1, 2, 4, 6, 3, 8, 5, 10, 7, 9, 11, 12, 13, 15, 14, 19];

function plantel(id: string, sem: number, nivel: number): DatosJugador[] {
  const r = semilla(sem);
  const usados = new Set<string>();
  return MOLDE.map((pos, i) => {
    let apellido = '';
    do apellido = APELLIDOS[Math.floor(r() * APELLIDOS.length)];
    while (usados.has(apellido));
    usados.add(apellido);
    const nombre = NOMBRES[Math.floor(r() * NOMBRES.length)];
    const v = () => Math.round(Math.min(95, Math.max(45, nivel + (r() - 0.5) * 16 - (i > 10 ? 4 : 0))));
    const j: DatosJugador = {
      id: `${id}-${i}`, nombre, apellido, apodo: apellido, numero: NUMEROS[i], pos, pie: r() < 0.25 ? 'izq' : 'der',
      vel: v(), pase: v(), tiro: v(), defensa: v(), regate: v(), porteria: 30, apariencia: aparienciaAzar(r),
    };
    if (pos === 'POR') { j.porteria = v() + 4; j.vel -= 10; j.tiro -= 15; }
    if (pos === 'DEF') { j.defensa += 8; j.tiro -= 8; }
    if (pos === 'DEL') { j.tiro += 8; j.defensa -= 12; }
    if (pos === 'MED') { j.pase += 6; }
    return j;
  });
}

const u = (camiseta: number, detalle: number, short: number, medias: number, numero: number): Uniforme => ({ camiseta, detalle, short, medias, numero });

export const EQUIPOS: Equipo[] = [
  {
    id: 'deggy', nombre: 'Deggy Labs FC', corto: 'DGL', ciudad: 'Lima', estadio: 'Estadio La Fragua', apodo: 'los naranjas',
    local: u(0xff8a1f, 0x14161a, 0x14161a, 0xff8a1f, 0x14161a), arquero: u(0x3ccf6e, 0x14161a, 0x14161a, 0x3ccf6e, 0x14161a),
    escudo: { forma: 'escudo', c1: 0x14161a, c2: 0xff8a1f, figura: 'chevron' }, plantel: plantel('deggy', 2710, 78), formacion: '4-4-2', nivel: 78, liga: 'andina',
  },
  {
    id: 'condores', nombre: 'Cóndores de Huaraz', corto: 'CDH', ciudad: 'Huaraz', estadio: 'Coloso de la Cordillera', apodo: 'los cóndores',
    local: u(0xd8343b, 0xffffff, 0xffffff, 0xd8343b, 0xffffff), arquero: u(0x2b2b2b, 0xf2c94c, 0x2b2b2b, 0x2b2b2b, 0xf2c94c),
    escudo: { forma: 'escudo', c1: 0xd8343b, c2: 0xffffff, figura: 'banda' }, plantel: plantel('condores', 811, 76), formacion: '4-4-2', nivel: 76, liga: 'andina',
  },
  {
    id: 'pumas', nombre: 'Pumas de Chancay', corto: 'PCH', ciudad: 'Chancay', estadio: 'Estadio del Puerto', apodo: 'los felinos',
    local: u(0xf2c94c, 0x111111, 0x111111, 0xf2c94c, 0x111111), arquero: u(0x7c4dff, 0xffffff, 0x7c4dff, 0x7c4dff, 0xffffff),
    escudo: { forma: 'circulo', c1: 0x111111, c2: 0xf2c94c, figura: 'franjas' }, plantel: plantel('pumas', 4321, 74), formacion: '4-4-2', nivel: 74, liga: 'pacifico',
  },
  {
    id: 'misti', nombre: 'Misti FC', corto: 'MFC', ciudad: 'Arequipa', estadio: 'Campo del Volcán', apodo: 'los volcánicos',
    local: u(0xffffff, 0xff6a3d, 0xff6a3d, 0xffffff, 0xff6a3d), arquero: u(0x3a6ea8, 0xffffff, 0x3a6ea8, 0x3a6ea8, 0xffffff),
    escudo: { forma: 'rombo', c1: 0xff6a3d, c2: 0xffffff, figura: 'estrella' }, plantel: plantel('misti', 1999, 77), formacion: '4-4-2', nivel: 77, liga: 'andina',
  },
  {
    id: 'amazonas', nombre: 'Real Amazonas', corto: 'RAM', ciudad: 'Iquitos', estadio: 'Arena de la Selva', apodo: 'los selváticos',
    local: u(0x1f8a4c, 0xffffff, 0xffffff, 0x1f8a4c, 0xffffff), arquero: u(0xff8a1f, 0x111111, 0x111111, 0xff8a1f, 0x111111),
    escudo: { forma: 'circulo', c1: 0x1f8a4c, c2: 0xffffff, figura: 'chevron' }, plantel: plantel('amazonas', 6060, 73), formacion: '4-4-2', nivel: 73, liga: 'amazonica',
  },
  {
    id: 'titicaca', nombre: 'Deportivo Titicaca', corto: 'DTT', ciudad: 'Puno', estadio: 'Estadio del Lago', apodo: 'los altiplánicos',
    local: u(0x1d3b8f, 0x7fd1ff, 0x1d3b8f, 0x7fd1ff, 0xffffff), arquero: u(0xe5484d, 0xffffff, 0xe5484d, 0xe5484d, 0xffffff),
    escudo: { forma: 'escudo', c1: 0x1d3b8f, c2: 0x7fd1ff, figura: 'franjas' }, plantel: plantel('titicaca', 3800, 75), formacion: '4-4-2', nivel: 75, liga: 'andina',
  },
  {
    id: 'paracas', nombre: 'Vientos de Paracas', corto: 'VPA', ciudad: 'Ica', estadio: 'Estadio de las Dunas', apodo: 'los del desierto',
    local: u(0x1fb5a8, 0xf1d9a7, 0xf1d9a7, 0x1fb5a8, 0x0d3b38), arquero: u(0x111111, 0x1fb5a8, 0x111111, 0x111111, 0x1fb5a8),
    escudo: { forma: 'rombo', c1: 0x1fb5a8, c2: 0xf1d9a7, figura: 'banda' }, plantel: plantel('paracas', 7777, 72), formacion: '4-4-2', nivel: 72, liga: 'pacifico',
  },
  {
    id: 'inca', nombre: 'Inca Stars', corto: 'INS', ciudad: 'Cusco', estadio: 'Coliseo del Sol', apodo: 'los imperiales',
    local: u(0x5b2a86, 0xf2c94c, 0x5b2a86, 0xf2c94c, 0xf2c94c), arquero: u(0xf2f2f2, 0x5b2a86, 0xf2f2f2, 0xf2f2f2, 0x5b2a86),
    escudo: { forma: 'escudo', c1: 0x5b2a86, c2: 0xf2c94c, figura: 'estrella' }, plantel: plantel('inca', 1438, 79), formacion: '4-4-2', nivel: 79, liga: 'andina',
  },
];

// Equipo nuevo en una línea: colores (camiseta, detalle, short), escudo y liga.
const contraste = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11 > 150 ? 0x14161a : 0xffffff);
const ARQUEROS = [0x3ccf6e, 0x7c4dff, 0x2b2b2b, 0xf2c94c, 0x3a6ea8, 0xe5484d];
const hashId = (t: string) => [...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7) % 100000;
function nuevo(id: string, nombre: string, corto: string, ciudad: string, estadio: string, apodo: string, c1: number, c2: number, cs: number,
  forma: Equipo['escudo']['forma'], figura: Equipo['escudo']['figura'], nivel: number, liga: string): Equipo {
  const sem = hashId(id);
  const arq = ARQUEROS.find((a) => Math.abs(a - c1) > 0x202020 && a !== c2) ?? 0x3ccf6e;
  return {
    id, nombre, corto, ciudad, estadio, apodo, liga, nivel, formacion: '4-4-2',
    local: u(c1, c2, cs, c1, contraste(c1)), arquero: u(arq, contraste(arq), arq, arq, contraste(arq)),
    escudo: { forma, c1, c2, figura }, plantel: plantel(id, sem, nivel),
  };
}

EQUIPOS.push(
  // Liga Andina Pro
  nuevo('halcones', 'Halcones de Jauja', 'HJA', 'Jauja', 'Estadio del Valle', 'los halcones', 0x8a2be2, 0xffffff, 0x14161a, 'escudo', 'chevron', 73, 'andina'),
  // Copa del Pacífico
  nuevo('delfines', 'Deportivo Máncora', 'DMA', 'Máncora', 'Estadio de la Ola', 'los del norte', 0x1f8bff, 0xffffff, 0x0d2a52, 'circulo', 'banda', 75, 'pacifico'),
  nuevo('anchoveteros', 'Atlético Chimbote', 'ACH', 'Chimbote', 'Puerto Grande', 'los porteños', 0x0d3b66, 0xf4d35e, 0x0d3b66, 'escudo', 'franjas', 72, 'pacifico'),
  nuevo('faro', 'Unión Mollendo', 'UMO', 'Mollendo', 'Estadio del Faro', 'los mollendinos', 0xe5484d, 0xffffff, 0xe5484d, 'rombo', 'estrella', 71, 'pacifico'),
  nuevo('brisa', 'Sport Huanchaco', 'SHU', 'Huanchaco', 'Arena del Caballito', 'los huanchaqueros', 0x7fd1ff, 0x0d3b66, 0xffffff, 'circulo', 'chevron', 74, 'pacifico'),
  // Torneo Altiplano
  nuevo('llamas', 'Deportivo Juliaca', 'DJU', 'Juliaca', 'Estadio de la Pampa', 'los juliaqueños', 0xf2f2f2, 0x8b4513, 0x8b4513, 'escudo', 'banda', 76, 'altiplano'),
  nuevo('vicunas', 'Atlético Ayaviri', 'AAY', 'Ayaviri', 'Coliseo Puna', 'los ayavireños', 0xd2a24c, 0x14161a, 0x14161a, 'circulo', 'estrella', 73, 'altiplano'),
  nuevo('cumbre', 'Cumbre FC', 'CUM', 'Cerro de Pasco', 'Estadio de la Mina', 'los mineros', 0x2b2b2b, 0xffd23f, 0x2b2b2b, 'rombo', 'franjas', 74, 'altiplano'),
  nuevo('nevado', 'Club Cordillera Blanca', 'CCB', 'Huaraz', 'Estadio del Glaciar', 'los de la cordillera', 0xffffff, 0x1d3b8f, 0x1d3b8f, 'escudo', 'chevron', 75, 'altiplano'),
  nuevo('escarcha', 'Real Ilave', 'RIL', 'Ilave', 'Campo del Viento', 'los ilaveños', 0x5bc0eb, 0xffffff, 0x14161a, 'circulo', 'banda', 70, 'altiplano'),
  nuevo('kantutas', 'Sporting Azángaro', 'SAZ', 'Azángaro', 'Estadio La Kantuta', 'los azangarinos', 0xd23c3c, 0xffd23f, 0x1fae5b, 'escudo', 'estrella', 72, 'altiplano'),
  // Superliga Amazónica
  nuevo('jaguares', 'Club Tarapoto', 'CTA', 'Tarapoto', 'Estadio de la Palmera', 'los tarapotinos', 0xf2c94c, 0x14161a, 0xf2c94c, 'escudo', 'franjas', 76, 'amazonica'),
  nuevo('rosado', 'Deportivo Pucallpa', 'DPU', 'Pucallpa', 'Arena del Ucayali', 'los ucayalinos', 0xff6fa8, 0x14161a, 0x14161a, 'circulo', 'banda', 72, 'amazonica'),
  nuevo('guacamayos', 'Unión Tingo María', 'UTM', 'Tingo María', 'Estadio Bella Durmiente', 'los tingaleses', 0x1fae5b, 0xe5484d, 0x1f8bff, 'rombo', 'chevron', 73, 'amazonica'),
  nuevo('anacondas', 'Atlético Madre de Dios', 'AMD', 'Puerto Maldonado', 'Estadio del Río', 'los del río', 0x2f5d3a, 0xf2c94c, 0x2f5d3a, 'escudo', 'banda', 74, 'amazonica'),
  nuevo('cascada', 'Sport Moyobamba', 'SMO', 'Moyobamba', 'Campo de las Orquídeas', 'los moyobambinos', 0x00a6a6, 0xffffff, 0x00a6a6, 'circulo', 'estrella', 71, 'amazonica'),
  // Liga de Barrio Deggy
  nuevo('tios', 'Sport Rímac', 'SRI', 'Lima', 'Estadio del Puente', 'los rimenses', 0x6d6875, 0xffd23f, 0x14161a, 'escudo', 'estrella', 70, 'barrio'),
  nuevo('cachimbo', 'Juventud Estudiantil', 'JES', 'Lima', 'Estadio del Campus', 'los estudiantes', 0x1f8bff, 0xffd23f, 0x1f8bff, 'circulo', 'chevron', 71, 'barrio'),
  nuevo('pichanguero', 'Real Callao', 'RCA', 'Callao', 'Estadio Municipal', 'los porteños', 0xffffff, 0xe5484d, 0xffffff, 'escudo', 'banda', 73, 'barrio'),
  nuevo('esquina', 'Deportivo Surco', 'DSU', 'Lima', 'Estadio del Parque', 'los surcanos', 0xff8a1f, 0x1f8bff, 0x1f8bff, 'rombo', 'franjas', 72, 'barrio'),
  nuevo('losa8', 'Atlético Villa', 'AVI', 'Villa El Salvador', 'Estadio de la Villa', 'los villeros', 0x14161a, 0x3ccf6e, 0x14161a, 'circulo', 'estrella', 74, 'barrio'),
  nuevo('mercado', 'Unión Central', 'UCE', 'Lima', 'Estadio Central', 'los centrales', 0x8b1e3f, 0xf4f4ee, 0x8b1e3f, 'escudo', 'chevron', 72, 'barrio'),
);

// Diseños de los uniformes (se pintan sobre la ropa de Ch38): la figura del escudo sugiere la camiseta
// y lo demás sale del nombre del equipo, así cada club tiene siempre el mismo.
const POR_FIGURA: Record<string, DisenoCamiseta[]> = {
  banda: ['banda'], franjas: ['rayas', 'aros', 'rayitas'], chevron: ['v', 'hombros'], estrella: ['liso', 'mangas', 'franja', 'mitades', 'cuadros'],
};
const FIJOS: Record<string, DisenoCamiseta> = { deggy: 'v', condores: 'banda', pumas: 'rayas', misti: 'franja', amazonas: 'mangas', titicaca: 'aros', paracas: 'hombros', inca: 'rayitas' };
const SHORTS: DisenoShort[] = ['liso', 'franja', 'borde', 'franja_borde'];
const MEDIAS: DisenoMedias[] = ['liso', 'aros', 'borde'];
for (const e of EQUIPOS) {
  const h = hashId(e.id + '|uniforme');
  const ops = POR_FIGURA[e.escudo.figura] ?? ['liso'];
  e.local.diseno ??= FIJOS[e.id] ?? ops[h % ops.length];
  e.local.disenoShort ??= SHORTS[(h >> 3) % SHORTS.length];
  e.local.disenoMedias ??= MEDIAS[(h >> 6) % MEDIAS.length];
  e.arquero.diseno ??= (['liso', 'hombros', 'mangas'] as const)[(h >> 9) % 3];
}

export const equiposDeLiga = (liga: string) => EQUIPOS.filter((e) => e.liga === liga);

export const equipoPorId = (id: string) => EQUIPOS.find((e) => e.id === id) ?? EQUIPOS[0];

// Formaciones: puesto de cada titular (x: -1 arco propio … 1 arco rival; z: -1 … 1 a lo ancho).
export interface Puesto { pos: Posicion; x: number; z: number; rol: string }
export const FORMACIONES: Record<string, Puesto[]> = {
  '4-4-2': [
    { pos: 'POR', x: -0.96, z: 0, rol: 'Arquero' },
    { pos: 'DEF', x: -0.66, z: -0.62, rol: 'Lateral izquierdo' },
    { pos: 'DEF', x: -0.72, z: -0.22, rol: 'Central' },
    { pos: 'DEF', x: -0.72, z: 0.22, rol: 'Central' },
    { pos: 'DEF', x: -0.66, z: 0.62, rol: 'Lateral derecho' },
    { pos: 'MED', x: -0.32, z: -0.6, rol: 'Volante izquierdo' },
    { pos: 'MED', x: -0.38, z: -0.18, rol: 'Volante de marca' },
    { pos: 'MED', x: -0.3, z: 0.18, rol: 'Volante creativo' },
    { pos: 'MED', x: -0.32, z: 0.6, rol: 'Volante derecho' },
    { pos: 'DEL', x: -0.06, z: -0.16, rol: 'Delantero' },
    { pos: 'DEL', x: -0.04, z: 0.16, rol: 'Centrodelantero' },
  ],
  '4-3-3': [
    { pos: 'POR', x: -0.96, z: 0, rol: 'Arquero' },
    { pos: 'DEF', x: -0.66, z: -0.62, rol: 'Lateral izquierdo' },
    { pos: 'DEF', x: -0.72, z: -0.22, rol: 'Central' },
    { pos: 'DEF', x: -0.72, z: 0.22, rol: 'Central' },
    { pos: 'DEF', x: -0.66, z: 0.62, rol: 'Lateral derecho' },
    { pos: 'MED', x: -0.38, z: 0, rol: 'Volante de marca' },
    { pos: 'MED', x: -0.3, z: -0.32, rol: 'Interior izquierdo' },
    { pos: 'MED', x: -0.3, z: 0.32, rol: 'Interior derecho' },
    { pos: 'DEL', x: -0.08, z: -0.58, rol: 'Extremo izquierdo' },
    { pos: 'DEL', x: -0.04, z: 0, rol: 'Centrodelantero' },
    { pos: 'DEL', x: -0.08, z: 0.58, rol: 'Extremo derecho' },
  ],
  '3-5-2': [
    { pos: 'POR', x: -0.96, z: 0, rol: 'Arquero' },
    { pos: 'DEF', x: -0.7, z: -0.38, rol: 'Central izquierdo' },
    { pos: 'DEF', x: -0.74, z: 0, rol: 'Líbero' },
    { pos: 'DEF', x: -0.7, z: 0.38, rol: 'Central derecho' },
    { pos: 'MED', x: -0.34, z: -0.7, rol: 'Carrilero izquierdo' },
    { pos: 'MED', x: -0.42, z: -0.18, rol: 'Volante de marca' },
    { pos: 'MED', x: -0.42, z: 0.18, rol: 'Volante mixto' },
    { pos: 'MED', x: -0.34, z: 0.7, rol: 'Carrilero derecho' },
    { pos: 'MED', x: -0.2, z: 0, rol: 'Enganche' },
    { pos: 'DEL', x: -0.04, z: -0.16, rol: 'Delantero' },
    { pos: 'DEL', x: -0.04, z: 0.16, rol: 'Centrodelantero' },
  ],
};
