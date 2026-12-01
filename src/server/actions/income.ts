'use server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { defineAction } from '../action';
import { MANAGEMENT } from '@/domain/permissions';
import { incomeSchema, voidIncomeSchema } from '@/domain/schemas/income';
import * as income from '../repositories/income';

const paths = ['/income', '/dashboard', '/reports', '/accounting'];

export const recordIncomeAction = defineAction({
  input: incomeSchema, roles: MANAGEMENT, revalidate: paths,
  handler: async (input) => (await income.recordIncome(await createSupabaseServerClient(), input)).entry_number,
});

export const voidIncomeAction = defineAction({
  input: voidIncomeSchema, roles: MANAGEMENT, revalidate: paths,
  handler: async ({ id, reason }) => (await income.voidIncome(await createSupabaseServerClient(), id, reason)).entry_number,
});
