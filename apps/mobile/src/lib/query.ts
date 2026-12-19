import { QueryClient } from '@tanstack/react-query';
import { ApiError } from './api';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && count < 2,
    },
    mutations: { retry: false },
  },
});

/** Dopo un'azione che cambia lo stato del cliente, ricarica ciò che la mostra. */
export function refreshAfterChange() {
  return queryClient.invalidateQueries();
}
