import { motor } from './motor';

// Graba lo que se ve en la cancha (canvas 3D) con una franja de marca encima, para compartir el gol.
class Grabador {
  private cv = document.createElement('canvas');
  private ctx = this.cv.getContext('2d')!;
  private rec: MediaRecorder | null = null;
  private trozos: Blob[] = [];
  private t0 = 0;
  activo = false;
  rotulo = ''; // texto grande abajo (por ejemplo "¡GOL BENCHIPS!")
  pie = '';

  get soportado() {
    return typeof MediaRecorder !== 'undefined' && 'captureStream' in this.cv;
  }

  private tipo(): string {
    const ops = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    return ops.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
  }

  empezar(pie: string) {
    if (!this.soportado || this.activo) return;
    this.cv.width = 1280;
    this.cv.height = 720;
    this.trozos = [];
    this.rotulo = '';
    this.pie = pie;
    const tipo = this.tipo();
    this.rec = new MediaRecorder(this.cv.captureStream(30), tipo ? { mimeType: tipo, videoBitsPerSecond: 6_000_000 } : undefined);
    this.rec.ondataavailable = (e) => e.data.size && this.trozos.push(e.data);
    this.rec.start(250);
    this.t0 = performance.now();
    this.activo = true;
  }

  // Se llama justo después de dibujar la escena: copia el cuadro y le pone la marca.
  cuadro() {
    if (!this.activo) return;
    const c = this.ctx;
    const src = motor.renderer.domElement;
    const W = this.cv.width;
    const H = this.cv.height;
    // recorte centrado a 16:9
    const r = Math.min(src.width / W, src.height / H);
    const sw = W * r;
    const sh = H * r;
    c.drawImage(src, (src.width - sw) / 2, (src.height - sh) / 2, sw, sh, 0, 0, W, H);
    c.fillStyle = '#0b0c0f';
    c.fillRect(24, 22, 250, 44);
    c.fillStyle = '#ff8a1f';
    c.fillRect(24, 22, 6, 44);
    c.font = '26px Bungee, sans-serif';
    c.fillStyle = '#f2f2f2';
    c.textBaseline = 'middle';
    c.fillText('eSPORT DEGGY', 42, 45);
    if (this.pie) {
      c.font = '600 20px "Chakra Petch", sans-serif';
      const w = c.measureText(this.pie).width + 36;
      c.fillStyle = '#0b0c0fd9';
      c.fillRect(W - w - 24, 22, w, 44);
      c.fillStyle = '#f2f2f2';
      c.fillText(this.pie, W - w - 6, 45);
    }
    if (this.rotulo) {
      c.font = '86px Bungee, sans-serif';
      c.textAlign = 'center';
      const w = c.measureText(this.rotulo).width + 80;
      c.fillStyle = '#ff8a1f';
      c.fillRect((W - w) / 2, H - 170, w, 120);
      c.fillStyle = '#1ee3ff';
      c.fillRect((W - w) / 2, H - 50, w, 8);
      c.fillStyle = '#14161a';
      c.fillText(this.rotulo, W / 2, H - 108);
      c.textAlign = 'left';
    }
  }

  // Termina y entrega el video (null si no grabó nada).
  terminar(): Promise<Blob | null> {
    const rec = this.rec;
    this.activo = false;
    if (!rec || rec.state === 'inactive') return Promise.resolve(null);
    return new Promise((ok) => {
      rec.onstop = () => ok(this.trozos.length ? new Blob(this.trozos, { type: rec.mimeType || 'video/webm' }) : null);
      rec.stop();
    });
  }

  cancelar() {
    if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    this.activo = false;
  }

  get segundos() {
    return (performance.now() - this.t0) / 1000;
  }
}

export const grabador = new Grabador();
