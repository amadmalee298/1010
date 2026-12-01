import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createTestDb, hasDb, type TestDb } from './harness';
import { openSession, seedShop } from './fixtures';

type Day = { day: string; orders: number; net_sales: number; cogs: number; manual_sales: number; other_income: number;
  expenses: number; expense_count: number; waste: number; purchases: number; drawer_opened: boolean };

describe.skipIf(!hasDb)('Phase 29: dashboard calendar', () => {
  let db: TestDb;
  let owner: string, cashier: string;
  let shop: Awaited<ReturnType<typeof seedShop>>;
  let today: string;

  beforeAll(async () => {
    db = await createTestDb();
    owner = await db.createEmployee('OWNER');
    cashier = await db.createEmployee('CASHIER');
    shop = await seedShop(db, owner);
    today = (await db.adminOne<{ d: string }>(`select public.bkk_date(now())::text as d`)).d;
  });
  afterAll(() => db?.destroy());

  it('adds up one row per day and matches report_pnl for the same day', async () => {
    await openSession(db, cashier);
    await db.asOne(cashier, `select public.create_order($1::jsonb) as o`, [JSON.stringify({
      client_ref: randomUUID(), items: [{ product_id: shop.custard, quantity: 2 }], payments: [{ method: 'CASH', amount: 118, tendered: 118 }],
    })]);
    await db.as(owner, `select public.record_waste($1, 2, 'หมดอายุ')`, [shop.egg]);
    await db.as(owner, `select public.record_income($1::date, 'OTHER', 50, '1001', 'ขายกล่อง')`, [today]);
    const rows = (await db.asOne<{ c: Day[] }>(owner, `select public.report_calendar($1::date - 2, $1::date) as c`, [today])).c;
    expect(rows).toHaveLength(3);
    const d = rows[2]!;
    expect(d.day).toBe(today);
    expect(Number(d.orders)).toBe(1);
    expect(d.drawer_opened).toBe(true);
    expect(Number(d.other_income)).toBe(50);
    expect(Number(d.waste)).toBeGreaterThan(0);
    const p = (await db.asOne<{ p: Record<string, number> }>(owner, `select public.report_pnl($1::date, $1::date) as p`, [today])).p;
    const net = Number(d.net_sales) + Number(d.manual_sales) + Number(d.other_income) - Number(d.cogs) - Number(d.waste) - Number(d.expenses);
    expect(net).toBeCloseTo(Number(p.net_profit), 2);
    expect(Number(rows[0]!.orders)).toBe(0);
  });

  it('is for owners and managers', async () => {
    await expect(db.as(cashier, `select public.report_calendar($1::date, $1::date)`, [today])).rejects.toThrow();
  });
});
