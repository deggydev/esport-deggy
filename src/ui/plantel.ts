import type { DatosJugador, Equipo } from '../datos/tipos';
import { datos, guardar } from '../nucleo/guardado';
import { FORMACIONES } from '../datos/equipos';

// Plantel ordenado de un equipo: los 11 primeros son titulares, en el orden de los puestos de la formación.
export function plantelOrdenado(eq: Equipo, conCreado: boolean): DatosJugador[] {
  const base = [...eq.plantel];
  const creado = conCreado ? datos.creados.find((c) => c.id === datos.creadoActivo) : undefined;
  if (creado) base.push(creado);
  const orden = datos.config.orden[eq.id];
  let lista: DatosJugador[];
  if (orden && orden.length) {
    const porId = new Map(base.map((j) => [j.id, j]));
    lista = orden.map((id) => porId.get(id)).filter((j): j is DatosJugador => !!j);
    for (const j of base) if (!lista.includes(j)) lista.push(j);
  } else lista = base;
  // el jugador creado entra de titular en su posición si todavía no está
  if (creado && lista.indexOf(creado) > 10) {
    const form = FORMACIONES[datos.config.formacion] ?? FORMACIONES['4-4-2'];
    let slot = form.findIndex((p, i) => p.pos === creado.pos && lista[i] && !lista[i].creado);
    if (slot < 0) slot = 10;
    const iCreado = lista.indexOf(creado);
    [lista[slot], lista[iCreado]] = [lista[iCreado], lista[slot]];
  }
  return lista;
}

export function guardarOrden(eq: Equipo, lista: DatosJugador[]) {
  datos.config.orden[eq.id] = lista.map((j) => j.id);
  guardar();
}
