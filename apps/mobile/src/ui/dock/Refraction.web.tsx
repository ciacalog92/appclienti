import { useEffect, useId, useState, type ReactNode } from 'react';

// La mappa dei vettori si calcola una volta. Il centro resta neutro, la curvatura
// cresce verso il bordo arrotondato. Il filtro opera solo sulla copia delle icone.
function displacement() {
  const canvas = document.createElement('canvas');
  const w = canvas.width = 120;
  const h = canvas.height = 96;
  const context = canvas.getContext('2d');
  if (!context) return;
  const pixels = context.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - w / 2;
      const py = y + 0.5 - h / 2;
      const dx = Math.sign(px) * Math.max(0, Math.abs(px) - (w - h) / 2);
      const radius = Math.hypot(dx, py) / (h / 2);
      const t = Math.min(1, Math.max(0, (radius - 0.32) / 0.68));
      const strength = t * t * (3 - 2 * t);
      const i = (y * w + x) * 4;
      pixels.data[i] = 128 - (dx / (h / 2)) * strength * 123;
      pixels.data[i + 1] = 128 - (py / (h / 2)) * strength * 28;
      pixels.data[i + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  return canvas.toDataURL();
}

export function Refraction({ children, className }: { children: ReactNode; className: string }) {
  const id = 'bt' + useId().replace(/[^a-zA-Z0-9]/g, '');
  const [map, setMap] = useState<string>();
  useEffect(() => { setMap(displacement()); }, []);
  return (
    <>
      {map && (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
          <defs>
            <filter id={id} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
              <feImage href={map} preserveAspectRatio="none" result="normal" />
              <feDisplacementMap in="SourceGraphic" in2="normal" scale="12" xChannelSelector="R" yChannelSelector="G" result="outer" />
              <feDisplacementMap in="SourceGraphic" in2="normal" scale="1" xChannelSelector="R" yChannelSelector="G" result="inner" />
              <feDisplacementMap in="SourceGraphic" in2="normal" scale="6" xChannelSelector="R" yChannelSelector="G" result="main" />
              <feFlood floodColor="#ec853d" floodOpacity=".73" />
              <feComposite in2="outer" operator="in" result="warm" />
              <feFlood floodColor="#009dff" floodOpacity=".9" />
              <feComposite in2="inner" operator="in" result="cool" />
              <feMerge>
                <feMergeNode in="warm" />
                <feMergeNode in="cool" />
                <feMergeNode in="main" />
              </feMerge>
            </filter>
          </defs>
        </svg>
      )}
      <div className={className} style={map ? { filter: 'url(#' + id + ')' } : undefined}>{children}</div>
    </>
  );
}
