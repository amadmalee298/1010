'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ChevronLeft, ChevronRight, ReceiptText, Trophy, Wallet } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useI18n } from '@/i18n/client';
import { useAction } from '@/hooks/use-action';
import { dayDetailAction } from '@/server/actions/reports';
import { cn } from '@/lib/utils';
import { formatAmount, formatQty } from '@/domain/money';
import {
  compact, dayCostPct, dayProfit, daySales, dayState, leadingBlanks, metricValue, shadeLevel, shiftMonth,
  type CalendarDay, type CalendarMetric,
} from '@/domain/calendar';
import type { Dashboard, ProfitAndLoss } from '@/domain/schemas/reports';

const SHADES = {
  1: 'bg-primary/15 text-foreground',
  2: 'bg-primary/35 text-foreground',
  3: 'bg-primary/65 text-primary-foreground',
  4: 'bg-primary text-primary-foreground',
} as const;

const timeOf = (iso: string) => new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' }).format(new Date(iso));
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '');
const dayLabel = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

function Line({ label, value, hint, tone, strong }: { label: string; value: string; hint?: string; tone?: 'minus' | 'plus' | 'good' | 'bad'; strong?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-1.5 text-sm', strong && 'border-t pt-2.5 text-base font-semibold')}>
      <span className="min-w-0">
        {label}
        {hint ? <span className="block text-xs font-normal text-muted-foreground">{hint}</span> : null}
      </span>
      <span className={cn('shrink-0 tabular-nums', tone === 'minus' && 'text-destructive', tone === 'good' && 'text-success', tone === 'bad' && 'text-destructive')}>{value}</span>
    </div>
  );
}

/**
 * Month calendar: one cell per day shaded by the chosen figure (sales, profit, bills, cost %), closed
 * days grey and days that look forgotten (drawer opened or stock bought, no sales) flagged. Tap a day
 * for its P&L, sales by hour and best sellers; under the grid, the month's P&L.
 */
export function CalendarView({ month, today, days, pnl, initialDay }: { month: string; today: string; days: CalendarDay[]; pnl: ProfitAndLoss; initialDay?: string }) {
  const { t, locale } = useI18n();
  const C = t.calendar;
  const [metric, setMetric] = useState<CalendarMetric>('sales');
  const [open, setOpen] = useState<CalendarDay | null>(null);
  const [detail, setDetail] = useState<Dashboard | null>(null);
  const load = useAction(dayDetailAction, { successMessage: false, refresh: false });

  const states = useMemo(() => new Map(days.map((d) => [d.day, dayState(d, today)])), [days, today]);
  const sold = days.filter((d) => states.get(d.day) === 'sold');
  const values = sold.map((d) => metricValue(d, metric)).filter((v): v is number => v !== null);
  const best = sold.reduce<CalendarDay | null>((b, d) => (!b || daySales(d) > daySales(b) ? d : b), null);
  const missing = days.filter((d) => states.get(d.day) === 'missing');
  const orders = days.reduce((s, d) => s + d.orders, 0);

  const sales = pnl.net_sales + pnl.manual_sales;
  const gross = sales - pnl.cogs;
  const otherCosts = pnl.waste + pnl.shrinkage;
  const topExpenses = [...pnl.expenses].sort((a, b) => b.amount - a.amount).slice(0, 4);

  async function openDay(d: CalendarDay) {
    setOpen(d);
    setDetail(null);
    const res = await load.run({ date: d.day });
    if (res) setDetail(res);
  }

  // Opened from another page for one day (e.g. "ดูกำไรวันนี้" on the income page).
  useEffect(() => {
    const d = initialDay ? days.find((x) => x.day === initialDay) : undefined;
    if (d) void openDay(d);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDay]);

  const monthTitle = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 1 + i))));
  const cellValue = (d: CalendarDay) => {
    const v = metricValue(d, metric);
    if (v === null) return '—';
    return metric === 'costPct' ? `${Math.round(v * 100)}%` : metric === 'orders' ? `${v}` : compact(v);
  };

  return (
    <div className="grid gap-4">
      <div className="flex items-center justify-between gap-2">
        <Button asChild variant="ghost" size="icon" aria-label={C.prev}><Link href={`/dashboard?view=calendar&month=${shiftMonth(month, -1)}`}><ChevronLeft /></Link></Button>
        <h2 className="text-lg font-semibold">{monthTitle}</h2>
        <Button asChild variant="ghost" size="icon" aria-label={C.next}><Link href={`/dashboard?view=calendar&month=${shiftMonth(month, 1)}`}><ChevronRight /></Link></Button>
      </div>

      <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label={C.metric}>
        {(['sales', 'profit', 'orders', 'costPct'] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={metric === m} onClick={() => setMetric(m)}
            className={cn('rounded-lg px-2 py-2 text-xs font-medium sm:text-sm', metric === m ? 'bg-card shadow-sm' : 'text-muted-foreground')}>
            {C.metrics[m]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">
        {weekdays.map((w, i) => <span key={i}>{w}</span>)}
      </div>
      <div className="-mt-2 grid grid-cols-7 gap-1">
        {Array.from({ length: leadingBlanks(month) }, (_, i) => <span key={`b${i}`} />)}
        {days.map((d) => {
          const state = states.get(d.day)!;
          const n = Number(d.day.slice(8));
          const v = metricValue(d, metric);
          const shade = state === 'sold' && v !== null ? SHADES[shadeLevel(v, values, metric === 'costPct')] : '';
          const losing = metric === 'profit' && state === 'sold' && dayProfit(d) < 0;
          return (
            <button key={d.day} type="button" disabled={state === 'future'} onClick={() => void openDay(d)}
              className={cn(
                'relative flex aspect-[4/5] flex-col items-start rounded-lg p-1 text-left leading-tight transition',
                state === 'sold' && shade,
                losing && 'bg-destructive/15 text-destructive',
                state === 'closed' && 'border border-border bg-card text-muted-foreground',
                state === 'missing' && 'border border-dashed border-warning bg-warning/10',
                state === 'future' && 'opacity-40',
                d.day === today && 'ring-2 ring-info ring-offset-1 ring-offset-background',
              )}>
              <span className="text-[11px] font-medium">{n}</span>
              {best && d.day === best.day ? <Trophy className="absolute right-1 top-1 size-3" aria-label={C.bestDay} /> : null}
              {state === 'sold' ? (
                <>
                  <span className="mt-auto text-xs font-semibold tabular-nums sm:text-sm">{cellValue(d)}</span>
                  <span className="text-[10px] opacity-80">{d.orders} {C.bills}</span>
                </>
              ) : state === 'missing' ? (
                <span className="mt-auto flex flex-col text-[10px] text-warning-strong"><AlertTriangle className="size-3" />{C.noSales}</span>
              ) : state === 'closed' ? <span className="mt-auto text-[10px]">{C.closed}</span> : null}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><span className="size-3 rounded bg-primary/15" />{C.low}</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded bg-primary" />{C.high}</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded border border-border bg-card" />{C.closed}</span>
        <span className="flex items-center gap-1"><span className="size-3 rounded border border-dashed border-warning" />{C.noSales}</span>
      </div>

      <section className="rounded-2xl border bg-card p-4">
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">{C.monthSummary} {monthTitle}</h3>
          <span className="text-xs text-muted-foreground">{orders} {C.bills} · {C.openDays.replace('{n}', String(sold.length))}</span>
        </div>
        <Line label={C.sales} value={formatAmount(sales)} hint={pnl.manual_sales ? `${t.reports.manualSales} ${formatAmount(pnl.manual_sales)}` : undefined} />
        <Line label={`− ${C.cogs} ${pct(pnl.cogs, sales)}`} value={formatAmount(pnl.cogs)} tone="minus" />
        <Line label={`= ${C.grossProfit} ${pct(gross, sales)}`} value={formatAmount(gross)} strong />
        <Line label={`− ${C.expenses} ${pct(pnl.expenses_total, sales)}`} value={formatAmount(pnl.expenses_total)} tone="minus"
          hint={topExpenses.map((e) => `${e.category} ${formatAmount(e.amount)}`).join(' · ') || undefined} />
        {otherCosts ? <Line label={`− ${C.waste}`} value={formatAmount(otherCosts)} tone="minus" /> : null}
        {pnl.other_income ? <Line label={`+ ${t.reports.otherIncome}`} value={formatAmount(pnl.other_income)} /> : null}
        <Line label={`= ${C.netProfit} ${pct(pnl.net_profit, sales)}`} value={formatAmount(pnl.net_profit)} strong tone={pnl.net_profit >= 0 ? 'good' : 'bad'} />
        {missing.length ? (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-warning/15 p-2 text-xs">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{C.missingWarning.replace('{n}', String(missing.length))}
          </p>
        ) : null}
      </section>

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent side="bottom" className="mx-auto max-w-lg">
          {open ? (() => {
            const s = daySales(open);
            const profit = dayProfit(open);
            const costPct = dayCostPct(open);
            const exp = detail?.pnl.expenses ?? [];
            const hours = (detail?.by_hour ?? []).filter((h) => h.orders > 0);
            const maxHour = Math.max(1, ...hours.map((h) => h.net_sales));
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{dayLabel(open.day, locale)}</DialogTitle>
                  <DialogDescription>{states.get(open.day) === 'closed' ? C.closedDay : states.get(open.day) === 'missing' ? C.missingDay : `${open.orders} ${C.bills}`}</DialogDescription>
                </DialogHeader>
                <div>
                  <Line label={C.sales} value={formatAmount(s)} hint={open.orders ? `${open.orders} ${C.bills} · ${C.avg} ${formatAmount(open.orders ? open.net_sales / open.orders : 0)}` : undefined} />
                  <Line label={`− ${C.cogs}${costPct !== null ? ` (${Math.round(costPct * 100)}%)` : ''}`} value={formatAmount(open.cogs)} tone="minus" />
                  <Line label={`− ${C.dayExpenses}`} value={formatAmount(open.expenses)} tone="minus"
                    hint={exp.map((e) => `${e.category} ${formatAmount(e.amount)}`).join(' · ') || undefined} />
                  {open.waste ? <Line label={`− ${C.waste}`} value={formatAmount(open.waste)} tone="minus" /> : null}
                  {open.other_income ? <Line label={`+ ${t.reports.otherIncome}`} value={formatAmount(open.other_income)} /> : null}
                  <Line label={`= ${C.netProfit}${s > 0 ? ` (${pct(profit, s)})` : ''}`} value={formatAmount(profit)} strong tone={profit >= 0 ? 'good' : 'bad'} />
                </div>

                {open.orders ? (
                  <>
                    {load.pending && !detail ? <p className="text-sm text-muted-foreground">…</p> : hours.length ? (
                      <div className="grid gap-1.5">
                        <h4 className="text-sm font-semibold">{C.byHour}</h4>
                        {hours.map((h) => (
                          <div key={h.hour} className="grid grid-cols-[3.5rem_2rem_4rem_1fr] items-center gap-2 text-xs tabular-nums">
                            <span>{h.hour}–{h.hour + 1}</span><span className="text-right">{h.orders}</span>
                            <span className="text-right">{formatAmount(h.net_sales)}</span>
                            <span className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(4, (h.net_sales / maxHour) * 100)}%` }} />
                          </div>
                        ))}
                      </div>
                    ) : null}
                    {detail?.top_products.length ? (
                      <>
                        <h4 className="text-sm font-semibold">{C.topProducts}</h4>
                        <div className="grid gap-1 text-sm">
                          {detail.top_products.map((p) => (
                            <div key={p.product_name} className="flex justify-between gap-2">
                              <span className="truncate">{p.product_name} <span className="text-muted-foreground">× {formatQty(p.quantity)}</span></span>
                              <span className="tabular-nums">{formatAmount(p.net_sales)}</span>
                            </div>
                          ))}
                        </div>
                      </>
                    ) : null}
                  </>
                ) : null}

                <div className="grid gap-2">
                  {open.orders ? (
                    <Button asChild variant="outline" className="justify-start"><Link href={`/orders?date=${open.day}`}><ReceiptText /> {C.viewBills.replace('{n}', String(open.orders))}</Link></Button>
                  ) : null}
                  <Button asChild variant="outline" className="justify-start">
                    <Link href={`/expenses?from=${open.day}&to=${open.day}`}>
                      <Wallet /> {C.expenseItems.replace('{n}', String(open.expense_count))}
                      {open.closed_at ? <span className="ml-auto text-xs text-muted-foreground">✓ {C.closedAt} {timeOf(open.closed_at)}</span> : null}
                    </Link>
                  </Button>
                </div>
              </>
            );
          })() : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
