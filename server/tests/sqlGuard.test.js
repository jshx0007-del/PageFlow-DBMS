const { test } = require('node:test');
const assert = require('node:assert/strict');
const { checkQuery } = require('../src/utils/sqlGuard');

test('allows read-only queries', () => {
  for (const sql of [
    'SELECT * FROM books;',
    '  select 1',
    '-- comment\nSELECT title FROM books',
    '/* note */ SELECT 1',
    'WITH x AS (SELECT 1 AS a) SELECT a FROM x',
    '(SELECT 1) UNION (SELECT 2)',
    "SELECT 'drop table books; delete' AS harmless",
    "SELECT * FROM books WHERE title = 'it''s; fine \\' too'",
    "SELECT REPLACE(title, 'a', 'b') FROM books",
  ]) assert.equal(checkQuery(sql).ok, true, sql);
});

test('blocks writes, multiple statements and risky features', () => {
  for (const sql of [
    '', 'DELETE FROM books', 'UPDATE books SET title = 1', 'DROP TABLE books', 'SHOW TABLES',
    'SELECT 1; DROP TABLE books', "SELECT * INTO OUTFILE '/tmp/x' FROM books", "SELECT LOAD_FILE('/etc/passwd')",
    'SELECT SLEEP(10)', 'SELECT BENCHMARK(100000000, MD5(1))', 'SELECT * FROM books FOR UPDATE',
    'SELECT * FROM books FOR SHARE', 'SELECT * FROM books LOCK IN SHARE MODE', 'SELECT @@version', 'SELECT @a := 1',
    'WITH x AS (SELECT 1) DELETE FROM books', '/*! DROP TABLE books */ SELECT 1', 'SELECT /*+ MAX_EXECUTION_TIME(0) */ 1',
    "SELECT REPEAT('a', 100000000)", "SELECT 1 --1; DROP TABLE books", "SELECT 'unterminated",
  ]) assert.equal(checkQuery(sql).ok, false, sql);
});
