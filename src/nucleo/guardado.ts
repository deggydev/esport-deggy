import type { Torneo } from '../datos/torneo';
import type { Clima, DatosJugador, Dificultad } from '../datos/tipos';

const CLAVE = 'pichangaPro.v1';

export interface Ajustes {
  volumen: number; // 0–1
  tribuna: number;
  musica: number;
  voz: 'clonada' | 'sistema' | 'apagado';
  subtitulos: boolean;
  calidad: 'alta' | 'media' | 'baja';
  cinematicas: boolean;
}

export interface Config {
  local: string;
  rival: string;
  formacion: string;
  clima: Clima;
  duracion: number; // minutos reales por tiempo
  dificultad: Dificultad;
  liga: string;
  // orden del plantel por equipo (ids): los 11 primeros son titulares
  orden: Record<string, string[]>;
  visitante: boolean; // en partido rápido: true = juegas en la cancha del rival
  modo: 'rapido' | 'torneo' | 'penales' | 'libres' | 'estelar';
}

export interface Guardado {
  ajustes: Ajustes;
  config: Config;
  creados: DatosJugador[];
  creadoActivo: string | null; // id del jugador creado que entra en mi equipo
  torneo: Torneo | null; // Mi Pichanga 2026 en curso
}

function base(): Guardado {
  return {
    ajustes: { volumen: 0.8, tribuna: 0.7, musica: 0.6, voz: 'clonada', subtitulos: true, calidad: 'alta', cinematicas: true },
    config: { local: 'deggy', rival: 'condores', formacion: '4-4-2', clima: 'soleado', duracion: 3, dificultad: 'normal', liga: 'andina', orden: {}, visitante: false, modo: 'rapido' },
    torneo: null,
    creados: [],
    creadoActivo: null,
  };
}

function cargar(): Guardado {
  try {
    const t = localStorage.getItem(CLAVE);
    if (!t) return base();
    const g = JSON.parse(t) as Partial<Guardado>;
    const b = base();
    return {
      ajustes: { ...b.ajustes, ...(g.ajustes ?? {}) },
      config: { ...b.config, ...(g.config ?? {}) },
      creados: g.creados ?? [],
      creadoActivo: g.creadoActivo ?? null,
      torneo: g.torneo ?? null,
    };
  } catch {
    return base();
  }
}

export const datos: Guardado = cargar();

export function guardar() {
  try {
    localStorage.setItem(CLAVE, JSON.stringify(datos));
  } catch {
    // si la foto no entra en el almacenamiento, al menos no se cae el juego
  }
}
