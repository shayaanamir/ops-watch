import {
  createOnCallScheduleSchema,
  hasTeamRole,
  updateOnCallScheduleSchema,
  type OnCallScheduleDto,
  type TeamDto,
} from '@opswatch/shared';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '../../components/Button';
import { FormError } from '../../components/Feedback';
import { Select, SelectField, TextField } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { issuesToFieldErrors, submitErrors } from '../../lib/formErrors';
import { fromLocalInput, toLocalInput } from '../../lib/format';
import { useCreateSchedule, useUpdateSchedule } from './api';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Edit this schedule; omit to create one. */
  schedule?: OnCallScheduleDto;
  /** Create: teams that may get a schedule. Edit: the schedule's own team. */
  teams: TeamDto[];
}

export function ScheduleFormModal({ open, ...props }: Props) {
  return open ? <ScheduleForm {...props} /> : null;
}

const ON_CALL = 'schedule';
const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

interface Values {
  name: string;
  team: string;
  timezone: string;
  shiftLengthHours: string;
  startsAt: string;
  users: string[];
  overrides: { user: string; from: string; to: string }[];
  /** `target` is a user id, or "schedule" for whoever is on call. */
  steps: { delayMinutes: string; target: string }[];
}

function initialValues(schedule: OnCallScheduleDto | undefined, teams: TeamDto[]): Values {
  if (!schedule) {
    return {
      name: teams[0] ? `${teams[0].name} on-call` : '',
      team: teams[0]?.id ?? '',
      timezone: browserTimezone(),
      shiftLengthHours: '168',
      startsAt: toLocalInput(new Date()),
      users: [],
      overrides: [],
      steps: [{ delayMinutes: '5', target: ON_CALL }],
    };
  }
  return {
    name: schedule.name,
    team: schedule.team.id,
    timezone: schedule.timezone,
    shiftLengthHours: String(schedule.rotation.shiftLengthHours),
    startsAt: toLocalInput(schedule.rotation.startsAt),
    users: schedule.rotation.users.map((u) => u.id),
    overrides: schedule.overrides.map((o) => ({
      user: o.user.id,
      from: toLocalInput(o.from),
      to: toLocalInput(o.to),
    })),
    steps: schedule.escalationPolicy.map((s) => ({
      delayMinutes: String(s.delayMinutes),
      target: s.targetType === 'user' && s.targetUser ? s.targetUser.id : ON_CALL,
    })),
  };
}

function Section({ title, hint, error, children }: { title: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-slate-700">{title}</legend>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
      {children}
      {error && <p className="text-xs text-rose-600">{error}</p>}
    </fieldset>
  );
}

const SMALL_INPUT = 'rounded-md border border-slate-300 px-2 py-1 text-sm';

function ScheduleForm({ onClose, schedule, teams }: Omit<Props, 'open'>) {
  const formId = useId();
  const create = useCreateSchedule();
  const update = useUpdateSchedule(schedule?.id ?? '');
  const [values, setValues] = useState(() => initialValues(schedule, teams));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const team = teams.find((t) => t.id === values.team);
  // Only responders and owners can be on call: viewers can't act on incidents.
  const eligible = (team?.members ?? []).filter((m) => hasTeamRole(m.role, 'responder'));
  const nameOf = (id: string) => eligible.find((m) => m.user.id === id)?.user.name ?? 'Unknown user';
  const set = <K extends keyof Values>(key: K, value: Values[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  function body() {
    return {
      name: values.name,
      timezone: values.timezone,
      rotation: {
        users: values.users,
        shiftLengthHours: Number(values.shiftLengthHours),
        startsAt: fromLocalInput(values.startsAt),
      },
      overrides: values.overrides.map((o) => ({
        user: o.user,
        from: fromLocalInput(o.from),
        to: fromLocalInput(o.to),
      })),
      escalationPolicy: values.steps.map((s) => ({
        delayMinutes: Number(s.delayMinutes),
        ...(s.target === ON_CALL
          ? { targetType: 'schedule' as const }
          : { targetType: 'user' as const, targetUser: s.target }),
      })),
    };
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const input = schedule ? body() : { ...body(), team: values.team };
    const parsed = (schedule ? updateOnCallScheduleSchema : createOnCallScheduleSchema).safeParse(input);
    if (!parsed.success) return setErrors(issuesToFieldErrors(parsed.error.issues));
    setErrors({});
    try {
      // Send what was typed (dates as ISO strings); the API parses it the same way.
      if (schedule) await update.mutateAsync(input);
      else await create.mutateAsync({ ...input, team: values.team });
      onClose();
    } catch (err) {
      const { fields, form } = submitErrors(err);
      setErrors(fields);
      setFormError(form);
    }
  }

  const memberOptions = eligible.map((m) => ({ value: m.user.id, label: m.user.name }));
  const notInRotation = eligible.filter((m) => !values.users.includes(m.user.id));

  return (
    <Modal
      open
      title={schedule ? `Edit ${schedule.name}` : 'New on-call schedule'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={create.isPending || update.isPending}>
            {schedule ? 'Save' : 'Create schedule'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-5">
        <FormError message={formError} />
        <div className="grid grid-cols-2 gap-4">
          <TextField
            label="Name"
            value={values.name}
            error={errors.name}
            onChange={(e) => set('name', e.target.value)}
          />
          {schedule ? (
            <TextField label="Team" value={schedule.team.name} readOnly disabled />
          ) : (
            <SelectField
              label="Team"
              options={teams.map((t) => ({ value: t.id, label: t.name }))}
              value={values.team}
              error={errors.team}
              onChange={(e) =>
                setValues((v) => ({ ...v, team: e.target.value, users: [], overrides: [], steps: [{ delayMinutes: '5', target: ON_CALL }] }))
              }
            />
          )}
        </div>

        <Section
          title="Rotation"
          hint="People take turns in this order, one shift each, starting from the start time."
          error={errors['rotation.users']}
        >
          <ol className="space-y-1">
            {values.users.map((id, i) => (
              <li key={id} className="flex items-center gap-2 text-sm">
                <span className="w-5 text-right text-slate-500">{i + 1}.</span>
                <span className="flex-1">{nameOf(id)}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Move ${nameOf(id)} up`}
                  disabled={i === 0}
                  onClick={() => {
                    const users = [...values.users];
                    [users[i - 1], users[i]] = [users[i]!, users[i - 1]!];
                    set('users', users);
                  }}
                >
                  ↑
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove ${nameOf(id)} from rotation`}
                  onClick={() => set('users', values.users.filter((u) => u !== id))}
                >
                  ✕
                </Button>
              </li>
            ))}
          </ol>
          {notInRotation.length > 0 && (
            <Select
              aria-label="Add to rotation"
              value=""
              options={[
                { value: '', label: 'Add a person…' },
                ...notInRotation.map((m) => ({ value: m.user.id, label: m.user.name })),
              ]}
              onChange={(e) => e.target.value && set('users', [...values.users, e.target.value])}
            />
          )}
          {eligible.length === 0 && (
            <p className="text-xs text-slate-500">This team has no responders to put on call yet.</p>
          )}
          <div className="grid grid-cols-3 gap-3">
            <TextField
              label="Shift length (hours)"
              type="number"
              min={1}
              value={values.shiftLengthHours}
              error={errors['rotation.shiftLengthHours']}
              onChange={(e) => set('shiftLengthHours', e.target.value)}
            />
            <TextField
              label="First shift starts"
              type="datetime-local"
              value={values.startsAt}
              error={errors['rotation.startsAt']}
              onChange={(e) => set('startsAt', e.target.value)}
            />
            <TextField
              label="Time zone"
              value={values.timezone}
              error={errors.timezone}
              onChange={(e) => set('timezone', e.target.value)}
            />
          </div>
        </Section>

        <Section
          title="Escalation"
          hint="If nobody acknowledges, each step runs this many minutes after the one before."
          error={errors.escalationPolicy}
        >
          {values.steps.map((step, i) => (
            <div key={i} className="flex items-center gap-2 text-sm">
              <span className="text-slate-500">After</span>
              <input
                type="number"
                min={1}
                aria-label={`Step ${i + 1} delay in minutes`}
                value={step.delayMinutes}
                onChange={(e) =>
                  set('steps', values.steps.map((s, j) => (j === i ? { ...s, delayMinutes: e.target.value } : s)))
                }
                className={`${SMALL_INPUT} w-20`}
              />
              <span className="text-slate-500">min, page</span>
              <Select
                aria-label={`Step ${i + 1} target`}
                value={step.target}
                options={[{ value: ON_CALL, label: 'whoever is on call' }, ...memberOptions]}
                onChange={(e) =>
                  set('steps', values.steps.map((s, j) => (j === i ? { ...s, target: e.target.value } : s)))
                }
              />
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove step ${i + 1}`}
                onClick={() => set('steps', values.steps.filter((_, j) => j !== i))}
              >
                ✕
              </Button>
            </div>
          ))}
          {values.steps.length < 10 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => set('steps', [...values.steps, { delayMinutes: '10', target: ON_CALL }])}
            >
              Add step
            </Button>
          )}
        </Section>

        <Section
          title="Overrides"
          hint="Someone covering a shift. An override wins over the rotation while it lasts."
          error={errors.overrides}
        >
          {values.overrides.map((o, i) => {
            const change = (patch: Partial<typeof o>) =>
              set('overrides', values.overrides.map((x, j) => (j === i ? { ...x, ...patch } : x)));
            return (
              <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                <Select
                  aria-label={`Override ${i + 1} person`}
                  value={o.user}
                  options={memberOptions}
                  onChange={(e) => change({ user: e.target.value })}
                />
                <input
                  type="datetime-local"
                  aria-label={`Override ${i + 1} from`}
                  value={o.from}
                  onChange={(e) => change({ from: e.target.value })}
                  className={SMALL_INPUT}
                />
                <span className="text-slate-500">to</span>
                <input
                  type="datetime-local"
                  aria-label={`Override ${i + 1} to`}
                  value={o.to}
                  onChange={(e) => change({ to: e.target.value })}
                  className={SMALL_INPUT}
                />
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove override ${i + 1}`}
                  onClick={() => set('overrides', values.overrides.filter((_, j) => j !== i))}
                >
                  ✕
                </Button>
              </div>
            );
          })}
          {memberOptions.length > 0 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                set('overrides', [
                  ...values.overrides,
                  {
                    user: memberOptions[0]!.value,
                    from: toLocalInput(new Date()),
                    to: toLocalInput(new Date(Date.now() + 24 * 3_600_000)),
                  },
                ])
              }
            >
              Add override
            </Button>
          )}
        </Section>
      </form>
    </Modal>
  );
}
