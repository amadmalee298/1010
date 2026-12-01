import 'server-only';
import type { SupabaseServerClient } from '@/lib/supabase/server';
import type { IncomeRow } from '@/lib/database.types';
import type { IncomeInput } from '@/domain/schemas/income';
import { unwrap } from '../db';

export async function listIncomes(db: SupabaseServerClient, from: string, to: string): Promise<IncomeRow[]> {
  return unwrap(await db.rpc('list_incomes', { p_from: from, p_to: to }));
}

export async function recordIncome(db: SupabaseServerClient, i: IncomeInput) {
  return unwrap(await db.rpc('record_income', { p_entry_date: i.entry_date, p_kind: i.kind, p_amount: i.amount, p_account: i.account, p_memo: i.memo }));
}

export async function voidIncome(db: SupabaseServerClient, id: string, reason: string) {
  return unwrap(await db.rpc('void_income', { p_id: id, p_reason: reason }));
}
