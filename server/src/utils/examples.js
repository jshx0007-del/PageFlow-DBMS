const ex = (group, title, sql, librarianOnly = false) => ({ group, title, sql, librarianOnly });

module.exports = [
  ex('JOINs', 'Books with author, publisher and category', `SELECT b.title, a.author_name, p.publisher_name, c.category_name
FROM books b
JOIN authors a    ON a.author_id = b.author_id
JOIN publishers p ON p.publisher_id = b.publisher_id
JOIN categories c ON c.category_id = b.category_id
ORDER BY b.title;`),
  ex('JOINs', 'LEFT JOIN: every author and their titles', `SELECT a.author_name, b.title, b.publication_year
FROM authors a
LEFT JOIN books b ON b.author_id = a.author_id
ORDER BY a.author_name, b.publication_year;`),
  ex('JOINs', 'Who has which book right now', `SELECT m.full_name, b.title, r.issue_date, r.due_date
FROM borrow_records r
JOIN members m ON m.member_id = r.member_id
JOIN books b   ON b.book_id = r.book_id
WHERE r.status = 'ISSUED'
ORDER BY r.due_date;`, true),
  ex('GROUP BY', 'Titles and copies per category (with HAVING)', `SELECT c.category_name, COUNT(*) AS titles, SUM(b.total_copies) AS copies
FROM categories c
JOIN books b ON b.category_id = c.category_id
GROUP BY c.category_id, c.category_name
HAVING COUNT(*) >= 3
ORDER BY copies DESC;`),
  ex('GROUP BY', 'Loans by membership type', `SELECT m.membership_type, COUNT(r.borrow_id) AS loans,
       COUNT(DISTINCT m.member_id) AS members
FROM members m
LEFT JOIN borrow_records r ON r.member_id = m.member_id
GROUP BY m.membership_type
ORDER BY loans DESC;`, true),
  ex('ORDER BY', 'Newest publications first', `SELECT title, publication_year, available_copies, total_copies
FROM books
ORDER BY publication_year DESC, title ASC
LIMIT 10;`),
  ex('Aggregates', 'Collection summary', `SELECT COUNT(*) AS titles,
       SUM(total_copies) AS copies,
       SUM(available_copies) AS available,
       ROUND(AVG(total_copies), 2) AS avg_copies,
       MIN(publication_year) AS oldest,
       MAX(publication_year) AS newest
FROM books;`),
  ex('Aggregates', 'Average days a book is kept', `SELECT COUNT(*) AS returned_loans,
       ROUND(AVG(DATEDIFF(return_date, issue_date)), 1) AS avg_days,
       SUM(return_date > due_date) AS returned_late
FROM borrow_records
WHERE status = 'RETURNED';`, true),
  ex('Subqueries', 'Books with above-average copies', `SELECT title, total_copies
FROM books
WHERE total_copies > (SELECT AVG(total_copies) FROM books)
ORDER BY total_copies DESC, title;`),
  ex('Subqueries', 'Correlated: newest book in each category', `SELECT c.category_name, b.title, b.publication_year
FROM books b
JOIN categories c ON c.category_id = b.category_id
WHERE b.publication_year = (
  SELECT MAX(x.publication_year) FROM books x WHERE x.category_id = b.category_id
)
ORDER BY c.category_name;`),
  ex('Subqueries', 'NOT EXISTS: members who never borrowed', `SELECT m.member_id, m.full_name, m.registration_date
FROM members m
WHERE NOT EXISTS (SELECT 1 FROM borrow_records r WHERE r.member_id = m.member_id)
ORDER BY m.member_id;`, true),
];
