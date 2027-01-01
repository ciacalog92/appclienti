/// <reference types="expo/types" />
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { useWindowDimensions } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { scheme } from '../../theme/tokens';
import { createLens } from './lens.web';
import { dockGeometry, DOCK_HEIGHT, ICON_Y, labelSize, LABEL_Y, LENS_HEIGHT, lensTarget, PILL_HEIGHT, SWELL, tabAt, type DockProps } from './model';
import css from './glass.module.css';

/** Oltre questa distanza verticale dal dock il rilascio annulla la scelta. */
const ESCAPE = 96;
const FLAT = '(prefers-reduced-motion: reduce), (prefers-contrast: more), (forced-colors: active)';

type Spring = { at: number; v: number; to: number };
function step(s: Spring, stiffness: number, damping: number, dt: number) {
  // Passi brevi: la molla resta stabile anche se un fotogramma salta.
  for (let left = dt; left > 0; left -= 1 / 240) {
    const h = Math.min(left, 1 / 240);
    s.v += ((s.to - s.at) * stiffness - s.v * damping) * h;
    s.at += s.v * h;
  }
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * Barra delle schede in vetro, sempre ferma in basso. Toccandola si allarga
 * appena e dalla selezione si alza una lente che segue il dito, ingrandisce ogni
 * scheda sul posto e ne piega i bordi. La pagina si apre al rilascio.
 * Durante il gesto React non ridisegna nulla: si scrivono solo le trasformazioni.
 */
export function GlassDock({ items, active, select, bottom }: DockProps) {
  const { width } = useWindowDimensions();
  const { senior } = useTheme();
  const geometry = dockGeometry(width, items.length);

  const bar = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLDivElement>(null);
  const lens = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const draw = useRef<ReturnType<typeof createLens>>(null);
  const live = useRef({ geometry, active });
  const gesture = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const handled = useRef(-Infinity);
  const motion = useRef({
    x: { at: geometry.centre(Math.max(0, active)), v: 0, to: geometry.centre(Math.max(0, active)) } as Spring,
    lift: { at: 0, v: 0, to: 0 } as Spring,
    shown: active >= 0 ? 1 : 0, drop: 0, frame: 0, last: 0,
  });

  function paint() {
    const { x, lift, shown } = motion.current;
    const g = live.current.geometry;
    const l = lift.at;
    // In corsa la lente si allunga e si abbassa un poco, poi si ricompone.
    const rush = Math.min(0.07, Math.abs(x.v) / 9000) * Math.min(1, Math.max(0, l));
    const w = mix(g.pill, g.lens, l) * (1 + rush);
    const h = mix(PILL_HEIGHT, LENS_HEIGHT, l) * (1 - rush * 0.7);
    const glass = ramp(0.04, 0.5, l);
    if (bar.current) {
      const lean = (x.at - g.width / 2) * 0.012 * l;
      bar.current.style.transform = `translate3d(${lean}px,0,0) scale(${1 + SWELL * l})`;
    }
    if (pill.current) {
      pill.current.style.transform = `translate3d(${x.at - g.pill / 2}px,0,0) scale(${w / g.pill},${h / PILL_HEIGHT})`;
      pill.current.style.opacity = String(shown * (1 - glass));
    }
    if (lens.current) {
      lens.current.style.transform = `translate3d(${x.at - g.lens / 2}px,0,0) scale(${w / g.lens},${h / LENS_HEIGHT})`;
      lens.current.style.opacity = String(shown * glass);
      if (glass > 0) draw.current?.(x.at);
    }
  }

  function tick(now: number) {
    const m = motion.current;
    const dt = Math.min(0.04, Math.max(0.001, (now - m.last) / 1000));
    m.last = now;
    const held = !!gesture.current;
    if (held && gesture.current!.moved) step(m.x, 1100, 58, dt);
    else step(m.x, 330, 30, dt);
    // La lente si posa solo quando è arrivata sulla scheda scelta.
    if (!held && m.lift.to && now > m.drop && Math.abs(m.x.to - m.x.at) < 3) m.lift.to = 0;
    step(m.lift, m.lift.to ? 420 : 300, m.lift.to ? 29 : 27, dt);
    if (bar.current) bar.current.dataset.lift = String(m.lift.to === 1);
    const settled = !held && !m.lift.to && Math.abs(m.lift.at) < 0.002 && Math.abs(m.lift.v) < 0.02
      && Math.abs(m.x.to - m.x.at) < 0.1 && Math.abs(m.x.v) < 2;
    if (settled) {
      m.lift.at = m.lift.v = m.x.v = 0;
      m.x.at = m.x.to;
    }
    paint();
    m.frame = settled ? 0 : requestAnimationFrame(tick);
  }

  function run() {
    const m = motion.current;
    if (matchMedia(FLAT).matches) {
      m.lift.to = m.lift.at = m.x.v = 0;
      m.x.at = m.x.to;
      return paint();
    }
    if (m.frame) return;
    m.last = performance.now();
    m.frame = requestAnimationFrame(tick);
  }

  /** Riporta la selezione sulla scheda aperta. */
  function rest() {
    const { geometry: g, active: i } = live.current;
    const m = motion.current;
    gesture.current = null;
    if (i >= 0) m.x.to = g.centre(i);
    m.shown = i >= 0 ? 1 : 0;
    m.lift.to = 0;
    run();
  }

  // Tema, larghezza e modalità senior cambiano la striscia disegnata nella lente.
  useLayoutEffect(() => {
    const m = motion.current;
    live.current = { geometry, active };
    gesture.current = null;
    m.x.at = m.x.to = geometry.centre(Math.max(0, active));
    m.x.v = m.lift.at = m.lift.v = m.lift.to = 0;
    const tabs = bar.current && [...bar.current.querySelectorAll<HTMLElement>('[role=tab]')];
    draw.current = tabs && canvas.current
      ? scheme === 'dark'
        ? createLens(canvas.current, tabs, geometry, [255, 221, 150], [52, 53, 60])
        : createLens(canvas.current, tabs, geometry, [25, 25, 29], [255, 255, 255])
      : null;
    paint();
    // La scheda aperta è gestita dall'effetto successivo.
  }, [width, senior, items.length]);

  useEffect(() => {
    live.current = { geometry, active };
    if (gesture.current) return;
    const m = motion.current;
    // Dal profilo la selezione ricompare direttamente sulla scheda scelta.
    if (active >= 0 && !m.shown) m.x.at = geometry.centre(active);
    m.shown = active >= 0 ? 1 : 0;
    if (active >= 0) m.x.to = geometry.centre(active);
    run();
  }, [active]);

  useEffect(() => {
    window.addEventListener('blur', rest);
    return () => {
      window.removeEventListener('blur', rest);
      cancelAnimationFrame(motion.current.frame);
      motion.current.frame = 0;
    };
  }, []);

  /** Posizione del dito nelle misure della barra a riposo. */
  function local(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - box.left) * geometry.width) / box.width;
  }

  function choose(i: number) {
    const m = motion.current;
    if (!m.shown) m.x.at = geometry.centre(i);
    m.shown = 1;
    m.x.to = geometry.centre(i);
    run();
    if (i !== active) select(i);
  }

  function start(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || gesture.current) return;
    gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
    // La cattura mantiene il gesto anche quando il dito esce dalla barra.
    e.currentTarget.setPointerCapture(e.pointerId);
    const m = motion.current;
    const centre = geometry.centre(tabAt(local(e), geometry));
    if (!m.shown) m.x.at = centre;
    m.shown = 1;
    m.x.to = centre;
    m.lift.to = 1;
    m.drop = performance.now() + 170;
    run();
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    if (!g.moved && Math.abs(e.clientX - g.x) < 5) return;
    g.moved = true;
    // Con Riduci movimento la selezione passa da una scheda all'altra senza scorrere.
    motion.current.x.to = matchMedia(FLAT).matches
      ? geometry.centre(tabAt(local(e), geometry))
      : lensTarget(local(e), geometry);
    run();
  }

  function end(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    handled.current = performance.now();
    if (Math.abs(e.clientY - g.y) > ESCAPE) return rest();
    const i = tabAt(local(e), geometry);
    gesture.current = null;
    choose(i);
  }

  function key(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    const count = items.length;
    const next = { ArrowRight: (i + 1) % count, ArrowLeft: (i + count - 1) % count, Home: 0, End: count - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    bar.current?.querySelectorAll<HTMLElement>('[role=tab]')[next]?.focus({ preventScroll: true });
    choose(next);
  }

  const abort = (e: PointerEvent<HTMLDivElement>) => { if (gesture.current?.id === e.pointerId) rest(); };
  const style = {
    bottom, width: geometry.width, height: DOCK_HEIGHT, left: `calc(50% - ${geometry.width / 2}px)`,
    '--pill': `${geometry.pill}px`, '--pill-h': `${PILL_HEIGHT}px`,
    '--lens': `${geometry.lens}px`, '--lens-h': `${LENS_HEIGHT}px`,
    '--icon-y': `${ICON_Y}px`, '--label-y': `${LABEL_Y}px`,
    '--label': `${labelSize(geometry, senior)}px`,
  } as CSSProperties;

  return (
    <div
      ref={bar} className={css.dock} style={style} data-theme={scheme}
      role="tablist" aria-label="Sezioni principali"
      onPointerDown={start} onPointerMove={move} onPointerUp={end}
      onPointerCancel={abort} onLostPointerCapture={abort}
    >
      <div aria-hidden="true" className={css.glass} />
      <div aria-hidden="true" ref={pill} className={css.pill} />
      {items.map(({ name, title, Icon }, i) => (
        <button
          key={name} type="button" className={css.tab} role="tab" aria-label={title}
          aria-selected={i === active} tabIndex={i === Math.max(0, active) ? 0 : -1}
          style={{ left: geometry.centre(i) - geometry.pitch / 2, width: geometry.pitch }}
          onKeyDown={(e) => key(e, i)}
          // Dito e mouse sono già gestiti al rilascio. Qui arrivano tastiera e tecnologie assistive.
          onClick={() => { if (performance.now() - handled.current > 500) choose(i); }}
        >
          <Icon size={25} color="currentColor" />
          <span>{title}</span>
        </button>
      ))}
      <div aria-hidden="true" ref={lens} className={css.lens}>
        <canvas ref={canvas} />
      </div>
    </div>
  );
}
