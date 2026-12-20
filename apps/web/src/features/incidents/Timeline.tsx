import type { TimelineEventDto, TimelineEventType } from '@opswatch/shared';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { EmptyState, FormError, QueryError, Spinner } from '../../components/Feedback';
import { getErrorMessage } from '../../lib/errorMessages';
import { formatDateTime, timeAgo } from '../../lib/format';
import { useAddNote, useTimeline } from './api';

const DOT: Partial<Record<TimelineEventType, string>> = {
  created: 'bg-rose-500',
  status_change: 'bg-sky-500',
  severity_change: 'bg-amber-500',
  note: 'bg-slate-700',
  escalation: 'bg-rose-500',
  alert: 'bg-rose-400',
  postmortem: 'bg-emerald-500',
};

function Entry({ event }: { event: TimelineEventDto }) {
  return (
    <li className="relative pl-6">
      <span
        className={`absolute top-1.5 left-0 h-2.5 w-2.5 rounded-full ${DOT[event.type] ?? 'bg-slate-400'}`}
        aria-hidden
      />
      <p
        className={`text-sm whitespace-pre-wrap ${event.type === 'note' ? 'text-slate-900' : 'text-slate-700'}`}
      >
        {event.message}
      </p>
      <p className="text-xs text-slate-500">
        {event.actor?.name ?? 'OpsWatch'} ·{' '}
        <time dateTime={event.createdAt} title={formatDateTime(event.createdAt)}>
          {timeAgo(event.createdAt)}
        </time>
      </p>
    </li>
  );
}

function NoteComposer({ incidentId }: { incidentId: string }) {
  const [message, setMessage] = useState('');
  const addNote = useAddNote(incidentId);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!message.trim()) return;
    await addNote.mutateAsync(message.trim());
    setMessage('');
  }

  return (
    <form onSubmit={(e) => void onSubmit(e).catch(() => undefined)} className="space-y-2">
      <label htmlFor="note" className="sr-only">
        Add a note
      </label>
      <textarea
        id="note"
        rows={2}
        maxLength={5000}
        placeholder="What did you find or try?"
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        className="block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-slate-500 focus:ring-2 focus:ring-slate-200 focus:outline-none"
      />
      <FormError message={addNote.isError ? getErrorMessage(addNote.error) : null} />
      <div className="flex justify-end">
        <Button type="submit" size="sm" loading={addNote.isPending} disabled={!message.trim()}>
          Add note
        </Button>
      </div>
    </form>
  );
}

/** The incident's history, oldest first, updating live. Responders can add notes. */
export function Timeline({ incidentId, canWrite }: { incidentId: string; canWrite: boolean }) {
  const timeline = useTimeline(incidentId);

  return (
    <section aria-labelledby="timeline-heading" className="space-y-4">
      <h2 id="timeline-heading" className="font-semibold">
        Timeline
      </h2>
      {timeline.isPending ? (
        <Spinner />
      ) : timeline.isError ? (
        <QueryError error={timeline.error} onRetry={() => void timeline.refetch()} />
      ) : timeline.data.data.length === 0 ? (
        <EmptyState title="Nothing recorded yet" />
      ) : (
        <ol className="space-y-4 border-l border-slate-200 pl-0">
          {timeline.data.data.map((event) => (
            <Entry key={event.id} event={event} />
          ))}
        </ol>
      )}
      {timeline.data && timeline.data.meta.total > timeline.data.data.length && (
        <p className="text-xs text-slate-500">
          Showing the first {timeline.data.data.length} of {timeline.data.meta.total} entries.
        </p>
      )}
      {canWrite && <NoteComposer incidentId={incidentId} />}
    </section>
  );
}
