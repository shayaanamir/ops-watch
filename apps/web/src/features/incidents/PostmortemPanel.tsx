import type { IncidentDto, PostmortemDto, PostmortemStatus } from '@opswatch/shared';
import { useState } from 'react';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { FormError, QueryError, Spinner } from '../../components/Feedback';
import { TextAreaField } from '../../components/Field';
import { submitErrors } from '../../lib/formErrors';
import { formatDateTime } from '../../lib/format';
import { usePostmortem, useSavePostmortem } from './api';

interface ActionItemDraft {
  text: string;
  done: boolean;
  /** Kept so saving doesn't drop owners and due dates set elsewhere. */
  owner: string | null;
  dueDate: string | null;
}

function toDraft(p: PostmortemDto | null) {
  return {
    summary: p?.summary ?? '',
    impact: p?.impact ?? '',
    rootCause: p?.rootCause ?? '',
    actionItems: (p?.actionItems ?? []).map<ActionItemDraft>((a) => ({
      text: a.text,
      done: a.done,
      owner: a.owner?.id ?? null,
      dueDate: a.dueDate,
    })),
  };
}

function Section({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h3 className="text-sm font-medium text-slate-700">{title}</h3>
      <p className="mt-1 text-sm whitespace-pre-wrap text-slate-800">{text || '—'}</p>
    </div>
  );
}

function PostmortemView({ postmortem }: { postmortem: PostmortemDto }) {
  return (
    <div className="space-y-4">
      <Section title="Summary" text={postmortem.summary} />
      <Section title="Impact" text={postmortem.impact} />
      <Section title="Root cause" text={postmortem.rootCause} />
      <div>
        <h3 className="text-sm font-medium text-slate-700">Action items</h3>
        {postmortem.actionItems.length === 0 ? (
          <p className="mt-1 text-sm text-slate-500">None</p>
        ) : (
          <ul className="mt-1 space-y-1 text-sm">
            {postmortem.actionItems.map((a, i) => (
              <li key={i} className={a.done ? 'text-slate-500 line-through' : ''}>
                {a.text}
                {a.owner && <span className="text-slate-500"> — {a.owner.name}</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {postmortem.updatedBy && (
        <p className="text-xs text-slate-500">
          Last edited by {postmortem.updatedBy.name}, {formatDateTime(postmortem.updatedAt)}
        </p>
      )}
    </div>
  );
}

function PostmortemForm({
  incident,
  postmortem,
  onDone,
}: {
  incident: IncidentDto;
  postmortem: PostmortemDto | null;
  onDone: () => void;
}) {
  const [draft, setDraft] = useState(() => toDraft(postmortem));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const save = useSavePostmortem(incident.id, { exists: postmortem !== null });
  const resolved = incident.status === 'resolved';

  async function submit(status: PostmortemStatus) {
    setFormError(null);
    try {
      await save.mutateAsync({
        ...draft,
        actionItems: draft.actionItems.filter((a) => a.text.trim()),
        status,
      });
      onDone();
    } catch (err) {
      const { fields, form } = submitErrors(err);
      setErrors(fields);
      setFormError(form);
    }
  }

  const setItem = (index: number, change: Partial<ActionItemDraft>) =>
    setDraft((d) => ({
      ...d,
      actionItems: d.actionItems.map((a, i) => (i === index ? { ...a, ...change } : a)),
    }));

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit('draft');
      }}
    >
      <FormError message={formError} />
      <TextAreaField
        label="Summary"
        rows={3}
        value={draft.summary}
        error={errors.summary}
        onChange={(e) => setDraft((d) => ({ ...d, summary: e.target.value }))}
      />
      <TextAreaField
        label="Impact"
        hint="Who was affected, and for how long."
        value={draft.impact}
        error={errors.impact}
        onChange={(e) => setDraft((d) => ({ ...d, impact: e.target.value }))}
      />
      <TextAreaField
        label="Root cause"
        value={draft.rootCause}
        error={errors.rootCause}
        onChange={(e) => setDraft((d) => ({ ...d, rootCause: e.target.value }))}
      />
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-700">Action items</legend>
        {draft.actionItems.map((item, i) => (
          <div key={i} className="flex items-center gap-2">
            <input
              type="checkbox"
              aria-label={`Action item ${i + 1} done`}
              checked={item.done}
              onChange={(e) => setItem(i, { done: e.target.checked })}
            />
            <input
              aria-label={`Action item ${i + 1}`}
              value={item.text}
              maxLength={500}
              onChange={(e) => setItem(i, { text: e.target.value })}
              className="block w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
            />
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Remove action item ${i + 1}`}
              onClick={() =>
                setDraft((d) => ({ ...d, actionItems: d.actionItems.filter((_, j) => j !== i) }))
              }
            >
              ✕
            </Button>
          </div>
        ))}
        <Button
          variant="secondary"
          size="sm"
          onClick={() =>
            setDraft((d) => ({
              ...d,
              actionItems: [...d.actionItems, { text: '', done: false, owner: null, dueDate: null }],
            }))
          }
        >
          Add action item
        </Button>
      </fieldset>
      <div className="flex flex-wrap items-center justify-end gap-2">
        {!resolved && (
          <span className="mr-auto text-xs text-slate-500">
            You can publish once the incident is resolved.
          </span>
        )}
        {postmortem && (
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="secondary" loading={save.isPending}>
          Save draft
        </Button>
        <Button disabled={!resolved || save.isPending} onClick={() => void submit('published')}>
          Publish
        </Button>
      </div>
    </form>
  );
}

/** The incident's postmortem: read-only for most, editable by its team's responders. */
export function PostmortemPanel({
  incident,
  canWrite,
}: {
  incident: IncidentDto;
  canWrite: boolean;
}) {
  const postmortem = usePostmortem(incident.id);
  const [editing, setEditing] = useState(false);

  let body;
  if (postmortem.isPending) body = <Spinner />;
  else if (postmortem.isError)
    body = <QueryError error={postmortem.error} onRetry={() => void postmortem.refetch()} />;
  else if (editing || (canWrite && postmortem.data === null && incident.status === 'resolved'))
    body = (
      <PostmortemForm
        incident={incident}
        postmortem={postmortem.data}
        onDone={() => setEditing(false)}
      />
    );
  else if (postmortem.data) body = <PostmortemView postmortem={postmortem.data} />;
  else
    body = (
      <p className="text-sm text-slate-500">
        No postmortem yet.{' '}
        {canWrite && (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            Start a draft
          </Button>
        )}
      </p>
    );

  return (
    <section
      aria-labelledby="postmortem-heading"
      className="space-y-4 rounded-lg border border-slate-200 bg-white p-5"
    >
      <div className="flex items-center gap-3">
        <h2 id="postmortem-heading" className="font-semibold">
          Postmortem
        </h2>
        {postmortem.data && (
          <Badge tone={postmortem.data.status === 'published' ? 'green' : 'slate'}>
            {postmortem.data.status === 'published' ? 'Published' : 'Draft'}
          </Badge>
        )}
        {canWrite && postmortem.data && !editing && (
          <Button variant="secondary" size="sm" className="ml-auto" onClick={() => setEditing(true)}>
            Edit
          </Button>
        )}
      </div>
      {body}
    </section>
  );
}
