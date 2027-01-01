import type { ReactNode } from 'react';

// Il prototipo WebGL è riservato all'anteprima web.
export function Atelier({ children }: { title: string; rail?: number; children: ReactNode }) {
  return <>{children}</>;
}
