/**
 * JSON options for every model: expose `id` instead of `_id`, drop `__v`.
 * Use as `new Schema({...}, { timestamps: true, toJSON: toJSONOptions })`.
 */
export const toJSONOptions = {
  virtuals: true,
  versionKey: false,
  transform: (_doc: unknown, ret: Record<string, unknown>) => {
    delete ret._id;
    return ret;
  },
};
