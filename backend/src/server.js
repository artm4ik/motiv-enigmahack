import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import express from 'express';
import pg from 'pg';
import { demoAccounts, serviceCatalog } from './billing/demo.js';
import { answerChat, getBilling, getDemoCharges, serviceOffer } from './chat.js';
import { confirmChallenge, startChallenge } from './actions.js';
import { quoteDemoPayment, confirmDemoPayment, DEMO_PAYMENT_LIMIT } from './demo-payments.js';
import { registerLive } from './live.js';
import { initSecurity } from './security.js';
import { StandError } from './billing/stand.js';
import { sendApiError, sendChat } from './chat-response.js';

const demoMode = process.env.DEMO_MODE === 'true';
if (!demoMode) initSecurity();

const app = express();
const db = new pg.Pool({ connectionTimeoutMillis: 4000 });
if (process.env.DB_REQUIRE_RESTRICTED_ROLE === 'true') {
  const { rows: [role] } = await db.query(`
    SELECT rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls,
           has_schema_privilege(current_user, 'public', 'CREATE') AS can_create
      FROM pg_roles WHERE rolname = current_user
  `);
  if (!role || Object.values(role).some(Boolean)) throw new Error('Backend requires a restricted database role');
}
if (process.env.DB_RUN_MIGRATIONS !== 'false') {
  const migration = await readFile(new URL('../db/001_initial.sql', import.meta.url), 'utf8');
  await db.query(migration);
  if (!demoMode) await db.query(await readFile(new URL('../db/002_secure_audit.sql', import.meta.url), 'utf8'));
}

app.disable('x-powered-by');
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'no-referrer');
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
if (!demoMode) registerLive(app, db);
else {
app.get('/api/demo', (_req, res) => res.json({ accounts: demoAccounts, mode: 'demo' }));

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
    paymentLimit: DEMO_PAYMENT_LIMIT,
    charges: await getDemoCharges(db,req.subscriberId),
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
  return sendChat(req, res, async progress => {
    progress('demo');
    const result = await answerChat(db, req.subscriberId, text, req.body?.awaitingService===true, req.body?.awaitingRoaming===true);
    await db.query(
      'INSERT INTO chat_events (subscriber_id, intent, result_type) VALUES ($1, $2, $3)',
      [req.subscriberId, result.intent, result.type],
    );
    return result;
  });
});

app.post('/api/demo-payment/quote', async (req,res)=>{
  const {status,...payload}=await quoteDemoPayment(db,req.subscriberId,req.body);
  return res.status(status).json(payload);
});
app.post('/api/demo-payment/confirm', async (req,res)=>{
  const {status,...payload}=await confirmDemoPayment(db,req.subscriberId,req.body);
  return res.status(status).json(payload);
});

app.post('/api/actions/start', async (req, res) => {
  const { status, ...payload } = await startChallenge(db, req.subscriberId, req.body ?? {});
  res.status(status ?? 201).json(payload);
});
app.post('/api/actions/cancel', async (req, res) => {
  const id=req.body?.challengeId;
  if(typeof id==='string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) await db.query('UPDATE service_challenges SET used_at=now() WHERE challenge_id=$1 AND subscriber_id=$2 AND used_at IS NULL',[id,req.subscriberId]);
  res.json({ok:true});
});
app.post('/api/actions/confirm', async (req, res) => {
  const { status, ...payload } = await confirmChallenge(db, req.subscriberId, req.body ?? {});
  res.status(status ?? 200).json(payload);
});
}
app.use((_req, res) => res.status(404).json({ message: 'Маршрут не найден.' }));
app.use((error, _req, res, next) => {
  if (res.headersSent && !res.locals.chatStream) return next(error);
  if (error instanceof StandError && error.status < 500) {
    const message = Number(error.code) === 10213 ? 'Неверный код из SMS.' : error.status === 401 ? 'Сессия истекла. Войдите снова.' : 'Стенд отклонил запрос. Проверьте условия или обратитесь к оператору.';
    return sendApiError(res, error.status === 401 ? 401 : 400, message);
  }
  const invalidBody = [400, 413].includes(error.status);
  if (!invalidBody) console.error(error.name, error.code);
  return sendApiError(res, invalidBody ? error.status : 503,
    invalidBody ? 'Проверьте данные запроса.' : 'Сервис временно недоступен.');
});

const port = Number(process.env.PORT ?? 3000);
const server = createServer({ headersTimeout: 10000, requestTimeout: 20000 }, app);
server.listen(port, process.env.BIND_HOST ?? '127.0.0.1', () => console.log(`Backend listening on ${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => db.end()));
}
