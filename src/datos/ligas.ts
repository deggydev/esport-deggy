// Ligas inventadas: nombre, colores y emblema para el logo (cortinilla, marcador, previa).
export type Emblema = 'montana' | 'ola' | 'sol' | 'estrella' | 'rayo';

export interface Liga {
  id: string;
  nombre: string;
  corto: string;
  color: number;
  color2: number;
  emblema: Emblema;
  lema: string;
}

export const LIGAS: Liga[] = [
  { id: 'andina', nombre: 'Liga Andina Pro', corto: 'LAP', color: 0xff8a1f, color2: 0x15171c, emblema: 'montana', lema: 'Fútbol de altura' },
  { id: 'pacifico', nombre: 'Copa del Pacífico', corto: 'CDP', color: 0x1f8bff, color2: 0xf4f4ee, emblema: 'ola', lema: 'La copa de la costa' },
  { id: 'altiplano', nombre: 'Torneo Altiplano', corto: 'TAL', color: 0xd23c3c, color2: 0xf4f4ee, emblema: 'sol', lema: 'Donde el sol juega' },
  { id: 'amazonica', nombre: 'Superliga Amazónica', corto: 'SLA', color: 0x1fae5b, color2: 0x15171c, emblema: 'estrella', lema: 'Pura selva' },
  { id: 'barrio', nombre: 'Liga de Barrio Deggy', corto: 'LBD', color: 0xffd23f, color2: 0x15171c, emblema: 'rayo', lema: 'La pichanga de siempre' },
];

export const ligaPorId = (id: string | undefined) => LIGAS.find((l) => l.id === id) ?? LIGAS[0];

const css = (n: number) => '#' + n.toString(16).padStart(6, '0');

const EMBLEMAS: Record<Emblema, string> = {
  montana: 'M18 62 L38 30 L48 44 L58 26 L82 62 Z',
  ola: 'M16 52 Q28 34 40 52 T64 52 T88 52 L88 62 L16 62 Z',
  sol: 'M50 28 A14 14 0 1 1 49.9 28 Z M50 16 L53 24 L47 24 Z M50 70 L47 62 L53 62 Z M22 46 L30 43 L30 49 Z M78 46 L70 49 L70 43 Z',
  estrella: 'M50 22 L57 40 L76 40 L61 51 L67 69 L50 58 L33 69 L39 51 L24 40 L43 40 Z',
  rayo: 'M56 18 L30 50 L46 50 L40 74 L70 40 L54 40 Z',
};

// Escudo hexagonal con el emblema y la sigla. Colores planos, sin degradados.
export function svgLiga(l: Liga, tam = 96): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${tam}" height="${tam * 1.15}" viewBox="0 0 100 115">
    <path d="M50 3 L95 27 L95 80 L50 112 L5 80 L5 27 Z" fill="${css(l.color2)}" stroke="${css(l.color)}" stroke-width="5"/>
    <path d="${EMBLEMAS[l.emblema]}" fill="${css(l.color)}"/>
    <text x="50" y="96" text-anchor="middle" font-family="Bungee, sans-serif" font-size="17" fill="${css(l.color)}">${l.corto}</text>
  </svg>`;
}
