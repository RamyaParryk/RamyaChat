require('dotenv').config();
const pool = require('./config/db');
require('./services/deletion').retry()
  .catch(() => { console.error('Deletion queue unavailable'); process.exitCode = 1; })
  .finally(() => pool.end());
