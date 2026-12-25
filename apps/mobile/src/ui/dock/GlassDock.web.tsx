/// <reference types="expo/types" />
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { useWindowDimensions } from 'react-native';
import { scheme } from '../../theme/tokens';
import { Refraction } from './Refraction.web';
import { useLensPress } from './useLensPress';
import { useDockSize } from './DockScroll';
import { axisFor, dockWidth, edge, lensStretch, tabPosition, toggleWidth, type DockProps } from './model';
import css from './glass.module.css';

type Gesture = {
  id: number;
  startX: number;
  startY: number;
  left: number;
  width: number;
  axis: ReturnType<typeof axisFor>;
};

export function GlassDock({ items, active, select, bottom }: DockProps) {
  const { width } = useWindowDimensions();
  const [preview, setPreview] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [small, setSmall] = useDockSize(gesture);
  const { pressed, raise, release, cancel: drop } = useLensPress();
  const count = items.length;
  const lit = preview ?? pressed ?? active;
  const size = dockWidth(width, count, small);
  const cell = (size - edge * 2 - toggleWidth) / count;

  const stretch = lensStretch(width, size, cell, small);

  const cancel = useCallback(() => {
    drop();
    gesture.current = null;
    track.current?.style.removeProperty('--finger');
    track.current?.style.removeProperty('--shine');
    setPreview(null);
  }, [drop]);

  useEffect(() => {
    window.addEventListener('blur', cancel);
    window.addEventListener('resize', cancel);
    return () => {
      window.removeEventListener('blur', cancel);
      window.removeEventListener('resize', cancel);
    };
  }, [cancel]);

  function choose(i: number) {
    release(i);
    track.current?.querySelectorAll('button')[i]?.focus({ preventScroll: true });
    if (i !== active) select(i);
  }

  function start(e: PointerEvent<HTMLDivElement>) {
    if (!e.isPrimary || e.button !== 0 || gesture.current) return;
    const { left, width } = e.currentTarget.getBoundingClientRect();
    gesture.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, left, width, axis: null };
    // La cattura sulla pista mantiene il gesto anche quando il dito esce dal pulsante.
    e.currentTarget.setPointerCapture(e.pointerId);
    raise(Math.round(tabPosition(e.clientX - left, width, count)));
  }

  function move(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    g.axis ??= axisFor(e.clientX - g.startX, e.clientY - g.startY);
    if (g.axis !== 'x') return;
    // La larghezza può essere ancora in transizione al primo contatto.
    const { left, width } = e.currentTarget.getBoundingClientRect();
    const pos = tabPosition(e.clientX - left, width, count);
    // Aggiornamento continuo sul livello composito, senza navigare a ogni pixel.
    e.currentTarget.style.setProperty('--finger', pos * 100 + '%');
    e.currentTarget.style.setProperty('--shine', 75 - (pos * 54) / (count - 1) + '%');
    setPreview(Math.round(pos));
  }

  function end(e: PointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const axis = g.axis ?? axisFor(dx, dy);
    cancel();
    if (axis === 'y') {
      if (Math.abs(dy) >= 24) setSmall(dy > 0);
    } else if (Math.abs(dy) < 84) {
      const { left, width } = axis === 'x' ? e.currentTarget.getBoundingClientRect() : g;
      choose(Math.round(tabPosition(e.clientX - left, width, count)));
    }
  }

  function key(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (e.key === 'Escape') return cancel();
    const next = { ArrowRight: (i + 1) % count, ArrowLeft: (i + count - 1) % count, Home: 0, End: count - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    choose(next);
  }

  const vars = {
    bottom, width: size, padding: edge, '--slot': 100 / count + '%',
    '--count': count, '--sx': stretch.x, '--sy': stretch.y,
    '--glint': (Math.max(0, lit) * 100) / (count - 1) + '%',
    '--at': Math.max(0, lit) * 100 + '%', '--label': cell < 68 ? '10.5px' : cell < 76 ? '11px' : '12px',
  } as CSSProperties;
  const action = small ? 'Espandi dock' : 'Riduci dock';
  return (
    <div className={css.dock} style={vars} data-small={small} data-theme={scheme}>
      <div
        ref={track} role="tablist" aria-label="Sezioni principali"
        className={css.track} data-drag={preview !== null} data-lift={pressed !== null || preview !== null}
        onPointerDown={start} onPointerMove={move} onPointerUp={end}
        onPointerCancel={(e) => { if (gesture.current?.id === e.pointerId) cancel(); }}
        onLostPointerCapture={(e) => { if (gesture.current?.id === e.pointerId) cancel(); }}
      >
        <div aria-hidden="true" className={css.slider} data-visible={lit >= 0}>
          <div className={css.lens}>
            <Refraction className={css.field}>
              <div className={css.projection}>
                {items.map(({ name, Icon }) => (
                  <div key={name} className={css.reflected}>
                    <Icon size={25} color="currentColor" />
                  </div>
                ))}
              </div>
            </Refraction>
          </div>
        </div>
        {items.map(({ name, title, Icon }, i) => (
          <button
            key={name} type="button" className={css.tab} role="tab" aria-label={title}
            aria-selected={i === active} data-lit={i === lit} tabIndex={i === Math.max(0, active) ? 0 : -1}
            onKeyDown={(e) => key(e, i)}
            // Mouse e tocco sono già gestiti da pointerup. Qui arrivano tastiera e tecnologie assistive.
            onClick={(e) => { if (!e.detail) choose(i); }}
          >
            <Icon size={23} color="currentColor" />
            <span>{title}</span>
          </button>
        ))}
      </div>
      <button
        type="button" className={css.toggle} style={{ width: toggleWidth }} title={action}
        aria-label={action} aria-expanded={!small} onClick={() => { cancel(); setSmall(!small); }}
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="m5.5 9 6.5 6.5L18.5 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
    </div>
  );
}
