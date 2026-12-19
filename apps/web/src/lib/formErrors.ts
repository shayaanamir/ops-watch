import { getErrorMessage, getFieldErrors } from './errorMessages';

interface Issue {
  path: PropertyKey[];
  message: string;
}

/** Turns zod issues (from a schema's safeParse) into `{ field: message }`, first message wins. */
export function issuesToFieldErrors(issues: readonly Issue[]): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join('.');
    fields[key] ??= issue.message;
  }
  return fields;
}

/**
 * Splits a failed submit into errors to show beside fields and one message for the form.
 * The form message is null when every problem belongs to a field.
 */
export function submitErrors(err: unknown): { fields: Record<string, string>; form: string | null } {
  const fields = getFieldErrors(err);
  return Object.keys(fields).length > 0
    ? { fields, form: null }
    : { fields: {}, form: getErrorMessage(err) };
}
