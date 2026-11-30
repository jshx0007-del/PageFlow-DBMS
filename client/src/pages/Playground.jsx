import { useRef, useState } from 'react';
import api, { errorMessage } from '../api';
import { useApi } from '../hooks';
import { useAuth } from '../auth';
import ResultTable from '../components/ResultTable';
import Icon from '../components/Icon';
import { ErrorBox, PageHeader, Spinner } from '../components/ui';

const START = 'SELECT title, publication_year, available_copies\nFROM books\nORDER BY title\nLIMIT 10;';

export default function Playground() {
  const { user } = useAuth();
  const meta = useApi('/playground/examples');
  const schema = useApi('/schema');
  const [sql, setSql] = useState(START);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const editor = useRef(null);

  const run = async (query = sql) => {
    if (busy) return;
    if (!query.trim()) return setError('Write a SELECT query first.');
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/playground/query', { sql: query });
      setResult({ ...data, sql: query });
    } catch (err) {
      setResult(null);
      setError(errorMessage(err));
    }
    setBusy(false);
    return undefined;
  };

  const pick = (example) => { setSql(example.sql); editor.current?.focus(); run(example.sql); };
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } };

  if (!meta.data) return meta.error ? <ErrorBox message={meta.error} onRetry={meta.reload} /> : <Spinner />;
  const groups = [...new Set(meta.data.examples.map((e) => e.group))];

  return (
    <>
      <PageHeader title="SQL Playground" subtitle={`Read-only SELECT queries against the live database · up to ${meta.data.maxRows} rows · ${meta.data.timeoutMs / 1000}s time limit`} />
      {user.role === 'STUDENT' && <div className="alert info">Student accounts can query the catalogue tables only. MySQL enforces this with a separate read-only user.</div>}
      {user.role === 'STAFF' && <div className="alert info">Staff accounts can query the catalogue, members, loans and violations. MySQL enforces this with a separate read-only user.</div>}
      <div className="playground">
        <aside className="card examples">
          <h2>Examples</h2>
          {groups.map((g) => (
            <div key={g}>
              <h3>{g}</h3>
              {meta.data.examples.filter((e) => e.group === g).map((e) => (
                <button key={e.title} className={sql === e.sql ? 'active' : ''} onClick={() => pick(e)} disabled={busy}>{e.title}</button>
              ))}
            </div>
          ))}
          <h2>Your tables</h2>
          {schema.data?.tables.filter((t) => meta.data.tables.includes(t.name)).map((t) => (
            <details key={t.name}>
              <summary>{t.name}</summary>
              <ul>{t.columns.map((c) => <li key={c.name}>{c.name} <small>{c.type.startsWith('enum') ? 'enum' : c.type}</small></li>)}</ul>
            </details>
          ))}
        </aside>
        <div className="playground-main">
          <section className="card">
            <label htmlFor="sql" className="field-label">Query</label>
            <textarea id="sql" ref={editor} className="sql-editor" value={sql} onChange={(e) => setSql(e.target.value)} onKeyDown={onKey} spellCheck="false" rows={11} maxLength={5000} />
            <div className="editor-actions">
              <span className="muted">Ctrl / ⌘ + Enter to run</span>
              <button className="btn ghost" onClick={() => { setSql(''); setResult(null); setError(''); editor.current?.focus(); }}>Clear</button>
              <button className="btn primary" onClick={() => run()} disabled={busy}><Icon name="play" size={14} />{busy ? 'Running…' : 'Run query'}</button>
            </div>
          </section>
          <section className="card" aria-live="polite">
            <h2>Results</h2>
            {error && <ErrorBox message={error} />}
            {busy && <Spinner label="Running query…" />}
            {!busy && result && (
              <>
                <p className="muted">
                  {result.rowCount} row{result.rowCount === 1 ? '' : 's'} in {result.durationMs} ms
                  {result.truncated && ` · output cut off at ${meta.data.maxRows} rows`}
                  {result.sql !== sql && ' · editor has changed since this run'}
                </p>
                <ResultTable columns={result.columns} rows={result.rows} className="scroll-y" />
              </>
            )}
            {!busy && !result && !error && <p className="empty">Run a query or pick an example to see results.</p>}
          </section>
        </div>
      </div>
    </>
  );
}
