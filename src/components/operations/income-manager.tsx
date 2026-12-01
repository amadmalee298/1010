'use client';
import { useState } from 'react';
import { Ban, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useI18n } from '@/i18n/client';
import { useAction } from '@/hooks/use-action';
import { recordIncomeAction, voidIncomeAction } from '@/server/actions/income';
import { formatAmount } from '@/domain/money';
import { bangkokDate, formatDate } from '@/domain/datetime';
import type { IncomeKind, IncomeRow } from '@/lib/database.types';

function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="grid gap-2" role="radiogroup" aria-label={label}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <Button key={o.value} type="button" role="radio" aria-checked={value === o.value}
          variant={value === o.value ? 'default' : 'outline'} onClick={() => onChange(o.value)}>{o.label}</Button>
      ))}
    </div>
  );
}

/** Takings recorded by hand and other income: a list of cards and a form with tap choices. */
export function IncomeManager({ incomes }: { incomes: IncomeRow[] }) {
  const { t } = useI18n();
  const I = t.income;
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<IncomeKind>('SALES');
  const [account, setAccount] = useState<'1001' | '1010'>('1001');
  const [date, setDate] = useState(bangkokDate());
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [voiding, setVoiding] = useState<IncomeRow | null>(null);
  const [reason, setReason] = useState('');
  const record = useAction(recordIncomeAction, { successMessage: I.saved });
  const voidIt = useAction(voidIncomeAction);

  function start() {
    setKind('SALES'); setAccount('1001'); setDate(bangkokDate()); setAmount(''); setMemo(I.defaultMemoSales); setOpen(true);
  }

  return (
    <>
      <div className="mb-4 flex justify-end"><Button onClick={start}><Plus /> {I.newIncome}</Button></div>
      {incomes.length ? (
        <ul className="grid gap-2">
          {incomes.map((r) => (
            <li key={r.id} className={`flex items-center gap-3 rounded-2xl border bg-card p-3 ${r.voided ? 'opacity-50' : ''}`}>
              <div className="grid min-w-0 flex-1 gap-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={r.kind === 'SALES' ? 'success' : 'info'}>{r.kind === 'SALES' ? I.kindSales : I.kindOther}</Badge>
                  <span className="text-xs text-muted-foreground">{formatDate(r.entry_date)} · {r.account === '1010' ? I.transfer : I.cash}</span>
                  {r.voided ? <Badge variant="destructive">{I.voided}</Badge> : null}
                </div>
                <p className={`truncate text-sm ${r.voided ? 'line-through' : ''}`}>{r.memo.replace(/^รายรับ(?: \(Telegram\))?: /, '')}</p>
              </div>
              <span className={`shrink-0 font-semibold tabular-nums ${r.voided ? 'line-through' : ''}`}>฿{formatAmount(Number(r.amount))}</span>
              {!r.voided ? (
                <Button size="icon" variant="ghost" aria-label={I.void} onClick={() => { setReason(''); setVoiding(r); }}><Ban /></Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground">{I.empty}</p>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{I.newIncome}</DialogTitle></DialogHeader>
          <form className="grid gap-4" onSubmit={async (e) => {
            e.preventDefault();
            if (await record.run({ entry_date: date, kind, amount, account, memo })) setOpen(false);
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

      <Dialog open={voiding !== null} onOpenChange={(o) => !o && setVoiding(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{I.void}: ฿{voiding ? formatAmount(Number(voiding.amount)) : ''}</DialogTitle></DialogHeader>
          <form className="grid gap-4" onSubmit={async (e) => {
            e.preventDefault();
            if (voiding && await voidIt.run({ id: voiding.id, reason })) setVoiding(null);
          }}>
            <p className="text-sm text-muted-foreground">{I.voidHint}</p>
            <Field label={t.common.reason}><Input value={reason} onChange={(e) => setReason(e.target.value)} required /></Field>
            <DialogFooter><Button type="submit" variant="destructive" disabled={voidIt.pending}>{t.common.confirm}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
