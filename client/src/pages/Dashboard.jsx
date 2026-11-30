import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApi } from '../hooks';
import { useAuth } from '../auth';
import { formatDate, formatMonth } from '../format';
import { ErrorBox, PageHeader, Spinner } from '../components/ui';
import Icon from '../components/Icon';

// Pair checked for colour-vision-deficiency separation on a white surface.
const NAVY = '#3a4f9e';
const LAVENDER = '#a587d6';
const axis = { tick: { fill: '#5d6178', fontSize: 12 }, tickLine: false, axisLine: { stroke: '#d9d5e6' } };
const legend = { iconType: 'circle', iconSize: 9, formatter: (v) => <span className="legend-text">{v}</span> };
const tooltip = { contentStyle: { borderRadius: 10, border: '1px solid #e4e0ee', fontSize: 13 }, itemStyle: { color: '#1c2548' } };

const shorten = (s, n = 24) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

// Single-line label (Recharts' default tick wraps long titles onto two lines).
const TitleTick = ({ x, y, payload }) => (
  <text x={x} y={y} dy={4} textAnchor="end" fill="#5d6178" fontSize={12}><title>{payload.value}</title>{shorten(payload.value, 20)}</text>
);

export default function Dashboard() {
  const { data, error, loading, reload } = useApi('/dashboard');
  const { user, canManage } = useAuth();
  const [asTable, setAsTable] = useState(false);

  // "Live": refresh every 30 seconds while the tab is visible, and when it regains focus.
  useEffect(() => {
    const tick = () => document.visibilityState === 'visible' && reload();
    const timer = setInterval(tick, 30000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick); };
  }, [reload]);

  if (!data) return error ? <ErrorBox message={error} onRetry={reload} /> : <Spinner />;
  const { stats, trends, popular, categories, recent } = data;
  const tiles = [
    ['Total books', stats.total_books, `${stats.total_titles} titles`],
    ['Available', stats.available_books, 'copies on the shelf'],
    ['Borrowed', stats.borrowed_books, 'copies on loan'],
    ['Members', stats.total_members, 'registered'],
    ['Overdue', stats.overdue_books, stats.overdue_books ? 'loans past due' : 'nothing past due', stats.overdue_books ? 'warn' : '', canManage ? '/circulation?status=overdue' : null],
  ];

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Live from MySQL · updated ${data.generated_at.slice(11, 19)} (database time)`}>
        <button className="btn ghost" onClick={reload} disabled={loading}><Icon name="refresh" size={16} />{loading ? 'Refreshing…' : 'Refresh'}</button>
      </PageHeader>
      {error && <ErrorBox message={`${error} Showing the last loaded figures.`} onRetry={reload} />}

      <div className="stat-grid">
        {tiles.map(([label, value, note, tone, to]) => {
          const body = (<><span className="stat-label">{label}</span><span className="stat-value">{value}</span><span className="stat-note">{note}</span></>);
          return to
            ? <Link key={label} to={to} className={`card stat ${tone || ''}`}>{body}</Link>
            : <div key={label} className={`card stat ${tone || ''}`}>{body}</div>;
        })}
      </div>

      <div className="grid two-one">
        <section className="card">
          <div className="card-head">
            <div><h2>Monthly borrowing trends</h2><p className="muted">Last 12 months · current month to date</p></div>
            <button className="btn small ghost" onClick={() => setAsTable(!asTable)}>{asTable ? 'Show chart' : 'Show table'}</button>
          </div>
          {asTable ? (
            <div className="table-wrap chart-box"><table>
              <thead><tr><th>Month</th><th className="num">Issued</th><th className="num">Returned</th></tr></thead>
              <tbody>{trends.map((t) => <tr key={t.month}><td>{formatMonth(t.month)}</td><td className="num">{t.issued}</td><td className="num">{t.returned}</td></tr>)}</tbody>
            </table></div>
          ) : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                  <CartesianGrid stroke="#eeebf4" vertical={false} />
                  <XAxis dataKey="month" tickFormatter={formatMonth} minTickGap={12} {...axis} />
                  <YAxis allowDecimals={false} {...axis} axisLine={false} />
                  <Tooltip labelFormatter={formatMonth} {...tooltip} />
                  <Legend {...legend} />
                  <Line name="Issued" dataKey="issued" stroke={NAVY} strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
                  <Line name="Returned" dataKey="returned" stroke={LAVENDER} strokeWidth={2} strokeDasharray="6 4" dot={{ r: 3 }} activeDot={{ r: 5 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="card">
          <h2>Popular books</h2>
          <p className="muted">By number of loans, all time</p>
          {popular.length === 0 ? <p className="empty">No loans yet.</p> : (
            <div className="chart-box">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={popular} layout="vertical" margin={{ top: 4, right: 34, left: 0, bottom: 0 }}>
                  <XAxis type="number" hide />
                  <YAxis type="category" dataKey="title" width={150} tick={<TitleTick />} interval={0} tickLine={false} axisLine={false} />
                  <Tooltip cursor={{ fill: '#f4f1fa' }} {...tooltip} />
                  <Bar name="Loans" dataKey="borrow_count" fill={NAVY} radius={[0, 4, 4, 0]} barSize={18} label={{ position: 'right', fill: '#1c2548', fontSize: 12 }} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <div className="grid halves">
        <section className="card">
          <h2>Copies by category</h2>
          <p className="muted">On the shelf and on loan right now</p>
          <div className="chart-box tall">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categories} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#eeebf4" horizontal={false} />
                <XAxis type="number" allowDecimals={false} {...axis} />
                <YAxis type="category" dataKey="category_name" width={120} interval={0} {...axis} axisLine={false} />
                <Tooltip cursor={{ fill: '#f4f1fa' }} {...tooltip} />
                <Legend {...legend} />
                <Bar name="Available" dataKey="available" stackId="c" fill={NAVY} stroke="#fff" strokeWidth={2} barSize={18} />
                <Bar name="On loan" dataKey="borrowed" stackId="c" fill={LAVENDER} stroke="#fff" strokeWidth={2} barSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="card">
          <h2>{user.role === 'STUDENT' ? 'Your recent transactions' : 'Recent transactions'}</h2>
          <p className="muted">Latest issues and returns</p>
          {recent.length === 0 ? <p className="empty">No transactions yet.</p> : (
            <ul className="activity">
              {recent.map((t) => (
                <li key={`${t.type}-${t.borrow_id}`}>
                  <span className={`badge ${t.type === 'ISSUE' ? 'info' : 'good'}`}>{t.type === 'ISSUE' ? 'Issued' : 'Returned'}</span>
                  <div><strong>{t.title}</strong><small>{t.full_name} · loan #{t.borrow_id}</small></div>
                  <time>{formatDate(t.event_date)}</time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
