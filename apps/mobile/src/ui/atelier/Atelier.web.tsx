/// <reference types="expo/types" />
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Image, useWindowDimensions } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { connectScene } from './motion.web';
import css from './atelier.module.css';

function Model({ title, rail }: { title: string; rail: number }) {
  const section = useRef<HTMLElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const frames = useRef<HTMLCanvasElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const rotate = useRef<HTMLButtonElement>(null);
  const [{ open, live }, setModel] = useState({ open:false, live:false });
  useEffect(() => connectScene(section.current!,surface.current!,frames.current!,toggle.current!,rotate.current!,
    (open, live) => setModel({open,live})), []);
  const [greeting, name] = title.split(', ');
  return (
    <section ref={section} className={css.exhibit} data-open={open} aria-label="Area clienti"
      style={{ '--rail': `${rail}px` } as CSSProperties}>
      <div className={css.pin}>
        <div className={css.stage}>
          <div aria-hidden className={css.pool} />
          <div aria-hidden className={css.poster}>
            <Image style={{width:'100%',height:'100%'}} resizeMode="contain" accessible={false}
              source={open ? require('../../../assets/atelier-open.webp') : require('../../../assets/atelier-closed.webp')} />
          </div>
          <canvas ref={surface} className={css.model} aria-hidden="true" />
          <canvas ref={frames} className={css.sequence} aria-hidden="true" />
          <div className={css.caption}>
            <div className={css.titles}>
              <div className={css.hello}>
                <span className={css.kicker}>Area clienti</span>
                <h1 data-long={name && name.length>6}>{greeting}{name && <>,{' '}<br/>{name}</>}<span>.</span></h1>
              </div>
              <div className={css.labels} aria-hidden={!open}>
                <span className={css.kicker}>Vista interna</span>
                <div><b>01</b> Scocca</div>
                <div><b>02</b> Batteria</div>
                <div><b>03</b> Display</div>
              </div>
            </div>
            <button type="button" ref={toggle} className={css.explore} aria-expanded={open}>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 2 2 7l10 5 10-5-10-5z M2 12l10 5 10-5 M2 17l10 5 10-5"/>
              </svg>
              {open ? 'Ricomponi' : live ? 'Esplora 3D' : 'Apri vista'}
            </button>
          </div>
          <button type="button" ref={rotate} className={css.rotate} disabled={!live}
            aria-label="Ruota il telefono 3D. Tocca per mezzo giro, trascina o usa le frecce orizzontali.">
          </button>
        </div>
      </div>
      <div className={css.guide} aria-hidden="true">
        <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 1.5v13M3 9.5l5 5 5-5"/>
        </svg>
        <span>{open ? 'Scorri per continuare' : 'Scorri per aprire'}</span>
        <i/>
        <svg width="18" height="13" viewBox="0 0 22 15" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m6 3-4.5 4.5L6 12M16 3l4.5 4.5L16 12M2 7.5h18"/>
        </svg>
        <span>Trascina per ruotare</span>
      </div>
    </section>
  );
}

export function Atelier({title,rail=0,children}: {title: string; rail?: number; children: ReactNode}) {
  const {width,fontScale} = useWindowDimensions();
  const {senior}=useTheme();
  if (width-rail<315 || senior || fontScale>1.18 || (title.split(', ')[1]?.length??0)>8) return <>{children}</>;
  return <Model title={title} rail={rail}/>;
}
