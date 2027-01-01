import type { ComponentType } from 'react';

export type DockProps = {
  items: { name: string; title: string; Icon: ComponentType<{ size?: number; color?: string; filled?: boolean }> }[];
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

/** Ogni scheda conserva la sua direzione di lettura. Misure in punti logici. */
export function createDockScrollTracker() {
  let last = 0;
  let travel = 0;
  let compact = false;

  return {
    resume() {
      travel = 0;
      return compact;
    },
    update(offset: number, maxOffset: number): boolean | null {
      // I rimbalzi elastici oltre gli estremi non sono cambi di direzione.
      const y = Math.max(0, Math.min(offset, maxOffset));
      const delta = y - last;
      last = y;
      if (!delta) return null;
      travel = travel * delta < 0 ? delta : travel + delta;

      // Bastano pochi punti per richiamare le etichette mentre si risale.
      if (delta < 0 && (travel <= -12 || y <= 2)) compact = false;
      else if (travel >= 24 && y >= 32) compact = true;
      else return null;
      travel = 0;
      return compact;
    },
  };
}

/** Margine utile sulla prima scheda, anche durante il rimbalzo della lente. */
export function lensStretch(viewport: number, dock: number, cell: number, small: boolean) {
  const available = Math.max(0, viewport - dock + edge * 2 - 6);
  return { x: 1 + Math.min(small ? 0.39 : 0.3, available / cell), y: small ? 1.24 : 1.23 };
}
