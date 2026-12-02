'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Ban, CalendarDays, ChevronLeft, ChevronRight, Plus, ReceiptText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { StatCard } from '@/components/ui/misc';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useI18n } from '@/i18n/client';
import { useAction } from '@/hooks/use-action';
import { dayDetailAction } from '@/server/actions/reports';
import { cn } from '@/lib/utils';
import { formatAmount, formatTHB } from '@/domain/money';
import { compact, dayState, leadingBlanks, shadeLevel, shiftMonth, type CalendarDay } from '@/domain/calendar';
import type { Dashboard } from '@/domain/schemas/reports';
import type { IncomeRow } from '@/lib/database.types';
import { IncomeFormDialog, VoidIncomeDialog } from './income-dialogs';

type View = 'total' | 'pos' | 'manual' | 'other';

const SHADES = {
  1: 'bg-primary/15 text-foreground',
  2: 'bg-primary/35 text-foreground',
  3: 'bg-primary/65 text-primary-foreground',
  4: 'bg-primary text-primary-foreground',
} as const;

const valueOf = (d: CalendarDay, v: View) =>
  v === 'pos' ? d.net_sales : v === 'manual' ? d.manual_sales : v === 'other' ? d.other_income : d.net_sales + d.manual_sales + d.other_income;

const stripMemo = (m: string) => m.replace(/^รายรับ(?: \(Telegram\))?: /, '');

function Line({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-1.5 text-sm', strong && 'border-t pt-2.5 text-base font-semibold')}>
      <span className="min-w-0">{label}{hint ? <span className="block text-xs font-normal text-muted-foreground">{hint}</span> : null}</span>
      <span className="shrink-0 tabular-nums">{value}</span>
    </div>
  );
}

/**
 * Income for a month as a calendar: each day shaded by its income (all, POS, recorded by hand or other),
 * dots for days with hand-recorded entries, closed and possibly forgotten days marked. Tap a day for its
 * income, its hand-recorded entries and a button to record income on that date.
 */
export function IncomeCalendar({ month, today, days, incomes }: { month: string; today: string; days: CalendarDay[]; incomes: IncomeRow[] }) {
  const { t, locale } = useI18n();
  const I = t.income;
  const C = t.calendar;
  const [view, setView] = useState<View>('total');
  const [open, setOpen] = useState<CalendarDay | null>(null);
  const [detail, setDetail] = useState<Dashboard | null>(null);
  const [recordOn, setRecordOn] = useState<string | null>(null);
  const [voiding, setVoiding] = useState<IncomeRow | null>(null);
  const load = useAction(dayDetailAction, { successMessage: false, refresh: false });

  const states = useMemo(() => new Map(days.map((d) => [d.day, dayState(d, today)])), [days, today]);
  const values = days.map((d) => valueOf(d, view)).filter((v) => v > 0);
  const live = incomes.filter((r) => !r.voided);
  const pos = days.reduce((s, d) => s + d.net_sales, 0);
  const manual = days.reduce((s, d) => s + d.manual_sales, 0);
  const other = days.reduce((s, d) => s + d.other_income, 0);
  const total = pos + manual + other;
  const sellingDays = days.filter((d) => states.get(d.day) === 'sold').length;
  const missing = days.filter((d) => states.get(d.day) === 'missing');
  const share = (v: number) => (total > 0 ? `${Math.max(0, (v / total) * 100)}%` : '0%');

  async function openDay(d: CalendarDay) {
    setOpen(d);
    setDetail(null);
    if (d.orders > 0) {
      const res = await load.run({ date: d.day });
      if (res) setDetail(res);
    }
  }

  const monthTitle = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));
  const weekdays = Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, 10, 1 + i))));
  const dayTitle = (iso: string) => new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-2">
        <StatCard label={I.total} value={formatTHB(total)} className="col-span-2" />
        <StatCard label={I.posSales} value={formatTHB(pos)} />
        <StatCard label={I.manualAndOther} value={formatTHB(manual + other)} />
      </div>
      <div className="flex justify-end"><Button onClick={() => setRecordOn(today)}><Plus /> {I.newIncome}</Button></div>

      <div className="flex items-center justify-between gap-2">
        <Button asChild variant="ghost" size="icon" aria-label={C.prev}><Link href={`/income?month=${shiftMonth(month, -1)}`}><ChevronLeft /></Link></Button>
        <h2 className="text-lg font-semibold">{monthTitle}</h2>
        <Button asChild variant="ghost" size="icon" aria-label={C.next}><Link href={`/income?month=${shiftMonth(month, 1)}`}><ChevronRight /></Link></Button>
      </div>

      <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label={C.metric}>
        {(['total', 'pos', 'manual', 'other'] as const).map((v) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}
            className={cn('rounded-lg px-1 py-2 text-xs font-medium sm:text-sm', view === v ? 'bg-card shadow-sm' : 'text-muted-foreground')}>
            {I.views[v]}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground">{weekdays.map((w, i) => <span key={i}>{w}</span>)}</div>
      <div className="-mt-2 grid grid-cols-7 gap-1">
        {Array.from({ length: leadingBlanks(month) }, (_, i) => <span key={`b${i}`} />)}
        {days.map((d) => {
          const state = states.get(d.day)!;
          const v = valueOf(d, view);
          const hasValue = v > 0;
          return (
            <button key={d.day} type="button" disabled={state === 'future'} onClick={() => void openDay(d)}
              className={cn(
                'relative flex aspect-[4/5] flex-col items-start rounded-lg p-1 text-left leading-tight',
                hasValue && SHADES[shadeLevel(v, values)],
                !hasValue && state === 'sold' && 'bg-primary/5',
                !hasValue && state === 'closed' && 'border border-border bg-card text-muted-foreground',
                !hasValue && state === 'missing' && 'border border-dashed border-warning bg-warning/10',
                state === 'future' && 'opacity-40',
                d.day === today && 'ring-2 ring-info ring-offset-1 ring-offset-background',
              )}>
              <span className="text-[11px] font-medium">{Number(d.day.slice(8))}</span>
              <span className="absolute right-1 top-1.5 flex gap-0.5">
                {d.manual_sales ? <i className="size-1.5 rounded-full bg-info ring-1 ring-card" aria-label={I.kindSales} /> : null}
                {d.other_income ? <i className="size-1.5 rounded-full bg-success ring-1 ring-card" aria-label={I.kindOther} /> : null}
              </span>
              {state === 'sold' || hasValue ? (
                <>
                  <span className="mt-auto text-xs font-semibold tabular-nums sm:text-sm">{hasValue ? compact(v) : '—'}</span>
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
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-info" />{I.kindSales}</span>
        <span className="flex items-center gap-1"><span className="size-2.5 rounded-full bg-success" />{I.kindOther}</span>
      </div>

      <section className="rounded-2xl border bg-card p-4">
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h3 className="font-semibold">{I.monthSummary} {monthTitle}</h3>
          <span className="text-xs text-muted-foreground">{C.openDays.replace('{n}', String(sellingDays))}{sellingDays ? ` · ${I.perDay} ${formatAmount(total / sellingDays)}` : ''}</span>
        </div>
        <div className="my-2 flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <span className="bg-primary" style={{ width: share(pos) }} />
          <span className="bg-info" style={{ width: share(manual) }} />
          <span className="bg-success" style={{ width: share(other) }} />
        </div>
        <Line label={I.posSales} value={formatAmount(pos)} />
        <Line label={`${I.kindSales} · ${live.filter((r) => r.kind === 'SALES').length} ${I.items}`} value={formatAmount(manual)} />
        <Line label={`${I.kindOther} · ${live.filter((r) => r.kind === 'OTHER').length} ${I.items}`} value={formatAmount(other)} />
        <Line label={`= ${I.total}`} value={formatAmount(total)} strong />
        {missing.length ? (
          <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-warning/15 p-2 text-xs">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
            {I.missingWarning.replace('{n}', String(missing.length)).replace('{days}', missing.map((d) => Number(d.day.slice(8))).join(', '))}
          </p>
        ) : null}
      </section>

      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent side="bottom" className="mx-auto max-w-lg">
          {open ? (() => {
            const dayIncomes = incomes.filter((r) => r.entry_date === open.day);
            const cash = detail?.by_payment.find((p) => p.method === 'CASH')?.amount ?? 0;
            const nonCash = (detail?.by_payment ?? []).filter((p) => p.method !== 'CASH').reduce((s, p) => s + p.amount, 0);
            const dayTotal = open.net_sales + open.manual_sales + open.other_income;
            return (
              <>
                <DialogHeader>
                  <DialogTitle>{dayTitle(open.day)}</DialogTitle>
                  <DialogDescription>{states.get(open.day) === 'missing' ? C.missingDay : states.get(open.day) === 'closed' ? C.closedDay : `${open.orders} ${C.bills}`}</DialogDescription>
                </DialogHeader>
                <div>
                  <Line label={I.posSales} value={formatAmount(open.net_sales)}
                    hint={open.orders ? [`${open.orders} ${C.bills} · ${C.avg} ${formatAmount(open.net_sales / open.orders)}`,
                      detail ? `${I.cash} ${formatAmount(cash)} · ${I.transfer} ${formatAmount(nonCash)}` : null].filter(Boolean).join(' · ') : undefined} />
                  {open.manual_sales ? <Line label={`+ ${I.kindSales}`} value={formatAmount(open.manual_sales)} /> : null}
                  {open.other_income ? <Line label={`+ ${I.kindOther}`} value={formatAmount(open.other_income)} /> : null}
                  <Line label={`= ${I.dayTotal}`} value={formatAmount(dayTotal)} strong />
                </div>

                {dayIncomes.length ? (
                  <div className="grid min-w-0 gap-2">
                    <p className="text-xs text-muted-foreground">{I.manualList}</p>
                    {dayIncomes.map((r) => (
                      <div key={r.id} className={cn('flex min-w-0 items-center gap-2 rounded-xl border p-2.5 text-sm', r.voided && 'opacity-50')}>
                        <Badge className="shrink-0" variant={r.kind === 'SALES' ? 'info' : 'success'}>{r.kind === 'SALES' ? I.kindSalesShort : I.kindOther}</Badge>
                        <span className={cn('min-w-0 flex-1 truncate', r.voided && 'line-through')}>{stripMemo(r.memo)} · {r.account === '1010' ? I.transfer : I.cash}</span>
                        <span className={cn('shrink-0 font-semibold tabular-nums', r.voided && 'line-through')}>{formatAmount(Number(r.amount))}</span>
                        {r.voided ? <Badge variant="destructive">{I.voided}</Badge>
                          : <Button size="icon" variant="ghost" aria-label={I.void} onClick={() => setVoiding(r)}><Ban className="text-destructive" /></Button>}
                      </div>
                    ))}
                  </div>
                ) : null}

                <Button onClick={() => setRecordOn(open.day)}><Plus /> {I.recordForDay}</Button>
                <div className="grid grid-cols-2 gap-2">
                  {open.orders ? <Button asChild variant="outline"><Link href={`/orders?date=${open.day}`}><ReceiptText /> {I.viewBills.replace('{n}', String(open.orders))}</Link></Button> : <span />}
                  <Button asChild variant="outline"><Link href={`/dashboard?view=calendar&month=${open.day.slice(0, 7)}&day=${open.day}`}><CalendarDays /> {I.viewProfit}</Link></Button>
                </div>
              </>
            );
          })() : null}
        </DialogContent>
      </Dialog>

      <IncomeFormDialog date={recordOn} onClose={() => setRecordOn(null)} />
      <VoidIncomeDialog row={voiding} onClose={() => setVoiding(null)} />
    </div>
  );
}
