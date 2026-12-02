import Link from 'next/link';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { requireEmployee } from '@/server/auth';
import { calendar, dashboard, profitAndLoss } from '@/server/repositories/reports';
import { CalendarView } from '@/components/reports/calendar-view';
import { isMonth, monthRange } from '@/domain/calendar';
import { cn } from '@/lib/utils';
import { getT } from '@/i18n/server';
import { PageHeader, StatCard } from '@/components/ui/misc';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ColumnChart, RankedBars } from '@/components/reports/charts';
import { MANAGEMENT } from '@/domain/permissions';
import { formatAmount, formatPercent, formatQty, formatTHB } from '@/domain/money';
import { bangkokDate, formatDate } from '@/domain/datetime';

export const dynamic = 'force-dynamic';

function ViewTabs({ view, labels }: { view: 'today' | 'calendar'; labels: { today: string; calendar: string } }) {
  return (
    <div className="grid w-full max-w-xs grid-cols-2 gap-1 rounded-xl bg-muted p-1">
      {(['today', 'calendar'] as const).map((v) => (
        <Link key={v} href={v === 'today' ? '/dashboard' : '/dashboard?view=calendar'} aria-current={view === v ? 'page' : undefined}
          className={cn('rounded-lg px-3 py-2 text-center text-sm font-medium', view === v ? 'bg-card shadow-sm' : 'text-muted-foreground')}>
          {labels[v]}
        </Link>
      ))}
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ view?: string; month?: string; day?: string }> }) {
  await requireEmployee(MANAGEMENT);
  const sp = await searchParams;
  const [t, db] = await Promise.all([getT(), createSupabaseServerClient()]);
  if (sp.view === 'calendar') {
    const today = bangkokDate();
    const month = isMonth(sp.month) ? sp.month : today.slice(0, 7);
    const range = monthRange(month);
    const [days, pnl] = await Promise.all([calendar(db, range), profitAndLoss(db, range)]);
    return (
      <div className="grid gap-4 p-4 lg:p-6">
        <PageHeader title={t.calendar.title} />
        <ViewTabs view="calendar" labels={t.calendar} />
        <div className="max-w-2xl"><CalendarView month={month} today={today} days={days} pnl={pnl} initialDay={sp.day} /></div>
      </div>
    );
  }
  const d = await dashboard(db);
  const p = d.pnl;
  const R = t.reports;
  return (
    <div className="grid gap-5 p-4 lg:p-6">
      <PageHeader title={R.dashboard} description={`${formatDate(d.date)} · ${R.definitions}`}
        actions={!d.open_session ? <Badge variant="warning">{R.noSession}</Badge> : undefined} />
      <ViewTabs view="today" labels={t.calendar} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <StatCard label={R.todaySales} value={formatTHB(p.net_sales + p.manual_sales)} className="col-span-2"
          hint={p.manual_sales || p.other_income ? [p.manual_sales ? `${R.manualSales} ฿${formatAmount(p.manual_sales)}` : null, p.other_income ? `${R.otherIncome} ฿${formatAmount(p.other_income)}` : null].filter(Boolean).join(' · ') : undefined} />
        <StatCard label={R.todayOrders} value={d.orders} hint={`${R.avgTicket} ฿${formatAmount(d.avg_ticket)}`} />
        <StatCard label={R.cogs} value={formatAmount(p.cogs)} />
        <StatCard label={R.grossProfit} value={formatAmount(p.gross_profit)} hint={p.gross_margin === null ? undefined : `${R.grossMargin} ${formatPercent(p.gross_margin)}`} />
        <StatCard label={R.expenses} value={formatAmount(p.expenses_total)} />
        <StatCard label={R.waste} value={formatAmount(p.waste + p.shrinkage)} tone={p.waste > 0 ? 'warning' : 'default'} />
        <StatCard label={R.netProfit} value={formatAmount(p.net_profit)} tone={p.net_profit >= 0 ? 'success' : 'destructive'} />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>{R.salesTrend}</CardTitle></CardHeader>
          <CardContent><ColumnChart title={R.salesTrend} data={d.trend.map((x) => ({ label: x.day.slice(5).replace('-', '/'), value: x.net_sales }))} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{R.paymentBreakdown}</CardTitle></CardHeader>
          <CardContent>
            {d.by_payment.length
              ? <RankedBars title={R.paymentBreakdown} data={d.by_payment.map((x) => ({ label: t.pos.method[x.method], value: x.amount }))} />
              : <p className="text-sm text-muted-foreground">{t.common.noData}</p>}
          </CardContent>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>{R.salesByHour}</CardTitle></CardHeader>
          <CardContent>
            <ColumnChart title={R.salesByHour} height={200}
              data={Array.from({ length: 16 }, (_, i) => i + 7).map((h) => ({ label: `${h}:00`, value: d.by_hour.find((x) => x.hour === h)?.net_sales ?? 0 }))} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>{R.topProducts}</CardTitle></CardHeader>
          <CardContent className="grid gap-2">
            {d.top_products.length === 0 ? <p className="text-sm text-muted-foreground">{t.common.noData}</p> : null}
            {d.top_products.map((x, i) => (
              <div key={x.product_name} className="flex items-center justify-between gap-2 text-sm">
                <span>{i + 1}. {x.product_name} <span className="text-muted-foreground">× {formatQty(x.quantity)}</span></span>
                <span className="tabular-nums">฿{formatAmount(x.net_sales)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle>{R.lowStock}</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {d.low_stock.length === 0 ? <p className="text-sm text-muted-foreground">✓</p> : null}
          {d.low_stock.map((x) => (
            <Link key={x.id} href="/inventory"><Badge variant="destructive">{x.name_th}: {formatQty(x.stock_qty)} / {formatQty(x.reorder_level)} {x.unit}</Badge></Link>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
