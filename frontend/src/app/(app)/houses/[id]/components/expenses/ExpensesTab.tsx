'use client';

import type { House } from '@/types';
import ExpensesView from './ExpensesView';

/** A house's Expenses tab: the shared expenses view, scoped to this house. */
export default function ExpensesTab({ house }: { house: House }) {
  return <ExpensesView scope={{ houseId: house.id }} houses={[house]} />;
}
