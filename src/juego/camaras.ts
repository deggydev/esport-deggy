import * as THREE from 'three';
import { clamp } from '../nucleo/util';
import { HL } from './cancha';

export type ModoCamara = 'tv' | 'aerea' | 'cerca';
export const NOMBRE_CAMARA: Record<ModoCamara, string> = { tv: 'Transmisión', aerea: 'Aérea', cerca: 'Detrás del jugador' };

// Cámara del partido. En modo "libre" la mueve la cinemática o la repetición.
export class Camaras {
  cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 900);
  modo: ModoCamara = 'tv';
  libre = false;
  pos = new THREE.Vector3(0, 20, 45);
  mira = new THREE.Vector3();
  fov = 30;
  zoom = 1; // + / - en el teclado
  private temblor = 0;

  siguiente() {
    const orden: ModoCamara[] = ['tv', 'aerea', 'cerca'];
    this.modo = orden[(orden.indexOf(this.modo) + 1) % orden.length];
  }

  sacudir(s = 0.4) {
    this.temblor = s;
  }

  // Vector "adelante" en el piso (para traducir las flechas).
  ejes(): { adelante: THREE.Vector3; derecha: THREE.Vector3 } {
    const f = new THREE.Vector3();
    this.cam.getWorldDirection(f);
    f.y = 0;
    if (f.lengthSq() < 1e-4) f.set(0, 0, -1);
    f.normalize();
    const r = new THREE.Vector3(-f.z, 0, f.x);
    return { adelante: f, derecha: r };
  }

  seguir(dt: number, pelota: THREE.Vector3, jugador: THREE.Vector3 | null, dirAtaque: number) {
    if (this.libre) return this.aplicar(dt);
    const bx = pelota.x;
    const bz = pelota.z;
    const destino = new THREE.Vector3();
    const mira = new THREE.Vector3();
    let fov = 30;
    if (this.modo === 'tv') {
      // la pelota cerca del centro de la imagen, también junto a la banda de abajo
      destino.set(clamp(bx * 0.85, -42, 42), 17 + Math.min(4, pelota.y * 0.5), 42 + bz * 0.4);
      mira.set(clamp(bx, -HL + 4, HL - 4), 0.5, bz * 0.9 - 1);
      fov = 22 / this.zoom;
    } else if (this.modo === 'aerea') {
      destino.set(clamp(bx * 0.85, -38, 38), 52, bz * 0.4 + 30);
      mira.set(clamp(bx, -HL + 8, HL - 8), 0, bz * 0.7 - 2);
      fov = 40;
    } else {
      const ref = jugador ?? pelota;
      destino.set(ref.x - dirAtaque * 13, 7.5, ref.z * 0.85);
      mira.set(ref.x + dirAtaque * 10, 0.5, ref.z);
      fov = 46 / this.zoom;
    }
    const k = 1 - Math.exp(-3.2 * dt);
    this.pos.lerp(destino, k);
    this.mira.lerp(mira, 1 - Math.exp(-4.5 * dt));
    this.fov += (fov - this.fov) * k;
    this.aplicar(dt);
  }

  aplicar(dt: number) {
    this.cam.position.copy(this.pos);
    if (this.temblor > 0) {
      this.temblor -= dt;
      const s = this.temblor * 0.25;
      this.cam.position.x += (Math.random() - 0.5) * s;
      this.cam.position.y += (Math.random() - 0.5) * s;
    }
    this.cam.lookAt(this.mira);
    if (Math.abs(this.cam.fov - this.fov) > 0.01) {
      this.cam.fov = this.fov;
      this.cam.updateProjectionMatrix();
    }
  }

  // Coloca la cámara de golpe (cortes de cinemática).
  cortar(pos: THREE.Vector3, mira: THREE.Vector3, fov = this.fov) {
    this.pos.copy(pos);
    this.mira.copy(mira);
    this.fov = fov;
    this.aplicar(0);
  }
}
