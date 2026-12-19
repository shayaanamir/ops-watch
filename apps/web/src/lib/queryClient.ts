import { MutationCache, QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { toApiError } from './apiError';
import { getErrorMessage } from './errorMessages';

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Client errors (4xx) won't fix themselves; retry only network and server errors.
        retry: (failureCount, err) => {
          const { status } = toApiError(err);
          if (status >= 400 && status < 500) return false;
          return failureCount < 2;
        },
      },
    },
    mutationCache: new MutationCache({
      // Every failed mutation is reported, unless the mutation handles its own errors
      // (e.g. a form showing field errors) by setting `meta: { silent: true }`.
      onError: (err, _vars, _ctx, mutation) => {
        if (mutation.meta?.silent) return;
        toast.error(getErrorMessage(err));
      },
    }),
  });
}
