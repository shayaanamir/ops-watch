import { createTeamSchema, updateTeamSchema, type TeamDto } from '@opswatch/shared';
import { useId, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { Button } from '../../components/Button';
import { FormError } from '../../components/Feedback';
import { TextAreaField, TextField } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { slugify } from '../../lib/format';
import { issuesToFieldErrors, submitErrors } from '../../lib/formErrors';
import { useCreateTeam, useUpdateTeam } from './api';

interface TeamFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Edit this team; omit to create a new one. */
  team?: TeamDto;
}

export function TeamFormModal({ open, onClose, team }: TeamFormModalProps) {
  // Remount on open so the form always starts from the current team.
  return open ? <TeamForm onClose={onClose} team={team} /> : null;
}

function TeamForm({ onClose, team }: Omit<TeamFormModalProps, 'open'>) {
  const formId = useId();
  const navigate = useNavigate();
  const createTeam = useCreateTeam();
  const updateTeam = useUpdateTeam(team?.id ?? '');
  const [values, setValues] = useState({
    name: team?.name ?? '',
    slug: team?.slug ?? '',
    description: team?.description ?? '',
  });
  const [slugEdited, setSlugEdited] = useState(Boolean(team));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = createTeam.isPending || updateTeam.isPending;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    try {
      if (team) {
        const parsed = updateTeamSchema.safeParse({
          ...values,
          description: values.description || null,
        });
        if (!parsed.success) return setErrors(issuesToFieldErrors(parsed.error.issues));
        setErrors({});
        await updateTeam.mutateAsync(parsed.data);
        onClose();
      } else {
        const parsed = createTeamSchema.safeParse({
          ...values,
          description: values.description || undefined,
        });
        if (!parsed.success) return setErrors(issuesToFieldErrors(parsed.error.issues));
        setErrors({});
        const created = await createTeam.mutateAsync(parsed.data);
        onClose();
        navigate(`/teams/${created.id}`);
      }
    } catch (err) {
      const { fields, form } = submitErrors(err);
      setErrors(fields);
      setFormError(form);
    }
  }

  return (
    <Modal
      open
      title={team ? 'Edit team' : 'New team'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {team ? 'Save' : 'Create team'}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        <FormError message={formError} />
        <TextField
          label="Name"
          autoFocus
          value={values.name}
          error={errors.name}
          onChange={(e) =>
            setValues({
              ...values,
              name: e.target.value,
              slug: slugEdited ? values.slug : slugify(e.target.value),
            })
          }
        />
        <TextField
          label="Slug"
          hint="Short id used in links, e.g. platform-team."
          value={values.slug}
          error={errors.slug}
          onChange={(e) => {
            setSlugEdited(true);
            setValues({ ...values, slug: e.target.value });
          }}
        />
        <TextAreaField
          label="Description"
          value={values.description}
          error={errors.description}
          onChange={(e) => setValues({ ...values, description: e.target.value })}
        />
      </form>
    </Modal>
  );
}
