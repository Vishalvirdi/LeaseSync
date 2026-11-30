import { z } from 'zod';

// Wraps a Zod schema as Express middleware.
// `part` is 'body', 'query' or 'params'. Bad input gets a 400 with field errors.
// The checked, cleaned value is saved on req.valid[part].
export function validate(schema, part = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[part] ?? {});
    if (!result.success) {
      return res.status(400).json({
        error: 'Invalid input',
        fields: z.flattenError(result.error).fieldErrors,
      });
    }
    req.valid = { ...req.valid, [part]: result.data };
    next();
  };
}
