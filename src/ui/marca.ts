import { h, capa } from './dom';
import { audio } from '../nucleo/audio';
import { narrador } from '../juego/narrador';
import { tecla } from '../nucleo/entrada';

// Emblema de eSport Deggy: escudo angular con una "D" cuyo hueco es un parche de pelota y líneas de velocidad.
const ESCUDO = 'M16 10 H104 L112 20 V66 L60 114 L8 66 V20 Z';
function piezasEscudo(fondo: string): string {
  return `<path class="hex" d="${ESCUDO}" fill="${fondo}" stroke="#ff8a1f" stroke-width="7" stroke-linejoin="miter"/>
  <polygon class="franja" points="22,20 98,20 94,27 26,27" fill="#1ee3ff"/>
  <polygon class="vel" points="20,40 32,40 28,46 16,46" fill="#1ee3ff"/>
  <polygon class="vel" points="18,52 32,52 28,58 14,58" fill="#1ee3ff"/>
  <path class="letra" d="M38 33 H60 C78 33 88 45 88 59 C88 73 78 85 60 85 H38 Z" fill="#ff8a1f"/>
  <polygon class="parche" points="61,48 72,56 68,69 54,69 50,56" fill="#14161a"/>
  <polygon class="parche2" points="61,53 67,57.5 65,65 57,65 55,57.5" fill="#f2f2f2"/>
  <polygon class="punta" points="48,96 60,106 72,96 72,100 60,110 48,100" fill="#ff8a1f"/>`;
}
export function svgMarca(tam = 120, trazo = true): string {
  return `<svg class="emblema" width="${tam}" height="${tam}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
  ${piezasEscudo(trazo ? '#0b0c0f' : '#14161a')}
</svg>`;
}

// Logo grande de la intro (un solo SVG): escudo a la izquierda y "eSPORT / DEGGY" a la derecha, con barra y lema.
function svgIntro(): string {
  // pelota plana: blanca con parches negros recortados por el círculo
  const pelota = `<clipPath id="bolaCorte"><circle r="30"/></clipPath>
    <circle r="30" fill="#f2f2f2"/>
    <g clip-path="url(#bolaCorte)" fill="#0b0c0f">
      <polygon points="0,-10 9.5,-3 6,8 -6,8 -9.5,-3"/>
      <polygon points="0,-34 11,-26 0,-19 -11,-26"/><polygon points="27,-16 35,-2 24,-2 20,-11"/>
      <polygon points="21,20 26,32 14,34 12,22"/><polygon points="-21,20 -12,22 -14,34 -26,32"/>
      <polygon points="-27,-16 -20,-11 -24,-2 -35,-2"/>
    </g>
    <circle r="30" fill="none" stroke="#0b0c0f" stroke-width="3"/>`;
  return `<svg class="intro-svg" viewBox="-10 -10 930 320" xmlns="http://www.w3.org/2000/svg">
  <defs><clipPath id="corteTexto"><text x="300" y="222" font-family="Bungee" font-size="150" textLength="600" lengthAdjust="spacingAndGlyphs" transform="skewX(-8)">DEGGY</text></clipPath></defs>
  <g transform="translate(0 6) scale(2.4)"><g class="i-escudo">${piezasEscudo('#0b0c0f')}</g></g>
  <g transform="skewX(-8)">
    <g class="i-sport">
      <text x="316" y="96" font-family="Bungee" font-size="80" fill="#f2f2f2" textLength="590" lengthAdjust="spacing"><tspan font-family="Chakra Petch" font-weight="700">e</tspan>SPORT</text>
    </g>
    <g class="i-deggy">
      <text class="sombra2" x="310" y="232" font-family="Bungee" font-size="150" fill="#0b0c0f" textLength="600" lengthAdjust="spacingAndGlyphs">DEGGY</text>
      <text class="sombra" x="306" y="228" font-family="Bungee" font-size="150" fill="#1ee3ff" textLength="600" lengthAdjust="spacingAndGlyphs">DEGGY</text>
      <text x="300" y="222" font-family="Bungee" font-size="150" fill="#ff8a1f" textLength="600" lengthAdjust="spacingAndGlyphs">DEGGY</text>
    </g>
  </g>
  <g clip-path="url(#corteTexto)"><polygon class="i-brillo" points="0,60 40,60 0,240 -40,240" fill="#ffffff" opacity="0.55"/></g>
  <rect class="i-barra" x="266" y="250" width="540" height="9" fill="#ff8a1f"/>
  <rect class="i-barra2" x="814" y="250" width="70" height="9" fill="#1ee3ff"/>
  <text class="i-lema" x="266" y="292" font-family="Chakra Petch" font-weight="700" font-size="24" fill="#f2f2f2" letter-spacing="11">SE VIVE EN LA CANCHA</text>
  <g transform="translate(146 145)"><g class="i-pelota"><g class="i-gira">${pelota}</g></g></g>
  <g transform="translate(146 145)"><circle class="i-onda" r="40" fill="none" stroke="#ff8a1f" stroke-width="6"/></g>
</svg>`;
}

// Logotipo completo: emblema + "eSPORT DEGGY".
export function logoSportDeggy(tam = 64) {
  const em = h('span', { class: 'logo-emblema' });
  em.innerHTML = svgMarca(tam, false);
  return h('div', { class: 'logo-sd', style: { fontSize: `${tam * 0.62}px` } }, em,
    h('div', { class: 'logo-texto' }, h('span', { class: 'sport' }, h('i', {}, 'e'), 'SPORT'), h('span', { class: 'deggy' }, 'DEGGY')),
  );
}

// Ícono de la pestaña del navegador.
export function ponerFavicon() {
  const l = document.createElement('link');
  l.rel = 'icon';
  l.href = 'data:image/svg+xml,' + encodeURIComponent(svgMarca(64, false));
  document.head.append(l);
}

// Pantalla "presiona ENTER" + intro de marca con sonido. Llama a alTerminar al acabar.
export function introMarca(alTerminar: () => void): (dt: number) => void {
  const raiz = h('div', { class: 'intro-marca' });
  const empezar = h('div', { class: 'intro-empezar' },
    h('div', { class: 'deggy-labs' }, h('span', { class: 'sport' }, h('i', {}, 'e'), 'SPORT'), ' ', h('span', { class: 'deggy' }, 'DEGGY')),
    h('div', { class: 'creado-por' }, 'Una app creada por Deggy Labs'),
    h('div', { class: 'parpadea' }, 'PRESIONA ENTER O HAZ CLIC'),
  );
  raiz.append(empezar);
  capa().append(raiz);

  // mientras dura la intro, ENTER y ESPACIO no deben activar el botón del menú de atrás
  (document.activeElement as HTMLElement | null)?.blur?.();
  const bloquear = (e: KeyboardEvent) => {
    if (['Enter', 'NumpadEnter', 'Space', 'Escape'].includes(e.code)) e.preventDefault();
  };
  window.addEventListener('keydown', bloquear, true);
  window.addEventListener('keyup', bloquear, true);
  let fase: 'espera' | 'intro' | 'fin' = 'espera';
  let t = 0;
  const terminar = () => {
    if (fase === 'fin') return;
    fase = 'fin';
    raiz.classList.add('salir');
    setTimeout(() => {
      raiz.remove();
      window.removeEventListener('keydown', bloquear, true);
      window.removeEventListener('keyup', bloquear, true);
    }, 450);
    alTerminar();
  };
  const arrancar = () => {
    if (fase !== 'espera') return;
    fase = 'intro';
    t = 0;
    audio.iniciar();
    audio.firmaMarca();
    setTimeout(() => audio.patada(0.9), 520); // el chute de la pelota que entra al escudo
    setTimeout(() => narrador.firma('eSport Deggy'), 1450);
    empezar.remove();
    const escena = h('div', { class: 'intro-escena' });
    escena.innerHTML = svgIntro();
    // chispas que salen disparadas en el golpe
    const chispas = h('div', { class: 'intro-chispas' });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + Math.random() * 0.3;
      const d = 260 + Math.random() * 380;
      const c = h('i', {});
      c.style.cssText = `--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d * 0.6}px;background:${i % 3 ? '#ff8a1f' : i % 2 ? '#1ee3ff' : '#f2f2f2'};animation-delay:${1.45 + Math.random() * 0.08}s`;
      chispas.append(c);
    }
    raiz.append(
      h('div', { class: 'intro-rayo r1' }),
      h('div', { class: 'intro-rayo r2' }),
      h('div', { class: 'intro-rayo r3' }),
      chispas,
      escena,
      h('div', { class: 'intro-pie' }, 'UNA APP CREADA POR DEGGY LABS'),
      h('div', { class: 'destello' }),
    );
    raiz.classList.add('animando');
  };
  raiz.addEventListener('click', () => (fase === 'espera' ? arrancar() : terminar()));

  return (dt: number) => {
    if (fase === 'espera') {
      if (tecla.pulsada('Enter') || tecla.pulsada('NumpadEnter') || tecla.pulsada('Space')) arrancar();
      return;
    }
    if (fase !== 'intro') return;
    t += dt;
    // ESC o ENTER saltan la intro (después de un momento, para no saltarla sin querer)
    if (t > 0.6 && (tecla.pulsada('Escape') || tecla.pulsada('Enter') || tecla.pulsada('Space'))) terminar();
    if (t > 4.6) terminar();
  };
}
