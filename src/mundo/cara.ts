import * as THREE from 'three';
import type { Apariencia } from '../datos/tipos';
import { PIELES, COLORES_CABELLO, COLORES_OJOS } from '../datos/apariencia';
import { hex, aclarar } from '../nucleo/util';

// Textura de la cabeza (esfera): la cara queda centrada en u = 0.25 (mirando a +z).
// Se dibuja en coordenadas 256x128 (x = 64 centro de la cara; y = 0 coronilla) sobre un lienzo al doble de resolución.
const fotos = new Map<string, HTMLImageElement>();

export function cargarFoto(url: string): Promise<HTMLImageElement> {
  if (fotos.has(url)) return Promise.resolve(fotos.get(url)!);
  return new Promise((ok, mal) => {
    const img = new Image();
    img.onload = () => {
      fotos.set(url, img);
      ok(img);
    };
    img.onerror = mal;
    img.src = url;
  });
}

export function texturaCara(a: Apariencia, tex?: THREE.CanvasTexture): THREE.CanvasTexture {
  const cv = (tex?.image as HTMLCanvasElement) ?? document.createElement('canvas');
  cv.width = 512;
  cv.height = 256;
  const c = cv.getContext('2d')!;
  c.setTransform(2, 0, 0, 2, 0, 0);
  pintarCara(c, a);
  const t = tex ?? new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  if (a.foto) {
    const img = fotos.get(a.foto);
    if (img) {
      pintarFoto(c, img, a);
      t.needsUpdate = true;
    } else {
      cargarFoto(a.foto).then((im) => {
        pintarFoto(c, im, a);
        t.needsUpdate = true;
      }).catch(() => {});
    }
  }
  return t;
}

function pintarCara(c: CanvasRenderingContext2D, a: Apariencia) {
  const piel = PIELES[a.piel] ?? PIELES[3];
  const pelo = hex(COLORES_CABELLO[a.colorCabello] ?? 0x141210);
  c.fillStyle = hex(piel);
  c.fillRect(0, 0, 256, 128);
  // nuca y coronilla del color del cabello (si tiene cabello)
  if (a.cabello !== 'calvo') {
    c.fillStyle = pelo;
    const rapado = a.cabello === 'rapado';
    c.globalAlpha = rapado ? 0.55 : 1;
    c.fillRect(0, 0, 256, rapado ? 34 : 30);
    c.fillRect(128, 0, 128, rapado ? 62 : 74); // parte de atrás
    c.globalAlpha = 1;
  }
  const cx = 64;
  const oscuro = (k: number) => hex(aclarar(piel, k));
  // orejas (a los costados, u = 0 y u = 0.5)
  c.fillStyle = oscuro(-18);
  c.fillRect(0, 54, 6, 16);
  c.fillRect(122, 54, 12, 16);
  c.fillRect(250, 54, 6, 16);
  // cejas: más gruesas adentro, con arco
  c.fillStyle = pelo;
  const g = a.cejas === 'gruesas' ? 1.5 : a.cejas === 'finas' ? 0.6 : 1;
  for (const s of [-1, 1]) {
    c.beginPath();
    c.moveTo(cx + s * 4.5, 51 - 0.4 * g);
    c.quadraticCurveTo(cx + s * 10, 47.4 - 1.6 * g, cx + s * 17.5, 49.6);
    c.quadraticCurveTo(cx + s * 10, 48.6, cx + s * 4.5, 51 + 1.6 * g);
    c.closePath();
    c.fill();
  }
  // ojos almendrados: sombra del párpado, blanco, iris, pupila, brillo y línea de pestañas
  const ojo = hex(COLORES_OJOS[a.ojos] ?? 0x3b2414);
  for (const s of [-1, 1]) {
    const ex = cx + s * 11;
    const ey = 56.5;
    const almendra = () => {
      c.beginPath();
      c.moveTo(ex - s * 5.4, ey + 0.2);
      c.quadraticCurveTo(ex, ey - 3.6, ex + s * 5.2, ey - 0.4);
      c.quadraticCurveTo(ex, ey + 2.6, ex - s * 5.4, ey + 0.2);
      c.closePath();
    };
    c.fillStyle = oscuro(-20);
    c.beginPath();
    c.ellipse(ex, ey - 1.8, 6.4, 2.8, 0, 0, Math.PI * 2);
    c.fill();
    c.save();
    almendra();
    c.fillStyle = '#f1ede4';
    c.fill();
    c.clip();
    c.fillStyle = ojo;
    c.beginPath();
    c.arc(ex - s * 0.3, ey - 0.4, 2.3, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#0b0b0b';
    c.beginPath();
    c.arc(ex - s * 0.3, ey - 0.4, 1.05, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(ex - s * 0.3 + 0.8, ey - 1.2, 0.45, 0, Math.PI * 2);
    c.fill();
    c.restore();
    c.strokeStyle = oscuro(-75);
    c.lineWidth = 0.9;
    c.beginPath();
    c.moveTo(ex - s * 5.6, ey + 0.3);
    c.quadraticCurveTo(ex, ey - 3.8, ex + s * 5.4, ey - 0.5);
    c.stroke();
  }
  // nariz: costado en sombra y fosas
  c.globalAlpha = 0.18;
  c.fillStyle = oscuro(-40);
  c.fillRect(cx - 4, 58, 1.4, 9);
  c.globalAlpha = 0.75;
  c.fillStyle = oscuro(-50);
  for (const s of [-1, 1]) {
    c.beginPath();
    c.ellipse(cx + s * 2.6, 68.8, 1.4, 0.8, s * 0.3, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
  // boca: labio de arriba con arco, labio de abajo y línea de la boca
  c.fillStyle = oscuro(-32);
  c.beginPath();
  c.moveTo(cx - 8, 77.6);
  c.quadraticCurveTo(cx - 5, 75.8, cx - 1.8, 75.5);
  c.lineTo(cx, 76.2);
  c.lineTo(cx + 1.8, 75.5);
  c.quadraticCurveTo(cx + 5, 75.8, cx + 8, 77.6);
  c.closePath();
  c.fill();
  c.fillStyle = oscuro(-20);
  c.beginPath();
  c.ellipse(cx, 78.9, 6, 1.9, 0, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = oscuro(-70);
  c.lineWidth = 0.8;
  c.beginPath();
  c.moveTo(cx - 8, 77.6);
  c.quadraticCurveTo(cx, 78.2, cx + 8, 77.6);
  c.stroke();
  // barba pintada (la de tres días es un punteado; las demás van debajo de la barba en 3D)
  c.fillStyle = pelo;
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) / 2147483647);
  const puntear = (x0: number, y0: number, w: number, h: number, n: number, alfa: number) => {
    c.globalAlpha = alfa;
    for (let i = 0; i < n; i++) {
      const x = x0 + azar() * w;
      const y = y0 + azar() * h;
      if (Math.abs(x - cx) < 9 && y > 74.5 && y < 81.5) continue; // labios
      c.fillRect(x, y, 0.7, 0.7);
    }
    c.globalAlpha = 1;
  };
  switch (a.barba) {
    case 'tres_dias':
      puntear(cx - 27, 70, 54, 28, 900, 0.45);
      puntear(cx - 10, 72.5, 20, 3, 120, 0.5);
      break;
    case 'candado':
      puntear(cx - 11, 72, 22, 4, 160, 0.6);
      puntear(cx - 11, 81, 22, 10, 260, 0.6);
      break;
    case 'chivo':
      puntear(cx - 6, 82, 12, 9, 140, 0.6);
      break;
    case 'bigote':
      puntear(cx - 11, 72, 22, 4, 160, 0.6);
      break;
    case 'completa':
      puntear(cx - 28, 62, 56, 36, 1400, 0.6);
      break;
  }
}

// La foto recortada (cuadrada) se dibuja en la zona de la cara, recortada en óvalo.
function pintarFoto(c: CanvasRenderingContext2D, img: HTMLImageElement, a: Apariencia) {
  c.save();
  c.beginPath();
  c.ellipse(64, 66, 33, 41, 0, 0, Math.PI * 2);
  c.clip();
  c.drawImage(img, 64 - 33, 66 - 43, 66, 86);
  c.restore();
  // suaviza el borde con el color de piel
  c.strokeStyle = hex(PIELES[a.piel] ?? PIELES[3]);
  c.globalAlpha = 0.6;
  c.lineWidth = 4;
  c.beginPath();
  c.ellipse(64, 66, 33, 41, 0, 0, Math.PI * 2);
  c.stroke();
  c.globalAlpha = 1;
}
