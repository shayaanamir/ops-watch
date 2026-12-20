/**
 * The URL if it is an absolute http(s) link, otherwise null. The API already refuses other
 * schemes when a link is saved; this keeps a `javascript:` or `data:` link that got into the
 * database some other way (an old record, a direct write) from ever becoming a clickable href.
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}
