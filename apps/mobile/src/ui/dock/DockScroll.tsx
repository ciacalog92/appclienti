import { useFocusEffect } from 'expo-router';
import {
  createContext, useCallback, useContext, useLayoutEffect, useRef, useState,
  type ReactNode, type RefObject,
} from 'react';
import { ScrollView, type ScrollViewInstance, type ScrollViewProps } from 'react-native';
import { useArrival } from '../atelier/useArrival';
import { createDockScrollTracker } from './model';

type Resize = (small: boolean, source: 'scroll' | 'focus' | 'manual') => void;
const DockScroll = createContext<RefObject<Resize | null> | null>(null);

/** Canale locale alle schede. Lo scorrimento non ridisegna il navigatore. */
export function DockScrollProvider({ children }: { children: ReactNode }) {
  const resize = useRef<Resize | null>(null);
  return <DockScroll.Provider value={resize}>{children}</DockScroll.Provider>;
}

export function DockScrollView(props: ScrollViewProps) {
  const dock = useContext(DockScroll);
  const [tracker] = useState(createDockScrollTracker);
  const focused = useRef(false);
  const page = useRef<ScrollViewInstance>(null);
  useArrival(page);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    dock?.current?.(tracker.resume(), 'focus');
    return () => { focused.current = false; };
  }, [dock, tracker]));

  const onScroll = useCallback<NonNullable<ScrollViewProps['onScroll']>>(({ nativeEvent }) => {
    if (!focused.current) return;
    const { contentOffset, contentSize, layoutMeasurement } = nativeEvent;
    const compact = tracker.update(contentOffset.y, contentSize.height - layoutMeasurement.height);
    if (compact !== null) dock?.current?.(compact, 'scroll');
  }, [dock, tracker]);

  return <ScrollView ref={page} {...props} onScroll={onScroll} scrollEventThrottle={16} />;
}

export function useDockSize(gesture: RefObject<unknown>, animate?: () => void) {
  const dock = useContext(DockScroll);
  const [small, setSmall] = useState(false);
  const manual = useRef(false);
  const resize = useCallback<Resize>((value, source) => {
    // La scelta manuale resta valida al cambio di scheda fino al prossimo scorrimento.
    if (source !== 'manual' && (gesture.current || (source === 'focus' && manual.current))) return;
    manual.current = source === 'manual';
    if (value === small) return;
    animate?.();
    setSmall(value);
  }, [animate, gesture, small]);

  useLayoutEffect(() => {
    if (!dock) return;
    dock.current = resize;
    return () => { dock.current = null; };
  }, [dock, resize]);

  const setManual = useCallback((value: boolean) => resize(value, 'manual'), [resize]);
  return [small, setManual] as const;
}
