import { createIncidentSchema, SEVERITIES, type Severity } from '@opswatch/shared';
import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { FormError } from '../../components/Feedback';
import { SelectField, TextAreaField, TextField } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { issuesToFieldErrors, submitErrors } from '../../lib/formErrors';
import { useServices } from '../services/api';
import { useTeams } from '../teams/api';
import { useDeclareIncident } from './api';

const SEVERITY_HINTS: Record<Severity, string> = {
  SEV1: 'SEV1 — critical: customers are down',
  SEV2: 'SEV2 — major: a core feature is broken',
  SEV3: 'SEV3 — minor: degraded, with a workaround',
  SEV4: 'SEV4 — low: cosmetic or internal',
};

export function DeclareIncidentModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <DeclareIncidentForm onClose={onClose} /> : null;
}

/** Anyone signed in may declare an incident, for any team. */
function DeclareIncidentForm({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const navigate = useNavigate();
  const declare = useDeclareIncident();
  const teams = useTeams({ limit: 100 });
  const [values, setValues] = useState({
    title: '',
    description: '',
    severity: 'SEV2' as Severity,
    team: '',
    services: [] as string[],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const teamOptions = teams.data?.data ?? [];
  const team = values.team || teamOptions[0]?.id || '';
  const services = useServices({ team: team || undefined, limit: 100 });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = createIncidentSchema.safeParse({
      ...values,
      team,
      description: values.description || undefined,
    });
    if (!parsed.success) return setErrors(issuesToFieldErrors(parsed.error.issues));
    setErrors({});
    try {
      const incident = await declare.mutateAsync(parsed.data);
      onClose();
      void navigate(`/incidents/${incident.id}`);
    } catch (err) {
      const { fields, form } = submitErrors(err);
      setErrors(fields);
      setFormError(form);
    }
  }

  const toggleService = (id: string) =>
    setValues((v) => ({
      ...v,
      services: v.services.includes(id) ? v.services.filter((s) => s !== id) : [...v.services, id],
    }));

  return (
    <Modal
      open
      title="Declare an incident"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={declare.isPending}>
            Declare incident
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        {teams.isSuccess && teamOptions.length === 0 && (
          <FormError message="There are no teams yet. Create a team before declaring an incident." />
        )}
        <TextField
          label="What's happening?"
          autoFocus
          placeholder="Checkout returning 500s"
          value={values.title}
          error={errors.title}
          onChange={(e) => setValues((v) => ({ ...v, title: e.target.value }))}
        />
        <div className="grid grid-cols-2 gap-4">
          <SelectField
            label="Severity"
            options={SEVERITIES.map((s) => ({ value: s, label: SEVERITY_HINTS[s] }))}
            value={values.severity}
            error={errors.severity}
            onChange={(e) => setValues((v) => ({ ...v, severity: e.target.value as Severity }))}
          />
          <SelectField
            label="Responding team"
            options={teamOptions.map((t) => ({ value: t.id, label: t.name }))}
            value={team}
            error={errors.team}
            onChange={(e) => setValues((v) => ({ ...v, team: e.target.value, services: [] }))}
          />
        </div>
        {(services.data?.data.length ?? 0) > 0 && (
          <fieldset>
            <legend className="text-sm font-medium text-slate-700">Affected services</legend>
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
              {services.data!.data.map((s) => (
                <label key={s.id} className="flex items-center gap-1.5 text-sm">
                  <input
                    type="checkbox"
                    checked={values.services.includes(s.id)}
                    onChange={() => toggleService(s.id)}
                  />
                  {s.name}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <TextAreaField
          label="Details"
          hint="Optional. What you've seen so far."
          value={values.description}
          error={errors.description}
          onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))}
        />
      </form>
    </Modal>
  );
}
