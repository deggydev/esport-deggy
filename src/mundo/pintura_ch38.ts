import * as THREE from 'three';
import type { DisenoCamiseta, DisenoMedias, DisenoShort, EstiloCabello } from '../datos/tipos';

// Pintura del futbolista Ch38 en la tarjeta de video: todos usan su misma textura y cada jugador
// cambia solo unos números (piel, ojos, barba, corte, diseños de la ropa). El modelo no se toca.
// Las cuentas se hacen en sRGB (como si se pintara la textura) y se vuelven a lineal al final.

export type PiezaCh38 = 'ch38_piel' | 'ch38_pelo' | 'ch38_camiseta' | 'ch38_short' | 'ch38_medias' | 'ch38_botin';

// el orden es el índice que usa el shader
export const CORTES_CH38: EstiloCabello[] = ['original', 'degradado', 'rapado_lados', 'cresta', 'copete', 'volumen', 'melena'];
const CON_DEGRADADO: EstiloCabello[] = ['degradado', 'cresta', 'copete'];
const BARBAS = ['ninguna', 'tres_dias', 'candado', 'chivo', 'bigote', 'completa'];
const DISENOS: DisenoCamiseta[] = ['liso', 'rayas', 'aros', 'mitades', 'banda', 'franja', 'mangas', 'cuadros', 'v', 'hombros', 'rayitas'];
const DISENOS_SHORT: DisenoShort[] = ['liso', 'franja', 'borde', 'franja_borde'];
const DISENOS_MEDIAS: DisenoMedias[] = ['liso', 'aros', 'borde'];

export interface PinturaCh38 {
  piel?: number | null; // color de piel (hex) o null = el de Ch38
  pielBase?: number; // la piel de Ch38 (para sacar la proporción)
  ojos?: number | null;
  cabello?: EstiloCabello;
  colorPelo?: number | null;
  barba?: string;
  colorBarba?: number;
  // ropa: c1 principal, c2 detalle, c3 número
  c1?: number;
  c2?: number;
  c3?: number;
  diseno?: string;
  numero?: number | null;
  estiloBotin?: number;
}

const v3 = (c: number) => new THREE.Vector3(((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255);

const COMUN = /* glsl */ `
varying vec3 vBind;
float lumC(vec3 c) { return dot(c, vec3(0.3, 0.59, 0.11)); }
float filo(float d) { float w = max(fwidth(d), 1e-4); return clamp(d / w + 0.5, 0.0, 1.0); }
// franjas repetidas: 1 dentro de la franja (centrada en los enteros de t), ancho en fracción del periodo
float franjas(float t, float ancho) { float d = ancho * 0.5 - abs(fract(t + 0.5) - 0.5); return filo(d); }
float azar(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
`;

// Pelo: los cortes se hacen con su mismo pelo, moviendo mechones (vértices) o quitándolos.
// Coordenadas del modelo en pose T: metros, y arriba, z adelante; la cabeza va de y 1.56 a 1.78.
const VERT_PELO = /* glsl */ `
uniform float uCorte;
vec3 cortar(vec3 p) {
  if (uCorte > 2.5 && uCorte < 3.5) { // cresta: el centro sube
    float c = 1.0 - smoothstep(0.0, 0.045, abs(p.x));
    p.y += 0.03 * c * smoothstep(1.68, 1.77, p.y);
  } else if (uCorte > 3.5 && uCorte < 4.5) { // copete: el frente sube y sale un poco
    float w = smoothstep(-0.02, 0.1, p.z) * smoothstep(1.68, 1.76, p.y);
    p.y += 0.05 * w;
    p.z += 0.014 * w;
  } else if (uCorte > 4.5 && uCorte < 5.5) { // con volumen: más alto y más lleno arriba
    float w = smoothstep(1.64, 1.78, p.y);
    p.y += (p.y - 1.64) * 0.35 * w;
    p.x *= 1.0 + 0.1 * w;
    p.z = 0.01 + (p.z - 0.01) * (1.0 + 0.1 * w);
  } else if (uCorte > 5.5) { // melena: costados y nuca más largos
    float w = smoothstep(1.71, 1.6, p.y) * (1.0 - smoothstep(0.03, 0.09, p.z));
    p.y -= (1.71 - p.y) * 0.9 * w;
    p.x *= 1.0 + 0.08 * w;
    p.z -= 0.012 * w;
  }
  return p;
}
`;

const FRAG_PELO = /* glsl */ `
uniform float uCorte;
uniform vec4 uColor; // rgb y w = teñir
`;
const MAP_PELO = /* glsl */ `
  // costados y nuca cortados (se ve el cuero cabelludo pintado)
  bool fuera = false;
  vec3 q = vBind;
  if (uCorte > 0.5 && uCorte < 1.5) fuera = (abs(q.x) > 0.062 || q.z < -0.02) && q.y < 1.7;
  else if (uCorte > 1.5 && uCorte < 2.5) fuera = (abs(q.x) > 0.05 || q.z < -0.035) && q.y < 1.725;
  else if (uCorte > 2.5 && uCorte < 3.5) fuera = abs(q.x) > 0.045 || (q.z < -0.03 && q.y < 1.68);
  else if (uCorte > 3.5 && uCorte < 4.5) fuera = (abs(q.x) > 0.065 || q.z < -0.03) && q.y < 1.69;
  if (fuera) discard;
  vec4 tx = texture2D(map, vMapUv);
  if (uColor.w > 0.5) {
    vec3 s = pow(tx.rgb, vec3(1.0 / 2.2));
    float lc = max(0.08, lumC(uColor.rgb));
    float f = min(2.5, (lumC(s) / 0.16) * min(1.0, 0.55 / lc + 0.45));
    tx.rgb = pow(min(uColor.rgb * f, vec3(1.0)), vec3(2.2));
  }
  diffuseColor *= tx;
`;

// Piel: tono, iris, cuero cabelludo (calvo o degradado) y barba pintada alrededor de la boca.
const FRAG_PIEL = /* glsl */ `
uniform vec3 uRazon;
uniform vec3 uPiel;
uniform vec4 uOjo;
uniform float uCalvo;
uniform float uFade;
uniform float uBarba;
uniform vec3 uColBarba;
float elip(vec2 uv, float cv, float ru, float rv) { vec2 d = vec2((uv.x - 0.7515) / ru, (uv.y - cv) / rv); return dot(d, d); }
float bordeB(float e) { return clamp((1.0 - e) * 4.0, 0.0, 1.0); }
float zonaBarba(float b, vec2 uv) {
  if (elip(uv, 0.1953, 0.021, 0.0085) < 1.0) return 0.0; // los labios no
  float bigote = bordeB(elip(uv, 0.1865, 0.03, 0.0075));
  float chivo = bordeB(elip(uv, 0.2185, 0.02, 0.016));
  if (b < 1.5 || b > 4.5) return uv.y > 0.177 ? bordeB(elip(uv, 0.207, 0.118, 0.046)) : 0.0;
  if (b < 2.5) return max(max(bigote, chivo), bordeB(elip(uv, 0.205, 0.033, 0.028)));
  if (b < 3.5) return chivo;
  return bigote;
}
`;
const MAP_PIEL = /* glsl */ `
  vec4 tx = texture2D(map, vMapUv);
  vec3 s = pow(tx.rgb, vec3(1.0 / 2.2));
  vec2 uv = vMapUv;
  float l = lumC(s);
  float dOjo = min(distance(uv, vec2(0.8645, 0.4827)), distance(uv, vec2(0.9463, 0.4827)));
  if (dOjo < 0.045) {
    // ojos: solo el iris cambia; lo blanco y la pupila quedan igual
    if (uOjo.w > 0.5 && dOjo < 0.0135 && l > 0.07 && l < 0.75) {
      float f = min(2.2, l / max(0.12, lumC(uOjo.rgb)) * 0.9);
      s = min(uOjo.rgb * f, vec3(1.0));
    }
  } else {
    vec3 n = s * uRazon;
    if (uv.x > 0.5 && uv.y < 0.3) {
      vec2 dc = (uv - vec2(0.749, 0.168)) / vec2(0.082, 0.105);
      float sat = max(s.r, max(s.g, s.b)) - min(s.r, min(s.g, s.b));
      if (dot(dc, dc) >= 1.0 && sat < 0.3) {
        // el pelo pintado en la cabeza pasa a piel: todo (calvo) o de abajo hacia arriba (degradado)
        float quitar = max(uCalvo, uFade * smoothstep(1.695, 1.615, vBind.y));
        float t = clamp((0.55 - l) / 0.4, 0.0, 1.0);
        t = max(t, smoothstep(-0.02, -0.045, vBind.z) * smoothstep(1.66, 1.63, vBind.y)) * quitar;
        n = mix(n, uPiel * 0.93, t);
      }
    }
    if (uBarba > 0.5 && uv.x > 0.6 && uv.x < 0.9 && uv.y > 0.15 && uv.y < 0.27) {
      float z = zonaBarba(uBarba, uv);
      if (z > 0.0) {
        vec2 px = floor(uv * 2048.0);
        float a = z * (uBarba < 1.5 ? 0.3 + 0.35 * azar(px) : 0.6 + 0.35 * azar(px));
        n = mix(n, uColBarba * (0.75 + 0.35 * azar(px.yx + 7.0)), a);
      }
    }
    s = min(n, vec3(1.0));
  }
  tx.rgb = pow(s, vec3(2.2));
  diffuseColor *= tx;
`;

// Ropa: la tela de Ch38 es blanca con pliegues; se pinta encima el diseño en coordenadas del cuerpo.
const FRAG_ROPA = /* glsl */ `
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
uniform float uDiseno;
uniform float uConNum;
uniform sampler2D uNum;
float patronCamiseta(float d, vec3 p) {
  float ax = abs(p.x);
  float manga = filo(ax - 0.2); // 1 en las mangas (pose T: los brazos van en x)
  if (d < 0.5) return 0.0;
  if (d < 1.5) return (1.0 - manga) * franjas(p.x / 0.1 + 0.5, 0.5);             // rayas
  if (d < 2.5) return mix(franjas(p.y / 0.11, 0.5), franjas(ax / 0.11, 0.5), manga); // aros
  if (d < 3.5) return filo(p.x / 0.004);                                          // mitades
  if (d < 4.5) return (1.0 - manga) * filo(0.045 - abs(p.x + (p.y - 1.22) * 0.95)); // banda
  if (d < 5.5) return (1.0 - manga) * filo(0.04 - abs(p.y - 1.33));                // franja en el pecho
  if (d < 6.5) return manga;                                                       // mangas de otro color
  if (d < 7.5) return abs(franjas(p.x / 0.15, 0.5) - franjas(p.y / 0.15, 0.5));     // cuadros
  if (d < 8.5) return (1.0 - manga) * filo(0.032 - abs(p.y - (1.42 - ax * 0.9)));  // V en el pecho
  if (d < 9.5) return mix(filo(p.y - 1.4), filo(0.33 - ax), manga);                 // hombros
  return (1.0 - manga) * franjas(p.x / 0.045, 0.14);                               // rayitas finas
}
float patronShort(float d, vec3 p) {
  float ang = atan(p.z - 0.015, abs(p.x) - 0.1); // 0 = lado de afuera de cada pierna
  float franja = filo(0.3 - abs(ang));
  float borde = filo(0.61 - p.y);
  if (d < 0.5) return 0.0;
  if (d < 1.5) return franja;
  if (d < 2.5) return borde;
  return max(franja, borde);
}
float patronMedias(float d, vec3 p) {
  if (d < 0.5) return 0.0;
  if (d < 1.5) return max(filo(0.012 - abs(p.y - 0.335)), filo(0.012 - abs(p.y - 0.3)));
  return filo(p.y - 0.33);
}
`;
const mapRopa = (patron: string, conNumero: boolean) => /* glsl */ `
  vec4 tx = texture2D(map, vMapUv);
  vec3 s = pow(tx.rgb, vec3(1.0 / 2.2));
  vec2 uv = vMapUv;
  ${conNumero ? `
  // el 7 que trae Ch38 en la espalda se borra (queda la tela)
  vec2 b7 = smoothstep(vec2(0.522, 0.702), vec2(0.53, 0.71), uv) * smoothstep(vec2(0.583, 0.818), vec2(0.575, 0.81), uv);
  if (b7.x * b7.y > 0.0) s = mix(s, pow(texture2D(map, uv + vec2(0.075, 0.0)).rgb, vec3(1.0 / 2.2)), b7.x * b7.y);` : ''}
  float m = ${patron}(uDiseno, vBind);
  vec3 tela = min(s * 1.12, vec3(1.0));
  vec3 col = mix(uC1, uC2, m) * tela;
  ${conNumero ? `
  if (uConNum > 0.5) {
    vec2 qn = (uv - vec2(0.49, 0.699)) / vec2(0.125, 0.12);
    if (qn.x > 0.0 && qn.x < 1.0 && qn.y > 0.0 && qn.y < 1.0) {
      vec4 nt = texture2D(uNum, qn); // r = número, g = borde
      col = mix(col, uC1 * tela, nt.g);
      col = mix(col, uC3 * tela, nt.r);
    }
  }` : ''}
  tx.rgb = pow(col, vec3(2.2));
  diffuseColor *= tx;
`;

// Chimpunes: lo oscuro es la capellada y lo claro la suela y los bordes.
const FRAG_BOTIN = /* glsl */ `
uniform vec3 uC1;
uniform vec3 uC2;
uniform float uEstilo;
`;
const MAP_BOTIN = /* glsl */ `
  vec4 tx = texture2D(map, vMapUv);
  vec3 s = pow(tx.rgb, vec3(1.0 / 2.2));
  float l = lumC(s);
  float osc = smoothstep(0.5, 0.25, l);
  vec3 claro = s;
  vec3 capa = s;
  if (uEstilo > 0.5 && uEstilo < 1.5) capa = uC1 * (0.55 + l * 1.8);
  else if (uEstilo > 1.5 && uEstilo < 2.5) { capa = uC1 * (0.55 + l * 1.8); claro = uC2 * min(1.0, l / 0.8); }
  else if (uEstilo > 2.5 && uEstilo < 3.5) claro = uC1 * min(1.0, l / 0.8);
  else if (uEstilo > 3.5) capa = mix(uC1, uC2, smoothstep(0.08, 0.12, vBind.z)) * (0.55 + l * 1.8);
  tx.rgb = pow(min(mix(claro, capa, osc), vec3(1.0)), vec3(2.2));
  diffuseColor *= tx;
`;

// número de la espalda (rojo = número, verde = borde; el shader les pone los colores del uniforme)
const texsNumero = new Map<number, THREE.CanvasTexture>();
function texNumero(n: number): THREE.CanvasTexture {
  let t = texsNumero.get(n);
  if (t) return t;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d')!;
  const txt = String(n);
  c.font = '200px Bungee, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const ancho = c.measureText(txt).width + 20;
  const esc = Math.min(1, 236 / ancho);
  c.fillStyle = '#000';
  c.fillRect(0, 0, 256, 256);
  c.translate(128, 132);
  c.scale(esc, 1);
  // borde (verde) y número (rojo): el shader los pinta con el color de la camiseta y el del número
  c.lineJoin = 'round';
  c.lineWidth = 22;
  c.strokeStyle = '#0f0';
  c.strokeText(txt, 0, 0);
  c.fillStyle = '#f00';
  c.fillText(txt, 0, 0);
  t = new THREE.CanvasTexture(cv);
  t.flipY = false; // como la textura del cuerpo (glTF)
  texsNumero.set(n, t);
  return t;
}

function armar(m: THREE.MeshLambertMaterial, tipo: PiezaCh38, u: Record<string, THREE.IUniform>) {
  const pelo = tipo === 'ch38_pelo';
  const ropa = tipo === 'ch38_camiseta' || tipo === 'ch38_short' || tipo === 'ch38_medias';
  const frag = pelo ? FRAG_PELO : tipo === 'ch38_piel' ? FRAG_PIEL : ropa ? FRAG_ROPA : FRAG_BOTIN;
  const mapa = pelo ? MAP_PELO
    : tipo === 'ch38_piel' ? MAP_PIEL
    : tipo === 'ch38_camiseta' ? mapRopa('patronCamiseta', true)
    : tipo === 'ch38_short' ? mapRopa('patronShort', false)
    : tipo === 'ch38_medias' ? mapRopa('patronMedias', false)
    : MAP_BOTIN;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBind;\n${pelo ? VERT_PELO : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = transformed;${pelo ? '\ntransformed = cortar(transformed);' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${COMUN}\n${frag}`)
      .replace('#include <map_fragment>', `#ifdef USE_MAP\n${mapa}\n#endif`);
  };
  m.customProgramCacheKey = () => 'ch38|' + tipo; // un solo programa por pieza para todos los jugadores
}

const cache = new Map<string, THREE.MeshLambertMaterial>();

// Material de una pieza de Ch38 con su pintura (los iguales se comparten entre jugadores)
export function materialCh38(orig: THREE.Material, tipo: PiezaCh38, p: PinturaCh38): THREE.MeshLambertMaterial {
  const mapa = (orig as THREE.MeshStandardMaterial).map ?? null;
  const clave = `${tipo}|${mapa?.uuid}|${JSON.stringify(p)}`;
  const hecho = cache.get(clave);
  if (hecho) return hecho;
  const m = new THREE.MeshLambertMaterial({ map: mapa });
  let u: Record<string, THREE.IUniform> = {};
  if (tipo === 'ch38_pelo') {
    m.alphaTest = 0.5; // mechones: se recorta por el alfa de la textura
    m.side = THREE.DoubleSide;
    u = {
      uCorte: { value: Math.max(0, CORTES_CH38.indexOf(p.cabello ?? 'original')) },
      uColor: { value: p.colorPelo != null ? new THREE.Vector4(...v3(p.colorPelo).toArray(), 1) : new THREE.Vector4() },
    };
  } else if (tipo === 'ch38_piel') {
    const base = v3(p.pielBase ?? 0xb4937c);
    const piel = p.piel != null ? v3(p.piel) : base;
    u = {
      uRazon: { value: new THREE.Vector3(piel.x / base.x, piel.y / base.y, piel.z / base.z) },
      uPiel: { value: piel },
      uOjo: { value: p.ojos != null ? new THREE.Vector4(...v3(p.ojos).toArray(), 1) : new THREE.Vector4() },
      uCalvo: { value: p.cabello === 'calvo' ? 1 : 0 },
      uFade: { value: p.cabello && CON_DEGRADADO.includes(p.cabello) ? 1 : 0 },
      uBarba: { value: Math.max(0, BARBAS.indexOf(p.barba ?? 'ninguna')) },
      uColBarba: { value: v3(p.colorBarba ?? 0x1c1713) },
    };
  } else if (tipo === 'ch38_botin') {
    u = { uC1: { value: v3(p.c1 ?? 0x111111) }, uC2: { value: v3(p.c2 ?? 0xffffff) }, uEstilo: { value: p.estiloBotin ?? 0 } };
  } else {
    const lista: readonly string[] = tipo === 'ch38_camiseta' ? DISENOS : tipo === 'ch38_short' ? DISENOS_SHORT : DISENOS_MEDIAS;
    u = {
      uC1: { value: v3(p.c1 ?? 0xffffff) },
      uC2: { value: v3(p.c2 ?? p.c1 ?? 0xffffff) },
      uC3: { value: v3(p.c3 ?? 0x111111) },
      uDiseno: { value: Math.max(0, lista.indexOf(p.diseno ?? 'liso')) },
      uConNum: { value: p.numero != null ? 1 : 0 },
      uNum: { value: p.numero != null ? texNumero(p.numero) : null },
    };
  }
  armar(m, tipo, u);
  m.name = tipo;
  cache.set(clave, m);
  return m;
}

export const esPiezaCh38 = (n: string): n is PiezaCh38 =>
  ['ch38_piel', 'ch38_pelo', 'ch38_camiseta', 'ch38_short', 'ch38_medias', 'ch38_botin'].includes(n);
