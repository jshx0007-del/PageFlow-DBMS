import { useEffect, useState } from 'react';
import api, { errorMessage } from '../api';
import { useApi, useDebounce } from '../hooks';
import { useAuth } from '../auth';
import { useFeedback } from '../components/Feedback';
import Modal from '../components/Modal';
import Icon from '../components/Icon';
import { ErrorBox, Field, PageHeader, Pagination, Spinner } from '../components/ui';
import { validIsbn } from '../validation';

const EMPTY = { isbn: '', title: '', author_name: '', publisher_name: '', category_name: '', publication_year: '', total_copies: 1 };

function BookForm({ book, lookups, onClose, onSaved }) {
  const [form, setForm] = useState(book || EMPTY);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const { toast } = useFeedback();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const onLoan = book ? book.total_copies - book.available_copies : 0;

  const submit = async (e) => {
    e.preventDefault();
    const found = {};
    if (!validIsbn(form.isbn)) found.isbn = 'Enter a valid ISBN-10 or ISBN-13 (the check digit must match).';
    for (const k of ['title', 'author_name', 'publisher_name', 'category_name']) if (!String(form[k]).trim()) found[k] = 'Required.';
    const year = Number(form.publication_year);
    const maxYear = new Date().getFullYear() + 1;
    if (!Number.isInteger(year) || year < 1450 || year > maxYear) found.publication_year = `Between 1450 and ${maxYear}.`;
    const total = Number(form.total_copies);
    if (String(form.total_copies) === '' || !Number.isInteger(total) || total < onLoan || total > 10000) found.total_copies = `A whole number from ${onLoan} to 10000.`;
    setErrors(found);
    setMessage('');
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      if (book) await api.put(`/books/${book.book_id}`, form);
      else await api.post('/books', form);
      toast(book ? 'Book updated.' : 'Book added to the catalogue.');
      onSaved();
    } catch (err) {
      setErrors(err.response?.data?.fields || {});
      setMessage(errorMessage(err));
      setBusy(false);
    }
  };

  const input = (key, label, props = {}, hint) => (
    <Field label={label} error={errors[key]} hint={hint} className={props.className}>
      <input value={form[key]} onChange={set(key)} {...props} className={undefined} />
    </Field>
  );

  return (
    <Modal title={book ? `Edit book #${book.book_id}` : 'Add a book'} onClose={onClose} wide>
      <form onSubmit={submit} noValidate>
        {message && <ErrorBox message={message} />}
        <div className="form-grid">
          {input('title', 'Title', { maxLength: 255, className: 'span-2', autoFocus: true })}
          {input('isbn', 'ISBN', { maxLength: 20, placeholder: '978…' })}
          {input('publication_year', 'Publication year', { type: 'number' })}
          {input('author_name', 'Author', { list: 'authors', maxLength: 150 }, 'Pick an existing name or type a new one.')}
          {input('publisher_name', 'Publisher', { list: 'publishers', maxLength: 150 })}
          {input('category_name', 'Category', { list: 'categories', maxLength: 100 })}
          {input('total_copies', 'Total copies', { type: 'number', min: onLoan }, book ? `${onLoan} on loan. Available copies are calculated automatically.` : 'All new copies start as available.')}
        </div>
        {[['authors', 'author_name'], ['publishers', 'publisher_name'], ['categories', 'category_name']].map(([id, key]) => (
          <datalist key={id} id={id}>{lookups?.[id].map((x) => <option key={x[key]} value={x[key]} />)}</datalist>
        ))}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save book'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Books() {
  const { isLibrarian, canManage } = useAuth();
  const { toast, confirm } = useFeedback();
  const [filters, setFilters] = useState({ term: '', field: 'q', category: '', availability: '', sort: 'title' });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const term = useDebounce(filters.term);
  const { data, error, loading, reload } = useApi('/books', {
    [filters.field]: term || undefined, category: filters.category || undefined,
    availability: filters.availability || undefined, sort: filters.sort, page, pageSize: 10,
  });
  const lookups = useApi('/books/lookups');
  const set = (k) => (e) => { setFilters({ ...filters, [k]: e.target.value }); setPage(1); };

  // If the last item on a page was removed, step back a page.
  useEffect(() => { if (data && page > 1 && data.rows.length === 0) setPage(page - 1); }, [data, page]);

  const refresh = () => { reload(); lookups.reload(); };

  const remove = async (b) => {
    if (!(await confirm({ title: 'Delete book?', message: `"${b.title}" will be permanently removed from the catalogue.`, confirmLabel: 'Delete', danger: true }))) return;
    try {
      await api.delete(`/books/${b.book_id}`);
      toast('Book deleted.');
      refresh();
    } catch (err) { toast(errorMessage(err), 'error'); }
  };

  return (
    <>
      <PageHeader title={canManage ? 'Book management' : 'Catalogue'} subtitle="Search by title, author, ISBN or category.">
        {canManage && <button className="btn primary" onClick={() => setEditing({})}><Icon name="plus" size={16} />Add book</button>}
      </PageHeader>
      <section className="card">
        <div className="toolbar">
          <select value={filters.field} onChange={set('field')} aria-label="Search in">
            <option value="q">All fields</option><option value="title">Title</option><option value="author">Author</option><option value="isbn">ISBN</option>
          </select>
          <input className="grow" type="search" placeholder="Search the catalogue…" value={filters.term} onChange={set('term')} aria-label="Search books" />
          <select value={filters.category} onChange={set('category')} aria-label="Category">
            <option value="">All categories</option>
            {lookups.data?.categories.map((c) => <option key={c.category_id} value={c.category_id}>{c.category_name}</option>)}
          </select>
          <select value={filters.availability} onChange={set('availability')} aria-label="Availability">
            <option value="">Any availability</option><option value="available">Available now</option><option value="unavailable">All copies out</option>
          </select>
          <select value={filters.sort} onChange={set('sort')} aria-label="Sort by">
            <option value="title">Sort: Title</option><option value="author">Sort: Author</option><option value="year">Sort: Year</option>
            <option value="newest">Sort: Recently added</option><option value="availability">Sort: Availability</option>
          </select>
        </div>
        {error && <ErrorBox message={error} onRetry={reload} />}
        {!data ? !error && <Spinner /> : (
          <>
            <div className={`table-wrap${loading ? ' loading' : ''}`}>
              <table>
                <thead><tr><th>ID</th><th>Title / Author</th><th>ISBN</th><th>Publisher</th><th>Category</th><th>Year</th><th>Available / Total</th>{canManage && <th><span className="sr-only">Actions</span></th>}</tr></thead>
                <tbody>
                  {data.rows.map((b) => (
                    <tr key={b.book_id}>
                      <td className="muted">{b.book_id}</td>
                      <td className="primary-cell"><strong>{b.title}</strong><small>{b.author_name}</small></td>
                      <td className="mono">{b.isbn}</td>
                      <td>{b.publisher_name}</td>
                      <td><span className="badge">{b.category_name}</span></td>
                      <td>{b.publication_year}</td>
                      <td><span className={`badge ${b.available_copies ? 'good' : 'bad'}`}>{b.available_copies} / {b.total_copies}</span></td>
                      {canManage && (
                        <td className="row-actions">
                          <button className="btn small ghost" onClick={() => setEditing(b)}>Edit</button>
                          {isLibrarian && <button className="btn small ghost danger-text" onClick={() => remove(b)}>Delete</button>}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.rows.length === 0 && <p className="empty">No books match these filters.</p>}
            </div>
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
          </>
        )}
      </section>
      {editing && (
        <BookForm book={editing.book_id ? editing : null} lookups={lookups.data} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(); }} />
      )}
    </>
  );
}
