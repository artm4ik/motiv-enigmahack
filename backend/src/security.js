import { createCipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto';
const sessions = new Map();
const attempts = new Map();
const ttl = 60 * 60 * 1000;
const maxSessions = 1000;
let key;
export function initSecurity() {
  key = Buffer.from(process.env.DATA_KEY || '', 'base64');
  if (key.length !== 32) throw new Error('DATA_KEY must be 32 random bytes, base64 encoded');
}
export function issueSession(token, expiresIn = 3600) {
  const now = Date.now();
  for (const [id,s] of sessions) if (s.expires <= now) sessions.delete(id);
  if (sessions.size >= maxSessions) throw new Error('Session limit');
  if (typeof token !== 'string' || !token || token.length > 12000) throw new Error('Invalid stand token');
  const id = randomBytes(32).toString('base64url');
  const session = { id: randomUUID(), token, expires: now + Math.min(ttl, Number(expiresIn) * 1000),
    offers: new Map(), pending: new Map(), history: [], limits: new Map() };
  if (!Number.isFinite(session.expires) || session.expires <= now) throw new Error('Invalid token lifetime');
  sessions.set(id,session);
  return id;
}
export function sessionFor(auth) {
  const id = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(auth || '')?.[1];
  const s = sessions.get(id);
  if (!s || s.expires <= Date.now()) { if(id) sessions.delete(id); return null; }
  return s;
}
export function revoke(auth) { const id = /^Bearer (.+)$/.exec(auth || '')?.[1]; sessions.delete(id); }
export function throttle(map, name, limit, windowMs = 60000) {
  const now = Date.now();
  for (const [k,v] of map) if(v.until <= now) map.delete(k);
  if (map.size >= 10000 && !map.has(name)) return false;
  const entry = map.get(name) || { count: 0, until: now + windowMs };
  if (entry.count >= limit) return false;
  entry.count++; map.set(name,entry); return true;
}
export function loginAllowed(ip) { return throttle(attempts, ip, 10); }
export function seal(value) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(value),'utf8'), c.final()]);
  return Buffer.concat([iv,c.getAuthTag(),data]).toString('base64');
}
export async function audit(db, s, event, result, detail = {}) {
  const subject = createHmac('sha256',key).update('subject:'+s.id).digest('hex');
  await db.query('INSERT INTO secure_audit (subject, event, result, payload) VALUES ($1,$2,$3,$4)',
    [subject,event,result,seal(detail)]);
}
// Never forward raw messages to remote ML unless a separately reviewed privacy policy allows it.
export function classifyInput(text) {
  const dictionary = [
    /возврат|верн(?:и|уть)|оспорить|оператор|не помог|перенос номера|ошибочный платеж/iu,
    /плат[её]ж не зачисл|не приш[её]л плат[её]ж/iu,
    /отключ|убрать|подключ|добавить|услуг|пакет|мобильный интернет|доступный интернет|3\s*гб/giu,
    /инт[еи]рн[еи]т|инет|медленн|связь|сети|онлайн|не работа[ею]т/giu,
    /баланс|тариф|остат[ок]|абонплат|дат[ау]|когда|спиш|списал[иаось]*|списание|детализац|деньг/giu,
    /роуминг|модем|точка доступа|настройки|блокировк/giu
  ];
  // Only matched domain vocabulary, never arbitrary substrings or personal identifiers.
  return dictionary.flatMap(re => [...text.matchAll(new RegExp(re.source,re.flags.includes('g')?re.flags:re.flags+'g'))].map(m=>m[0].replace(/[^\p{L}\d\s]/gu,'')))
    .join(' ').slice(0,200);
}
