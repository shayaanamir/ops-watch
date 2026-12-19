import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

const CONTROL =
  'block w-full rounded-md border bg-white px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 disabled:bg-slate-50';

function controlClass(error?: string): string {
  return `${CONTROL} ${
    error
      ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
      : 'border-slate-300 focus:border-slate-500 focus:ring-slate-200'
  }`;
}

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}

/** Label + control + error/hint, with the accessibility attributes wired up. */
export function Field({ label, error, hint, children }: FieldProps) {
  const id = useId();
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className="space-y-1">
      <label htmlFor={id} className="block text-sm font-medium text-slate-700">
        {label}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': message ? messageId : undefined,
      })}
      {message && (
        <p id={messageId} className={`text-xs ${error ? 'text-rose-600' : 'text-slate-500'}`}>
          {message}
        </p>
      )}
    </div>
  );
}

type WithError<T> = T & { label: string; error?: string; hint?: string };

export function TextField({ label, error, hint, className = '', ...rest }: WithError<InputHTMLAttributes<HTMLInputElement>>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(a11y) => <input {...a11y} {...rest} className={`${controlClass(error)} ${className}`} />}
    </Field>
  );
}

export function TextAreaField({ label, error, hint, className = '', ...rest }: WithError<TextareaHTMLAttributes<HTMLTextAreaElement>>) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(a11y) => (
        <textarea rows={3} {...a11y} {...rest} className={`${controlClass(error)} ${className}`} />
      )}
    </Field>
  );
}

interface Option {
  value: string;
  label: string;
}

export function SelectField({
  label,
  error,
  hint,
  options,
  className = '',
  ...rest
}: WithError<SelectHTMLAttributes<HTMLSelectElement>> & { options: Option[] }) {
  return (
    <Field label={label} error={error} hint={hint}>
      {(a11y) => (
        <select {...a11y} {...rest} className={`${controlClass(error)} ${className}`}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** A bare control for toolbars and table cells, where a visible label would be noise. */
export function Select({
  options,
  className = '',
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { options: Option[] }) {
  return (
    <select {...rest} className={`${controlClass()} w-auto py-1.5 ${className}`}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function SearchInput({ className = '', ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input type="search" {...rest} className={`${controlClass()} py-1.5 ${className}`} />;
}
