import * as THREE from 'three';
import { mat, matBasico, caja, texturaCanvas } from '../nucleo/motor';
import { hex, aclarar, semilla } from '../nucleo/util';
import {
  LARGO, ANCHO, HL, HW, ARCO_MEDIO, ARCO_ALTO, ARCO_FONDO, PALO_R, AREA_FONDO, AREA_MEDIO,
  AREA_CHICA_FONDO, AREA_CHICA_MEDIO, PUNTO_PENAL, CIRCULO,
} from '../juego/cancha';
import caraTifo from '../../assets/tifo/anthony-baldoceda-cara.png?url';

const MARGEN = 4;

// Textura de mosaico de hinchada: se dibuja en un canvas y encima una grilla de "cartulinas" con leve variación.
function texturaMosaico(w: number, h: number, dibujar: (c: CanvasRenderingContext2D) => void): { tex: THREE.CanvasTexture; redibujar: () => void } {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d')!;
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const r = semilla(77);
  const k = 12; // tamaño de cada cartulina: el mosaico queda un poco pixeleado, como los de verdad
  const nitido = document.createElement('canvas');
  nitido.width = w;
  nitido.height = h;
  const chico = document.createElement('canvas');
  chico.width = Math.ceil(w / k);
  chico.height = Math.ceil(h / k);
  const redibujar = () => {
    const cn = nitido.getContext('2d')!;
    cn.clearRect(0, 0, w, h);
    dibujar(cn);
    // se achica y se vuelve a agrandar sin suavizado: cada cartulina es de un solo color
    const cc = chico.getContext('2d')!;
    cc.imageSmoothingEnabled = true;
    cc.drawImage(nitido, 0, 0, chico.width, chico.height);
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, w, h);
    c.drawImage(chico, 0, 0, chico.width * k, chico.height * k);
    c.globalCompositeOperation = 'source-atop'; // la trama de cartulinas solo sobre lo pintado
    for (let y = 0; y < h; y += k) for (let x = 0; x < w; x += k) {
      const v = r();
      c.fillStyle = v < 0.5 ? `rgba(0,0,0,${(0.5 - v) * 0.22})` : `rgba(255,255,255,${(v - 0.5) * 0.1})`;
      c.fillRect(x, y, k - 1, k - 1);
    }
    c.globalCompositeOperation = 'source-over';
    tex.needsUpdate = true;
  };
  redibujar();
  return { tex, redibujar };
}

function texturaCesped(): THREE.CanvasTexture {
  const ml = LARGO + MARGEN * 2;
  const ma = ANCHO + MARGEN * 2;
  const W = 4096;
  const s = W / ml;
  const H = Math.round(ma * s);
  return texturaCanvas(W, H, (c) => {
    const r = semilla(7);
    // color base; las franjas de corte se pintan en el shader (cambian con el ángulo de la cámara)
    c.fillStyle = '#2f6f2a';
    c.fillRect(0, 0, W, H);
    // manchas grandes: zonas más secas o más tupidas
    for (let i = 0; i < 1400; i++) {
      const x = r() * W, y = r() * H, rad = 10 + r() * 60;
      c.fillStyle = r() < 0.5 ? `rgba(30,55,20,${0.012 + r() * 0.02})` : `rgba(150,170,80,${0.01 + r() * 0.018})`;
      c.beginPath();
      c.ellipse(x, y, rad, rad * (0.5 + r()), r() * 3, 0, Math.PI * 2);
      c.fill();
    }
    // desgaste en las áreas chicas y en el centro
    for (const [cx, cy, n] of [[0, 0, 500], [-HL + 3, 0, 700], [HL - 3, 0, 700]] as const) {
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = Math.pow(r(), 0.7) * 5;
        c.fillStyle = `rgba(120,100,60,${0.05 + r() * 0.08})`;
        c.fillRect((cx + Math.cos(a) * d + ml / 2) * s, (cy + Math.sin(a) * d * 1.4 + ma / 2) * s, 3 + r() * 6, 3 + r() * 6);
      }
    }
    c.globalAlpha = 0.92;
    const X = (x: number) => (x + ml / 2) * s;
    const Z = (z: number) => (z + ma / 2) * s;
    c.strokeStyle = '#f4f4ee';
    c.fillStyle = '#f4f4ee';
    c.lineWidth = 0.13 * s;
    c.strokeRect(X(-HL), Z(-HW), LARGO * s, ANCHO * s);
    c.beginPath();
    c.moveTo(X(0), Z(-HW));
    c.lineTo(X(0), Z(HW));
    c.stroke();
    c.beginPath();
    c.arc(X(0), Z(0), CIRCULO * s, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(X(0), Z(0), 0.25 * s, 0, Math.PI * 2);
    c.fill();
    for (const lado of [-1, 1]) {
      const ax = lado * HL;
      c.strokeRect(lado < 0 ? X(ax) : X(ax - AREA_FONDO), Z(-AREA_MEDIO), AREA_FONDO * s, AREA_MEDIO * 2 * s);
      c.strokeRect(lado < 0 ? X(ax) : X(ax - AREA_CHICA_FONDO), Z(-AREA_CHICA_MEDIO), AREA_CHICA_FONDO * s, AREA_CHICA_MEDIO * 2 * s);
      const px = ax - lado * PUNTO_PENAL;
      c.beginPath();
      c.arc(X(px), Z(0), 0.22 * s, 0, Math.PI * 2);
      c.fill();
      // medialuna del área
      const ang = Math.acos((AREA_FONDO - PUNTO_PENAL) / CIRCULO);
      c.beginPath();
      if (lado < 0) c.arc(X(px), Z(0), CIRCULO * s, -ang, ang);
      else c.arc(X(px), Z(0), CIRCULO * s, Math.PI - ang, Math.PI + ang);
      c.stroke();
      // arcos de esquina
      for (const lz of [-1, 1]) {
        c.beginPath();
        const a0 = lado < 0 ? (lz < 0 ? 0 : -Math.PI / 2) : lz < 0 ? Math.PI / 2 : Math.PI;
        c.arc(X(ax), Z(lz * HW), 1 * s, a0, a0 + Math.PI / 2);
        c.stroke();
      }
    }
    c.globalAlpha = 1;
  });
}

// Detalle fino del pasto (hojitas), gris medio: oscurece y aclara sin cambiar el color base.
function texturaDetalle(): THREE.CanvasTexture {
  const N = 512;
  const t = texturaCanvas(N, N, (c) => {
    const r = semilla(21);
    c.fillStyle = 'rgb(128,128,128)';
    c.fillRect(0, 0, N, N);
    for (let i = 0; i < 26000; i++) {
      const v = Math.round(128 + (r() - 0.5) * 120);
      c.strokeStyle = `rgba(${v},${v},${v},0.55)`;
      c.lineWidth = 1 + r() * 1.2;
      const x = r() * N, y = r() * N, l = 2 + r() * 5, a = -Math.PI / 2 + (r() - 0.5) * 1.2;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      c.stroke();
    }
  }, true);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

function texturaTribuna(colorLocal: number, colorVisita: number, sem: number): THREE.CanvasTexture {
  const t = texturaCanvas(512, 256, (c) => {
    const r = semilla(sem);
    c.fillStyle = '#23262d';
    c.fillRect(0, 0, 512, 256);
    const paleta = [colorLocal, colorLocal, colorLocal, colorVisita, 0xf2f2f2, 0x2b2f38, 0x8a5a3a, 0x3a6ea8, 0xd8d0c0];
    for (let fila = 0; fila < 16; fila++) {
      const y = fila * 16;
      c.fillStyle = '#1a1c21';
      c.fillRect(0, y + 13, 512, 3);
      for (let x = 0; x < 512; x += 6 + r() * 3) {
        if (r() < 0.12) continue;
        const col = paleta[Math.floor(r() * paleta.length)];
        c.fillStyle = hex(col);
        c.fillRect(x, y + 6, 5, 7);
        c.fillStyle = hex([0xf0c8a0, 0xc68a5f, 0x8a5a3a, 0x5c3820][Math.floor(r() * 4)]);
        c.fillRect(x + 1, y + 2, 3, 4);
      }
    }
  }, true);
  return t;
}

function texturaRed(): THREE.CanvasTexture {
  const t = texturaCanvas(64, 64, (c) => {
    c.clearRect(0, 0, 64, 64);
    c.strokeStyle = 'rgba(245,245,245,0.85)';
    c.lineWidth = 3;
    c.strokeRect(0, 0, 64, 64);
  }, true);
  return t;
}

// Brillo redondo para los reflectores encendidos.
let haloTex: THREE.CanvasTexture | null = null;
function texturaHalo() {
  haloTex ??= texturaCanvas(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(255,250,235,0.55)');
    g.addColorStop(1, 'rgba(255,250,235,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
  return haloTex;
}

const PATROCINADORES = import.meta.glob('../../assets/patrocinadores/*.{png,jpg,jpeg,webp,svg,gif,PNG,JPG,JPEG,WEBP,SVG}', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

const HUECO_TUNEL = 3; // media abertura de la valla frente al túnel (el túnel mide 5.4 m)

// Fondo de la valla: el color de la esquina del logo si es opaco (logo con fondo propio); si es transparente, blanco.
function fondoDeLogo(img: HTMLImageElement): number {
  try {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 8;
    const c = cv.getContext('2d')!;
    c.drawImage(img, 0, 0, 8, 8);
    const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data;
    return a > 200 ? (r << 16) | (g << 8) | b : 0xf7f7f2;
  } catch {
    return 0xf7f7f2;
  }
}

export interface Anuncio { img?: HTMLImageElement; texto?: string; fondo: number; color: number }

export class Estadio {
  grupo = new THREE.Group();
  private tribunas: THREE.CanvasTexture[] = [];
  private tirasLed: { tex: THREE.CanvasTexture; ctx: CanvasRenderingContext2D; ancho: number }[] = [];
  private anuncios: Anuncio[] = [];
  private tLed = 0;
  private pasoLed = 0;
  private reflectores: THREE.Mesh[] = [];
  private halos: THREE.Sprite[] = [];
  private cesped: THREE.Mesh;
  private matCesped: THREE.MeshStandardMaterial;
  redes: THREE.Group[] = [];
  private saltoTribuna = 0;
  arcoGrupo: THREE.Group[] = [];

  constructor(colorLocal: number, colorVisita: number) {
    const g = this.grupo;
    // piso exterior
    const piso = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), mat(0x2f5f2c));
    piso.rotation.x = -Math.PI / 2;
    piso.position.y = -0.02;
    g.add(piso);
    const pista = new THREE.Mesh(new THREE.PlaneGeometry(LARGO + 20, ANCHO + 16), mat(0x356b31));
    pista.rotation.x = -Math.PI / 2;
    pista.position.y = -0.01;
    g.add(pista);
    // césped con líneas
    const mapaCancha = texturaCesped();
    mapaCancha.anisotropy = 16; // líneas nítidas también a lo lejos
    this.matCesped = new THREE.MeshStandardMaterial({ map: mapaCancha, roughness: 0.92, metalness: 0 });
    this.usarDetalle();
    this.cesped = new THREE.Mesh(new THREE.PlaneGeometry(LARGO + MARGEN * 2, ANCHO + MARGEN * 2), this.matCesped);
    this.cesped.rotation.x = -Math.PI / 2;
    this.cesped.receiveShadow = true;
    g.add(this.cesped);

    this.arcos();
    this.banderines();
    this.tribunasYTecho(colorLocal, colorVisita);
    this.mosaicos();
    this.vallas();
    this.torres();
    this.bancas();
    this.tunel();
    this.anunciosBase();
  }

  private arcos() {
    const blanco = new THREE.MeshLambertMaterial({ color: 0xf5f5f5 });
    const red = new THREE.MeshBasicMaterial({ map: texturaRed(), transparent: true, side: THREE.DoubleSide, depthWrite: false, alphaTest: 0.1 });
    const palo = new THREE.CylinderGeometry(PALO_R, PALO_R, 1, 10);
    for (const lado of [-1, 1]) {
      const arco = new THREE.Group();
      arco.position.x = lado * HL;
      for (const z of [-ARCO_MEDIO, ARCO_MEDIO]) {
        const p = new THREE.Mesh(palo, blanco);
        p.scale.y = ARCO_ALTO;
        p.position.set(0, ARCO_ALTO / 2, z);
        arco.add(p);
        const pa = new THREE.Mesh(palo, mat(0xcfcfcf));
        pa.scale.set(0.5, ARCO_ALTO, 0.5);
        pa.position.set(lado * ARCO_FONDO, ARCO_ALTO / 2 - 0.2, z);
        pa.scale.y = ARCO_ALTO - 0.4;
        arco.add(pa);
      }
      const trav = new THREE.Mesh(palo, blanco);
      trav.scale.y = ARCO_MEDIO * 2 + PALO_R * 2;
      trav.rotation.x = Math.PI / 2;
      trav.position.y = ARCO_ALTO;
      arco.add(trav);
      // red
      const rg = new THREE.Group();
      const fondo = new THREE.Mesh(new THREE.PlaneGeometry(ARCO_MEDIO * 2, ARCO_ALTO - 0.3), red.clone());
      (fondo.material as THREE.MeshBasicMaterial).map!.repeat.set(16, 5);
      fondo.rotation.y = Math.PI / 2;
      fondo.position.set(lado * ARCO_FONDO, (ARCO_ALTO - 0.3) / 2, 0);
      rg.add(fondo);
      const techo = new THREE.Mesh(new THREE.PlaneGeometry(ARCO_FONDO + 0.1, ARCO_MEDIO * 2), red.clone());
      (techo.material as THREE.MeshBasicMaterial).map = texturaRed();
      (techo.material as THREE.MeshBasicMaterial).map!.repeat.set(4, 16);
      techo.rotation.x = -Math.PI / 2;
      techo.rotation.z = lado > 0 ? 0.15 : -0.15;
      techo.position.set(lado * ARCO_FONDO * 0.5, ARCO_ALTO - 0.15, 0);
      rg.add(techo);
      for (const z of [-ARCO_MEDIO, ARCO_MEDIO]) {
        const lat = new THREE.Mesh(new THREE.PlaneGeometry(ARCO_FONDO, ARCO_ALTO), red.clone());
        (lat.material as THREE.MeshBasicMaterial).map = texturaRed();
        (lat.material as THREE.MeshBasicMaterial).map!.repeat.set(4, 5);
        lat.position.set(lado * ARCO_FONDO * 0.5, ARCO_ALTO / 2, z);
        rg.add(lat);
      }
      arco.add(rg);
      this.redes.push(rg);
      this.arcoGrupo.push(arco);
      this.grupo.add(arco);
    }
  }

  private banderines() {
    for (const x of [-HL, HL]) for (const z of [-HW, HW]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6), mat(0xf2f2f2));
      p.position.set(x, 0.75, z);
      this.grupo.add(p);
      const b = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.32), new THREE.MeshBasicMaterial({ color: 0xff8a1f, side: THREE.DoubleSide }));
      b.position.set(x - Math.sign(x) * 0.22, 1.35, z);
      this.grupo.add(b);
    }
  }

  private tribunasYTecho(cl: number, cv: number) {
    // cada tribuna: rampa con público + gradas de concreto + techo
    const lados = [
      { x: 0, z: -HW - 9, largo: LARGO + 24, rot: 0, alto: 17, fondo: 26, techo: true },
      { x: 0, z: HW + 9, largo: LARGO + 24, rot: Math.PI, alto: 12, fondo: 18, techo: false },
      { x: -HL - 9, z: 0, largo: ANCHO + 18, rot: Math.PI / 2, alto: 13, fondo: 20, techo: false },
      { x: HL + 9, z: 0, largo: ANCHO + 18, rot: -Math.PI / 2, alto: 13, fondo: 20, techo: false },
    ];
    lados.forEach((l, i) => {
      const t = new THREE.Group();
      t.position.set(l.x, 0, l.z);
      t.rotation.y = l.rot;
      const tex = texturaTribuna(cl, cv, 11 + i);
      tex.repeat.set(l.largo / 14, l.alto / 6);
      this.tribunas.push(tex);
      const largoRampa = Math.hypot(l.alto, l.fondo);
      const rampa = new THREE.Mesh(new THREE.PlaneGeometry(l.largo, largoRampa), new THREE.MeshLambertMaterial({ map: tex }));
      const ang = Math.atan2(l.alto, l.fondo);
      rampa.rotation.x = -Math.PI / 2 + ang;
      rampa.position.set(0, l.alto / 2 + 1.2, -l.fondo / 2);
      t.add(rampa);
      // muro frontal y espalda
      t.add(caja(l.largo, 1.2, 0.4, mat(0x4a4f5a), 0, 0.6, 0));
      t.add(caja(l.largo, l.alto + 4, 1, mat(0x3a3f4b), 0, (l.alto + 4) / 2, -l.fondo - 0.5));
      // costados
      for (const s of [-1, 1]) {
        const lado = new THREE.Mesh(new THREE.BufferGeometry(), mat(0x434852));
        const v = new Float32Array([0, 0, 0, 0, 1.2, 0, 0, l.alto + 1.2, -l.fondo, 0, 0, -l.fondo]);
        lado.geometry.setAttribute('position', new THREE.BufferAttribute(v, 3));
        lado.geometry.setIndex([0, 1, 2, 0, 2, 3]);
        lado.geometry.computeVertexNormals();
        (lado.material as THREE.Material).side = THREE.DoubleSide;
        lado.position.x = (s * l.largo) / 2;
        t.add(lado);
      }
      if (l.techo) {
        const techo = caja(l.largo, 0.6, l.fondo * 0.7, mat(0x2a2e36), 0, l.alto + 6, -l.fondo * 0.62);
        t.add(techo);
        for (let k = -3; k <= 3; k++) t.add(caja(0.5, l.alto + 6, 0.5, mat(0x2a2e36), (k * l.largo) / 7, (l.alto + 6) / 2, -l.fondo - 0.2));
      }
      this.grupo.add(t);
    });
    // esquinas cerradas
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      this.grupo.add(caja(18, 14, 18, mat(0x353a44), x * (HL + 15), 7, z * (HW + 15)));
    }
  }

  private vallas() {
    const segs = [
      { x: 0, z: -HW - 3.5, largo: LARGO + 6, rot: 0 },
      // frente al túnel la valla se corta: los jugadores salen por ese hueco
      { x: -(HUECO_TUNEL + (LARGO + 6) / 2) / 2, z: HW + 3.5, largo: (LARGO + 6) / 2 - HUECO_TUNEL, rot: Math.PI },
      { x: (HUECO_TUNEL + (LARGO + 6) / 2) / 2, z: HW + 3.5, largo: (LARGO + 6) / 2 - HUECO_TUNEL, rot: Math.PI },
      { x: -HL - 4, z: 0, largo: ANCHO - 6, rot: Math.PI / 2 },
      { x: HL + 4, z: 0, largo: ANCHO - 6, rot: -Math.PI / 2 },
    ];
    for (const s of segs) {
      const anchoPx = Math.round((s.largo / 0.95) * 64);
      const cv = document.createElement('canvas');
      cv.width = Math.min(4096, anchoPx);
      cv.height = 64;
      const ctx = cv.getContext('2d')!;
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.wrapS = THREE.RepeatWrapping;
      const m = new THREE.MeshBasicMaterial({ map: tex });
      const v = new THREE.Mesh(new THREE.PlaneGeometry(s.largo, 0.95), m);
      v.position.set(s.x, 0.5, s.z);
      v.rotation.y = s.rot;
      v.rotation.x = -0.12;
      this.grupo.add(v);
      v.rotation.order = 'YXZ';
      const sop = new THREE.Mesh(new THREE.PlaneGeometry(s.largo, 0.95), mat(0x15171c));
      sop.rotation.y = Math.PI;
      sop.position.z = -0.02;
      v.add(sop);
      this.tirasLed.push({ tex, ctx, ancho: cv.width });
    }
  }

  private torres() {
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      const px = x * (HL + 14);
      const pz = z * (HW + 16);
      this.grupo.add(caja(1, 34, 1, mat(0x2b2f38), px, 17, pz));
      const panel = caja(6, 3, 0.6, matBasico(0x4a4f5a), px, 34, pz);
      panel.lookAt(0, 0, 0);
      this.grupo.add(panel);
      this.reflectores.push(panel);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: texturaHalo(), color: 0xfff8e8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      halo.scale.set(26, 18, 1);
      halo.position.set(px * 0.985, 34, pz * 0.985);
      this.grupo.add(halo);
      this.halos.push(halo);
    }
  }

  private bancas() {
    for (const x of [-14, 14]) {
      const b = new THREE.Group();
      b.position.set(x, 0, HW + 5.5);
      b.add(caja(8, 0.5, 1.4, mat(0x2b2f38), 0, 0.25, 0));
      b.add(caja(8, 2.2, 0.15, new THREE.MeshLambertMaterial({ color: 0x9ad0ff, transparent: true, opacity: 0.35 }), 0, 1.1, 0.75));
      b.add(caja(8.2, 0.12, 1.8, mat(0x1b1e25), 0, 2.2, 0.1));
      this.grupo.add(b);
    }
  }

  private tunel() {
    const t = new THREE.Group();
    t.position.set(0, 0, HW + 8.6);
    t.add(caja(5.4, 3.4, 1.2, mat(0x2b2f38), 0, 1.7, 0));
    t.add(caja(4.2, 2.8, 1.3, matBasico(0x07080a), 0, 1.4, 0));
    t.add(caja(5.4, 0.3, 1.3, matBasico(0xff8a1f), 0, 3.25, 0.05));
    this.grupo.add(t);
  }

  // Anuncios por defecto (vallas vacías listas para marcas).
  private anunciosBase() {
    this.anuncios = [
      { texto: 'TU MARCA AQUÍ', fondo: 0x14161a, color: 0xff8a1f },
      { texto: 'eSPORT DEGGY', fondo: 0xff8a1f, color: 0x14161a },
      { texto: 'ESPACIO PUBLICITARIO', fondo: 0x1b1e25, color: 0xf2f2f2 },
      { texto: 'DEGGY LABS', fondo: 0x14161a, color: 0x3ccf6e },
      { texto: 'TU MARCA AQUÍ', fondo: 0xf2f2f2, color: 0x14161a },
    ];
    this.pintarLed();
  }

  // Lee public/publicidad/lista.json (["logo1.png", ...]) y pone los logos en las vallas.
  // Logos de patrocinadores: todo lo que esté en assets/patrocinadores (png, jpg, webp, svg) entra solo,
  // sin lista; además los de public/publicidad/lista.json si hay.
  async cargarPublicidad() {
    try {
      const urls = Object.values(PATROCINADORES);
      try {
        const r = await fetch('/publicidad/lista.json', { cache: 'no-store' });
        if (r.ok) urls.push(...((await r.json()) as string[]).map((n) => '/publicidad/' + n));
      } catch {
        // sin lista: solo la carpeta de patrocinadores
      }
      const imgs = await Promise.all(urls.map((u) => new Promise<HTMLImageElement | null>((ok) => {
        const im = new Image();
        im.onload = () => ok(im);
        im.onerror = () => ok(null);
        im.src = u;
      })));
      const nuevos: Anuncio[] = imgs.filter((x): x is HTMLImageElement => !!x && (x.naturalWidth || x.width) > 0).map((img) => ({ img, fondo: fondoDeLogo(img), color: 0 }));
      if (nuevos.length) {
        this.anuncios = [...nuevos, { texto: 'eSPORT DEGGY', fondo: 0xff8a1f, color: 0x14161a }];
        this.pintarLed();
      }
    } catch {
      // sin lista: se quedan las vallas vacías
    }
  }

  private pintarLed() {
    const P = 512; // ancho de cada anuncio en px
    this.tirasLed.forEach((tira, ti) => {
      const c = tira.ctx;
      for (let x = 0, i = this.pasoLed + ti; x < tira.ancho; x += P, i++) {
        const a = this.anuncios[i % this.anuncios.length];
        c.fillStyle = hex(a.fondo);
        c.fillRect(x, 0, P, 64);
        if (a.img) {
          const iw = a.img.naturalWidth || a.img.width;
          const ih = a.img.naturalHeight || a.img.height;
          const esc = Math.min((P - 40) / iw, 54 / ih);
          const w = iw * esc;
          const h = ih * esc;
          // logo angosto: va dos veces, como en las vallas de verdad
          const veces = w < P * 0.42 ? 2 : 1;
          for (let k = 0; k < veces; k++) c.drawImage(a.img, x + (P * (2 * k + 1)) / (2 * veces) - w / 2, (64 - h) / 2, w, h);
        } else if (a.texto) {
          c.fillStyle = hex(a.color);
          c.font = '30px Bungee, sans-serif';
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillText(a.texto, x + P / 2, 34);
        }
        c.fillStyle = hex(aclarar(a.fondo, -30));
        c.fillRect(x + P - 3, 0, 3, 64);
      }
      tira.tex.needsUpdate = true;
    });
  }

  // Césped en el shader: franjas de corte que brillan según de dónde se miren (el pasto de cada franja
  // está echado para un lado), manchas suaves de pasto más seco o más tupido y hojitas finas.
  // Si existe /texturas/cesped.jpg (una foto de pasto), se usa para las hojitas.
  private usarDetalle() {
    const u = {
      mapaDetalle: { value: texturaDetalle() as THREE.Texture },
      escalaDetalle: { value: 1.0 },
      fuerzaDetalle: { value: 0.6 },
      largoCesped: { value: LARGO + MARGEN * 2 },
    };
    this.matCesped.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_pars_fragment>', `#include <map_pars_fragment>
          uniform sampler2D mapaDetalle;
          uniform float escalaDetalle;
          uniform float fuerzaDetalle;
          uniform float largoCesped;
          varying vec3 vMundo;
          float azarC(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float ruidoC(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(azarC(i), azarC(i + vec2(1.0, 0.0)), f.x), mix(azarC(i + vec2(0.0, 1.0)), azarC(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          // -1 / 1 alternado, con el borde suavizado según el tamaño del píxel
          float franjaC(float t) { float s = sin(3.14159265 * t); return clamp(s / (fwidth(s) * 1.5 + 1e-4), -1.0, 1.0); }`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 w = vMundo.xz;
          vec3 vista = normalize(cameraPosition - vMundo);
          // franjas a lo largo (20) y un corte cruzado más suave a lo ancho
          float lado = franjaC((w.x + largoCesped * 0.5) / (largoCesped / 20.0));
          float cruz = franjaC(w.y / 6.5);
          float brillo = lado * (0.1 + 0.08 * clamp(vista.x * 1.8, -1.0, 1.0)) + cruz * 0.03;
          // manchas: pasto más seco (amarillento) o más tupido (oscuro)
          float m = ruidoC(w / 9.0) * 0.55 + ruidoC(w / 2.6 + 13.0) * 0.3 + ruidoC(w * 0.9 + 7.0) * 0.15;
          vec3 mancha = mix(vec3(0.84, 0.93, 0.88), vec3(1.07, 1.05, 0.9), smoothstep(0.25, 0.8, m));
          // hojitas en dos escalas para que no se note la repetición
          float d1 = dot(texture2D(mapaDetalle, vMapUv * vec2(75.0, 50.0)).rgb, vec3(0.299, 0.587, 0.114));
          float d2 = dot(texture2D(mapaDetalle, vMapUv * vec2(17.0, 11.3) + 0.37).rgb, vec3(0.299, 0.587, 0.114));
          float det = (d1 * 0.7 + d2 * 0.3) * escalaDetalle * 2.0;
          diffuseColor.rgb *= mancha * (1.0 + brillo) * mix(1.0, det, fuerzaDetalle);`);
    };
    const img = new Image();
    img.onload = () => {
      const N = 512;
      const cv = document.createElement('canvas');
      cv.width = cv.height = N;
      const c = cv.getContext('2d')!;
      c.drawImage(img, 0, 0, N, N);
      const px = c.getImageData(0, 0, N, N).data;
      let suma = 0;
      for (let i = 0; i < px.length; i += 4) suma += (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) / 255;
      const t = new THREE.CanvasTexture(cv);
      t.wrapS = t.wrapT = THREE.MirroredRepeatWrapping; // espejado: no se notan las uniones de la foto
      t.anisotropy = 8;
      u.mapaDetalle.value = t;
      u.escalaDetalle.value = 0.5 / Math.max(0.05, suma / (N * N)); // normaliza el brillo de la foto
      u.fuerzaDetalle.value = 0.75;
    };
    img.src = '/texturas/cesped.jpg';
  }

  noche(activa: boolean) {
    this.luces(activa ? 1 : 0);
  }

  // Reflectores encendidos (0–1): paneles blancos y un halo que se ve aun con lluvia.
  private nivelLuces = -1;
  luces(v: number) {
    if (Math.abs(v - this.nivelLuces) < 0.01) return;
    this.nivelLuces = v;
    const c = new THREE.Color(0x4a4f5a).lerp(new THREE.Color(0xffffff), v);
    for (const r of this.reflectores) (r.material as THREE.MeshBasicMaterial).color.copy(c);
    for (const h of this.halos) h.material.opacity = v * 0.9;
  }

  mojado(v: number, nieve = 0) {
    this.matCesped.color.setRGB(1 - v * 0.25 - nieve * 0.25, 1 - v * 0.18 - nieve * 0.35, 1 - v * 0.2 - nieve * 0.2);
    this.matCesped.emissive.setRGB(nieve * 0.5, nieve * 0.52, nieve * 0.56);
    this.matCesped.roughness = 0.92 - v * 0.42; // mojado brilla con la luz
  }

  // Banderas que flamean en las tribunas y un banderolón de la hinchada local.
  private banderas: { malla: THREE.Mesh; base: Float32Array; fase: number }[] = [];
  private tBandera = 0;
  hinchada(lema: string, c1: number, c2: number, cVisita: number) {
    const r = semilla(31);
    // tribuna principal: rampa que sube 17 m en 26 m de fondo, frente en z = -HW - 9
    const enRampa = (x: number, d: number) => new THREE.Vector3(x, 1.2 + d * (17 / 26), -HW - 9 - d);
    const ponerBandera = (p: THREE.Vector3, color: number, rotY: number) => {
      const geo = new THREE.PlaneGeometry(2.6, 1.6, 10, 4);
      geo.translate(1.3, 0, 0);
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
      const asta = caja(0.06, 3.4, 0.06, mat(0xd9d9d9), 0, -0.9, 0);
      const g = new THREE.Group();
      g.add(m, asta);
      g.position.set(p.x, p.y + 2.6, p.z);
      g.rotation.y = rotY;
      this.grupo.add(g);
      this.banderas.push({ malla: m, base: (geo.attributes.position.array as Float32Array).slice(), fase: r() * 6 });
    };
    for (let i = 0; i < 16; i++) {
      const x = -HL + 4 + (i * (LARGO - 8)) / 15;
      const color = i % 3 === 2 ? c2 : c1;
      ponerBandera(enRampa(x + (r() - 0.5) * 2, 2 + (i % 2) * 5 + r() * 2), color, 0.3 + r() * 0.3);
    }
    // la barra visitante, en una esquina de la tribuna de enfrente
    for (let i = 0; i < 5; i++) {
      const d = 2 + (i % 2) * 3;
      ponerBandera(new THREE.Vector3(HL - 4 - i * 3, 1.2 + d * (12 / 18), HW + 9 + d), cVisita, Math.PI + 0.3);
    }
    // banderolón sobre las primeras filas
    const tex = texturaCanvas(2048, 256, (c) => {
      c.fillStyle = hex(c1);
      c.fillRect(0, 0, 2048, 256);
      c.fillStyle = hex(c2);
      c.fillRect(0, 0, 2048, 22);
      c.fillRect(0, 234, 2048, 22);
      c.font = '150px Bungee, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(lema, 1024, 134, 1960);
    });
    const ang = Math.atan2(17, 26);
    const tifo = new THREE.Mesh(new THREE.PlaneGeometry(46, 5.75), new THREE.MeshLambertMaterial({ map: tex }));
    const centro = enRampa(0, 4.2);
    tifo.position.set(0, centro.y + 0.15, centro.z + 0.1);
    tifo.rotation.x = -Math.PI / 2 + ang;
    this.grupo.add(tifo);
  }

  // Mosaicos gigantes de la hinchada: la cara de Anthony Baldoceda en las dos tribunas largas
  // ("ANTHONY" a un lado, la cara al medio y "BALDOCEDA" al otro) y "DEGGY" en las tribunas detrás de los arcos.
  private mosaicos() {
    // pone un plano sobre la rampa de una tribuna, entre las profundidades d0 y d1
    const enTribuna = (tex: THREE.Texture, x: number, z: number, rot: number, alto: number, fondo: number, ancho: number, d0: number, d1: number) => {
      const ang = Math.atan2(alto, fondo);
      const largo = (d1 - d0) * Math.hypot(alto, fondo) / fondo;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ancho, largo), new THREE.MeshLambertMaterial({ map: tex, alphaTest: 0.5 }));
      const dm = (d0 + d1) / 2;
      m.rotation.x = -Math.PI / 2 + ang;
      m.position.set(0, 1.2 + (dm * alto) / fondo + 0.2, -dm + 0.05);
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rot;
      g.add(m);
      this.grupo.add(g);
    };

    // tribuna principal (la que ve la cámara de TV): nombre - cara - apellido
    const W = 4096;
    const H = 860;
    let cara: HTMLImageElement | null = null;
    const principal = texturaMosaico(W, H, (c) => {
      c.fillStyle = '#14161a';
      c.fillRect(0, 0, W, H);
      c.fillStyle = '#ff8a1f';
      c.fillRect(0, 0, W, 34);
      c.fillRect(0, H - 34, W, 34);
      c.fillStyle = '#1ee3ff';
      c.fillRect(0, 34, W, 12);
      c.fillRect(0, H - 46, W, 12);
      c.font = '250px Bungee, sans-serif';
      c.textBaseline = 'middle';
      c.fillStyle = '#f2f2f2';
      c.textAlign = 'right';
      c.fillText('ANTHONY', W / 2 - 430, H / 2 + 10, 1500);
      c.fillStyle = '#ff8a1f';
      c.textAlign = 'left';
      c.fillText('BALDOCEDA', W / 2 + 430, H / 2 + 10, 1500);
      // la cara en un círculo con aro naranja
      const R = 360;
      c.fillStyle = '#ff8a1f';
      c.beginPath();
      c.arc(W / 2, H / 2, R + 28, 0, Math.PI * 2);
      c.fill();
      c.save();
      c.beginPath();
      c.arc(W / 2, H / 2, R, 0, Math.PI * 2);
      c.clip();
      if (cara) c.drawImage(cara, W / 2 - R, H / 2 - R, R * 2, R * 2);
      else {
        c.fillStyle = '#262a33';
        c.fillRect(W / 2 - R, H / 2 - R, R * 2, R * 2);
      }
      c.restore();
    });
    const img = new Image();
    img.onload = () => {
      cara = img;
      principal.redibujar();
    };
    img.src = caraTifo;
    // las fuentes pueden cargar después: se vuelve a pintar para que salga en Bungee
    document.fonts?.ready.then(() => principal.redibujar());
    enTribuna(principal.tex, 0, -HW - 9, 0, 17, 26, 76, 8.5, 24);
    enTribuna(principal.tex, 0, HW + 9, Math.PI, 12, 18, 70, 5, 17.5); // y en la tribuna de enfrente

    // tribunas de los arcos: DEGGY gigante
    // solo las letras, sin fondo: alrededor se ve la hinchada
    const deggy = texturaMosaico(3072, 720, (c) => {
      c.font = '470px Bungee, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.lineWidth = 16;
      c.strokeStyle = '#14161a';
      c.strokeText('DEGGY', 1536 + 22, 380 + 18, 2900);
      c.fillStyle = '#1ee3ff';
      c.fillText('DEGGY', 1536 + 22, 380 + 18, 2900);
      c.strokeText('DEGGY', 1536, 380, 2900);
      c.fillStyle = '#ff8a1f';
      c.fillText('DEGGY', 1536, 380, 2900);
    });
    document.fonts?.ready.then(() => deggy.redibujar());
    enTribuna(deggy.tex, -HL - 9, 0, Math.PI / 2, 13, 20, 56, 5, 18);
    enTribuna(deggy.tex, HL + 9, 0, -Math.PI / 2, 13, 20, 56, 5, 18);
  }

  // La tribuna "salta" con el gol.
  festejo(seg = 4) {
    this.saltoTribuna = seg;
  }

  actualizar(dt: number) {
    // flameo: la tela se ondula más lejos del asta
    this.tBandera += dt;
    for (const b of this.banderas) {
      const pos = b.malla.geometry.attributes.position as THREE.BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const x = b.base[i];
        const k = x / 2.6;
        arr[i + 2] = b.base[i + 2] + Math.sin(this.tBandera * 7 - x * 2.4 + b.fase) * 0.32 * k;
        arr[i + 1] = b.base[i + 1] - k * k * 0.25 + Math.sin(this.tBandera * 5 + x * 1.7 + b.fase) * 0.06 * k;
      }
      pos.needsUpdate = true;
    }
    this.tLed += dt;
    if (this.tLed > 7) {
      this.tLed = 0;
      this.pasoLed++;
      this.pintarLed();
    }
    if (this.saltoTribuna > 0) {
      this.saltoTribuna -= dt;
      const o = Math.sin(performance.now() / 70) > 0 ? 0.012 : 0;
      for (const t of this.tribunas) t.offset.y = o;
    }
  }
}
