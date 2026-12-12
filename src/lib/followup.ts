/** Five business days after today in IST (Mon–Fri), as YYYY-MM-DD. */
export function followUpDate(from = new Date()): string {
  const d = new Date(from.getTime() + 5.5 * 36e5);
  let left = 5;
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) left--;
  }
  return d.toISOString().slice(0, 10);
}
