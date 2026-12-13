import { capa } from './dom';
import { tecla } from '../nucleo/entrada';
import { audio } from '../nucleo/audio';

// Navegación de menús igual en todas las pantallas: flechas mueven el foco (por posición en pantalla),
// ENTER acepta, el mouse también mueve el foco. ESC lo maneja cada pantalla (volver).
const SELECTOR = '.btn, .navegable, .paleta button, input[type=range], input[type=text], input[type=number], select';
let foco: HTMLElement | null = null;
let raizAnterior: HTMLElement | null = null;

const esTexto = (e: Element | null) => !!e && (e.tagName === 'INPUT' && (e as HTMLInputElement).type !== 'range' || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT');

function raizActiva(): HTMLElement {
  const c = capa();
  const modales = c.querySelectorAll<HTMLElement>('.capa-oscura, .recorte');
  return modales.length ? modales[modales.length - 1] : c;
}

function navegables(raiz: HTMLElement): HTMLElement[] {
  return [...raiz.querySelectorAll<HTMLElement>(SELECTOR)].filter((e) => {
    if (e.closest('[data-sin-nav]') || (e as HTMLButtonElement).disabled) return false;
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });
}

export function enfocar(e: HTMLElement | null, sonar = false) {
  if (foco === e) return;
  // también limpia marcas viejas (de un panel que se reemplazó), para que nunca haya dos resaltados
  document.querySelectorAll('.foco').forEach((x) => x !== e && x.classList.remove('foco'));
  if (foco && esTexto(foco) && document.activeElement === foco) foco.blur();
  foco = e;
  if (!e) return;
  e.classList.add('foco');
  e.dispatchEvent(new Event('enfocado'));
  e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  if (esTexto(e)) e.focus();
  if (sonar) audio.tic();
}

// Pone el foco en el elemento marcado como inicial, o en el primario, o en el primero.
export function focoInicial() {
  const lista = navegables(raizActiva());
  enfocar(lista.find((e) => e.dataset.inicial !== undefined) ?? lista.find((e) => e.classList.contains('primario')) ?? lista[0] ?? null);
}

function mover(dx: number, dy: number) {
  const lista = navegables(raizActiva());
  if (!lista.length) return;
  if (!foco || !lista.includes(foco)) {
    focoInicial();
    return;
  }
  const a = foco.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let mejor: HTMLElement | null = null;
  let mejorP = Infinity;
  for (const e of lista) {
    if (e === foco) continue;
    const r = e.getBoundingClientRect();
    // avance medido desde el borde, para que filas y columnas se recorran en orden
    const avance = dx > 0 ? r.left - a.right : dx < 0 ? a.left - r.right : dy > 0 ? r.top - a.bottom : a.top - r.bottom;
    const centro = dx ? r.top + r.height / 2 - ay : r.left + r.width / 2 - ax;
    // si las cajas se montan (cartas inclinadas), vale que el centro esté más allá
    const avanceCentro = dx > 0 ? r.left + r.width / 2 - ax : dx < 0 ? ax - (r.left + r.width / 2) : dy > 0 ? r.top + r.height / 2 - ay : ay - (r.top + r.height / 2);
    if (avance < -6 && avanceCentro < 40) continue;
    const solapa = dx ? r.bottom > a.top && r.top < a.bottom : r.right > a.left && r.left < a.right;
    let p = Math.max(0, avance) + Math.abs(centro) * (solapa ? 0.3 : 2.5);
    if (e.parentElement === foco.parentElement) p *= 0.4; // en una lista con scroll se sigue dentro de la lista
    if (p < mejorP) {
      mejorP = p;
      mejor = e;
    }
  }
  if (mejor) enfocar(mejor, true);
}

// Las flechas salen también de un campo de texto (arriba/abajo/ENTER), sin que el texto las coma.
window.addEventListener('keydown', (e) => {
  if (!esTexto(e.target as Element) || !foco || e.target !== foco) return;
  const k = e.code;
  if (k === 'ArrowUp' || k === 'ArrowDown' || k === 'Enter' || k === 'NumpadEnter' || k === 'Escape') {
    e.preventDefault();
    (e.target as HTMLElement).blur();
    if (k === 'ArrowUp') mover(0, -1);
    else if (k !== 'Escape') mover(0, 1);
  }
});

// El mouse también mueve el foco (así teclado y mouse nunca muestran dos selecciones).
window.addEventListener('mouseover', (e) => {
  const t = (e.target as HTMLElement)?.closest?.(SELECTOR) as HTMLElement | null;
  if (t && raizActiva().contains(t) && !t.closest('[data-sin-nav]')) enfocar(t);
});

// Se llama una vez por cuadro mientras hay un menú. Devuelve true si la tecla ya se usó.
export function actualizarNavegacion(): boolean {
  const raiz = raizActiva();
  if (raiz !== raizAnterior || (foco && foco.isConnected && !raiz.contains(foco))) {
    raizAnterior = raiz;
    foco = null;
    focoInicial();
  }
  // si la pantalla se redibujó, el foco vuelve al elemento equivalente (mismo texto)
  if (foco && !foco.isConnected) {
    const txt = foco.textContent;
    const cls = foco.className.replace(/\b(foco|activo|sel|elegido)\b/g, '').trim();
    foco = null;
    const igual = navegables(raiz).find((e) => e.textContent === txt && e.className.replace(/\b(foco|activo|sel|elegido)\b/g, '').trim() === cls);
    if (igual) enfocar(igual);
    else focoInicial();
  }
  if (!foco) focoInicial(); // pantalla nueva sin foco todavía
  const izq = tecla.pulsada('ArrowLeft');
  const der = tecla.pulsada('ArrowRight');
  // deslizadores y selectores cambian su valor con izquierda/derecha
  if ((izq || der) && foco instanceof HTMLInputElement && foco.type === 'range') {
    const paso = Number(foco.step) || 5;
    foco.value = String(Number(foco.value) + (der ? paso : -paso));
    foco.dispatchEvent(new Event('input'));
    audio.tic();
    return true;
  }
  if ((izq || der) && foco?.classList.contains('selector')) {
    const bs = foco.querySelectorAll<HTMLElement>('.btn');
    (der ? bs[bs.length - 1] : bs[0])?.click();
    return true;
  }
  if (izq) return mover(-1, 0), true;
  if (der) return mover(1, 0), true;
  if (tecla.pulsada('ArrowUp')) return mover(0, -1), true;
  if (tecla.pulsada('ArrowDown')) return mover(0, 1), true;
  if (tecla.pulsada('Enter') || tecla.pulsada('NumpadEnter') || tecla.pulsada('Space')) {
    if (!foco) focoInicial();
    if (foco && !esTexto(foco)) {
      foco.click();
      return true;
    }
  }
  return false;
}
