import { semilla } from '../nucleo/util';
import type { Apariencia, EstiloCabello, Barba, Rostro, Cejas, Lentes, Accesorio, Adorno } from './tipos';

// tonos de piel algo menos saturados (se ven más naturales con la luz del estadio)
export const PIELES = [0xf0d4c2, 0xe2bb9f, 0xd2a483, 0xbd8c69, 0xa37352, 0x875b3e, 0x6b4630, 0x4f3423];
export const COLORES_CABELLO = [0x141210, 0x2b1d14, 0x4a2f1c, 0x7a4f2a, 0xb07a3c, 0xd9b26a, 0x9c9c9c, 0xe8e2d6, 0xa8322a, 0x2f5fd0];
export const COLORES_OJOS = [0x3b2414, 0x6b4423, 0x2f6b3a, 0x3a6ea8, 0x7a7a7a];
export const COLORES_ACCESORIO = [0xffffff, 0x111111, 0xe5484d, 0xff8a1f, 0x3ccf6e, 0x3a6ea8, 0xf2c94c];
export const COLORES_BOTINES = [0x111111, 0xffffff, 0xff8a1f, 0xe5484d, 0x3df2ff, 0xf2c94c, 0x7c4dff, 0x3ccf6e];
// colores propios del futbolista Ch38 (la muestra "original" de cada paleta)
export const CH38_PIEL = 0xb4937c;
export const CH38_OJOS = 0x4a3220;
export const CH38_CABELLO = 0x1c1713;

export const OP_CABELLO: { id: EstiloCabello; nombre: string }[] = [
  { id: 'original', nombre: 'Original' },
  { id: 'degradado', nombre: 'Degradado' },
  { id: 'rapado_lados', nombre: 'Rapado a los lados' },
  { id: 'copete', nombre: 'Copete' },
  { id: 'cresta', nombre: 'Cresta' },
  { id: 'volumen', nombre: 'Con volumen' },
  { id: 'melena', nombre: 'Melena' },
  { id: 'calvo', nombre: 'Calvo' },
  { id: 'rapado', nombre: 'Rapado' },
  { id: 'corto', nombre: 'Corto' },
  { id: 'peinado', nombre: 'Peinado al costado' },
  { id: 'flequillo', nombre: 'Con flequillo' },
  { id: 'rulos', nombre: 'Rulos' },
  { id: 'afro', nombre: 'Afro' },
  { id: 'largo', nombre: 'Largo suelto' },
  { id: 'cola', nombre: 'Amarrado (cola)' },
  { id: 'mono', nombre: 'Moño arriba' },
  { id: 'hippie', nombre: 'Hippie con vincha' },
  { id: 'mohicano', nombre: 'Mohicano' },
  { id: 'trenzas', nombre: 'Trenzas' },
  { id: 'cola_cerquillo', nombre: 'Cola con cerquillo' },
  { id: 'twists', nombre: 'Twists' },
  { id: 'rastas', nombre: 'Rastas largas' },
  { id: 'trenzas_pegadas', nombre: 'Trenzas pegadas' },
  { id: 'high_top', nombre: 'High top' },
  { id: 'crespo', nombre: 'Crespo' },
  { id: 'moñitos', nombre: 'Dos moñitos' },
  { id: 'moño_mechones', nombre: 'Moño con mechones' },
  { id: 'codino', nombre: 'Rulos con colita' },
];
export const OP_BOTIN: { id: number; nombre: string }[] = [
  { id: 0, nombre: 'Originales' },
  { id: 1, nombre: 'De un color' },
  { id: 2, nombre: 'Dos colores' },
  { id: 3, nombre: 'Negros con suela de color' },
  { id: 4, nombre: 'Punta de otro color' },
];
export const OP_ADORNO: { id: Adorno; nombre: string }[] = [
  { id: 'ninguno', nombre: 'Nada' },
  { id: 'aretes', nombre: 'Aretes en las dos orejas' },
  { id: 'arete', nombre: 'Un arete' },
  { id: 'piercing_ceja', nombre: 'Piercing en la ceja' },
  { id: 'piercing_nariz', nombre: 'Piercing en la nariz' },
  { id: 'tira_nasal', nombre: 'Tira nasal' },
  { id: 'curita', nombre: 'Curita en la mejilla' },
  { id: 'pintura', nombre: 'Pintura bajo los ojos' },
];
export const OP_BARBA: { id: Barba; nombre: string }[] = [
  { id: 'ninguna', nombre: 'Sin barba' },
  { id: 'tres_dias', nombre: 'De tres días' },
  { id: 'candado', nombre: 'Candado' },
  { id: 'chivo', nombre: 'Chivita' },
  { id: 'bigote', nombre: 'Bigote' },
  { id: 'completa', nombre: 'Completa' },
];
export const OP_ROSTRO: { id: Rostro; nombre: string }[] = [
  { id: 'ovalado', nombre: 'Ovalado' },
  { id: 'redondo', nombre: 'Redondo' },
  { id: 'cuadrado', nombre: 'Cuadrado' },
  { id: 'alargado', nombre: 'Alargado' },
];
export const OP_CEJAS: { id: Cejas; nombre: string }[] = [
  { id: 'normales', nombre: 'Normales' },
  { id: 'gruesas', nombre: 'Gruesas' },
  { id: 'finas', nombre: 'Finas' },
];
export const OP_LENTES: { id: Lentes; nombre: string }[] = [
  { id: 'ninguno', nombre: 'Sin lentes' },
  { id: 'redondos', nombre: 'Redondos' },
  { id: 'cuadrados', nombre: 'Cuadrados' },
  { id: 'deportivos', nombre: 'Deportivos' },
];
export const OP_ACCESORIO: { id: Accesorio; nombre: string }[] = [
  { id: 'ninguno', nombre: 'Nada' },
  { id: 'vincha', nombre: 'Vincha ancha' },
  { id: 'cintillo', nombre: 'Cintillo delgado' },
];

export function aparienciaBase(): Apariencia {
  return {
    piel: 3, rostro: 'ovalado', cabello: 'corto', colorCabello: 0, barba: 'ninguna', ojos: 0,
    cejas: 'normales', lentes: 'ninguno', accesorio: 'ninguno', colorAccesorio: 0, adorno: 'ninguno', altura: 1, contextura: 1, botines: 2,
  };
}

// Apariencia al azar para los jugadores de los equipos (con semilla para que no cambie).
export function aparienciaAzar(r0: () => number): Apariencia {
  const antes = aparienciaAntigua(r0);
  const r = semilla(Math.floor(antes.altura * 1e7) ^ (antes.botines * 7919));
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  // cortes hechos con el pelo de Ch38 (los más) y algunos peinados de pieza
  const cortes: EstiloCabello[] = [
    'original', 'original', 'original', 'degradado', 'degradado', 'degradado', 'rapado_lados', 'rapado_lados', 'copete', 'copete',
    'cresta', 'volumen', 'melena', 'rapado', 'rapado', 'calvo', 'afro', 'rulos', 'crespo', 'twists', 'rastas', 'trenzas_pegadas',
  ];
  const barbas: Barba[] = ['ninguna', 'ninguna', 'ninguna', 'ninguna', 'tres_dias', 'tres_dias', 'tres_dias', 'candado', 'candado', 'chivo', 'bigote', 'completa'];
  // tonos de piel: más trigueños y morenos, como en el Perú; a veces el de Ch38
  const pieles = [-1, -1, 0, 1, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6, 7];
  const tinte = r();
  return {
    personalizada: true,
    piel: pick(pieles),
    rostro: 'ovalado',
    cabello: pick(cortes),
    colorCabello: tinte < 0.72 ? -1 : tinte < 0.9 ? Math.floor(r() * 3) : 3 + Math.floor(r() * 6),
    barba: pick(barbas),
    ojos: r() < 0.8 ? -1 : Math.floor(r() * COLORES_OJOS.length),
    cejas: 'normales',
    lentes: 'ninguno',
    accesorio: 'ninguno',
    colorAccesorio: 0,
    altura: 0.94 + r() * 0.12,
    contextura: 1,
    botines: Math.floor(r() * COLORES_BOTINES.length),
    estiloBotin: Math.floor(r() * OP_BOTIN.length),
    adorno: r() < 0.12 ? pick(['aretes', 'arete', 'arete', 'piercing_ceja', 'tira_nasal', 'curita'] as const) : 'ninguno',
  };
}

// La de antes: se sigue llamando para gastar los mismos números del azar (nombres y fuerzas de los planteles no cambian).
function aparienciaAntigua(r: () => number): Apariencia {
  const pick = <T>(a: readonly T[]) => a[Math.floor(r() * a.length)];
  const pesoCabello: EstiloCabello[] = ['corto', 'corto', 'corto', 'rapado', 'rapado', 'peinado', 'flequillo', 'rulos', 'afro', 'largo', 'cola', 'mono', 'mohicano', 'calvo', 'trenzas', 'hippie', 'cola_cerquillo', 'twists', 'rastas', 'trenzas_pegadas', 'high_top', 'crespo', 'crespo', 'moñitos', 'moño_mechones'];
  const barbas: Barba[] = ['ninguna', 'ninguna', 'ninguna', 'tres_dias', 'tres_dias', 'candado', 'chivo', 'bigote', 'completa'];
  return {
    piel: 1 + Math.floor(r() * 6),
    rostro: pick(OP_ROSTRO).id,
    cabello: pick(pesoCabello),
    colorCabello: r() < 0.8 ? Math.floor(r() * 2) : Math.floor(r() * 6),
    barba: pick(barbas),
    ojos: r() < 0.85 ? Math.floor(r() * 2) : Math.floor(r() * 5),
    cejas: pick(OP_CEJAS).id,
    lentes: r() < 0.04 ? 'deportivos' : 'ninguno',
    accesorio: r() < 0.08 ? 'cintillo' : 'ninguno',
    colorAccesorio: Math.floor(r() * COLORES_ACCESORIO.length),
    altura: 0.94 + r() * 0.12,
    contextura: 0.92 + r() * 0.2,
    botines: Math.floor(r() * COLORES_BOTINES.length),
    adorno: r() < 0.12 ? (['aretes', 'arete', 'tira_nasal', 'curita', 'pintura', 'piercing_ceja'] as const)[Math.floor(r() * 6)] : 'ninguno',
  };
}
