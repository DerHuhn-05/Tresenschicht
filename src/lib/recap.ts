/** Das Rückblick-Jahr: erst ab dem Folgejahr (ab 2027 für 2026), davor gibt es keinen Rückblick */
export function recapYear(now = new Date()): number | null {
  const y = now.getFullYear() - 1;
  return y >= 2026 ? y : null;
}
