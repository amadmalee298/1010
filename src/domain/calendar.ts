/** Month calendar for the dashboard: grid layout, per-day profit and how each day looks. */

export interface CalendarDay {
  day: string; orders: number; net_sales: number; cogs: number; manual_sales: number; other_income: number;
  expenses: number; expense_count: number; waste: number; purchases: number; drawer_opened: boolean; closed_at: string | null;
}

export type CalendarMetric = 'sales' | 'profit' | 'orders' | 'costPct';

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const isMonth = (v: string | undefined): v is string => !!v && MONTH_RE.test(v);

/** First and last ISO date of a "YYYY-MM" month. */
export function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Leading blanks so the 1st lands on its weekday, weeks starting on Sunday (อา). */
export function leadingBlanks(month: string): number {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
}

export const daySales = (d: CalendarDay) => d.net_sales + d.manual_sales;

/** Net profit of one day, the same parts as report_pnl. */
export const dayProfit = (d: CalendarDay) => d.net_sales + d.manual_sales + d.other_income - d.cogs - d.waste - d.expenses;

/** Cost of goods as a share of sales (0–1), or null without sales. */
export const dayCostPct = (d: CalendarDay) => (daySales(d) > 0 ? d.cogs / daySales(d) : null);

export function metricValue(d: CalendarDay, metric: CalendarMetric): number | null {
  switch (metric) {
    case 'sales': return daySales(d);
    case 'profit': return dayProfit(d);
    case 'orders': return d.orders;
    case 'costPct': return dayCostPct(d);
  }
}

/**
 * How a day looks: `future`, `closed` (nothing happened), `missing` (the drawer was opened, stock was
 * bought or expenses were paid, but no sales were recorded — maybe forgotten), or `sold`.
 */
export type DayState = 'future' | 'closed' | 'missing' | 'sold';

export function dayState(d: CalendarDay, today: string): DayState {
  if (d.day > today) return 'future';
  if (daySales(d) > 0 || d.orders > 0) return 'sold';
  if (d.drawer_opened || d.purchases > 0 || d.expense_count > 0) return 'missing';
  return 'closed';
}

/**
 * Shade level 1–4 for a value among the month's values (quartiles of the days with sales), so a quiet
 * month still shows its better and worse days. For cost % a lower share is better, so it is inverted.
 */
export function shadeLevel(value: number, values: number[], invert = false): 1 | 2 | 3 | 4 {
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length <= 1) return 3;
  const rank = sorted.filter((v) => v <= value).length / sorted.length;
  const r = invert ? 1 - rank + 1 / sorted.length : rank;
  return r > 0.75 ? 4 : r > 0.5 ? 3 : r > 0.25 ? 2 : 1;
}

/** Short number for a cell: 2,640 → "2.6k", 980 → "980". */
export function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1000) return `${n < 0 ? '-' : ''}${(a / 1000).toFixed(a >= 10_000 ? 0 : 1)}k`;
  return `${Math.round(n)}`;
}
