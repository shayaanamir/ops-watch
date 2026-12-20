import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { AlertSource } from '@opswatch/shared';
import type { Request } from 'express';
import { env } from '../../config/env';
import { InvalidSignatureError } from '../../errors/AppError';

export const SIGNATURE_HEADER = 'x-opswatch-signature';
export const TIMESTAMP_HEADER = 'x-opswatch-timestamp';
/** How old (or how far in the future) a signed request may be, against replays. */
export const MAX_SKEW_SECONDS = 300;

/** Read at call time, so a secret removed from config stops being accepted. */
function secretFor(source: AlertSource): string | undefined {
  return source === 'generic' ? env.WEBHOOK_SECRET_GENERIC : env.WEBHOOK_SECRET_ALERTMANAGER;
}

/**
 * Constant-time string comparison. Hashing first makes both sides the same length, so
 * neither the content nor the length of the expected value leaks through timing.
 */
function safeEqual(a: string, b: string): boolean {
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/** `sha256=<hex HMAC of "<timestamp>.<raw body>">`, as senders of the generic format compute it. */
export function signGeneric(secret: string, timestamp: string, rawBody: Buffer | string): string {
  const hmac = createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody);
  return `sha256=${hmac.digest('hex')}`;
}

/**
 * Accepts a webhook only from someone holding that source's secret.
 *
 * - generic: HMAC-SHA256 over the timestamp and the exact body bytes, with the timestamp
 *   no more than five minutes off, so a captured request can't be replayed later. Within
 *   that window, replay.ts refuses a signature used before.
 * - alertmanager: `Authorization: Bearer <secret>`, since Alertmanager can send a token
 *   but can't sign. Use HTTPS so the token can't be read in transit.
 *
 * A source without a configured secret accepts nothing. Every failure gives the same
 * answer, so a caller learns nothing about which part was wrong.
 */
export function verifyWebhook(source: AlertSource, req: Request, now = Date.now()): void {
  const secret = secretFor(source);
  if (!secret) throw new InvalidSignatureError();

  if (source === 'alertmanager') {
    const [scheme, token] = req.get('authorization')?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token || !safeEqual(token, secret)) {
      throw new InvalidSignatureError();
    }
    return;
  }

  const signature = req.get(SIGNATURE_HEADER);
  const timestamp = req.get(TIMESTAMP_HEADER);
  if (!signature || !timestamp || !/^\d{1,12}$/.test(timestamp) || !req.rawBody) {
    throw new InvalidSignatureError();
  }
  if (Math.abs(now / 1000 - Number(timestamp)) > MAX_SKEW_SECONDS) {
    throw new InvalidSignatureError();
  }
  if (!safeEqual(signature, signGeneric(secret, timestamp, req.rawBody))) {
    throw new InvalidSignatureError();
  }
}
