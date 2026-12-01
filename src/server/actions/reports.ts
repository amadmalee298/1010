'use server';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { defineAction } from '../action';
import { MANAGEMENT } from '@/domain/permissions';
import { dashboard } from '../repositories/reports';

/** One day's details for the dashboard calendar sheet: hours, best sellers, expenses by category. */
export const dayDetailAction = defineAction({
  input: z.object({ date: z.iso.date() }), roles: MANAGEMENT,
  handler: async ({ date }) => dashboard(await createSupabaseServerClient(), date),
});
