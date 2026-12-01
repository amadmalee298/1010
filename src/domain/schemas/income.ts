import { z } from 'zod';
import { positiveMoney, requiredText, uuid } from './common';

/** Income recorded by hand: takings that did not go through the POS, or other income. */
export const incomeSchema = z.object({
  entry_date: z.iso.date(),
  kind: z.enum(['SALES', 'OTHER']),
  amount: positiveMoney,
  account: z.enum(['1001', '1010']),
  memo: requiredText(250),
});
export type IncomeInput = z.infer<typeof incomeSchema>;

export const voidIncomeSchema = z.object({ id: uuid, reason: requiredText(200) });
