import { model, Schema } from 'mongoose';

interface ICounter {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>({
  _id: { type: String, required: true },
  seq: { type: Number, required: true, default: 0 },
});

const CounterModel = model<ICounter>('Counter', counterSchema);

/**
 * The next number in a named sequence (1, 2, 3…). A single atomic `$inc` upsert, so
 * concurrent callers can never receive the same number.
 */
export async function nextSequence(name: string): Promise<number> {
  const counter = await CounterModel.findOneAndUpdate(
    { _id: name },
    { $inc: { seq: 1 } },
    { upsert: true, new: true },
  );
  return counter.seq;
}
