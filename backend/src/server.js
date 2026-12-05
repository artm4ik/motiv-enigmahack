import { readFile } from 'node:fs/promises';
import express from 'express';
import pg from 'pg';
import { demoAccounts, recentCharges, serviceCatalog } from './billing/demo.js';
import { answerChat, getBilling, serviceOffer } from './chat.js';
import { confirmChallenge, startChallenge } from './actions.js';

if (process.env.DEMO_MODE !== 'true') {
  throw new Error('This scaffold requires DEMO_MODE=true. Add the real billing adapter before deployment.');
}

const app = express();
const db = new pg.Pool({ connectionTimeoutMillis: 4000 });
const migration = await readFile(new URL('../db/001_initial.sql', import.meta.url), 'utf8');
await db.query(migration);

app.disable('x-powered-by');
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (process.env.DEV_WEB_ORIGIN && req.get('origin') === process.env.DEV_WEB_ORIGIN) {
    res.set('Access-Control-Allow-Origin', process.env.DEV_WEB_ORIGIN);
    res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
  }
  return next();
});
app.use(express.json({ limit: '8kb' }));

app.get('/api/health', async (_req, res) => {
  await db.query('SELECT 1');
  res.json({ ok: true });
});
app.get('/api/demo', (_req, res) => res.json({ accounts: demoAccounts }));

app.use('/api', (req, res, next) => {
  const account = demoAccounts.find(({ token }) => req.get('authorization') === `Bearer ${token}`);
  if (!account) return res.status(401).json({ message: 'Выберите тестового абонента.' });
  req.subscriberId = account.id;
  return next();
});

app.get('/api/overview', async (req, res) => {
  const { tariff, balance, subscriptionFee, remainingGb, nextCharge, services } = await getBilling(db, req.subscriberId);
  res.json({
    tariff, balance, subscriptionFee, remainingGb, nextCharge,
    charges: recentCharges,
    services: Object.keys(serviceCatalog).map(key => {
      const code = Number(key);
      const active = services.includes(code);
      return { ...serviceOffer(code, active ? 'deactivate' : 'activate'), active };
    }),
  });
});

app.post('/api/chat', async (req, res) => {
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (!text || text.length > 1000) {
    return res.status(400).json({ message: 'Введите сообщение до 1000 символов.' });
  }
  const result = await answerChat(db, req.subscriberId, text);
  await db.query(
    'INSERT INTO chat_events (subscriber_id, intent, result_type) VALUES ($1, $2, $3)',
    [req.subscriberId, result.intent, result.type],
  );
  return res.json(result);
});

app.post('/api/actions/start', async (req, res) => {
  const { status, ...payload } = await startChallenge(db, req.subscriberId, req.body ?? {});
  res.status(status ?? 201).json(payload);
});
app.post('/api/actions/confirm', async (req, res) => {
  const { status, ...payload } = await confirmChallenge(db, req.subscriberId, req.body ?? {});
  res.status(status ?? 200).json(payload);
});
app.use((_req, res) => res.status(404).json({ message: 'Маршрут не найден.' }));
app.use((error, _req, res, _next) => {
  const invalidBody = [400, 413].includes(error.status);
  if (!invalidBody) console.error(error.name, error.code);
  return res.status(invalidBody ? error.status : 503)
    .json({ message: invalidBody ? 'Проверьте данные запроса.' : 'Сервис временно недоступен.' });
});

const port = Number(process.env.PORT ?? 3000);
const server = app.listen(port, '0.0.0.0', () => console.log(`Backend listening on ${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => db.end()));
}
