import {
  createServiceSchema,
  SERVICE_STATUSES,
  SERVICE_TIERS,
  updateServiceSchema,
  type ServiceDto,
} from '@opswatch/shared';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { FormError } from '../../components/Feedback';
import { SelectField, TextAreaField, TextField } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { issuesToFieldErrors, submitErrors } from '../../lib/formErrors';
import { useCreateService, useUpdateService } from './api';

const TIER_OPTIONS = SERVICE_TIERS.map((t) => ({ value: t, label: t.replace('tier', 'Tier ') }));
const STATUS_OPTIONS = SERVICE_STATUSES.map((s) => ({
  value: s,
  label: s[0]!.toUpperCase() + s.slice(1),
}));

interface ServiceFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Edit this service; omit to create one. */
  service?: ServiceDto;
  /** Teams a new service may belong to (ignored when editing; services can't move). */
  teamOptions?: { id: string; name: string }[];
}

export function ServiceFormModal({ open, ...props }: ServiceFormModalProps) {
  return open ? <ServiceForm {...props} /> : null;
}

function ServiceForm({ onClose, service, teamOptions = [] }: Omit<ServiceFormModalProps, 'open'>) {
  const formId = useId();
  const createService = useCreateService();
  const updateService = useUpdateService({ silent: true });
  const [values, setValues] = useState({
    name: service?.name ?? '',
    team: service?.team.id ?? teamOptions[0]?.id ?? '',
    description: service?.description ?? '',
    tier: service?.tier ?? 'tier2',
    runbookUrl: service?.runbookUrl ?? '',
    status: service?.status ?? 'operational',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const set = (field: keyof typeof values) => (value: string) =>
    setValues((v) => ({ ...v, [field]: value }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      if (service) {
        const parsed = updateServiceSchema.safeParse({
          name: values.name,
          description: values.description || null,
          tier: values.tier,
          runbookUrl: values.runbookUrl || null,
          status: values.status,
        });
        if (!parsed.success) return setErrors(issuesToFieldErrors(parsed.error.issues));
        setErrors({});
        await updateService.mutateAsync({ id: service.id, input: parsed.data });
      } else {
        const parsed = createServiceSchema.safeParse({
          ...values,
          description: values.description || undefined,
          runbookUrl: values.runbookUrl || undefined,
        });
        if (!parsed.success) return setErrors(issuesToFieldErrors(parsed.error.issues));
        setErrors({});
        await createService.mutateAsync(parsed.data);
      }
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
      title={service ? `Edit ${service.name}` : 'New service'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={createService.isPending || updateService.isPending}
          >
            {service ? 'Save' : 'Create service'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <TextField
          label="Name"
          autoFocus
          hint="Unique across OpsWatch. Alerts are matched to services by this name."
          value={values.name}
          error={errors.name}
          onChange={(e) => set('name')(e.target.value)}
        />
        {!service && (
          <SelectField
            label="Team"
            options={teamOptions.map((t) => ({ value: t.id, label: t.name }))}
            value={values.team}
            error={errors.team}
            onChange={(e) => set('team')(e.target.value)}
          />
        )}
        <TextAreaField
          label="Description"
          value={values.description}
          error={errors.description}
          onChange={(e) => set('description')(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-4">
          <SelectField
            label="Tier"
            options={TIER_OPTIONS}
            value={values.tier}
            error={errors.tier}
            onChange={(e) => set('tier')(e.target.value)}
          />
          <SelectField
            label="Status"
            options={STATUS_OPTIONS}
            value={values.status}
            error={errors.status}
            onChange={(e) => set('status')(e.target.value)}
          />
        </div>
        <TextField
          label="Runbook URL"
          type="url"
          placeholder="https://"
          value={values.runbookUrl}
          error={errors.runbookUrl}
          onChange={(e) => set('runbookUrl')(e.target.value)}
        />
      </form>
    </Modal>
  );
}
