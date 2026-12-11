'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import Modal from '@/components/Modal';
import FileUpload from '@/components/ui/FileUpload';
import Select from '@/components/ui/Select';
import SubmitButton from '@/components/ui/SubmitButton';
import { useActionStatus } from '@/hooks/useActionStatus';
import { expensesApi } from '@/lib/endpoints';
import { getApiErrorMessage } from '@/lib/api-error';
import type { House } from '@/types';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Houses the expense can go to. With more than one, a house picker is shown. */
  houses: House[];
  /** Preselected house (a house page passes its own) */
  defaultHouseId?: string;
  /** After it's saved, with the house it went to */
  onAdded: (houseId: string) => void;
}

const activeCount = (house?: House) => house?.members?.filter((m) => m.status === 'active').length ?? 0;

/** Log something you paid for; it's split evenly between everyone active in the house. */
export default function AddExpenseModal({ open, onClose, houses, defaultHouseId, onAdded }: Props) {
  const [pickedHouseId, setPickedHouseId] = useState(defaultHouseId ?? '');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);
  const { status, run } = useActionStatus();

  const houseId = pickedHouseId || (houses.length === 1 ? houses[0].id : '');
  const house = houses.find((h) => h.id === houseId);
  const splitCount = activeCount(house);
  const share = splitCount > 0 && Number(amount) > 0 ? Math.floor((Number(amount) * 100) / splitCount) / 100 : 0;
  const valid = !!houseId && title.trim().length >= 2 && Number(amount) > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    try {
      const fd = new FormData();
      fd.append('description', title.trim());
      fd.append('amount', amount);
      if (receipt) fd.append('receipt', receipt);
      await run(() => expensesApi.create(houseId, fd));
      toast.success('Expense added');
      setTitle('');
      setAmount('');
      setReceipt(null);
      onAdded(houseId);
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Could not add the expense'));
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add an expense"
      footer={
        <div className="flex gap-3">
          <button type="button" className="btn-secondary flex-1" onClick={onClose}>
            Cancel
          </button>
          <SubmitButton
            form="add-expense-form"
            status={status}
            className="flex-1"
            disabled={!valid}
            labels={{ running: receipt ? 'Uploading receipt…' : 'Adding…', done: 'Added', failed: 'Try again' }}
          >
            Add expense
          </SubmitButton>
        </div>
      }
    >
      <form id="add-expense-form" onSubmit={submit} className="flex flex-col gap-4">
        {houses.length > 1 && (
          <Select
            label="House"
            value={houseId}
            onChange={setPickedHouseId}
            placeholder="Pick a house"
            options={houses.map((h) => ({ value: h.id, label: h.name, tag: `${activeCount(h)} people` }))}
          />
        )}
        <div>
          <label className="label" htmlFor="expense-title">What was it for?</label>
          <input
            id="expense-title"
            className="input"
            placeholder="Groceries, utilities, rent…"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            minLength={2}
            maxLength={500}
            required
            autoFocus
          />
        </div>
        <div>
          <label className="label" htmlFor="expense-amount">Amount (₹)</label>
          <input
            id="expense-amount"
            className="input"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            placeholder="0.00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
            aria-describedby={share > 0 ? 'expense-share' : undefined}
          />
          {share > 0 && (
            <p id="expense-share" className="mt-1.5 text-sm text-neutral-500">
              Split {splitCount} ways · about ₹{share.toLocaleString('en-IN')} each
            </p>
          )}
        </div>
        <FileUpload
          label="Receipt (optional)"
          accept="image/jpeg,image/png,image/gif,image/webp"
          file={receipt}
          onChange={setReceipt}
          hint="JPEG, PNG, GIF or WebP · up to 5 MB"
        />
      </form>
    </Modal>
  );
}
