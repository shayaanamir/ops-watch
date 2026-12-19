import {
  SEVERITIES,
  updateIncidentSchema,
  type IncidentDto,
  type Severity,
  type TeamDto,
} from '@opswatch/shared';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { FormError } from '../../components/Feedback';
import { SelectField, TextAreaField, TextField } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { issuesToFieldErrors, submitErrors } from '../../lib/formErrors';
import { useUpdateIncident } from './api';

interface Props {
  open: boolean;
  onClose: () => void;
  incident: IncidentDto;
  /** The incident's team: its members are who can be commander or assignee. */
  team: TeamDto;
}

export function EditIncidentModal({ open, ...props }: Props) {
  return open ? <EditIncidentForm {...props} /> : null;
}

function EditIncidentForm({ onClose, incident, team }: Omit<Props, 'open'>) {
  const formId = useId();
  const update = useUpdateIncident(incident.id);
  const [values, setValues] = useState({
    title: incident.title,
    description: incident.description ?? '',
    severity: incident.severity,
    commander: incident.commander?.id ?? '',
    assignees: incident.assignees.map((a) => a.id),
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const toggleAssignee = (id: string) =>
    setValues((v) => ({
      ...v,
      assignees: v.assignees.includes(id) ? v.assignees.filter((a) => a !== id) : [...v.assignees, id],
    }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = updateIncidentSchema.safeParse({
      ...values,
      description: values.description.trim() || null,
      commander: values.commander || null,
    });
    if (!parsed.success) return setErrors(issuesToFieldErrors(parsed.error.issues));
    setErrors({});
    try {
      await update.mutateAsync(parsed.data);
      onClose();
    } catch (err) {
      const { fields, form } = submitErrors(err);
      setErrors(fields);
      setFormError(form);
    }
  }

  return (
    <Modal
      open
      title={`Edit ${incident.ref}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={update.isPending}>
            Save
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <TextField
          label="Title"
          value={values.title}
          error={errors.title}
          onChange={(e) => setValues((v) => ({ ...v, title: e.target.value }))}
        />
        <div className="grid grid-cols-2 gap-4">
          <SelectField
            label="Severity"
            options={SEVERITIES.map((s) => ({ value: s, label: s }))}
            value={values.severity}
            error={errors.severity}
            onChange={(e) => setValues((v) => ({ ...v, severity: e.target.value as Severity }))}
          />
          <SelectField
            label="Commander"
            options={[
              { value: '', label: 'Nobody yet' },
              ...team.members.map((m) => ({ value: m.user.id, label: m.user.name })),
            ]}
            value={values.commander}
            error={errors.commander}
            onChange={(e) => setValues((v) => ({ ...v, commander: e.target.value }))}
          />
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Assignees</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {team.members.map((m) => (
              <label key={m.user.id} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={values.assignees.includes(m.user.id)}
                  onChange={() => toggleAssignee(m.user.id)}
                />
                {m.user.name}
              </label>
            ))}
          </div>
          {errors.assignees && <p className="mt-1 text-xs text-rose-600">{errors.assignees}</p>}
        </fieldset>
        <TextAreaField
          label="Details"
          rows={4}
          value={values.description}
          error={errors.description}
          onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
        />
      </form>
    </Modal>
  );
}
