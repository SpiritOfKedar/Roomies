/**
 * Format amounts in Indian Rupees (INR).
 * Whole amounts drop the paise (₹1,240); anything else always shows two
 * places (₹2,310.50, never ₹2,310.5).
 */
export function formatINR(amount: number | string): string {
  const n = Number(amount);
  if (Number.isNaN(n)) return '₹0';
  const paise = Math.round(n * 100) % 100 !== 0;
  return `₹${n.toLocaleString('en-IN', {
    minimumFractionDigits: paise ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}
