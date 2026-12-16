export type Posicion = 'POR' | 'DEF' | 'MED' | 'DEL';

export type EstiloCabello =
  | 'original' | 'degradado' | 'rapado_lados' | 'cresta' | 'copete' | 'volumen' | 'melena' | 'calvo' | 'rapado' | 'corto' | 'peinado' | 'flequillo' | 'rulos' | 'afro'
  | 'largo' | 'cola' | 'mono' | 'hippie' | 'mohicano' | 'trenzas'
  | 'cola_cerquillo' | 'twists' | 'rastas' | 'trenzas_pegadas' | 'high_top' | 'crespo' | 'moñitos' | 'moño_mechones' | 'codino';
export type Barba = 'ninguna' | 'tres_dias' | 'candado' | 'chivo' | 'bigote' | 'completa';
export type Rostro = 'ovalado' | 'redondo' | 'cuadrado' | 'alargado';
export type Cejas = 'normales' | 'gruesas' | 'finas';
export type Lentes = 'ninguno' | 'redondos' | 'cuadrados' | 'deportivos';
export type Accesorio = 'ninguno' | 'vincha' | 'cintillo';
export type Adorno = 'ninguno' | 'aretes' | 'arete' | 'piercing_ceja' | 'piercing_nariz' | 'tira_nasal' | 'curita' | 'pintura';

export interface Apariencia {
  // Con el futbolista Ch38: true = creado en el creador (se le aplican piel, ojos, peinado y adornos).
  // piel, ojos y colorCabello en -1 = los de Ch38 tal cual.
  personalizada?: boolean;
  piel: number;
  rostro: Rostro;
  cabello: EstiloCabello;
  colorCabello: number;
  barba: Barba;
  ojos: number;
  cejas: Cejas;
  lentes: Lentes;
  accesorio: Accesorio;
  colorAccesorio: number;
  adorno?: Adorno; // cosas en la cara (aretes, piercing, curita...)
  altura: number; // 0.92 – 1.08
  contextura: number; // 0.9 – 1.15
  botines: number;
  estiloBotin?: number; // 0 original de Ch38, 1 de color, 2 dos colores, 3 suela de color, 4 punta de otro color
  foto?: string; // cara recortada (dataURL)
}

export interface DatosJugador {
  id: string;
  nombre: string;
  apellido: string;
  apodo: string; // cómo lo nombra el narrador
  numero: number;
  pos: Posicion;
  pie: 'der' | 'izq';
  vel: number;
  pase: number;
  tiro: number;
  defensa: number;
  regate: number;
  porteria: number;
  apariencia: Apariencia;
  creado?: boolean;
}

export type DisenoCamiseta = 'liso' | 'rayas' | 'aros' | 'mitades' | 'banda' | 'franja' | 'mangas' | 'cuadros' | 'v' | 'hombros' | 'rayitas';
export type DisenoShort = 'liso' | 'franja' | 'borde' | 'franja_borde';
export type DisenoMedias = 'liso' | 'aros' | 'borde';

export interface Uniforme {
  camiseta: number;
  detalle: number;
  short: number;
  medias: number;
  numero: number;
  // diseños pintados sobre la ropa de Ch38 (el color 2 es "detalle")
  diseno?: DisenoCamiseta;
  disenoShort?: DisenoShort;
  disenoMedias?: DisenoMedias;
}

export interface Equipo {
  id: string;
  nombre: string;
  corto: string;
  ciudad: string;
  estadio: string;
  apodo: string;
  local: Uniforme;
  arquero: Uniforme;
  escudo: { forma: 'escudo' | 'circulo' | 'rombo'; c1: number; c2: number; figura: 'estrella' | 'banda' | 'chevron' | 'franjas' };
  plantel: DatosJugador[];
  formacion: string;
  nivel: number;
  liga: string;
}

export type Clima = 'soleado' | 'nublado' | 'lluvia' | 'tormenta' | 'nieve' | 'aguanieve' | 'noche' | 'cambiante';
export type Dificultad = 'facil' | 'normal' | 'dificil';
