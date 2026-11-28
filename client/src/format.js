export const formatDate = (s) =>
  s ? new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

export const formatMonth = (s) => new Date(`${s}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });

export const titleCase = (s) => (s ? s[0] + s.slice(1).toLowerCase() : '');

export function addDays(dateString, days) {
  const d = new Date(`${dateString}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
