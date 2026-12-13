// Auspiciadores del juego: nombre, logo (de assets/patrocinadores) y qué momento del partido presenta cada uno.
const LOGOS = import.meta.glob('../../assets/patrocinadores/*.{png,jpg,jpeg,webp,svg}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const logo = (archivo: string): string | null =>
  Object.entries(LOGOS).find(([ruta]) => ruta.split('/').pop()!.replace(/\.\w+$/, '') === archivo)?.[1] ?? null;

export interface Marca {
  id: string;
  nombre: string;
  logo: string | null; // sin logo se dibuja el nombre
}

export const MARCAS = {
  pragmatic: { id: 'pragmatic', nombre: 'Pragmatic', logo: logo('pragmatic') },
  holistec: { id: 'holistec', nombre: 'Holistec', logo: logo('holistec') },
  pjg: { id: 'pjg', nombre: 'PJG System', logo: logo('pjg-system') },
  gperu: { id: 'gperu', nombre: 'GPerú', logo: logo('gperu') },
  imports: { id: 'imports', nombre: 'Imports King', logo: logo('imports-king') },
  benchips: { id: 'benchips', nombre: 'Benchips', logo: logo('benchips') },
} satisfies Record<string, Marca>;

export type IdMarca = keyof typeof MARCAS;
export type EventoAuspicio = 'gol' | 'corner' | 'libre' | 'penal' | 'falta' | 'tarjeta' | 'arco' | 'lateral' | 'saque' | 'entretiempo';

// Cada parada del partido tiene su auspiciador, como en la tele.
export const AUSPICIO: Record<EventoAuspicio, { marcas: IdMarca[]; titulo: string; frases: string[] }> = {
  gol: { marcas: ['pjg'], titulo: 'MARCADOR', frases: ['El marcador del gol, presentado por PJG System.', 'Así va el marcador, con PJG System.'] },
  corner: { marcas: ['pjg'], titulo: 'SAQUE DE ESQUINA', frases: ['Saque de esquina PJG System.', 'Tiro de esquina, presentado por PJG System.'] },
  libre: { marcas: ['pragmatic'], titulo: 'TIRO LIBRE', frases: ['Tiro libre Pragmatic.', 'Tiro libre, presentado por Pragmatic.'] },
  penal: { marcas: ['pragmatic', 'holistec'], titulo: 'PENAL', frases: ['Este penal es presentado por Pragmatic y Holistec.'] },
  falta: { marcas: ['imports'], titulo: 'FALTA', frases: ['La falta, presentada por Imports King.', 'Falta Imports King.'] },
  tarjeta: { marcas: ['gperu'], titulo: 'TARJETA', frases: ['Tarjeta, presentada por GPerú.'] },
  arco: { marcas: ['holistec'], titulo: 'SAQUE DE ARCO', frases: ['Saque de arco Holistec.', 'Saque de arco, presentado por Holistec.'] },
  lateral: { marcas: ['gperu'], titulo: 'SAQUE DE BANDA', frases: ['Saque de banda GPerú.'] },
  saque: { marcas: ['benchips'], titulo: 'SAQUE DEL MEDIO', frases: ['Mueven del medio, con Benchips.'] },
  entretiempo: { marcas: ['benchips'], titulo: 'ESTADÍSTICAS', frases: ['Las estadísticas del primer tiempo, presentadas por Benchips.'] },
};

// Logo en HTML: la imagen si hay archivo; si no, el nombre en letras.
export function logoHtml(m: Marca, alto = 34): string {
  if (m.logo) return `<img class="logo-marca" src="${m.logo}" alt="${m.nombre}" style="height:${alto}px">`;
  return `<span class="logo-marca texto" style="font-size:${Math.round(alto * 0.62)}px">${m.nombre.toUpperCase()}</span>`;
}
