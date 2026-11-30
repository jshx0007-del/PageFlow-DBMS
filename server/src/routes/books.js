const router = require('express').Router();
const { query, withTransaction } = require('../db');
const { librarianOnly, staffOrLibrarian } = require('../middleware/auth');
const { HttpError } = require('../utils/http');
const { parseBook, toId, likeTerm, paging, qs } = require('../utils/validate');

const SELECT_BOOK = `
  SELECT b.book_id, b.isbn, b.title, b.author_id, a.author_name, b.publisher_id, p.publisher_name,
         b.category_id, c.category_name, b.publication_year, b.total_copies, b.available_copies
    FROM books b
    JOIN authors a    ON a.author_id = b.author_id
    JOIN publishers p ON p.publisher_id = b.publisher_id
    JOIN categories c ON c.category_id = b.category_id`;

const SORTS = {
  title: 'b.title ASC, b.book_id', author: 'a.author_name ASC, b.title', year: 'b.publication_year DESC, b.title',
  newest: 'b.book_id DESC', availability: 'b.available_copies DESC, b.title',
};

router.get('/', async (req, res) => {
  const where = [];
  const params = [];
  const q = qs(req.query.q);
  if (q) {
    const isbnTerm = likeTerm(q.replace(/[\s-]/g, ''));
    where.push('(b.title LIKE ? OR a.author_name LIKE ? OR b.isbn LIKE ? OR c.category_name LIKE ?)');
    params.push(likeTerm(q), likeTerm(q), isbnTerm, likeTerm(q));
  }
  for (const [key, column] of [['title', 'b.title'], ['author', 'a.author_name']]) {
    if (qs(req.query[key])) { where.push(`${column} LIKE ?`); params.push(likeTerm(qs(req.query[key]))); }
  }
  if (qs(req.query.isbn)) { where.push('b.isbn LIKE ?'); params.push(likeTerm(qs(req.query.isbn).replace(/[\s-]/g, ''))); }
  if (qs(req.query.category)) { where.push('b.category_id = ?'); params.push(toId(req.query.category, 'category')); }
  if (req.query.availability === 'available') where.push('b.available_copies > 0');
  if (req.query.availability === 'unavailable') where.push('b.available_copies = 0');

  const clause = where.length ? ` WHERE ${where.join(' AND ')}` : '';
  const order = Object.hasOwn(SORTS, req.query.sort) ? SORTS[req.query.sort] : SORTS.title; // whitelist
  const { page, pageSize, limitParams } = paging(req.query);
  const [{ total }] = await query(
    `SELECT COUNT(*) AS total FROM books b JOIN authors a ON a.author_id = b.author_id JOIN categories c ON c.category_id = b.category_id${clause}`,
    params
  );
  const rows = await query(`${SELECT_BOOK}${clause} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, ...limitParams]);
  res.json({ rows, total, page, pageSize });
});

router.get('/lookups', async (req, res) => {
  const [authors, publishers, categories] = await Promise.all([
    query('SELECT author_id, author_name FROM authors ORDER BY author_name'),
    query('SELECT publisher_id, publisher_name FROM publishers ORDER BY publisher_name'),
    query('SELECT category_id, category_name FROM categories ORDER BY category_name'),
  ]);
  res.json({ authors, publishers, categories });
});

router.get('/:id', async (req, res) => {
  const [book] = await query(`${SELECT_BOOK} WHERE b.book_id = ?`, [toId(req.params.id, 'book ID')]);
  if (!book) throw new HttpError(404, 'Book not found.');
  res.json(book);
});

/** Return the id for a name in a lookup table, inserting it if needed (race-safe upsert). */
async function lookupId(conn, table, idCol, nameCol, name) {
  // Table and column names are fixed constants from this file, never user input.
  const [result] = await conn.execute(
    `INSERT INTO ${table} (${nameCol}) VALUES (?) ON DUPLICATE KEY UPDATE ${idCol} = LAST_INSERT_ID(${idCol})`,
    [name]
  );
  return result.insertId;
}

async function resolveLookups(conn, book) {
  return [
    await lookupId(conn, 'authors', 'author_id', 'author_name', book.author_name),
    await lookupId(conn, 'publishers', 'publisher_id', 'publisher_name', book.publisher_name),
    await lookupId(conn, 'categories', 'category_id', 'category_name', book.category_name),
  ];
}

router.post('/', staffOrLibrarian, async (req, res) => {
  const book = parseBook(req.body);
  const bookId = await withTransaction(async (conn) => {
    const ids = await resolveLookups(conn, book);
    const [result] = await conn.execute(
      `INSERT INTO books (isbn, title, author_id, publisher_id, category_id, publication_year, total_copies, available_copies)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [book.isbn, book.title, ...ids, book.publication_year, book.total_copies, book.total_copies]
    );
    return result.insertId;
  });
  const [created] = await query(`${SELECT_BOOK} WHERE b.book_id = ?`, [bookId]);
  res.status(201).json(created);
});

router.put('/:id', staffOrLibrarian, async (req, res) => {
  const bookId = toId(req.params.id, 'book ID');
  const book = parseBook(req.body);
  await withTransaction(async (conn) => {
    // Lock the row so no issue/return can change availability while we recalculate it.
    const [current] = await query('SELECT total_copies, available_copies FROM books WHERE book_id = ? FOR UPDATE', [bookId], conn);
    if (!current) throw new HttpError(404, 'Book not found.');
    const onLoan = current.total_copies - current.available_copies;
    if (book.total_copies < onLoan) {
      throw new HttpError(409, `${onLoan} copies are on loan, so total copies cannot be lower than ${onLoan}.`, { total_copies: `Minimum is ${onLoan}.` });
    }
    const ids = await resolveLookups(conn, book);
    await conn.execute(
      `UPDATE books SET isbn = ?, title = ?, author_id = ?, publisher_id = ?, category_id = ?,
              publication_year = ?, total_copies = ?, available_copies = ? WHERE book_id = ?`,
      [book.isbn, book.title, ...ids, book.publication_year, book.total_copies, book.total_copies - onLoan, bookId]
    );
  });
  const [updated] = await query(`${SELECT_BOOK} WHERE b.book_id = ?`, [bookId]);
  res.json(updated);
});

router.delete('/:id', librarianOnly, async (req, res) => {
  const bookId = toId(req.params.id, 'book ID');
  await withTransaction(async (conn) => {
    const [book] = await query('SELECT book_id FROM books WHERE book_id = ? FOR UPDATE', [bookId], conn);
    if (!book) throw new HttpError(404, 'Book not found.');
    const [{ loans }] = await query('SELECT COUNT(*) AS loans FROM borrow_records WHERE book_id = ?', [bookId], conn);
    if (loans > 0) {
      throw new HttpError(409, 'This book has borrowing history, which must be kept. To withdraw it, reduce total copies to the number on loan (or 0).');
    }
    await conn.execute('DELETE FROM books WHERE book_id = ?', [bookId]);
  });
  res.status(204).end();
});

module.exports = router;
