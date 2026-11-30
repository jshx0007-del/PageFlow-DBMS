// One place that defines which tables each role may read in the SQL Playground.
// MySQL grants (setup and migration), the playground and the Database Explorer all use it.
const CATALOGUE = ['authors', 'publishers', 'categories', 'books'];
const CIRCULATION = [...CATALOGUE, 'members', 'borrow_records', 'violations'];

const PLAYGROUND = {
  LIBRARIAN: { prefix: 'DB_PLAYGROUND_LIBRARIAN', tables: [...CIRCULATION, 'staff'] },
  STAFF: { prefix: 'DB_PLAYGROUND_STAFF', tables: CIRCULATION },
  STUDENT: { prefix: 'DB_PLAYGROUND_STUDENT', tables: CATALOGUE },
};

// Tables whose sample rows each role may see in the Database Explorer (librarians see all).
const SAMPLES = { STAFF: CIRCULATION, STUDENT: CATALOGUE };

module.exports = { PLAYGROUND, SAMPLES };
