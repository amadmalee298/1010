-- Phase 28: income recorded by hand in the app.
--  * journal_entries.income_kind marks income entries: 'SALES' (takings recorded by hand, 4000)
--    or 'OTHER' (other income, 4900). Telegram income entries are tagged 'SALES'.
--  * record_income() / void_income(): owner or manager; cash outside the drawer (1001) or bank (1010).
--  * report_pnl (Reports page, dashboard, Telegram /today /month) now includes hand-recorded sales and
--    other income from journals, so it agrees with the accounting statements.

alter table public.journal_entries add column income_kind text check (income_kind in ('SALES', 'OTHER'));

-- Existing Telegram income entries (journal rows are otherwise immutable).
alter table public.journal_entries disable trigger journal_entries_immutable;
update public.journal_entries set income_kind = 'SALES' where memo like 'รายรับ (Telegram):%' and reverses is null;
alter table public.journal_entries enable trigger journal_entries_immutable;

create or replace function public.telegram_post_income(p_telegram_user_id bigint, p_draft uuid, p_account text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid;
  v_draft public.telegram_income_drafts;
  v_entry public.journal_entries;
begin
  v_user := public.telegram_require_manager(p_telegram_user_id);
  if p_account not in ('1001', '1010') then raise exception 'VALIDATION: account' using errcode = 'P0001'; end if;
  select * into v_draft from public.telegram_income_drafts where id = p_draft for update;
  if not found then raise exception 'NOT_FOUND: draft' using errcode = 'P0001'; end if;
  if v_draft.journal_id is not null then raise exception 'INVALID_STATE: already recorded' using errcode = 'P0001'; end if;
  insert into public.journal_entries (entry_number, entry_date, memo, created_by, income_kind)
  values (public.next_document_number('JV', 'public.journal_entries', 'entry_number'), v_draft.entry_date,
          'รายรับ (Telegram): ' || v_draft.memo, v_user, 'SALES')
  returning * into v_entry;
  insert into public.journal_lines (entry_id, account_code, debit, credit)
  values (v_entry.id, p_account, v_draft.amount, 0), (v_entry.id, '4000', 0, v_draft.amount);
  update public.telegram_income_drafts set journal_id = v_entry.id where id = p_draft;
  return jsonb_build_object('entry_number', v_entry.entry_number, 'entry_date', v_draft.entry_date,
                            'amount', v_draft.amount, 'memo', v_draft.memo);
end $$;

create or replace function public.record_income(
  p_entry_date date, p_kind text, p_amount numeric, p_account text, p_memo text
) returns public.journal_entries
language plpgsql security definer set search_path = public
as $$
declare
  v_entry public.journal_entries;
  v_credit text := case p_kind when 'SALES' then '4000' when 'OTHER' then '4900' end;
begin
  perform public.require_role('OWNER', 'MANAGER');
  if v_credit is null then raise exception 'VALIDATION: kind' using errcode = 'P0001'; end if;
  if p_account not in ('1001', '1010') then raise exception 'VALIDATION: account' using errcode = 'P0001'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) <> p_amount then
    raise exception 'VALIDATION: amount must be > 0 with at most 2 decimals' using errcode = 'P0001';
  end if;
  if p_memo is null or length(trim(p_memo)) = 0 then raise exception 'VALIDATION: description' using errcode = 'P0001'; end if;
  insert into public.journal_entries (entry_number, entry_date, memo, created_by, income_kind)
  values (public.next_document_number('JV', 'public.journal_entries', 'entry_number'),
          coalesce(p_entry_date, public.bkk_date(now())), left('รายรับ: ' || trim(p_memo), 300), auth.uid(), p_kind)
  returning * into v_entry;
  insert into public.journal_lines (entry_id, account_code, debit, credit)
  values (v_entry.id, p_account, p_amount, 0), (v_entry.id, v_credit, 0, p_amount);
  perform public.write_audit('RECORD_INCOME', 'journal_entries', v_entry.id, null,
    jsonb_build_object('kind', p_kind, 'amount', p_amount, 'account', p_account, 'memo', trim(p_memo)));
  return v_entry;
end $$;

-- Undo a hand-recorded income with a reversing entry on the same date (so that day's totals correct).
create or replace function public.void_income(p_id uuid, p_reason text)
returns public.journal_entries
language plpgsql security definer set search_path = public
as $$
declare
  v_src public.journal_entries;
  v_entry public.journal_entries;
begin
  perform public.require_role('OWNER', 'MANAGER');
  if p_reason is null or length(trim(p_reason)) = 0 then raise exception 'VALIDATION: a reason is required' using errcode = 'P0001'; end if;
  select * into v_src from public.journal_entries where id = p_id;
  if not found or v_src.income_kind is null then raise exception 'NOT_FOUND: income' using errcode = 'P0001'; end if;
  if exists (select 1 from public.journal_entries where reverses = p_id) then
    raise exception 'INVALID_STATE: already reversed' using errcode = 'P0001';
  end if;
  insert into public.journal_entries (entry_number, entry_date, memo, reverses, created_by)
  values (public.next_document_number('JV', 'public.journal_entries', 'entry_number'), v_src.entry_date,
          left('ยกเลิก ' || v_src.entry_number || ' (' || trim(p_reason) || '): ' || v_src.memo, 300), p_id, auth.uid())
  returning * into v_entry;
  insert into public.journal_lines (entry_id, account_code, debit, credit, note)
  select v_entry.id, account_code, credit, debit, note from public.journal_lines where entry_id = p_id;
  perform public.write_audit('VOID_INCOME', 'journal_entries', p_id, null, jsonb_build_object('reason', trim(p_reason)));
  return v_entry;
end $$;

-- Hand-recorded income for the app's list: amount, kind, where the money went, and whether undone.
create or replace function public.list_incomes(p_from date, p_to date)
returns table (id uuid, entry_number text, entry_date date, kind text, memo text, amount numeric, account text,
               voided boolean, created_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select j.id, j.entry_number, j.entry_date, j.income_kind, j.memo,
         (select sum(l.debit) from public.journal_lines l where l.entry_id = j.id and l.account_code in ('1001', '1010')),
         (select min(l.account_code) from public.journal_lines l where l.entry_id = j.id and l.debit > 0),
         exists (select 1 from public.journal_entries r where r.reverses = j.id), j.created_at
    from public.journal_entries j
   where j.income_kind is not null and j.entry_date between p_from and p_to
     and public.has_role('OWNER', 'MANAGER')
   order by j.entry_date desc, j.created_at desc;
$$;

revoke execute on function public.record_income(date, text, numeric, text, text), public.void_income(uuid, text),
  public.list_incomes(date, date) from public, anon;
grant execute on function public.record_income(date, text, numeric, text, text), public.void_income(uuid, text),
  public.list_incomes(date, date) to authenticated;

create or replace function public.report_pnl(p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  v_sales jsonb;
  v_waste numeric;
  v_shrink numeric;
  v_exp jsonb;
  v_exp_total numeric;
  v_net_sales numeric;
  v_cogs numeric;
  v_manual_sales numeric;
  v_other_income numeric;
  v_from timestamptz := (p_from::timestamp at time zone 'Asia/Bangkok');
  v_to timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Bangkok');
begin
  perform public.require_report_range(p_from, p_to);
  v_sales := public.report_sales(p_from, p_to) -> 'summary';
  v_net_sales := (v_sales ->> 'net_sales')::numeric;
  v_cogs := (v_sales ->> 'cogs')::numeric;
  select coalesce(-sum(total_cost), 0) into v_waste from public.inventory_transactions
   where transaction_type = 'WASTE' and created_at >= v_from and created_at < v_to;
  select coalesce(-sum(total_cost), 0) into v_shrink from public.inventory_transactions
   where transaction_type = 'ADJUSTMENT' and quantity < 0 and coalesce(reference_type, '') <> 'cost_reset'
     and created_at >= v_from and created_at < v_to;
  -- Journals that move amounts out of (or into) 5300 shrinkage — e.g. set-up stock corrections moved
  -- to opening stock — apply here too, so this P&L agrees with the accounting statements.
  v_shrink := v_shrink - (select coalesce(sum(l.credit - l.debit), 0)
                            from public.journal_lines l join public.journal_entries j on j.id = l.entry_id
                           where l.account_code = '5300' and j.entry_date between p_from and p_to);
  -- Income recorded by hand (app or Telegram) is a journal: sales to 4000/4010, other income to 4900.
  select coalesce(sum(l.credit - l.debit) filter (where l.account_code in ('4000', '4010')), 0),
         coalesce(sum(l.credit - l.debit) filter (where l.account_code = '4900'), 0)
    into v_manual_sales, v_other_income
    from public.journal_lines l join public.journal_entries j on j.id = l.entry_id
   where l.account_code in ('4000', '4010', '4900') and j.entry_date between p_from and p_to;
  select coalesce(jsonb_agg(jsonb_build_object('category', category, 'amount', amount) order by amount desc), '[]'::jsonb),
         coalesce(sum(amount), 0)
    into v_exp, v_exp_total
  from (select category, sum(amount) as amount from public.expenses
        where voided_at is null and expense_date between p_from and p_to group by category) e;

  return jsonb_build_object(
    'from', p_from, 'to', p_to,
    'gross_sales', v_sales -> 'gross_sales',
    'discounts', v_sales -> 'discounts',
    'refunds', v_sales -> 'refunds',
    'vat', v_sales -> 'vat',
    'net_sales', v_net_sales,
    'cogs', v_cogs,
    'gross_profit', v_net_sales - v_cogs,
    'gross_margin', case when v_net_sales > 0 then round((v_net_sales - v_cogs) / v_net_sales, 4) end,
    'waste', round(v_waste, 2),
    'shrinkage', round(v_shrink, 2),
    'expenses', v_exp,
    'expenses_total', v_exp_total,
    'manual_sales', round(v_manual_sales, 2),
    'other_income', round(v_other_income, 2),
    'net_profit', round(v_net_sales + v_manual_sales + v_other_income - v_cogs - v_waste - v_shrink - v_exp_total, 2),
    'net_margin', case when v_net_sales + v_manual_sales > 0
      then round((v_net_sales + v_manual_sales + v_other_income - v_cogs - v_waste - v_shrink - v_exp_total) / (v_net_sales + v_manual_sales), 4) end
  );
end $$;
