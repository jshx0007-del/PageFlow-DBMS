const { HttpError } = require('./http');

const MEMBERSHIP_TYPES = ['STUDENT', 'FACULTY', 'PUBLIC', 'PREMIUM'];

const text = (v) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : '');

function fail(errors) {
  if (Object.keys(errors).length) throw new HttpError(400, 'Please correct the highlighted fields.', errors);
}

function toId(value, label = 'id') {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 4294967295) throw new HttpError(400, `Invalid ${label}.`);
  return n;
}

function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function validIsbn(isbn) {
  if (/^\d{9}[\dX]$/.test(isbn)) {
    return [...isbn].reduce((sum, c, i) => sum + (c === 'X' ? 10 : Number(c)) * (10 - i), 0) % 11 === 0;
  }
  if (/^\d{13}$/.test(isbn)) {
    return [...isbn].reduce((sum, c, i) => sum + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0;
  }
  return false;
}

function parseBook(body = {}) {
  const errors = {};
  const book = {
    isbn: text(body.isbn).replace(/[\s-]/g, '').toUpperCase(),
    title: text(body.title),
    author_name: text(body.author_name),
    publisher_name: text(body.publisher_name),
    category_name: text(body.category_name),
    publication_year: Number(body.publication_year),
    total_copies: body.total_copies === '' || body.total_copies == null ? NaN : Number(body.total_copies),
  };
  if (!validIsbn(book.isbn)) errors.isbn = 'Enter a valid ISBN-10 or ISBN-13 (the check digit must match).';
  for (const [key, max, label] of [['title', 255, 'Title'], ['author_name', 150, 'Author'], ['publisher_name', 150, 'Publisher'], ['category_name', 100, 'Category']]) {
    if (!book[key]) errors[key] = `${label} is required.`;
    else if (book[key].length > max) errors[key] = `${label} must be at most ${max} characters.`;
  }
  const maxYear = new Date().getFullYear() + 1;
  if (!Number.isInteger(book.publication_year) || book.publication_year < 1450 || book.publication_year > maxYear) {
    errors.publication_year = `Year must be between 1450 and ${maxYear}.`;
  }
  if (!Number.isInteger(book.total_copies) || book.total_copies < 0 || book.total_copies > 10000) {
    errors.total_copies = 'Total copies must be a whole number from 0 to 10000.';
  }
  fail(errors);
  return book;
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    return 'Password must be 8 to 72 characters.';
  }
  return null;
}

function parseMember(body = {}) {
  const errors = {};
  const member = {
    full_name: text(body.full_name),
    email: text(body.email).toLowerCase(),
    phone: text(body.phone),
    membership_type: text(body.membership_type).toUpperCase(),
    registration_date: text(body.registration_date) || null,
    password: body.password || null,
  };
  if (member.full_name.length < 2 || member.full_name.length > 150) errors.full_name = 'Full name must be 2 to 150 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(member.email) || member.email.length > 190) errors.email = 'Enter a valid email address.';
  const digits = member.phone.replace(/\D/g, '').length;
  if (!/^\+?[\d\s()-]+$/.test(member.phone) || digits < 7 || digits > 15 || member.phone.length > 20) {
    errors.phone = 'Enter a phone number with 7 to 15 digits.';
  }
  if (!MEMBERSHIP_TYPES.includes(member.membership_type)) errors.membership_type = 'Choose a membership type.';
  if (member.registration_date && !isDate(member.registration_date)) errors.registration_date = 'Enter a valid date.';
  if (member.password && checkPassword(member.password)) errors.password = checkPassword(member.password);
  fail(errors);
  return member;
}

/** Escape LIKE wildcards so user input is matched literally. */
const likeTerm = (s) => `%${String(s).replace(/[\\%_]/g, '\\$&')}%`;

function paging(q, defaultSize = 10) {
  const page = Math.min(Math.max(parseInt(q.page, 10) || 1, 1), 100000);
  const pageSize = Math.min(Math.max(parseInt(q.pageSize, 10) || defaultSize, 1), 100);
  // Passed as strings: MySQL prepared statements reject numeric (double) LIMIT parameters.
  return { page, pageSize, limitParams: [String(pageSize), String((page - 1) * pageSize)] };
}

function parseStaff(body = {}, { requirePassword = true } = {}) {
  const errors = {};
  const username = text(body.username).toLowerCase();
  const password = typeof body.password === 'string' && body.password.length > 0 ? body.password : null;
  if (!/^[a-z0-9._@-]{3,190}$/.test(username)) {
    errors.username = 'Username must be 3 to 190 characters (letters, numbers, ., _, -, @).';
  }
  if (requirePassword || password !== null) {
    const problem = checkPassword(password);
    if (problem) errors.password = problem;
  }
  fail(errors);
  return { username, password };
}

const qs = (v) => (typeof v === 'string' ? v.trim().slice(0, 200) : '');

module.exports = { MEMBERSHIP_TYPES, text, toId, isDate, validIsbn, parseBook, parseMember, parseStaff, checkPassword, likeTerm, paging, qs, fail };
