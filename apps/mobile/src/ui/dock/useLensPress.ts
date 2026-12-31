import { useCallback, useEffect, useRef, useState } from 'react';

/** Un tocco breve rimane visibile durante il cambio scheda. Un nuovo gesto lo interrompe. */
export function useLensPress() {
  const [pressed, setPressed] = useState<number | null>(null);
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const raise = useCallback((index: number) => {
    clearTimeout(timeout.current);
    setPressed(index);
  }, []);
  const cancel = useCallback(() => {
    clearTimeout(timeout.current);
    setPressed(null);
  }, []);
  const release = useCallback((index: number) => {
    raise(index);
    timeout.current = setTimeout(cancel, 195);
  }, [raise, cancel]);
  useEffect(() => () => clearTimeout(timeout.current), []);
  return { pressed, raise, release, cancel };
}
