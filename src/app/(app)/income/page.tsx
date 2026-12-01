import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireEmployee } from '@/server/auth';
import { listIncomes } from '@/server/repositories/income';
import { calendar } from '@/server/repositories/reports';
import Link from 'next/link';
import { getT } from '@/i18n/server';
import { PageHeader, StatCard } from '@/components/ui/misc';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { IncomeManager } from '@/components/operations/income-manager';
import { MANAGEMENT } from '@/domain/permissions';
import { addDays, bangkokDate } from '@/domain/datetime';
import { formatAmount, formatTHB } from '@/domain/money';
import { formatDate } from '@/domain/datetime';

const isDate = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export default async function IncomePage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireEmployee(MANAGEMENT);
  const sp = await searchParams;
  const to = isDate(sp.to) ? sp.to : bangkokDate();
  // Reports cover at most 366 days.
  const from = isDate(sp.from) && sp.from >= addDays(to, -366) ? sp.from : addDays(to, -30);
  const [t, db] = await Promise.all([getT(), createSupabaseServerClient()]);
  const [incomes, days] = await Promise.all([listIncomes(db, from, to), from <= to ? calendar(db, { from, to }) : Promise.resolve([])]);
  // Daily takings: POS sales (ex VAT, less refunds) next to what was recorded by hand, newest first.
  const daily = days
    .map((d) => ({ ...d, total: d.net_sales + d.manual_sales + d.other_income }))
    .filter((d) => d.total !== 0 || d.orders > 0)
    .reverse();
  const pos = days.reduce((s, d) => s + d.net_sales, 0);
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
      <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-xl">
        <StatCard label={t.income.total} value={formatTHB(pos + sales + other)} className="col-span-2" />
        <StatCard label={t.income.posSales} value={formatTHB(pos)} />
        <StatCard label={t.income.kindSales} value={formatTHB(sales)} />
        <StatCard label={t.income.kindOther} value={formatTHB(other)} />
      </div>

      <h2 className="mb-2 font-semibold">{t.income.daily}</h2>
      {daily.length ? (
        <ul className="mb-6 grid gap-2">
          {daily.map((d) => (
            <li key={d.day}>
              <Link href={`/orders?date=${d.day}`} className="flex items-center gap-3 rounded-2xl border bg-card p-3 hover:bg-muted">
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="text-sm font-medium">{formatDate(d.day)}</span>
                  <span className="text-xs text-muted-foreground">
                    {t.income.pos} {formatAmount(d.net_sales)} · {d.orders} {t.calendar.bills}
                    {d.manual_sales ? ` · ${t.income.kindSales} ${formatAmount(d.manual_sales)}` : ''}
                    {d.other_income ? ` · ${t.income.kindOther} ${formatAmount(d.other_income)}` : ''}
                  </span>
                </div>
                <span className="shrink-0 font-semibold tabular-nums">฿{formatAmount(d.total)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="mb-6 text-sm text-muted-foreground">{t.income.noDaily}</p>}

      <h2 className="mb-2 font-semibold">{t.income.manualList}</h2>
      <IncomeManager incomes={incomes} />
    </div>
  );
}
