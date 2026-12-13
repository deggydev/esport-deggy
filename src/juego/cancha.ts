// Medidas reales de la cancha (metros). x a lo largo, z a lo ancho, y hacia arriba.
export const LARGO = 105;
export const ANCHO = 68;
export const HL = LARGO / 2;
export const HW = ANCHO / 2;
export const ARCO_MEDIO = 7.32 / 2;
export const ARCO_ALTO = 2.44;
export const ARCO_FONDO = 2.0;
export const PALO_R = 0.06;
export const AREA_FONDO = 16.5;
export const AREA_MEDIO = 40.32 / 2;
export const AREA_CHICA_FONDO = 5.5;
export const AREA_CHICA_MEDIO = 18.32 / 2;
export const PUNTO_PENAL = 11;
export const CIRCULO = 9.15;
export const RADIO_PELOTA = 0.11;

// Equipo 0 ataca hacia +x, equipo 1 hacia -x.
export const direccion = (equipo: number) => (equipo === 0 ? 1 : -1);
export const arcoRivalX = (equipo: number) => HL * direccion(equipo);
export const arcoPropioX = (equipo: number) => -HL * direccion(equipo);

export function enArea(x: number, z: number, arcoX: number): boolean {
  return Math.abs(z) < AREA_MEDIO && Math.abs(x - arcoX) < AREA_FONDO && Math.sign(x) === Math.sign(arcoX);
}
