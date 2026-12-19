import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import { API_URL } from '../../lib/config';

function ApiStatus() {
  const { isPending, isError } = useQuery({
    queryKey: ['api-health'],
    queryFn: async () => (await axios.get<{ status: string }>(`${API_URL}/health`)).data,
    refetchInterval: 30_000,
  });

  const [dot, label] = isPending
    ? ['bg-slate-400', 'Checking API…']
    : isError
      ? ['bg-rose-500', 'API unreachable']
      : ['bg-emerald-500', 'API online'];

  return (
    <span className="inline-flex items-center gap-2 text-sm text-slate-600">
      <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden />
      {label}
    </span>
  );
}

/** Placeholder until the incident dashboard is built. */
export function HomePage() {
  return (
    <section className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <ApiStatus />
      </div>
      <p className="text-slate-600">
        The live incident dashboard will appear here once incidents are built.
      </p>
    </section>
  );
}
