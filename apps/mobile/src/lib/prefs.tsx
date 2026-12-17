import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { MeDTO } from '@bottega/shared';
import { patch } from './api';
import { useAuth } from './auth';
import { loadPref, savePref } from './tokens';

/**
 * Modalità senior: testo e bottoni più grandi. Dopo l'accesso la preferenza
 * vive sul profilo (vale su tutti i dispositivi); prima dell'accesso resta
 * sul telefono, così chi la attiva nella schermata iniziale la ritrova.
 */

interface Prefs {
  senior: boolean;
  setSenior: (v: boolean) => Promise<void>;
}

const PrefsContext = createContext<Prefs | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const { user, setUser } = useAuth();
  const [local, setLocal] = useState(false);

  useEffect(() => {
    loadPref('senior').then((v) => setLocal(v === '1'));
  }, []);

  const setSenior = useCallback(
    async (v: boolean) => {
      setLocal(v);
      await savePref('senior', v ? '1' : '0');
      if (user) setUser(await patch<MeDTO>('/me', { seniorMode: v }));
    },
    [user, setUser],
  );

  const value = useMemo(() => ({ senior: user ? user.seniorMode : local, setSenior }), [user, local, setSenior]);
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>;
}

export function usePrefs(): Prefs {
  const v = useContext(PrefsContext);
  if (!v) throw new Error('usePrefs fuori da PrefsProvider');
  return v;
}
