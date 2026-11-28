import { titleCase } from '../format';

export function PageHeader({ title, subtitle, children }) {
  return (
    <header className="page-head">
      <div><h1>{title}</h1>{subtitle && <p className="muted">{subtitle}</p>}</div>
      {children && <div className="page-actions">{children}</div>}
    </header>
  );
}

export const Spinner = ({ label = 'Loading…' }) => <div className="state"><span className="spinner" />{label}</div>;

export function ErrorBox({ message, onRetry }) {
  return (
    <div className="alert error" role="alert">
      <span>{message}</span>
      {onRetry && <button className="btn small ghost" onClick={onRetry}>Retry</button>}
    </div>
  );
}

const TONES = { ISSUED: 'info', OVERDUE: 'bad', RETURNED: 'good' };
export const StatusBadge = ({ status }) => <span className={`badge ${TONES[status] || ''}`}>{titleCase(status)}</span>;

export function Field({ label, error, hint, children, className = '' }) {
  return (
    <label className={`field ${error ? 'invalid' : ''} ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {error ? <span className="field-error" role="alert">{error}</span> : hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Pagination({ page, pageSize, total, onChange }) {
  const pages = Math.max(Math.ceil(total / pageSize), 1);
  return (
    <div className="pagination">
      <span className="muted">{total === 0 ? 'No results' : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}</span>
      <div>
        <button className="btn small ghost" disabled={page <= 1} onClick={() => onChange(page - 1)}>Previous</button>
        <span className="muted">Page {page} of {pages}</span>
        <button className="btn small ghost" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next</button>
      </div>
    </div>
  );
}
