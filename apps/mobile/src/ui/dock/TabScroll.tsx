import { useRef } from 'react';
import { ScrollView, type ScrollViewInstance, type ScrollViewProps } from 'react-native';
import { useArrival } from '../atelier/useArrival';

/** Contenuto di una scheda principale: entra con un breve movimento, il dock resta fermo. */
export function TabScrollView(props: ScrollViewProps) {
  const page = useRef<ScrollViewInstance>(null);
  useArrival(page);
  return <ScrollView ref={page} {...props} />;
}
