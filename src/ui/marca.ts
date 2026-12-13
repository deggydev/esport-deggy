import { h, capa } from './dom';
import { audio } from '../nucleo/audio';
import { narrador } from '../juego/narrador';
import { tecla } from '../nucleo/entrada';

// Emblema de eSport Deggy: hexágono con una "D" cuyo hueco es un parche de pelota.
export function svgMarca(tam = 120, trazo = true): string {
  return `<svg class="emblema" width="${tam}" height="${tam}" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
  <polygon class="hex" points="60,6 107,33 107,87 60,114 13,87 13,33" fill="${trazo ? 'none' : '#14161a'}" stroke="#ff8a1f" stroke-width="8" stroke-linejoin="round"/>
  <path class="letra" d="M38 32 H62 C82 32 92 45 92 60 C92 75 82 88 62 88 H38 Z" fill="#ff8a1f"/>
  <polygon class="parche" points="62,46 75,55 70,70 54,70 49,55" fill="#14161a"/>
  <polygon class="parche2" points="62,51 70,57 67,66 57,66 54,57" fill="#f2f2f2"/>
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
    setTimeout(() => narrador.firma('eSport Deggy'), 1450);
    empezar.remove();
    const em = h('div', { class: 'intro-emblema' });
    em.innerHTML = svgMarca(170);
    raiz.append(
      h('div', { class: 'barrido' }),
      em,
      h('div', { class: 'intro-titulo' }, h('span', { class: 'sport' }, h('i', {}, 'e'), 'SPORT'), h('span', { class: 'deggy' }, 'DEGGY')),
      h('div', { class: 'intro-lema' }, 'SE VIVE EN LA CANCHA'),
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
