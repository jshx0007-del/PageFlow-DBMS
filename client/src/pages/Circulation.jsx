import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { useApi, useDebounce } from '../hooks';
import { useFeedback } from '../components/Feedback';
import { ErrorBox, Field, PageHeader, Pagination, Spinner, StatusBadge } from '../components/ui';
import { addDays, formatDate, titleCase } from '../format';

function IssueForm({ options, onIssued }) {
  const { toast, confirm } = useFeedback();
  const [memberId, setMemberId] = useState('');
  const [bookId, setBookId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const member = options.members.find((m) => String(m.member_id) === memberId);
  const book = options.books.find((b) => String(b.book_id) === bookId);
  const policy = member && options.policy[member.membership_type];
  const blocker = member && (member.active_violations >= options.maxViolations
    ? `Borrowing is blocked: ${member.active_violations} active violations. Only the librarian can clear them.`
    : member.overdue_loans > 0
    ? 'This member has overdue books and must return them first.'
    : member.active_loans >= policy.maxLoans ? `Loan limit reached (${policy.maxLoans}).` : '');

  const chooseMember = (e) => {
    const next = options.members.find((m) => String(m.member_id) === e.target.value);
    setMemberId(e.target.value);
    setDueDate(next ? addDays(options.today, options.policy[next.membership_type].loanDays) : '');
    setError('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!member || !book || !dueDate) return setError('Choose a member, a book and a due date.');
    if (dueDate <= options.today || dueDate > addDays(options.today, options.maxLoanDays)) {
      return setError(`Due date must be 1 to ${options.maxLoanDays} days from today.`);
    }
    const ok = await confirm({ title: 'Issue this book?', message: `Lend "${book.title}" to ${member.full_name}, due ${formatDate(dueDate)}.`, confirmLabel: 'Issue book' });
    if (!ok) return undefined;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/loans/issue', { member_id: member.member_id, book_id: book.book_id, due_date: dueDate });
      toast(`Loan #${data.borrow_id} created: "${data.title}" issued to ${data.full_name}.`);
      setMemberId(''); setBookId(''); setDueDate('');
    } catch (err) { setError(errorMessage(err)); }
    setBusy(false);
    onIssued(); // refresh availability either way: another desk may have changed it
    return undefined;
  };

  return (
    <form className="card" onSubmit={submit} noValidate>
      <h2>Issue a book</h2>
      {error && <ErrorBox message={error} />}
      <div className="issue-grid">
        <Field label="Member" hint={member ? `${titleCase(member.membership_type)} · ${member.active_loans} of ${policy.maxLoans} loans in use` : undefined}>
          <select value={memberId} onChange={chooseMember}>
            <option value="">Select a member…</option>
            {options.members.map((m) => <option key={m.member_id} value={m.member_id}>{m.full_name} (#{m.member_id}){m.overdue_loans > 0 ? ' · overdue' : ''}{m.active_violations >= options.maxViolations ? ' · blocked' : ''}</option>)}
          </select>
        </Field>
        <Field label="Book" hint={book ? `${book.author_name} · ${book.available_copies} of ${book.total_copies} available` : 'Unavailable books cannot be selected.'}>
          <select value={bookId} onChange={(e) => { setBookId(e.target.value); setError(''); }}>
            <option value="">Select a book…</option>
            {options.books.map((b) => <option key={b.book_id} value={b.book_id} disabled={b.available_copies < 1}>{b.title} ({b.available_copies < 1 ? 'unavailable' : `${b.available_copies} available`})</option>)}
          </select>
        </Field>
        <Field label="Due date">
          <input type="date" value={dueDate} min={addDays(options.today, 1)} max={addDays(options.today, options.maxLoanDays)} onChange={(e) => setDueDate(e.target.value)} />
        </Field>
        <button className="btn primary" disabled={busy || Boolean(blocker)}>{busy ? 'Issuing…' : 'Issue book'}</button>
      </div>
      {blocker && <div className="alert warn">{blocker}</div>}
    </form>
  );
}

const Handler = ({ name }) => <small className="handler">{name ? `by ${name}` : 'Not recorded'}</small>;

const TABS = [['', 'All history'], ['active', 'On loan'], ['overdue', 'Overdue'], ['returned', 'Returned']];

export default function Circulation() {
  const { toast, confirm } = useFeedback();
  const [search, setSearch] = useSearchParams();
  const status = search.get('status') || '';
  const [term, setTerm] = useState('');
  const [page, setPage] = useState(1);
  const [returning, setReturning] = useState(null);
  const q = useDebounce(term);
  const options = useApi('/loans/options');
  const loans = useApi('/loans', { status: status || undefined, q: q || undefined, page, pageSize: 10 });
  const refresh = () => { options.reload(); loans.reload(); };

  useEffect(() => { if (loans.data && page > 1 && loans.data.rows.length === 0) setPage(page - 1); }, [loans.data, page]);

  const processReturn = async (loan) => {
    const late = loan.days_late > 0 ? ` It is ${loan.days_late} day(s) overdue.` : '';
    if (!(await confirm({ title: 'Process return?', message: `${loan.full_name} is returning "${loan.title}".${late}`, confirmLabel: 'Confirm return' }))) return;
    setReturning(loan.borrow_id);
    try {
      await api.post(`/loans/${loan.borrow_id}/return`);
      toast(`"${loan.title}" returned. Inventory updated.`);
    } catch (err) { toast(errorMessage(err), 'error'); }
    setReturning(null);
    refresh();
  };

  return (
    <>
      <PageHeader title="Issue & Return" subtitle="Each issue and return runs as a single SQL transaction." />
      {options.error && <ErrorBox message={options.error} onRetry={options.reload} />}
      {options.data ? <IssueForm options={options.data} onIssued={refresh} /> : !options.error && <Spinner />}
      <section className="card">
        <h2>Transactions</h2>
        <div className="toolbar">
          <div className="tabs" role="group" aria-label="Filter by status">
            {TABS.map(([value, label]) => (
              <button key={label} className={status === value ? 'active' : ''} aria-pressed={status === value}
                onClick={() => { setSearch(value ? { status: value } : {}); setPage(1); }}>{label}</button>
            ))}
          </div>
          <input className="grow" type="search" placeholder="Search by book, ISBN or member…" value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} aria-label="Search transactions" />
        </div>
        {loans.error && <ErrorBox message={loans.error} onRetry={loans.reload} />}
        {!loans.data ? !loans.error && <Spinner /> : (
          <>
            <div className={`table-wrap${loans.loading ? ' loading' : ''}`}>
              <table>
                <thead><tr><th>Loan</th><th>Book</th><th>Member</th><th>Issued</th><th>Due</th><th>Returned</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {loans.data.rows.map((l) => (
                    <tr key={l.borrow_id} className={l.display_status === 'OVERDUE' ? 'overdue-row' : ''}>
                      <td className="muted">#{l.borrow_id}</td>
                      <td className="primary-cell"><strong>{l.title}</strong><small>{l.isbn}</small></td>
                      <td><Link to={`/members/${l.member_id}`}>{l.full_name}</Link></td>
                      <td>{formatDate(l.issue_date)}<Handler name={l.issued_by_name} /></td>
                      <td>{formatDate(l.due_date)}</td>
                      <td>{formatDate(l.return_date)}{l.return_date && <Handler name={l.returned_by_name} />}</td>
                      <td><StatusBadge status={l.display_status} />{l.days_late > 0 && <small className="late">{l.days_late} day{l.days_late > 1 ? 's' : ''} late</small>}</td>
                      <td className="row-actions">
                        {l.status === 'ISSUED' && <button className="btn small primary" disabled={returning === l.borrow_id} onClick={() => processReturn(l)}>Return</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {loans.data.rows.length === 0 && <p className="empty">No transactions to show.</p>}
            </div>
            <Pagination page={loans.data.page} pageSize={loans.data.pageSize} total={loans.data.total} onChange={setPage} />
          </>
        )}
      </section>
    </>
  );
}
