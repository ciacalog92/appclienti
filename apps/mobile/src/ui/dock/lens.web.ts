import { DOCK_HEIGHT, ICON_Y, LABEL_Y, LENS_HEIGHT, ZOOM, type DockGeometry } from './model';

/**
 * La lente è disegnata su canvas, pixel per pixel: un filtro SVG su Safari può
 * sgranare o non comparire. Si prepara una volta la striscia delle schede già
 * ingrandite, ognuna sul proprio centro; a ogni fotogramma la lente ne mostra la
 * parte che ha sotto e piega la luce vicino al bordo, un po' di più per il blu e
 * un po' di meno per il rosso. Da lì nascono i riflessi colorati.
 */
type RGB = readonly [number, number, number];

/** Spessore del bordo curvo e spostamento massimo della luce, in punti. */
const BEVEL = 14;
const DEPTH = 20;
const DISPERSION: RGB = [0.84, 1, 1.18];

/** I nomi crescono meno delle icone: a lente ferma restano fuori dal bordo curvo. */
const LABEL_ZOOM = 1.12;
const LABEL_ROOM = 36;

/** Il contenuto della lente alla sua altezza piena: copertura da 0 a 255. */
type Strip = { cover: Uint8Array; width: number; height: number; left: number };

function trace(ctx: CanvasRenderingContext2D, svg: SVGSVGElement) {
  const num = (el: Element, name: string) => Number(el.getAttribute(name) ?? 0);
  svg.querySelectorAll('path, rect, circle').forEach((el) => {
    let path: Path2D;
    if (el.tagName === 'path') path = new Path2D(el.getAttribute('d') ?? '');
    else {
      path = new Path2D();
      if (el.tagName === 'circle') path.arc(num(el, 'cx'), num(el, 'cy'), num(el, 'r'), 0, Math.PI * 2);
      else {
        const [x, y, w, h, r] = ['x', 'y', 'width', 'height', 'rx'].map((name) => num(el, name));
        path.moveTo(x + r, y);
        path.arcTo(x + w, y, x + w, y + h, r);
        path.arcTo(x + w, y + h, x, y + h, r);
        path.arcTo(x, y + h, x, y, r);
        path.arcTo(x, y, x + w, y, r);
        path.closePath();
      }
    }
    ctx.stroke(path);
  });
}

function drawStrip(tabs: HTMLElement[], g: DockGeometry, dpr: number): Strip | null {
  const left = g.lens;
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.ceil((g.width + left * 2) * dpr);
  const height = canvas.height = Math.round(LENS_HEIGHT * dpr);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const y = (v: number) => (v - DOCK_HEIGHT / 2) * ZOOM + LENS_HEIGHT / 2;
  tabs.forEach((tab, i) => {
    const svg = tab.querySelector('svg');
    const label = tab.querySelector('span');
    if (!svg || !label) return;
    const size = Number(svg.getAttribute('width') ?? 24) * ZOOM;
    const x = left + g.centre(i);
    ctx.setTransform(dpr * size / 24, 0, 0, dpr * size / 24, dpr * (x - size / 2), dpr * (y(ICON_Y) - size / 2));
    ctx.lineWidth = 1.8;
    ctx.lineCap = ctx.lineJoin = 'round';
    trace(ctx, svg);
    const font = getComputedStyle(label);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const text = label.textContent ?? '';
    const write = (zoom: number) => { ctx.font = `600 ${parseFloat(font.fontSize) * zoom}px ${font.fontFamily}`; };
    write(1);
    write(Math.min(LABEL_ZOOM, Math.max(1, (g.lens - LABEL_ROOM) / ctx.measureText(text).width)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y(LABEL_Y) - 1);
  });
  const pixels = ctx.getImageData(0, 0, width, height).data;
  const cover = new Uint8Array(width * height);
  for (let i = 0; i < cover.length; i++) cover[i] = pixels[i * 4 + 3];
  return { cover, width, height, left };
}

export function createLens(canvas: HTMLCanvasElement, tabs: HTMLElement[], g: DockGeometry, ink: RGB, paper: RGB) {
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const ctx = canvas.getContext('2d');
  const strip = drawStrip(tabs, g, dpr);
  if (!ctx || !strip) return null;
  const w = canvas.width = Math.round(g.lens * dpr);
  const h = canvas.height = strip.height;
  const image = ctx.createImageData(w, h);
  const out = new Uint32Array(image.data.buffer);

  // Per ogni punto della lente: 0 fuori, 1 al centro (nessuna piega), 2 sul bordo.
  const zone = new Uint8Array(w * h);
  // Spostamento dei tre colori sul bordo, calcolato una volta sola.
  const shift = new Float32Array(w * h * 6);
  const radius = h / 2;
  const half = (w - h) / 2;
  for (let py = 0, i = 0; py < h; py++) {
    for (let px = 0; px < w; px++, i++) {
      const ox = px + 0.5 - w / 2;
      const oy = py + 0.5 - h / 2;
      const dx = Math.sign(ox) * Math.max(0, Math.abs(ox) - half);
      const reach = Math.hypot(dx, oy);
      const inside = radius - reach;
      if (inside <= 0) continue;
      const t = 1 - inside / (BEVEL * dpr);
      if (t <= 0) { zone[i] = 1; continue; }
      zone[i] = 2;
      const nx = dx / reach;
      const ny = oy / reach;
      // Profilo di un bordo tondo. Sopra e sotto la lente è quasi piatta.
      const bend = DEPTH * dpr * (1 - Math.sqrt(1 - t * t)) * (0.2 + 0.8 * Math.abs(nx));
      for (let c = 0; c < 3; c++) {
        shift[i * 6 + c * 2] = -nx * bend * DISPERSION[c];
        shift[i * 6 + c * 2 + 1] = -ny * bend * DISPERSION[c];
      }
    }
  }

  const { cover, width: sw, height: sh } = strip;
  const solid = (255 << 24) | (ink[2] << 16) | (ink[1] << 8) | ink[0];
  const at = (x: number, y: number) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    if (x0 < 0 || y0 < 0 || x0 >= sw - 1 || y0 >= sh - 1) return 0;
    const fx = x - x0;
    const fy = y - y0;
    const k = y0 * sw + x0;
    const top = cover[k] + (cover[k + 1] - cover[k]) * fx;
    const low = cover[k + sw] + (cover[k + sw + 1] - cover[k + sw]) * fx;
    return top + (low - top) * fy;
  };

  /** Disegna la lente con il centro a x punti dall'inizio della barra. */
  return function draw(x: number) {
    const from = (strip.left + x) * dpr - w / 2;
    const whole = Math.round(from);
    for (let py = 0, i = 0; py < h; py++) {
      for (let px = 0; px < w; px++, i++) {
        const z = zone[i];
        if (!z) continue;
        if (z === 1) {
          const sx = whole + px;
          const a = sx >= 0 && sx < sw ? cover[py * sw + sx] : 0;
          out[i] = a ? ((a << 24) | (solid & 0xffffff)) >>> 0 : 0;
          continue;
        }
        const k = i * 6;
        const r = at(from + px + shift[k], py + shift[k + 1]);
        const gr = at(from + px + shift[k + 2], py + shift[k + 3]);
        const b = at(from + px + shift[k + 4], py + shift[k + 5]);
        const a = Math.max(r, gr, b);
        out[i] = a < 1 ? 0 : ((a << 24)
          | ((paper[2] + (ink[2] - paper[2]) * b / a) << 16)
          | ((paper[1] + (ink[1] - paper[1]) * gr / a) << 8)
          | (paper[0] + (ink[0] - paper[0]) * r / a)) >>> 0;
      }
    }
    ctx.putImageData(image, 0, 0);
  };
}
