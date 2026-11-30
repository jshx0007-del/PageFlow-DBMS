const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { query } = require('./db');
const { authenticate } = require('./middleware/auth');
const errorHandler = require('./middleware/errors');

const app = express();
// Behind a hosting proxy, this lets rate limits see each visitor's own address.
if (config.trustProxy) app.set('trust proxy', config.trustProxy);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'", 'data:'], upgradeInsecureRequests: null,
    },
  },
}));
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', async (req, res) => {
  await query('SELECT 1');
  res.json({ status: 'ok', database: 'connected' });
});
app.use('/api/auth', require('./routes/auth'));
app.use('/api/signups', require('./routes/signups')); // POST is public; the rest checks the librarian role
app.use('/api/dashboard', authenticate, require('./routes/dashboard'));
app.use('/api/books', authenticate, require('./routes/books'));
app.use('/api/members', authenticate, require('./routes/members'));
app.use('/api/loans', authenticate, require('./routes/loans'));
app.use('/api/staff', authenticate, require('./routes/staff'));
app.use('/api/violations', authenticate, require('./routes/violations'));
app.use('/api/schema', authenticate, require('./routes/schema'));
app.use('/api/playground', authenticate, require('./routes/playground'));
app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));

// In production, serve the built React app (client/dist) from the same origin.
const dist = path.join(__dirname, '..', '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(dist, 'index.html')) : next()));
}

app.use(errorHandler);
module.exports = app;
