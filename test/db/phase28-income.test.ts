import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, hasDb, type TestDb } from './harness';
import { seedShop } from './fixtures';

describe.skipIf(!hasDb)('Phase 28: income recorded by hand', () => {
  let db: TestDb;
  let owner: string, manager: string, cashier: string;
  let today: string;
  const pnl = async () => (await db.asOne<{ p: Record<string, number> }>(owner, `select public.report_pnl($1::date, $1::date) as p`, [today])).p;
  const bal = async (code: string) =>
    Number((await db.adminOne<{ b: string }>(`select coalesce(sum(debit - credit), 0) as b from public.gl_lines where account_code = $1`, [code])).b);

  beforeAll(async () => {
    db = await createTestDb();
    owner = await db.createEmployee('OWNER');
    manager = await db.createEmployee('MANAGER');
    cashier = await db.createEmployee('CASHIER');
    await seedShop(db, owner);
    today = (await db.adminOne<{ d: string }>(`select public.bkk_date(now())::text as d`)).d;
  });
  afterAll(() => db?.destroy());

  it('records takings and other income into the ledger and the P&L', async () => {
    const before = await pnl();
    await db.as(manager, `select public.record_income($1::date, 'SALES', 2319, '1010', 'ยอดขายหน้าร้าน (นอกระบบ)')`, [today]);
    await db.as(owner, `select public.record_income($1::date, 'OTHER', 150.5, '1001', 'ขายกล่องเก่า')`, [today]);
    const after = await pnl();
    expect(Number(after.manual_sales) - Number(before.manual_sales)).toBeCloseTo(2319, 2);
    expect(Number(after.other_income) - Number(before.other_income)).toBeCloseTo(150.5, 2);
    expect(Number(after.net_profit) - Number(before.net_profit)).toBeCloseTo(2469.5, 2);
    expect(await bal('1010')).toBeCloseTo(2319, 2);
    expect(await bal('4900')).toBeCloseTo(-150.5, 2);
    const list = await db.as<{ kind: string; amount: string; account: string; voided: boolean }>(owner, `select * from public.list_incomes($1::date, $1::date)`, [today]);
    expect(list.map((r) => [r.kind, Number(r.amount), r.account, r.voided])).toEqual(expect.arrayContaining([['SALES', 2319, '1010', false], ['OTHER', 150.5, '1001', false]]));
  });

  it('undoes an income on its own date, once', async () => {
    const [row] = await db.as<{ id: string }>(owner, `select id from public.list_incomes($1::date, $1::date) where kind = 'OTHER'`, [today]);
    await db.as(manager, `select public.void_income($1, 'บันทึกผิด')`, [row!.id]);
    expect(Number((await pnl()).other_income)).toBeCloseTo(0, 2);
    await expect(db.as(manager, `select public.void_income($1, 'ซ้ำ')`, [row!.id])).rejects.toThrow(/already reversed/);
    const [again] = await db.as<{ voided: boolean }>(owner, `select voided from public.list_incomes($1::date, $1::date) where id = $2`, [today, row!.id]);
    expect(again!.voided).toBe(true);
  });

  it('is for owners and managers, and validates', async () => {
    await expect(db.as(cashier, `select public.record_income(null, 'SALES', 10, '1001', 'x')`)).rejects.toThrow();
    expect(await db.as(cashier, `select * from public.list_incomes($1::date, $1::date)`, [today])).toEqual([]);
    await expect(db.as(owner, `select public.record_income(null, 'SALES', 10.001, '1001', 'x')`)).rejects.toThrow(/VALIDATION/);
    await expect(db.as(owner, `select public.record_income(null, 'SALES', 10, '1190', 'x')`)).rejects.toThrow(/VALIDATION/);
  });
});
