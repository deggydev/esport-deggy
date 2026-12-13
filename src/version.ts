declare const __VERSION__: string;
declare const __COMMIT__: string;
declare const __FECHA__: string;

// Las pone vite.config.ts; si el servidor se abrió sin esa config, no rompen el juego.
const ver = typeof __VERSION__ !== 'undefined' ? __VERSION__ : 'dev';
const commit = typeof __COMMIT__ !== 'undefined' ? __COMMIT__ : 'local';
const fecha = typeof __FECHA__ !== 'undefined' ? __FECHA__ : '';

// "v0.5.0" corta para etiquetas; la larga trae el commit y la hora del build para saber qué está desplegado.
export const VERSION = `v${ver}`;
export const VERSION_LARGA = fecha ? `v${ver} · ${commit} · ${fecha} UTC` : `v${ver} · ${commit}`;
