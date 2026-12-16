import * as THREE from 'three';

// Un solo renderizador WebGL; la interfaz va en HTML encima.
export class Motor {
  renderer: THREE.WebGLRenderer;
  escena: THREE.Scene | null = null;
  camara: THREE.PerspectiveCamera | null = null;
  private canvas: HTMLCanvasElement;
  escala = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setClearColor(0x0b0c0f, 1);
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    window.addEventListener('resize', () => this.ajustar());
    this.ajustar();
  }

  calidad(c: 'alta' | 'media' | 'baja') {
    this.escala = c === 'alta' ? Math.min(window.devicePixelRatio, 1.5) : c === 'media' ? 1 : 0.7;
    this.renderer.shadowMap.enabled = c !== 'baja';
    this.ajustar();
  }

  ajustar() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setPixelRatio(this.escala);
    this.renderer.setSize(w, h, false);
    if (this.camara) {
      this.camara.aspect = w / h;
      this.camara.updateProjectionMatrix();
    }
  }

  usar(escena: THREE.Scene | null, camara: THREE.PerspectiveCamera | null) {
    this.escena = escena;
    this.camara = camara;
    this.ajustar();
  }

  render() {
    // cada escena elige su tono (el partido usa ACES, tipo cine/TV; los menús quedan como estaban)
    const ud = this.escena?.userData;
    this.renderer.toneMapping = (ud?.tono as THREE.ToneMapping | undefined) ?? THREE.NoToneMapping;
    this.renderer.toneMappingExposure = (ud?.exposicion as number | undefined) ?? 1;
    if (this.escena && this.camara) this.renderer.render(this.escena, this.camara);
    else this.renderer.clear();
  }

  // Proyecta un punto 3D a píxeles de la capa HTML.
  aPantalla(p: THREE.Vector3, out: { x: number; y: number; visible: boolean }) {
    if (!this.camara) return out;
    const v = p.clone().project(this.camara);
    out.x = (v.x * 0.5 + 0.5) * this.canvas.clientWidth;
    out.y = (-v.y * 0.5 + 0.5) * this.canvas.clientHeight;
    out.visible = v.z < 1 && v.z > -1;
    return out;
  }
}

export let motor: Motor;
export function crearMotor(canvas: HTMLCanvasElement) {
  motor = new Motor(canvas);
  return motor;
}

export function texturaCanvas(w: number, h: number, dibujar: (c: CanvasRenderingContext2D) => void, repetir = false): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  dibujar(cv.getContext('2d')!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repetir) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const mats = new Map<string, THREE.Material>();
export function mat(color: number): THREE.MeshLambertMaterial {
  const k = 'l' + color;
  if (!mats.has(k)) mats.set(k, new THREE.MeshLambertMaterial({ color, flatShading: true }));
  return mats.get(k) as THREE.MeshLambertMaterial;
}
export function matBasico(color: number): THREE.MeshBasicMaterial {
  const k = 'b' + color;
  if (!mats.has(k)) mats.set(k, new THREE.MeshBasicMaterial({ color }));
  return mats.get(k) as THREE.MeshBasicMaterial;
}
export const GEO_CAJA = new THREE.BoxGeometry(1, 1, 1);
export function caja(w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(GEO_CAJA, m);
  mesh.scale.set(w, h, d);
  mesh.position.set(x, y, z);
  return mesh;
}
