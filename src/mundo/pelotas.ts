import * as THREE from 'three';
import { texturaCanvas } from '../nucleo/motor';

// Diseños propios de pelota. La textura es un mapa de 512×256 que envuelve la esfera (x = vuelta, y = de polo a polo).
type Dibujo = (c: CanvasRenderingContext2D) => void;
export interface DisenoPelota { id: string; nombre: string; dibujar: Dibujo }

const W = 512;
const H = 256;

// costuras finas que cruzan la pelota: le dan textura de paneles
function costuras(c: CanvasRenderingContext2D, color = '#00000022') {
  c.strokeStyle = color;
  c.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    c.beginPath();
    for (let x = 0; x <= W; x += 8) c.lineTo(x, H / 2 + Math.sin((x / W) * Math.PI * 4 + i) * 70 * ((i % 3) / 2 - 0.5));
    c.stroke();
  }
}

// figura repetida alrededor de la pelota (se dibuja también corrida un ancho para que cierre la costura)
function alrededor(c: CanvasRenderingContext2D, n: number, y: number, f: (x: number, i: number) => void) {
  for (let i = 0; i < n; i++) {
    const x = (i / n) * W;
    f(x, i);
    if (x < 60) f(x + W, i);
  }
  void y;
}

function poligono(c: CanvasRenderingContext2D, x: number, y: number, r: number, lados: number, giro = -Math.PI / 2, ry = r) {
  c.beginPath();
  for (let i = 0; i < lados; i++) {
    const a = giro + (i / lados) * Math.PI * 2;
    c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * ry);
  }
  c.closePath();
  c.fill();
}

export const PELOTAS: DisenoPelota[] = [
  {
    id: 'clasica', nombre: 'Clásica',
    dibujar: (c) => {
      c.fillStyle = '#f7f7f2';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#16181d';
      alrededor(c, 5, 0, (x) => poligono(c, x + 51, 70, 26, 5, -Math.PI / 2, 22));
      alrededor(c, 5, 0, (x) => poligono(c, x, 186, 26, 5, Math.PI / 2, 22));
      poligono(c, W / 2, 6, W, 4, 0, 14);
      costuras(c);
    },
  },
  {
    id: 'deggy', nombre: 'Deggy Naranja',
    dibujar: (c) => {
      c.fillStyle = '#f7f7f2';
      c.fillRect(0, 0, W, H);
      // tres franjas curvas naranja con filo celeste
      for (let k = 0; k < 3; k++) {
        const x0 = (k / 3) * W;
        for (const [col, w] of [['#1ee3ff', 30], ['#ff8a1f', 22]] as const) {
          c.strokeStyle = col;
          c.lineWidth = w;
          c.beginPath();
          c.moveTo(x0, 20);
          c.bezierCurveTo(x0 + 120, 60, x0 + 20, 190, x0 + 150, 240);
          c.stroke();
        }
      }
      c.fillStyle = '#14161a';
      c.fillRect(0, H / 2 - 3, W, 6);
      costuras(c);
    },
  },
  {
    id: 'relampago', nombre: 'Relámpago',
    dibujar: (c) => {
      c.fillStyle = '#ffd23f';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#14161a';
      alrededor(c, 4, 0, (x) => {
        c.beginPath();
        c.moveTo(x + 40, 30);
        c.lineTo(x + 80, 30);
        c.lineTo(x + 62, 110);
        c.lineTo(x + 92, 110);
        c.lineTo(x + 38, 226);
        c.lineTo(x + 52, 136);
        c.lineTo(x + 24, 136);
        c.closePath();
        c.fill();
      });
      costuras(c);
    },
  },
  {
    id: 'neon', nombre: 'Neón Nocturna',
    dibujar: (c) => {
      c.fillStyle = '#1a1d23';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#3cff8f';
      alrededor(c, 8, 0, (x, i) => poligono(c, x + 32, i % 2 ? 80 : 176, 24, 3, i % 2 ? -Math.PI / 2 : Math.PI / 2));
      c.fillStyle = '#f2f2f2';
      c.fillRect(0, H / 2 - 4, W, 8);
      costuras(c, '#ffffff22');
    },
  },
  {
    id: 'andina', nombre: 'Andina',
    dibujar: (c) => {
      c.fillStyle = '#f7f7f2';
      c.fillRect(0, 0, W, H);
      // escalones andinos alrededor del ecuador
      const paso = 16;
      for (const [col, y0] of [['#c8202f', 96], ['#1b8a3a', 132]] as const) {
        c.fillStyle = col;
        for (let x = 0; x < W; x += paso * 6) {
          for (let s = 0; s < 3; s++) {
            c.fillRect(x + s * paso, y0 - s * paso * 0.6, paso, paso * 0.6 * (s + 1) + 12);
            c.fillRect(x + (5 - s) * paso, y0 - s * paso * 0.6, paso, paso * 0.6 * (s + 1) + 12);
          }
          c.fillRect(x + 3 * paso, y0 - paso * 1.8, paso * 2, paso * 1.8 + 12);
        }
      }
      c.fillStyle = '#14161a';
      c.fillRect(0, 30, W, 6);
      c.fillRect(0, H - 36, W, 6);
      costuras(c);
    },
  },
  {
    id: 'ola', nombre: 'Ola del Pacífico',
    dibujar: (c) => {
      c.fillStyle = '#f7f7f2';
      c.fillRect(0, 0, W, H);
      for (const [col, y, a] of [['#1f47c8', 90, 22], ['#1ee3ff', 128, 18], ['#1f47c8', 166, 22]] as const) {
        c.strokeStyle = col;
        c.lineWidth = 16;
        c.beginPath();
        for (let x = 0; x <= W; x += 4) c.lineTo(x, y + Math.sin((x / W) * Math.PI * 8) * a);
        c.stroke();
      }
      costuras(c);
    },
  },
  {
    id: 'fuego', nombre: 'Fuego',
    dibujar: (c) => {
      c.fillStyle = '#f7f7f2';
      c.fillRect(0, 0, W, H);
      alrededor(c, 6, 0, (x) => {
        for (const [col, k] of [['#e5484d', 1], ['#ff8a1f', 0.7], ['#ffd23f', 0.4]] as const) {
          c.fillStyle = col;
          c.beginPath();
          c.moveTo(x, 200);
          c.quadraticCurveTo(x + 10, 200 - 120 * k, x + 40, 200 - 150 * k);
          c.quadraticCurveTo(x + 50, 200 - 80 * k, x + 80, 200);
          c.closePath();
          c.fill();
        }
      });
      costuras(c);
    },
  },
  {
    id: 'invierno', nombre: 'Invierno naranja',
    dibujar: (c) => {
      c.fillStyle = '#ff7a12';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#14161a';
      alrededor(c, 6, 0, (x, i) => poligono(c, x + 40, i % 2 ? 72 : 184, 20, 6));
      c.fillStyle = '#f7f7f2';
      c.fillRect(0, H / 2 - 5, W, 10);
      costuras(c);
    },
  },
];

const cache = new Map<string, THREE.Texture>();
export function texturaDe(id: string): THREE.Texture {
  let t = cache.get(id);
  if (!t) {
    const d = PELOTAS.find((p) => p.id === id) ?? PELOTAS[0];
    t = texturaCanvas(W, H, d.dibujar);
    cache.set(id, t);
  }
  return t;
}

// Una pelota distinta en cada partido; con nieve, la naranja (como en la vida real, para verla).
let ultima = '';
export function elegirPelota(nieve: boolean): DisenoPelota {
  if (nieve) return PELOTAS.find((p) => p.id === 'invierno')!;
  const ops = PELOTAS.filter((p) => p.id !== 'invierno' && p.id !== ultima);
  const d = ops[Math.floor(Math.random() * ops.length)];
  ultima = d.id;
  return d;
}
