import type { ComponentType } from 'react';

export type DockProps = {
  items: { name: string; title: string; Icon: ComponentType<{ size?: number; color?: string }> }[];
  /** Il profilo ha un pulsante separato e non seleziona nessuna scheda. */
  active: number;
  bottom: number;
  select: (index: number) => void;
};

export const edge = 5;
export const toggleWidth = 44;
export const smallCell = 46;

export function dockWidth(viewport: number, count: number, small: boolean) {
  const available = viewport - (viewport < 360 ? 16 : 24);
  return Math.min(available, small ? smallCell * count + toggleWidth + edge * 2 : 520);
}

/** I centri delle schede hanno coordinate 0, 1, 2, … anche dopo il ridimensionamento. */
export function tabPosition(x: number, trackWidth: number, count: number) {
  return Math.min(count - 1, Math.max(0, (x * count) / trackWidth - 0.5));
}

export function axisFor(dx: number, dy: number) {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return null;
  return Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
}
