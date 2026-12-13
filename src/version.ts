declare const __VERSION__: string;
declare const __COMMIT__: string;
declare const __FECHA__: string;

// "v0.5.0" corta para etiquetas; la larga trae el commit y la hora del build para saber qué está desplegado.
export const VERSION = `v${__VERSION__}`;
export const VERSION_LARGA = `v${__VERSION__} · ${__COMMIT__} · ${__FECHA__} UTC`;
