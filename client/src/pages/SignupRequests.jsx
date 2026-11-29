import { useState } from 'react';
import api, { errorMessage } from '../api';
import { useApi } from '../hooks';
import { useFeedback } from '../components/Feedback';
import { ErrorBox, PageHeader, Spinner } from '../components/ui';
import Icon from '../components/Icon';
import { formatDate, titleCase } from '../format';

export default function SignupRequests() {
  const { toast, confirm } = useFeedback();
  const { data, error, loading, reload } = useApi('/signups');
  const [busyId, setBusyId] = useState(null);

  const decide = async (request, approve) => {
    const roleName = request.requested_role === 'STAFF' ? 'staff member' : 'student';
    const ok = await confirm(approve
      ? { title: 'Approve request?', message: `Check that ${request.full_name} (${request.email}) is really a ${roleName}. This creates their ${request.requested_role === 'STAFF' ? 'staff login' : 'membership and sign-in'}.`, confirmLabel: 'Approve' }
      : { title: 'Reject request?', message: `The request from ${request.full_name} (${request.email}) will be deleted.`, confirmLabel: 'Reject', danger: true });
    if (!ok) return;
    setBusyId(request.request_id);
    try {
      if (approve) await api.post(`/signups/${request.request_id}/approve`);
      else await api.delete(`/signups/${request.request_id}`);
      toast(approve ? `${request.full_name} can now sign in as ${roleName}.` : 'Request rejected.');
    } catch (err) { toast(errorMessage(err), 'error'); }
    setBusyId(null);
    reload();
  };

  return (
    <>
      <PageHeader title="Sign-up requests" subtitle="Pending sign-up requests, oldest first.">
        <button className="btn ghost" onClick={reload} disabled={loading}><Icon name="refresh" size={16} />Refresh</button>
      </PageHeader>
      <section className="card">
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data ? !error && <Spinner /> : (
          <div className={`table-wrap${loading ? ' loading' : ''}`}>
            <table>
              <thead><tr><th>Applicant</th><th>Phone</th><th>Role</th><th>Requested</th><th><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.request_id}>
                    <td className="primary-cell"><strong>{r.full_name}</strong><small>{r.email}</small></td>
                    <td>{r.phone}</td>
                    <td><span className={`badge ${r.requested_role === 'STAFF' ? 'info' : ''}`}>{titleCase(r.requested_role)}</span></td>
                    <td>{formatDate(r.requested_at)}</td>
                    <td className="row-actions">
                      <button className="btn small primary" disabled={busyId === r.request_id} onClick={() => decide(r, true)}>Approve</button>
                      <button className="btn small ghost danger-text" disabled={busyId === r.request_id} onClick={() => decide(r, false)}>Reject</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.rows.length === 0 && <p className="empty">No requests are waiting.</p>}
          </div>
        )}
      </section>
    </>
  );
}
