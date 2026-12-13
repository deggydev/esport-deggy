import type { Partido } from './partido';
import type { Jugador } from './jugador';
import { HL, HW, ARCO_MEDIO, ARCO_ALTO, AREA_FONDO, AREA_MEDIO, RADIO_PELOTA as R, arcoRivalX } from './cancha';
import { narrador } from './narrador';
import { audio } from '../nucleo/audio';
import { h } from '../ui/dom';
import { PenalEstelar } from './penalEstelar';

// Modos de balón parado: tanda de penales (5 por lado y muerte súbita), desafío de tiros libres (5 intentos)
// y Penal Estelar (un penal con todas las marcas).
export type TipoSerie = 'penales' | 'libres' | 'estelar';

const azar = (a: number, b: number) => a + Math.random() * (b - a);

export class Serie {
  private turnoEq = 0;
  private resultados: boolean[][] = [[], []];
  private t = 0;
  private resuelto = false;
  private tEspera = 0;
  private fin = false;
  private panel: HTMLElement;
  private pateadores: Jugador[][] = [[], []];
  private atajadasAntes = 0;
  readonly intentos: number;
  private estelar: PenalEstelar | null = null;

  constructor(private p: Partido, readonly tipo: TipoSerie) {
    // orden de pateadores: los mejores rematadores primero (sin arqueros)
    for (const eq of [0, 1]) this.pateadores[eq] = p.equipos[eq].jugadores.filter((j) => !j.arquero).sort((a, b) => b.d.tiro - a.d.tiro);
    this.intentos = tipo === 'estelar' ? 1 : 5;
    this.panel = h('div', { class: 'tanda-hud' });
    if (tipo !== 'estelar') p.hud.raiz.append(this.panel);
    else this.estelar = new PenalEstelar(p, () => this.preparar());
  }

  get conPanel() {
    return this.estelar;
  }

  empezar() {
    this.p.equipos[0].goles = 0;
    this.p.equipos[1].goles = 0;
    this.p.hud.marcador(this.p);
    if (this.estelar) {
      // la cancha ya armada para el penal, pero primero la intro con las marcas
      const pat = this.pateadores[0][0];
      this.p.parado.prepararPenal(0, pat, { pateador: pat, tanda: true });
      this.p.fase = 'juego';
      this.estelar.empezar();
      return;
    }
    narrador.decirTexto(this.tipo === 'penales' ? 'Se define todo en la tanda de penales. Cinco por lado.' : 'Desafío de tiros libres: cinco intentos para clavarla.', 3);
    this.pintar();
    this.preparar();
  }

  private preparar() {
    const p = this.p;
    this.t = 0;
    this.resuelto = false;
    this.tEspera = 0;
    p.hud.quitarAviso();
    for (const j of p.todos) {
      j.estadoForzado = null;
      if (j.estado !== 'libre') j.cambiar('libre');
      j.vel.set(0, 0, 0);
    }
    this.atajadasAntes = p.equipos[this.tipo === 'penales' ? 1 - this.turnoEq : 1].stats.atajadas;
    if (this.tipo !== 'libres') {
      const eq = this.turnoEq;
      const lista = this.pateadores[eq];
      const pateador = lista[this.resultados[eq].length % lista.length];
      p.parado.prepararPenal(eq, pateador, { pateador, tanda: true });
    } else {
      // tiro libre en zona de remate, fuera del área, a 18–27 m del arco
      const gx = arcoRivalX(0);
      const g = Math.sign(gx);
      let x = 0;
      let z = 0;
      do {
        x = gx - g * azar(18, 27);
        z = azar(-13, 13);
      } while (Math.abs(x - gx) < AREA_FONDO + 1.5 && Math.abs(z) < AREA_MEDIO + 1);
      const lista = this.pateadores[0];
      p.parado.prepararLibreDirecto(0, x, z, lista[0], true);
    }
    this.pintar();
  }

  // Corre mientras la pelota va: decide gol, atajada o afuera, y pasa al siguiente.
  vigilar(dt: number) {
    const p = this.p;
    if (this.estelar?.enIntro) return this.estelar.intro(dt);
    p.simularFisica(dt);
    for (const j of p.campo) if (!j.arquero && j !== p.dueno && j.libre) j.mover(0, 0, 0, dt, p.pelota.pos);
    this.t += dt;
    if (this.resuelto) {
      this.tEspera += dt;
      if (this.tEspera > 3 && !this.fin) {
        this.tEspera = -99;
        p.pedirCortina(() => this.siguiente());
      }
      return;
    }
    const b = p.pelota.pos;
    const v = p.pelota.vel;
    const eqPatea = this.tipo === 'penales' ? this.turnoEq : 0;
    const gx = arcoRivalX(eqPatea);
    const g = Math.sign(gx);
    if (Math.abs(b.x) > HL + R && Math.sign(b.x) === g && Math.abs(b.z) < ARCO_MEDIO && b.y < ARCO_ALTO) return this.resolver(true, 'gol');
    if (Math.abs(b.x) > HL + R || Math.abs(b.z) > HW + R) return this.resolver(false, 'afuera');
    const arq = p.equipos[1 - eqPatea].arquero;
    if (p.dueno === arq) return this.resolver(false, 'atajada');
    // rechazo: la pelota vuelve hacia la cancha, o se frena
    if (this.t > 0.8 && (Math.sign(v.x) === -g || v.length() < 0.8)) return this.resolver(false, p.equipos[1 - eqPatea].stats.atajadas > this.atajadasAntes ? 'atajada' : 'afuera');
    if (this.t > 5) this.resolver(false, 'afuera');
  }

  private resolver(gol: boolean, como: 'gol' | 'atajada' | 'afuera') {
    const p = this.p;
    this.resuelto = true;
    const eq = this.tipo === 'penales' ? this.turnoEq : 0;
    this.resultados[eq].push(gol);
    const pateador = p.ultimoToque && p.ultimoToque.eq === eq ? p.ultimoToque : null;
    const arq = p.equipos[1 - eq].arquero;
    const nombre = pateador ? pateador.d.apellido : p.equipos[eq].datos.nombre;
    if (gol) {
      p.equipos[eq].goles++;
      audio.red();
      audio.grito(1.1, 4);
      p.estadio.festejo(3);
      if (pateador) pateador.cambiar('celebra');
      // los compañeros que esperan en la mitad saltan de alegría
      for (const j of p.equipos[eq].jugadores) if (j !== pateador && !j.arquero) j.modelo.clipEspera('salto');
      p.hud.aviso('¡GOL!', nombre, 'gol');
      narrador.decirTexto(this.tipo !== 'libres' ? `¡Adentro! No falla ${nombre}.` : `¡Golazo de tiro libre! La clavó ${nombre}.`, 4);
    } else if (como === 'atajada') {
      audio.grito(0.8, 2.5);
      p.hud.aviso('¡ATAJÓ!', arq.d.apellido, 'normal');
      narrador.decirTexto(`¡Lo tapó ${arq.d.apellido}! ¡Qué atajada!`, 4);
    } else {
      audio.lamento();
      p.hud.aviso('¡AFUERA!', nombre, 'rojo');
      narrador.decirTexto(`¡Se fue! ${nombre} no pudo.`, 4);
    }
    p.hud.marcador(p);
    this.pintar();
    if (this.estelar) {
      this.fin = true;
      this.estelar.resultado(gol, como, nombre, this.t);
      return;
    }
    if (this.terminada()) {
      this.fin = true;
      setTimeout(() => this.cerrar(), 2600);
    }
  }

  private terminada(): boolean {
    const [a, b] = this.resultados;
    if (this.tipo === 'libres') return a.length >= this.intentos;
    const ga = a.filter(Boolean).length;
    const gb = b.filter(Boolean).length;
    const n = this.intentos;
    if (a.length <= n && b.length <= n) {
      // ya no lo pueden alcanzar con los que les quedan
      if (ga + (n - a.length) < gb || gb + (n - b.length) < ga) return true;
      return a.length === n && b.length === n && ga !== gb;
    }
    // muerte súbita: después de cada par
    return a.length === b.length && ga !== gb;
  }

  private siguiente() {
    if (this.tipo === 'penales') this.turnoEq = 1 - this.turnoEq;
    this.preparar();
  }

  private cerrar() {
    const p = this.p;
    const [a, b] = this.resultados;
    const ga = a.filter(Boolean).length;
    const gb = b.filter(Boolean).length;
    p.fase = 'final';
    p.terminado = true;
    p.camaras.libre = false;
    audio.pito('final');
    let titulo: string;
    if (this.tipo === 'penales') {
      const gana = ga > gb ? 0 : 1;
      titulo = gana === 0 ? '¡GANASTE LA TANDA!' : 'PERDISTE LA TANDA';
      narrador.decirTexto(`¡Se terminó! ${p.equipos[gana].datos.nombre} gana la tanda ${Math.max(ga, gb)} a ${Math.min(ga, gb)}.`, 4);
      audio.grito(gana === 0 ? 1.2 : 0.5, 5);
    } else {
      titulo = `METISTE ${ga} DE ${this.intentos}`;
      narrador.decirTexto(ga >= 3 ? `¡Metiste ${ga} de ${this.intentos}! Eres un especialista.` : `Metiste ${ga} de ${this.intentos}. A seguir practicando.`, 4);
    }
    p.hud.final(p, titulo);
  }

  // Marcador de la tanda: un círculo por remate (verde = gol, rojo = fallado, vacío = falta patear).
  private pintar() {
    const p = this.p;
    this.panel.innerHTML = '';
    const filas = this.tipo === 'penales' ? [0, 1] : [0];
    const total = Math.max(this.intentos, this.resultados[0].length, this.resultados[1].length);
    this.panel.append(h('div', { class: 'tanda-titulo' }, this.tipo === 'penales' ? 'TANDA DE PENALES' : 'TIROS LIBRES'));
    for (const eq of filas) {
      const fila = h('div', { class: 'tanda-fila' + (eq === this.turnoEq && !this.fin ? ' turno' : '') }, h('b', {}, p.equipos[eq].datos.corto));
      for (let i = 0; i < total; i++) {
        const r = this.resultados[eq][i];
        fila.append(h('i', { class: r === undefined ? '' : r ? 'gol' : 'fallo' }));
      }
      this.panel.append(fila);
    }
  }

  destruir() {
    this.estelar?.destruir();
    this.panel.remove();
  }
}
