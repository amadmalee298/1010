import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireEmployee } from '@/server/auth';
import { listIncomes } from '@/server/repositories/income';
import { calendar } from '@/server/repositories/reports';
import { getT } from '@/i18n/server';
import { PageHeader } from '@/components/ui/misc';
import { IncomeCalendar } from '@/components/operations/income-calendar';
import { MANAGEMENT } from '@/domain/permissions';
import { bangkokDate } from '@/domain/datetime';
import { isMonth, monthRange } from '@/domain/calendar';

export default async function IncomePage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireEmployee(MANAGEMENT);
  const sp = await searchParams;
  const today = bangkokDate();
  const month = isMonth(sp.month) ? sp.month : today.slice(0, 7);
  const range = monthRange(month);
  const [t, db] = await Promise.all([getT(), createSupabaseServerClient()]);
  const [days, incomes] = await Promise.all([calendar(db, range), listIncomes(db, range.from, range.to)]);
  return (
    <div className="p-4 lg:p-6">
      <PageHeader title={t.income.title} description={t.income.description} />
      <div className="max-w-2xl"><IncomeCalendar month={month} today={today} days={days} incomes={incomes} /></div>
    </div>
  );
}
