import { useCallback } from 'react';
import type { RefObject } from 'react';
import type { ScrollViewInstance } from 'react-native';
import { useFocusEffect } from 'expo-router';

/** Si muove solo il contenuto della scheda in arrivo: dock e testata nera restano fermi. */
export function useArrival(page: RefObject<ScrollViewInstance | null>) {
  useFocusEffect(useCallback(()=>{
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;
    const viewport=page.current as unknown as HTMLElement | null;
    const element=viewport?.firstElementChild?.lastElementChild;
    if (!element?.animate) return;
    const animation=element.animate([
      { opacity:.62, transform:'translate3d(0,14px,0)' },
      { opacity:1, transform:'translate3d(0,0,0)' },
    ], { duration:410, easing:'cubic-bezier(.16,.88,.25,1)' });
    const cancel=()=>animation.cancel();
    motion.addEventListener('change',cancel);
    return ()=>{ motion.removeEventListener('change',cancel); cancel(); };
  },[page]));
}
