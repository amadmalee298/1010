'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useI18n } from '@/i18n/client';
import { useAction } from '@/hooks/use-action';
import { recordIncomeAction, voidIncomeAction } from '@/server/actions/income';
import { formatAmount } from '@/domain/money';
import type { IncomeKind, IncomeRow } from '@/lib/database.types';

export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="grid gap-2" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <Button key={o.value} type="button" role="radio" aria-checked={value === o.value}
          variant={value === o.value ? 'default' : 'outline'} onClick={() => onChange(o.value)}>{o.label}</Button>
      ))}
    </div>
  );
}

/** Record takings or other income; `date` is pre-filled (e.g. the day tapped in the calendar). */
export function IncomeFormDialog({ date: initialDate, onClose }: { date: string | null; onClose: () => void }) {
  const { t } = useI18n();
  const I = t.income;
  const [kind, setKind] = useState<IncomeKind>('SALES');
  const [account, setAccount] = useState<'1001' | '1010'>('1001');
  const [date, setDate] = useState(initialDate ?? '');
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState(I.defaultMemoSales);
  const record = useAction(recordIncomeAction, { successMessage: I.saved });
  useEffect(() => {
    if (initialDate) { setKind('SALES'); setAccount('1001'); setDate(initialDate); setAmount(''); setMemo(I.defaultMemoSales); }
  }, [initialDate, I.defaultMemoSales]);

  return (
    <Dialog open={initialDate !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{I.newIncome}</DialogTitle></DialogHeader>
        <form className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          if (await record.run({ entry_date: date, kind, amount, account, memo })) onClose();
        }}>
          <Field label={I.kind}>
            <Choice label={I.kind} value={kind} onChange={(k) => { setKind(k); setMemo(k === 'SALES' ? I.defaultMemoSales : ''); }}
              options={[{ value: 'SALES', label: I.kindSales }, { value: 'OTHER', label: I.kindOther }]} />
          </Field>
          <p className="-mt-2 text-xs text-muted-foreground">{kind === 'SALES' ? I.kindSalesHint : I.kindOtherHint}</p>
          <Field label={t.common.date}><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required /></Field>
          <Field label={`${I.amount} (฿)`} error={record.fieldErrors.amount?.[0]}>
            <Input type="number" inputMode="decimal" min={0.01} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus className="text-lg" />
          </Field>
          <Field label={I.receivedAs}>
            <Choice label={I.receivedAs} value={account} onChange={setAccount}
              options={[{ value: '1001', label: I.cash }, { value: '1010', label: I.transfer }]} />
          </Field>
          <Field label={I.memo} error={record.fieldErrors.memo?.[0]}>
            <Input value={memo} onChange={(e) => setMemo(e.target.value)} required maxLength={250} placeholder={kind === 'SALES' ? I.defaultMemoSales : I.memoOtherHint} />
          </Field>
          <DialogFooter><Button type="submit" disabled={record.pending}>{t.common.save}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Undo a hand-recorded income with a reason. */
export function VoidIncomeDialog({ row, onClose }: { row: IncomeRow | null; onClose: () => void }) {
  const { t } = useI18n();
  const I = t.income;
  const [reason, setReason] = useState('');
  const voidIt = useAction(voidIncomeAction);
  useEffect(() => { setReason(''); }, [row?.id]);
  return (
    <Dialog open={row !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{I.void}: ฿{row ? formatAmount(Number(row.amount)) : ''}</DialogTitle></DialogHeader>
        <form className="grid gap-4" onSubmit={async (e) => {
          e.preventDefault();
          if (row && await voidIt.run({ id: row.id, reason })) onClose();
        }}>
          <p className="text-sm text-muted-foreground">{I.voidHint}</p>
          <Field label={t.common.reason}><Input value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
          <DialogFooter><Button type="submit" variant="destructive" disabled={voidIt.pending}>{t.common.confirm}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
