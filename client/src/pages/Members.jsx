import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api, { errorMessage } from '../api';
import { useApi, useDebounce } from '../hooks';
import { useAuth } from '../auth';
import { useFeedback } from '../components/Feedback';
import MemberForm, { TYPES } from '../components/MemberForm';
import Icon from '../components/Icon';
import { ErrorBox, PageHeader, Pagination, Spinner } from '../components/ui';
import { formatDate, titleCase } from '../format';

export default function Members() {
  const { isLibrarian } = useAuth();
  const { toast, confirm } = useFeedback();
  const [term, setTerm] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const q = useDebounce(term);
  const { data, error, loading, reload } = useApi('/members', { q: q || undefined, type: type || undefined, page, pageSize: 10 });

  useEffect(() => { if (data && page > 1 && data.rows.length === 0) setPage(page - 1); }, [data, page]);

  const remove = async (m) => {
    if (!(await confirm({ title: 'Delete member?', message: `${m.full_name}'s record and any sign-in will be permanently removed.`, confirmLabel: 'Delete', danger: true }))) return;
    try {
      await api.delete(`/members/${m.member_id}`);
      toast('Member deleted.');
      reload();
    } catch (err) { toast(errorMessage(err), 'error'); }
  };

  return (
    <>
      <PageHeader title="Member management" subtitle="Registrations, membership types and borrowing histories.">
        {isLibrarian && <button className="btn primary" onClick={() => setEditing({})}><Icon name="plus" size={16} />Add member</button>}
      </PageHeader>
      <section className="card">
        <div className="toolbar">
          <input className="grow" type="search" placeholder="Search by name, email, phone or member ID…" value={term} onChange={(e) => { setTerm(e.target.value); setPage(1); }} aria-label="Search members" />
          <select value={type} onChange={(e) => { setType(e.target.value); setPage(1); }} aria-label="Membership type">
            <option value="">All membership types</option>{TYPES.map((t) => <option key={t} value={t}>{titleCase(t)}</option>)}
          </select>
        </div>
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data ? !error && <Spinner /> : (
          <>
            <div className={`table-wrap${loading ? ' loading' : ''}`}>
              <table>
                <thead><tr><th>ID</th><th>Member</th><th>Phone</th><th>Type</th><th>Registered</th><th>Loans</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {data.rows.map((m) => (
                    <tr key={m.member_id}>
                      <td className="muted">{m.member_id}</td>
                      <td className="primary-cell"><Link to={`/members/${m.member_id}`}><strong>{m.full_name}</strong></Link><small>{m.email}</small></td>
                      <td>{m.phone}</td>
                      <td><span className="badge">{titleCase(m.membership_type)}</span></td>
                      <td>{formatDate(m.registration_date)}</td>
                      <td>{m.active_loans} active {m.overdue_loans > 0 && <span className="badge bad">{m.overdue_loans} overdue</span>}{m.active_violations > 0 && <small className="late">{m.active_violations} violation{m.active_violations > 1 ? 's' : ''}</small>}</td>
                      <td className="row-actions">
                        <Link className="btn small ghost" to={`/members/${m.member_id}`}>History</Link>
                        {isLibrarian && <button className="btn small ghost" onClick={() => setEditing(m)}>Edit</button>}
                        {isLibrarian && <button className="btn small ghost danger-text" onClick={() => remove(m)}>Delete</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.rows.length === 0 && <p className="empty">No members match this search.</p>}
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        )}
      </section>
      {editing && <MemberForm member={editing.member_id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}
