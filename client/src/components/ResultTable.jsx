/** Renders rows given as arrays, so duplicate column names survive. */
export default function ResultTable({ columns, rows, className = '' }) {
  return (
    <div className={`table-wrap ${className}`}>
      <table className="result-table">
        <thead><tr>{columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r}>{row.map((v, i) => <td key={i}>{v === null ? <span className="null">NULL</span> : String(v)}</td>)}</tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="empty">The query returned no rows.</p>}
    </div>
  );
}
