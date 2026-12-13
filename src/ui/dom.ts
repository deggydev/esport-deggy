import {
  createElement, ArrowLeft, Camera, Check, ChevronLeft, ChevronRight, CirclePlay, Cloud, CloudLightning, CloudRain, Dices,
  Film, Gauge, House, Keyboard, LogOut, Mic, Moon, Pause, Pencil, Play, Plus, Repeat, RotateCcw, Save, Settings, Shirt,
  Shuffle, Snowflake, Sparkles, Sun, Swords, Timer, Trophy, Upload, UserPlus, UserRound, Users, Volume2, X, Zap, Newspaper, Info, BookOpen, LayoutGrid, Plane, ListOrdered, Code, Gamepad2, Flame, Lock, Target, Star, Share2, type IconNode,
} from 'lucide';
import { audio } from '../nucleo/audio';

const ICONOS: Record<string, IconNode> = {
  pelota: Target,
  estrella: Star,
  compartir: Share2,
  atras: ArrowLeft, camara: Camera, ok: Check, izq: ChevronLeft, der: ChevronRight, jugar: CirclePlay, nublado: Cloud,
  tormenta: CloudLightning, lluvia: CloudRain, azar: Dices, repeticion: Film, dificultad: Gauge, inicio: House, teclado: Keyboard,
  salir: LogOut, voz: Mic, noche: Moon, pausa: Pause, editar: Pencil, play: Play, mas: Plus, revancha: Repeat, reiniciar: RotateCcw,
  guardar: Save, ajustes: Settings, camiseta: Shirt, cambiante: Shuffle, nieve: Snowflake, magia: Sparkles, soleado: Sun, vs: Swords, tiempo: Timer,
  copa: Trophy, rapido: Zap, novedades: Newspaper, info: Info, libro: BookOpen, modos: LayoutGrid, avion: Plane, tabla: ListOrdered, codigo: Code, mando: Gamepad2, fuego: Flame, candado: Lock, subir: Upload, crear: UserPlus, jugador: UserRound, equipo: Users, volumen: Volume2, cerrar: X,
};

export function icono(nombre: string, tam = 18): SVGElement {
  const n = ICONOS[nombre] ?? Check;
  return createElement(n, { width: tam, height: tam, 'stroke-width': 2 });
}

type Hijo = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, unknown> = {}, ...hijos: Hijo[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
    else el.setAttribute(k, String(v));
  }
  for (const c of hijos) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function boton(texto: string, alClic: () => void, op: { icono?: string; clase?: string; titulo?: string } = {}) {
  return h('button', {
    class: 'btn ' + (op.clase ?? ''), title: op.titulo,
    onclick: (e: Event) => {
      e.stopPropagation();
      audio.iniciar();
      audio.clic();
      alClic();
    },
  }, op.icono ? icono(op.icono) : null, texto ? h('span', {}, texto) : null);
}

export const capa = () => document.getElementById('capa')!;

export function limpiarCapa() {
  capa().innerHTML = '';
}

export const hexCss = (n: number) => '#' + n.toString(16).padStart(6, '0');

// Escudo plano dibujado en SVG (sin degradados).
export function escudo(e: { forma: string; c1: number; c2: number; figura: string }, corto: string, tam = 64): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 64 64');
  svg.setAttribute('width', String(tam));
  svg.setAttribute('height', String(tam));
  const forma = e.forma === 'circulo' ? `<circle cx="32" cy="32" r="28"/>` : e.forma === 'rombo' ? `<path d="M32 3 L61 32 L32 61 L3 32 Z"/>` : `<path d="M8 6 H56 V30 C56 46 44 56 32 61 C20 56 8 46 8 30 Z"/>`;
  const fig = e.figura === 'banda' ? `<path d="M8 40 L56 16 V26 L8 50 Z"/>` : e.figura === 'chevron' ? `<path d="M10 22 L32 38 L54 22 V32 L32 48 L10 32 Z"/>` : e.figura === 'franjas' ? `<rect x="18" y="4" width="8" height="58"/><rect x="38" y="4" width="8" height="58"/>` : `<path d="M32 12 L37 26 L52 26 L40 35 L44 50 L32 41 L20 50 L24 35 L12 26 L27 26 Z"/>`;
  svg.innerHTML = `<defs><clipPath id="c${corto}">${forma}</clipPath></defs>
    <g fill="${hexCss(e.c1)}">${forma}</g>
    <g fill="${hexCss(e.c2)}" clip-path="url(#c${corto})">${fig}</g>
    <g fill="none" stroke="#0b0c0f" stroke-width="2.5">${forma}</g>`;
  return svg;
}
