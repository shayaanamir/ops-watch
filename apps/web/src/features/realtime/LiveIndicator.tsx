import { useRealtime } from './RealtimeContext';

/** Whether this page is receiving live updates. */
export function LiveIndicator() {
  const { connected } = useRealtime();
  return (
    <span className="inline-flex items-center gap-2 text-sm text-slate-600">
      <span
        className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-500' : 'bg-slate-400'}`}
        aria-hidden
      />
      {connected ? 'Live' : 'Reconnecting… updates paused'}
    </span>
  );
}
