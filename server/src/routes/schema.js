// Database Explorer API. Everything is read live from INFORMATION_SCHEMA,
// so the ER diagram always matches the actual database.
const router = require('express').Router();
const { pool, query } = require('../db');
const config = require('../config');
const { HttpError } = require('../utils/http');

const STUDENT_SAMPLE_TABLES = ['authors', 'publishers', 'categories', 'books'];
const ORDER = ['authors', 'publishers', 'categories', 'books', 'members', 'borrow_records', 'users', 'signup_requests'];
const rank = (t) => (ORDER.includes(t) ? ORDER.indexOf(t) : ORDER.length);

async function readSchema() {
  const db = [config.db.database];
  const [tables, columns, keys, fks, indexes, checks] = await Promise.all([
    query("SELECT TABLE_NAME AS t FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'", db),
    query(`SELECT TABLE_NAME AS t, COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_DEFAULT AS def, EXTRA AS extra
             FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION`, db),
    query(`SELECT TABLE_NAME AS t, COLUMN_NAME AS col FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = ? AND CONSTRAINT_NAME = 'PRIMARY'`, db),
    query(`SELECT k.CONSTRAINT_NAME AS name, k.TABLE_NAME AS t, k.COLUMN_NAME AS col, k.REFERENCED_TABLE_NAME AS ref_t,
                  k.REFERENCED_COLUMN_NAME AS ref_col, c.DELETE_RULE AS on_delete, c.UPDATE_RULE AS on_update
             FROM information_schema.KEY_COLUMN_USAGE k
             JOIN information_schema.REFERENTIAL_CONSTRAINTS c
               ON c.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND c.CONSTRAINT_NAME = k.CONSTRAINT_NAME AND c.TABLE_NAME = k.TABLE_NAME
            WHERE k.TABLE_SCHEMA = ? AND k.REFERENCED_TABLE_NAME IS NOT NULL ORDER BY k.TABLE_NAME, k.ORDINAL_POSITION, k.CONSTRAINT_NAME`, db),
    query(`SELECT TABLE_NAME AS t, INDEX_NAME AS name, NON_UNIQUE AS non_unique, COLUMN_NAME AS col
             FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`, db),
    query(`SELECT t.TABLE_NAME AS t, c.CONSTRAINT_NAME AS name, c.CHECK_CLAUSE AS clause
             FROM information_schema.TABLE_CONSTRAINTS t
             JOIN information_schema.CHECK_CONSTRAINTS c
               ON c.CONSTRAINT_SCHEMA = t.CONSTRAINT_SCHEMA AND c.CONSTRAINT_NAME = t.CONSTRAINT_NAME
            WHERE t.TABLE_SCHEMA = ? AND t.CONSTRAINT_TYPE = 'CHECK' ORDER BY t.TABLE_NAME, c.CONSTRAINT_NAME`, db),
  ]);

  const uniqueIndexes = {};
  for (const i of indexes) {
    if (Number(i.non_unique) === 0 && i.name !== 'PRIMARY') {
      (uniqueIndexes[`${i.t}.${i.name}`] ||= { t: i.t, name: i.name, columns: [] }).columns.push(i.col);
    }
  }
  const singleUnique = new Set(Object.values(uniqueIndexes).filter((u) => u.columns.length === 1).map((u) => `${u.t}.${u.columns[0]}`));
  const primary = new Set(keys.map((k) => `${k.t}.${k.col}`));
  const pkCount = keys.reduce((acc, k) => ({ ...acc, [k.t]: (acc[k.t] || 0) + 1 }), {});

  const result = tables.map((x) => x.t).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((name) => ({
    name,
    columns: columns.filter((c) => c.t === name).map((c) => {
      const fk = fks.find((f) => f.t === name && f.col === c.name);
      return {
        name: c.name, type: c.type, nullable: c.nullable === 'YES', default: c.def, extra: c.extra,
        pk: primary.has(`${name}.${c.name}`), unique: singleUnique.has(`${name}.${c.name}`),
        fk: fk ? { table: fk.ref_t, column: fk.ref_col } : null,
      };
    }),
    unique_constraints: Object.values(uniqueIndexes).filter((u) => u.t === name).map(({ name: n, columns: cols }) => ({ name: n, columns: cols })),
    checks: checks.filter((c) => c.t === name).map((c) => ({ name: c.name, clause: c.clause.replace(/_utf8mb4\\?'/g, "'").replace(/\\'/g, "'") })),
  }));

  // Cardinality is derived from the constraints: nullable FK => parent side optional (0..1);
  // unique FK => at most one child (0..1), otherwise many (0..N).
  const relationships = fks.map((f) => {
    const child = result.find((t) => t.name === f.t).columns.find((c) => c.name === f.col);
    const oneToOne = singleUnique.has(`${f.t}.${f.col}`) || (primary.has(`${f.t}.${f.col}`) && pkCount[f.t] === 1);
    return {
      name: f.name, parentTable: f.ref_t, parentColumn: f.ref_col, childTable: f.t, childColumn: f.col,
      parentCardinality: child.nullable ? '0..1' : '1', childCardinality: oneToOne ? '0..1' : '0..N',
      type: oneToOne ? 'one-to-one' : 'one-to-many', onDelete: f.on_delete, onUpdate: f.on_update,
    };
  });
  return { database: config.db.database, tables: result, relationships };
}

router.get('/', async (req, res) => res.json(await readSchema()));

router.get('/tables/:name', async (req, res) => {
  const schema = await readSchema();
  // Only names that exist in INFORMATION_SCHEMA are ever placed into SQL (identifier whitelist).
  const table = schema.tables.find((t) => t.name === req.params.name);
  if (!table) throw new HttpError(404, 'Table not found.');
  const id = `\`${table.name}\``;
  const [[createRow]] = await pool.query(`SHOW CREATE TABLE ${id}`);

  const restricted = req.user.role !== 'LIBRARIAN' && !STUDENT_SAMPLE_TABLES.includes(table.name);
  let rows = null;
  let rowCount = null;
  if (!restricted) {
    const cols = table.columns.filter((c) => c.name !== 'password_hash').map((c) => `\`${c.name}\``).join(', ');
    const order = table.columns.filter((c) => c.pk).map((c) => `\`${c.name}\``).join(', ');
    rows = await query(`SELECT ${cols} FROM ${id}${order ? ` ORDER BY ${order}` : ''} LIMIT 10`);
    if (table.columns.some((c) => c.name === 'password_hash')) rows = rows.map((r) => ({ ...r, password_hash: '•••••• (hidden)' }));
    [{ n: rowCount }] = await query(`SELECT COUNT(*) AS n FROM ${id}`);
  }
  res.json({ ...table, ddl: createRow['Create Table'], rows, rowCount, restricted });
});

module.exports = router;
