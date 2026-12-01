-- Phase 29: one row per day for the dashboard calendar.
-- Per Bangkok date: POS sales (ex VAT, less refunds), bills, cost of goods, income recorded by hand,
-- expenses (and how many), waste and count shrinkage, stock purchases, and whether the drawer was
-- opened / when it was closed. Net profit per day = sales + hand-recorded sales + other income
-- − cost of goods − waste/shrinkage − expenses (the same parts as report_pnl).

create or replace function public.report_calendar(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare v jsonb;
begin
  perform public.require_report_range(p_from, p_to);
  with days as (select gs::date as day from generate_series(p_from, p_to, interval '1 day') gs),
  sales as (
    select business_date as day, count(*) as orders, sum(sales_ex_vat - refunds_ex_vat) as net_sales,
           sum(cogs_total - cogs_reversed) as cogs
      from public.order_financials where business_date between p_from and p_to group by 1),
  manual as (
    select j.entry_date as day,
           sum(l.credit - l.debit) filter (where l.account_code in ('4000', '4010')) as manual_sales,
           sum(l.credit - l.debit) filter (where l.account_code = '4900') as other_income
      from public.journal_lines l join public.journal_entries j on j.id = l.entry_id
     where l.account_code in ('4000', '4010', '4900') and j.entry_date between p_from and p_to group by 1),
  shrink_journal as (
    select j.entry_date as day, sum(l.credit - l.debit) as moved
      from public.journal_lines l join public.journal_entries j on j.id = l.entry_id
     where l.account_code = '5300' and j.entry_date between p_from and p_to group by 1),
  exp as (
    select expense_date as day, sum(amount) as expenses, count(*) as expense_count
      from public.expenses where voided_at is null and expense_date between p_from and p_to group by 1),
  inv as (
    select public.bkk_date(created_at) as day,
           -sum(total_cost) filter (where transaction_type = 'WASTE') as waste,
           -sum(total_cost) filter (where transaction_type = 'ADJUSTMENT' and quantity < 0
                                      and coalesce(reference_type, '') <> 'cost_reset') as shrink,
           sum(total_cost) filter (where transaction_type = 'PURCHASE') as purchases
      from public.inventory_transactions
     where created_at >= (p_from::timestamp at time zone 'Asia/Bangkok')
       and created_at < ((p_to + 1)::timestamp at time zone 'Asia/Bangkok')
     group by 1),
  drawer as (
    select public.bkk_date(opened_at) as day, max(closed_at) as closed_at
      from public.cash_sessions
     where opened_at >= (p_from::timestamp at time zone 'Asia/Bangkok')
       and opened_at < ((p_to + 1)::timestamp at time zone 'Asia/Bangkok')
     group by 1)
  select coalesce(jsonb_agg(jsonb_build_object(
      'day', d.day,
      'orders', coalesce(s.orders, 0),
      'net_sales', round(coalesce(s.net_sales, 0), 2),
      'cogs', round(coalesce(s.cogs, 0), 2),
      'manual_sales', round(coalesce(m.manual_sales, 0), 2),
      'other_income', round(coalesce(m.other_income, 0), 2),
      'expenses', round(coalesce(e.expenses, 0), 2),
      'expense_count', coalesce(e.expense_count, 0),
      'waste', round(coalesce(i.waste, 0) + coalesce(i.shrink, 0) - coalesce(sj.moved, 0), 2),
      'purchases', round(coalesce(i.purchases, 0), 2),
      'drawer_opened', dr.day is not null,
      'closed_at', dr.closed_at
    ) order by d.day), '[]'::jsonb)
    into v
    from days d
    left join sales s on s.day = d.day
    left join manual m on m.day = d.day
    left join shrink_journal sj on sj.day = d.day
    left join exp e on e.day = d.day
    left join inv i on i.day = d.day
    left join drawer dr on dr.day = d.day;
  return v;
end $$;

revoke execute on function public.report_calendar(date, date) from public, anon;
grant execute on function public.report_calendar(date, date) to authenticated;
