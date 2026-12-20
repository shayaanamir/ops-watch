import { model, Schema } from 'mongoose';
import { InvalidSignatureError } from '../../errors/AppError';
import { MAX_SKEW_SECONDS } from './signature';

/**
 * Signatures of generic webhooks already accepted. A signed request is valid for
 * MAX_SKEW_SECONDS either side of its timestamp, so at most 2 × that from first to last
 * use; entries are kept that long, then MongoDB's TTL monitor removes them.
 */
const usedSignatureSchema = new Schema({
  signature: { type: String, required: true, unique: true },
  usedAt: { type: Date, required: true, default: Date.now, expires: 2 * MAX_SKEW_SECONDS },
});

export const UsedSignatureModel = model('UsedWebhookSignature', usedSignatureSchema);

function isDuplicateKey(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 11000;
}

/**
 * Records a verified signature as used, refusing one seen before (a replay) with the same
 * answer as any other bad signature. Atomic: of two identical requests racing, one wins.
 * Returns a function that releases it again, for a delivery that then fails to process,
 * so the sender's retry is not refused.
 */
export async function claimSignature(signature: string): Promise<() => Promise<void>> {
  try {
    await UsedSignatureModel.create({ signature });
  } catch (err) {
    if (isDuplicateKey(err)) throw new InvalidSignatureError();
    throw err;
  }
  return async () => {
    await UsedSignatureModel.deleteOne({ signature });
  };
}
