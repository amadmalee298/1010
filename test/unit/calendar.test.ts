import { describe, expect, it } from 'vitest';
import { compact, dayProfit, dayState, leadingBlanks, monthRange, shadeLevel, shiftMonth, type CalendarDay } from '@/domain/calendar';

const day = (p: Partial<CalendarDay>): CalendarDay => ({
  day: '2026-11-10', orders: 0, net_sales: 0, cogs: 0, manual_sales: 0, other_income: 0, expenses: 0, expense_count: 0,
  waste: 0, purchases: 0, drawer_opened: false, closed_at: null, ...p,
});

describe('calendar month helpers', () => {
  it('works out ranges, month steps and where the 1st falls', () => {
    expect(monthRange('2026-11')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(monthRange('2028-02').to).toBe('2028-02-29');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(leadingBlanks('2026-11')).toBe(0); // 1 Nov 2026 is a Sunday
    expect(leadingBlanks('2026-12')).toBe(2); // Tuesday
  });
});

describe('calendar days', () => {
  it('computes profit like the P&L', () => {
    expect(dayProfit(day({ net_sales: 3026, cogs: 1059, expenses: 640, other_income: 10, waste: 10 }))).toBe(1327);
  });
  it('tells sold, closed, future and possibly forgotten days apart', () => {
    expect(dayState(day({ net_sales: 100, orders: 2 }), '2026-11-30')).toBe('sold');
    expect(dayState(day({ manual_sales: 500 }), '2026-11-30')).toBe('sold');
    expect(dayState(day({}), '2026-11-30')).toBe('closed');
    expect(dayState(day({ purchases: 300 }), '2026-11-30')).toBe('missing');
    expect(dayState(day({ drawer_opened: true }), '2026-11-30')).toBe('missing');
    expect(dayState(day({ day: '2026-12-01' }), '2026-11-30')).toBe('future');
  });
  it('shades by rank within the month, inverted for cost %', () => {
    const v = [100, 200, 300, 400];
    expect(shadeLevel(400, v)).toBe(4);
    expect(shadeLevel(100, v)).toBe(1);
    expect(shadeLevel(100, v, true)).toBe(4);
    expect(shadeLevel(5, [5])).toBe(3);
  });
  it('shortens numbers for the cells', () => {
    expect(compact(2640)).toBe('2.6k');
    expect(compact(12500)).toBe('13k');
    expect(compact(980.4)).toBe('980');
    expect(compact(-1500)).toBe('-1.5k');
  });
});
