import { useState } from 'react';
import { useApi } from '../hooks';
import Erd from '../components/Erd';
import ResultTable from '../components/ResultTable';
import { ErrorBox, PageHeader, Spinner } from '../components/ui';

const TABS = [['structure', 'Structure'], ['records', 'Sample records'], ['constraints', 'Constraints'], ['ddl', 'SQL definition']];

function TableExplorer({ schema, name, onSelect }) {
  const [tab, setTab] = useState('structure');
  const { data, error, reload } = useApi(`/schema/tables/${name}`);
  const meta = schema.tables.find((t) => t.name === name);
  const rels = schema.relationships.filter((r) => r.childTable === name || r.parentTable === name);

  return (
    <section className="card" id="table-explorer">
      <div className="card-head">
        <div><h2>Table explorer</h2><p className="muted">{meta.columns.length} columns{data?.rowCount != null && ` · ${data.rowCount} rows`}</p></div>
        <select value={name} onChange={(e) => onSelect(e.target.value)} aria-label="Choose a table">
          {schema.tables.map((t) => <option key={t.name} value={t.name}>{t.name}</option>)}
        </select>
      </div>
      <div className="tabs" role="group" aria-label="Table details">
        {TABS.map(([k, label]) => <button key={k} className={tab === k ? 'active' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{label}</button>)}
      </div>

      {tab === 'structure' && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Column</th><th>Data type</th><th>Key</th><th>Null</th><th>Default</th><th>References</th></tr></thead>
            <tbody>
              {meta.columns.map((c) => (
                <tr key={c.name}>
                  <td><strong>{c.name}</strong></td>
                  <td className="mono wrap">{c.type}</td>
                  <td>{c.pk && <b className="key pk">PK</b>} {c.fk && <b className="key fk">FK</b>} {!c.pk && c.unique && <b className="key uq">UQ</b>}</td>
                  <td>{c.nullable ? 'YES' : 'NO'}</td>
                  <td className="mono">{c.default ?? (c.extra.includes('auto_increment') ? 'AUTO_INCREMENT' : '—')}</td>
                  <td className="mono">{c.fk ? `${c.fk.table}.${c.fk.column}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'constraints' && (
        <div className="constraints">
          <h3>Unique</h3>
          {meta.unique_constraints.length ? <ul>{meta.unique_constraints.map((u) => <li key={u.name}><code>{u.name}</code> ({u.columns.join(', ')})</li>)}</ul> : <p className="muted">None besides the primary key.</p>}
          <h3>Check</h3>
          {meta.checks.length ? <ul>{meta.checks.map((c) => <li key={c.name}><code>{c.name}</code> <span className="mono wrap">{c.clause}</span></li>)}</ul> : <p className="muted">None.</p>}
          <h3>Relationships</h3>
          {rels.length ? <ul>{rels.map((r) => <li key={r.name}><code>{r.name}</code> {r.childTable}.{r.childColumn} → {r.parentTable}.{r.parentColumn} · ON DELETE {r.onDelete} · ON UPDATE {r.onUpdate}</li>)}</ul> : <p className="muted">None.</p>}
        </div>
      )}

      {(tab === 'records' || tab === 'ddl') && (
        error ? <ErrorBox message={error} onRetry={reload} />
          : !data ? <Spinner />
            : tab === 'ddl' ? <pre className="code">{data.ddl};</pre>
              : data.restricted ? <div className="alert warn">Records in this table contain personal data and are visible to library staff and librarians only. The structure is still available.</div>
                : (
                  <>
                    <p className="muted">First {data.rows.length} of {data.rowCount} rows, ordered by primary key.</p>
                    <ResultTable columns={meta.columns.map((c) => c.name)} rows={data.rows.map((row) => meta.columns.map((c) => row[c.name]))} />
                  </>
                )
      )}
    </section>
  );
}

export default function Explorer() {
  const { data: schema, error, reload } = useApi('/schema');
  const [selected, setSelected] = useState('books');
  if (!schema) return error ? <ErrorBox message={error} onRetry={reload} /> : <Spinner label="Reading the database schema…" />;
  const name = schema.tables.some((t) => t.name === selected) ? selected : schema.tables[0].name;

  return (
    <>
      <PageHeader title="Database Explorer" subtitle={`Generated live from INFORMATION_SCHEMA for the "${schema.database}" database: ${schema.tables.length} tables, ${schema.relationships.length} foreign keys.`} />
      <section className="card">
        <div className="card-head"><div><h2>Entity–relationship diagram</h2><p className="muted">Scroll to zoom, drag the canvas to pan, drag tables to rearrange. Click a table to trace its relationships.</p></div></div>
        <Erd schema={schema} selected={name} onSelect={setSelected} />
      </section>
      <TableExplorer schema={schema} name={name} onSelect={setSelected} />
      <section className="card">
        <h2>Relationships and cardinality</h2>
        <p className="muted">Read as: each child row has this many parents; each parent row has this many children.</p>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Parent (PK)</th><th>Parents per child</th><th>Child (FK)</th><th>Children per parent</th><th>Type</th><th>On delete</th></tr></thead>
            <tbody>
              {schema.relationships.map((r) => (
                <tr key={r.name}>
                  <td className="mono">{r.parentTable}.{r.parentColumn}</td><td><span className="badge info">{r.parentCardinality}</span></td>
                  <td className="mono">{r.childTable}.{r.childColumn}</td><td><span className="badge info">{r.childCardinality}</span></td>
                  <td>{r.type}</td><td>{r.onDelete}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted">books and members have a many-to-many relationship, resolved by the borrow_records junction table.</p>
      </section>
    </>
  );
}
