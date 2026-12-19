import { createUserSchema, GLOBAL_ROLES } from '@opswatch/shared';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { FormError } from '../../components/Feedback';
import { SelectField, TextField } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { issuesToFieldErrors, submitErrors } from '../../lib/formErrors';
import { useCreateUser } from '../users/api';

export function CreateUserModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return open ? <CreateUserForm onClose={onClose} /> : null;
}

function CreateUserForm({ onClose }: { onClose: () => void }) {
  const formId = useId();
  const createUser = useCreateUser();
  const [values, setValues] = useState({ name: '', email: '', password: '', globalRole: 'member' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const parsed = createUserSchema.safeParse(values);
    if (!parsed.success) return setErrors(issuesToFieldErrors(parsed.error.issues));
    setErrors({});
    try {
      await createUser.mutateAsync(parsed.data);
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
      title="New user"
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={createUser.isPending}>
            Create user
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
          onChange={(e) => setValues({ ...values, name: e.target.value })}
        />
        <TextField
          label="Email"
          type="email"
          value={values.email}
          error={errors.email}
          onChange={(e) => setValues({ ...values, email: e.target.value })}
        />
        <TextField
          label="Temporary password"
          type="password"
          autoComplete="new-password"
          hint="At least 10 characters, with a letter and a number. Share it securely."
          value={values.password}
          error={errors.password}
          onChange={(e) => setValues({ ...values, password: e.target.value })}
        />
        <SelectField
          label="Role"
          options={GLOBAL_ROLES.map((r) => ({ value: r, label: r }))}
          value={values.globalRole}
          error={errors.globalRole}
          onChange={(e) => setValues({ ...values, globalRole: e.target.value })}
        />
      </form>
    </Modal>
  );
}
