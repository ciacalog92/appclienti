import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { AuthResultDTO, MeDTO } from '@bottega/shared';
import { get, post, refreshSession, setSessionExpiredListener, storeAuthResult } from './api';
import { queryClient } from './query';
import { unregisterPushToken } from './push';
import { clearSession, loadSession } from './tokens';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthState {
  status: Status;
  user: MeDTO | null;
  /** Salva i token di un accesso riuscito (email, codice, Apple, Google, registrazione). */
  signIn: (r: AuthResultDTO) => Promise<void>;
  /** Esce da questo dispositivo e revoca il token push. */
  signOut: () => Promise<void>;
  /** Chiude tutte le sessioni, compresa questa. */
  signOutEverywhere: () => Promise<void>;
  /** Dopo l'eliminazione dell'account: pulisce senza chiamare l'API. */
  forget: () => Promise<void>;
  setUser: (u: MeDTO) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [user, setUser] = useState<MeDTO | null>(null);

  const forget = useCallback(async () => {
    await clearSession();
    queryClient.clear();
    setUser(null);
    setStatus('signedOut');
  }, []);

  useEffect(() => {
    setSessionExpiredListener(() => {
      queryClient.clear();
      setUser(null);
      setStatus('signedOut');
    });
    (async () => {
      const stored = await loadSession();
      if (!stored) return setStatus('signedOut');
      try {
        const renewed = stored.accessExpiresAt > Date.now() ? stored : await refreshSession();
        if (!renewed) return setStatus('signedOut');
        setUser(await get<MeDTO>('/me'));
        setStatus('signedIn');
      } catch {
        // Rete assente all'avvio: la sessione resta valida, l'app mostrerà gli errori di rete.
        setStatus((await loadSession()) ? 'signedIn' : 'signedOut');
      }
    })();
  }, []);

  const signIn = useCallback(async (r: AuthResultDTO) => {
    await storeAuthResult(r);
    queryClient.clear();
    setUser(r.user);
    setStatus('signedIn');
  }, []);

  const signOut = useCallback(async () => {
    try {
      // Al massimo 5 secondi: con rete lenta o assente si esce comunque.
      await Promise.race([
        (async () => {
          await unregisterPushToken().catch(() => {});
          await post('/auth/logout');
        })(),
        new Promise((resolve) => setTimeout(resolve, 5000)),
      ]);
    } catch {
      // Se la rete non c'è usciamo comunque: il token scadrà da solo.
    }
    await forget();
  }, [forget]);

  const signOutEverywhere = useCallback(async () => {
    await unregisterPushToken().catch(() => {});
    await post('/auth/logout-all');
    await forget();
  }, [forget]);

  const value = useMemo(
    () => ({ status, user, signIn, signOut, signOutEverywhere, forget, setUser }),
    [status, user, signIn, signOut, signOutEverywhere, forget],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const v = useContext(AuthContext);
  if (!v) throw new Error('useAuth fuori da AuthProvider');
  return v;
}
