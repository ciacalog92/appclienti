import type { ComponentType } from 'react';

export type DockProps = {
  items: { name: string; title: string; Icon: ComponentType<{ size?: number; color?: string; filled?: boolean }> }[];
  /** Il profilo ha un pulsante separato e non seleziona nessuna scheda. */
  active: number;
  bottom: number;
  select: (index: number) => void;
};

/**
 * Misure della barra delle schede di iOS, prese da una registrazione su iPhone:
 * barra alta 62 a 21 punti dai bordi, selezione 88×54, lente 106×70.
 */
export const DOCK_HEIGHT = 62;
export const DOCK_MARGIN = 21;
export const DOCK_PAD = 4;
export const PILL_HEIGHT = DOCK_HEIGHT - DOCK_PAD * 2;
export const LENS_HEIGHT = 70;
/** La selezione è più larga del passo fra le schede. */
const OVERLAP = 9;
/** Oltre questa larghezza la barra resta centrata. */
const MAX_WIDTH = 420;
/** La lente è più larga della selezione di una misura fissa: resta nello schermo anche sui telefoni grandi. */
const LENS_GROW = 18;
/** Quanto la lente ingrandisce, e quanto si allarga la barra mentre la si tocca. */
export const ZOOM = 1.2;
export const SWELL = 0.042;
/** Centri di icona e nome, dall'alto della barra. */
export const ICON_Y = 24.5;
export const LABEL_Y = 46;

export function dockGeometry(viewport: number, count: number) {
  const width = Math.min(MAX_WIDTH, viewport - DOCK_MARGIN * 2);
  const pitch = (width - DOCK_PAD * 2 - OVERLAP) / count;
  const pill = pitch + OVERLAP;
  const centre = (i: number) => DOCK_PAD + pill / 2 + i * pitch;
  return { width, pitch, pill, lens: pill + LENS_GROW, centre, count };
}
export type DockGeometry = ReturnType<typeof dockGeometry>;

/** Corpo dei nomi: con Testo grande cresce, ma sugli schermi stretti i nomi non si toccano. */
export function labelSize(g: DockGeometry, senior: boolean) {
  return Math.min(senior ? 12.5 : 11, g.pitch * 0.168);
}

/** La scheda più vicina a un punto della barra. */
export function tabAt(x: number, g: DockGeometry) {
  return Math.min(g.count - 1, Math.max(0, Math.round((x - g.centre(0)) / g.pitch)));
}

/** La lente segue il dito e agli estremi cede appena, come un elastico. */
export function lensTarget(x: number, g: DockGeometry) {
  const first = g.centre(0);
  const last = g.centre(g.count - 1);
  const give = (d: number) => 7 * (1 - 1 / (1 + d / 40));
  if (x < first) return first - give(first - x);
  if (x > last) return last + give(x - last);
  return x;
}

/** La barra sta sempre in basso, sopra l'indicatore Home. */
export function dockBottom(insetBottom: number) {
  return insetBottom > 13 ? Math.max(12, insetBottom - 13) : 12;
}
