import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireEmployee } from '@/server/auth';
import { listIncomes } from '@/server/repositories/income';
import { getT } from '@/i18n/server';
import { PageHeader, StatCard } from '@/components/ui/misc';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { IncomeManager } from '@/components/operations/income-manager';
import { MANAGEMENT } from '@/domain/permissions';
import { addDays, bangkokDate } from '@/domain/datetime';
import { formatTHB } from '@/domain/money';

const isDate = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function IncomePage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireEmployee(MANAGEMENT);
  const sp = await searchParams;
  const to = isDate(sp.to) ? sp.to : bangkokDate();
  const from = isDate(sp.from) ? sp.from : addDays(to, -30);
  const [t, db] = await Promise.all([getT(), createSupabaseServerClient()]);
  const incomes = await listIncomes(db, from, to);
  const live = incomes.filter((r) => !r.voided);
  const sales = live.filter((r) => r.kind === 'SALES').reduce((s, r) => s + Number(r.amount), 0);
  const other = live.filter((r) => r.kind === 'OTHER').reduce((s, r) => s + Number(r.amount), 0);
  return (
    <div className="p-4 lg:p-6">
      <PageHeader title={t.income.title} description={t.income.description} />
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <Input type="date" name="from" defaultValue={from} className="w-auto" aria-label={t.common.from} />
        <Input type="date" name="to" defaultValue={to} className="w-auto" aria-label={t.common.to} />
        <Button type="submit" variant="outline">{t.common.search}</Button>
      </form>
      <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-md">
        <StatCard label={t.income.kindSales} value={formatTHB(sales)} />
        <StatCard label={t.income.kindOther} value={formatTHB(other)} />
      </div>
      <IncomeManager incomes={incomes} />
    </div>
  );
}
