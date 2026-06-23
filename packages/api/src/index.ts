import express from 'express';
import cors from 'cors';
import { pool } from './db/client.js';
import { cohortRouter } from './routes/cohort.js';

const app = express();
const PORT = Number(process.env['PORT'] ?? 3001);

app.use(cors());
app.use(express.json());

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});

app.use('/cohorts', cohortRouter(pool));

app.listen(PORT, () => {
  console.log(`API listening on http://localhost:${PORT}`);
});
