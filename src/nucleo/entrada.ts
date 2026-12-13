// Teclado y mouse. "pulsada" = se presionó en este cuadro; "soltada" = se soltó en este cuadro.
const abajo = new Set<string>();
const pulsadas = new Set<string>();
const soltadas = new Set<string>();
const tInicio = new Map<string, number>();

const BLOQUEAR = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab']);

window.addEventListener('keydown', (e) => {
  const enCampo = (e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA';
  if (enCampo) return;
  if (BLOQUEAR.has(e.code)) e.preventDefault();
  if (!abajo.has(e.code)) {
    pulsadas.add(e.code);
    tInicio.set(e.code, performance.now());
  }
  abajo.add(e.code);
});
window.addEventListener('keyup', (e) => {
  abajo.delete(e.code);
  soltadas.add(e.code);
});
window.addEventListener('blur', () => abajo.clear());

export const raton = { x: 0.5, y: 0.5, clic: false, dentro: false };
window.addEventListener('mousemove', (e) => {
  const c = document.getElementById('lienzo3d')!.getBoundingClientRect();
  raton.x = (e.clientX - c.left) / c.width;
  raton.y = (e.clientY - c.top) / c.height;
  raton.dentro = true;
});
window.addEventListener('mousedown', (e) => {
  if ((e.target as HTMLElement)?.closest?.('button, input, select, label, .panel')) return;
  raton.clic = true;
});

export const tecla = {
  abajo: (c: string) => abajo.has(c),
  pulsada: (c: string) => pulsadas.has(c),
  soltada: (c: string) => soltadas.has(c),
  // segundos que lleva presionada
  duracion: (c: string) => (abajo.has(c) ? (performance.now() - (tInicio.get(c) ?? performance.now())) / 1000 : 0),
  alguna: (...cs: string[]) => cs.some((c) => pulsadas.has(c)),
};

// Se llama al final de cada cuadro.
export function limpiarEntrada() {
  pulsadas.clear();
  soltadas.clear();
  raton.clic = false;
}

// Dirección de las flechas en pantalla (x derecha, y arriba).
export function flechas(): { x: number; y: number } {
  let x = 0;
  let y = 0;
  if (abajo.has('ArrowRight')) x += 1;
  if (abajo.has('ArrowLeft')) x -= 1;
  if (abajo.has('ArrowUp')) y += 1;
  if (abajo.has('ArrowDown')) y -= 1;
  const l = Math.hypot(x, y);
  return l > 0 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
}
