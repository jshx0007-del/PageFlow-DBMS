/*
 * First line of defence for the SQL Playground. The real security boundary is MySQL itself:
 * queries run as separate accounts that hold only SELECT on specific tables.
 * This guard gives clear error messages and blocks SELECT features that waste server resources.
 */
const MAX_LENGTH = 5000;

/** Replace string literals and quoted identifiers with placeholders and remove comments. */
function strip(sql) {
  let out = '';
  for (let i = 0; i < sql.length; i += 1) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      let closed = false;
      for (; j < sql.length; j += 1) {
        if (sql[j] === '\\' && c !== '`') { j += 1; continue; }
        if (sql[j] === c) {
          if (sql[j + 1] === c) { j += 1; continue; }
          closed = true;
          break;
        }
      }
      if (!closed) throw new Error('Unterminated quoted string or identifier.');
      out += c === '`' ? ' _ident_ ' : " '' ";
      i = j;
    } else if (c === '#' || (c === '-' && next === '-' && (i + 2 >= sql.length || sql.charCodeAt(i + 2) <= 32))) {
      while (i < sql.length && sql[i] !== '\n') i += 1;
      out += ' ';
    } else if (c === '/' && next === '*') {
      if (sql[i + 2] === '!' || sql[i + 2] === '+') throw new Error('Executable comments and optimizer hints are not allowed.');
      const end = sql.indexOf('*/', i + 2);
      if (end === -1) throw new Error('Unterminated comment.');
      out += ' ';
      i = end + 1;
    } else {
      out += c;
    }
  }
  return out;
}

const BLOCKED = /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE|RENAME|GRANT|REVOKE|INTO|OUTFILE|DUMPFILE|LOCK|UNLOCK|SET|CALL|HANDLER|LOAD_FILE|SLEEP|BENCHMARK|GET_LOCK|RELEASE_LOCK|RELEASE_ALL_LOCKS|IS_FREE_LOCK|IS_USED_LOCK|MASTER_POS_WAIT|SOURCE_POS_WAIT|WAIT_FOR_EXECUTED_GTID_SET|WAIT_UNTIL_SQL_THREAD_AFTER_GTIDS|REPEAT|SPACE|LPAD|RPAD)\b/i;

/** Returns { ok: true } or { ok: false, reason }. */
function checkQuery(sql) {
  const no = (reason) => ({ ok: false, reason });
  if (typeof sql !== 'string' || !sql.trim()) return no('Write a SELECT query first.');
  if (sql.length > MAX_LENGTH) return no(`Queries are limited to ${MAX_LENGTH} characters.`);
  if (sql.includes('\0')) return no('The query contains an invalid character.');
  let code;
  try { code = strip(sql).trim(); } catch (e) { return no(e.message); }
  code = code.replace(/;\s*$/, '');
  if (code.includes(';')) return no('Run one statement at a time.');
  if (!/^[(\s]*(SELECT|WITH)\b/i.test(code)) return no('Only SELECT queries (including WITH ... SELECT) are allowed.');
  const blocked = code.match(BLOCKED);
  if (blocked) return no(`"${blocked[1].toUpperCase()}" is not allowed in the playground.`);
  if (/\bFOR\s+SHARE\b/i.test(code)) return no('Locking reads are not allowed.');
  if (code.includes('@') || code.includes(':=')) return no('MySQL variables are not allowed.');
  return { ok: true };
}

module.exports = { checkQuery };
