import { createCipheriv, createHmac, randomBytes, randomUUID } from 'node:crypto';
const sessions = new Map();
const attempts = new Map();
const accountLimits = new Map();
const ttl = 60 * 60 * 1000;
const maxSessions = 1000;
let key;
export function initSecurity() {
  key = Buffer.from(process.env.DATA_KEY || '', 'base64');
  if (key.length !== 32) throw new Error('DATA_KEY must be 32 random bytes, base64 encoded');
}
const fingerprint = (kind, value) => createHmac('sha256',key).update(kind+':'+value).digest('hex');
export function subscriberNumber(value) {
  return typeof value === 'string' && /^(?:[78])?\d{10}$/.test(value) ? value.slice(-10) : null;
}
export function issueSession(token, expiresIn = 3600, number = null) {
  const now = Date.now();
  for (const [id,s] of sessions) if (s.expires <= now) sessions.delete(id);
  if (sessions.size >= maxSessions) throw new Error('Session limit');
  if (typeof token !== 'string' || !token || token.length > 12000) throw new Error('Invalid stand token');
  const id = randomBytes(32).toString('base64url');
  const subscriber = subscriberNumber(number);
  const quotaKey = subscriber ? fingerprint('subscriber', subscriber) : fingerprint('token', token);
  const session = { id: randomUUID(), token, quotaKey, expires: now + Math.min(ttl, Number(expiresIn) * 1000),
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
export function loginAllowed(ip, number = null) {
  return throttle(attempts, 'ip:'+ip, 120)
    && (!number || throttle(attempts, fingerprint('login', number), 10));
}
export function accountActionAllowed(session, action, limit) {
  return throttle(accountLimits, session.quotaKey+':'+action, limit);
}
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
  const vocabulary = new Set((
    'проверить баланс тариф мой какой узнать остаток осталось сколько гб гигабайт деньги денег счет ' +
    'платеж платёж не пришел пришёл зачислен поступил пополнил счета пропал списали сняли почему когда спишут дата списания ' +
    'верните вернуть возврат ошибочный платеж оспорить списание детализация блокировка заблокировать разблокировать номер ' +
    'отключить отключи убрать подключить подключи добавить перезагрузить пакет услугу услуги интернет инет интэрнет ' +
    'мобильный доступный подписку подписка сменить поменять перейти на тариф нет связи сети не работает ловит сигнал ' +
    'медленный медленно тормозит скорость роуминг за границей за рубеж рубежом а в турции казахстане модем настройки ' +
    'точки доступа apn видит сеть видео еле раздать трафик исчерпан закончился пакет абонплата погода фильм рецепт футбол анекдот ' +
    'позови оператора перенос номера не помогло региональные ограничения долг звонки оплата телефон сим карта ' +
    'как где что делать если куда обратиться кто порядок оспорить двойного два раза претензию начисление спорное ' +
    'украли потерял симку потере восстановить кражи восстановление утерянной статус пополнения зачисление прошла ли ' +
    'посмотреть находится найти параметры мобильной открыть ' +
    'и но чтобы хочу нужно можете пожалуйста объясните значит это что дальше сейчас почему почиму завтра превет ' +
    'привет добрый день приветствую звоню звонок разница вместо еще так только у меня можно получится опять ' +
    'показывает значок пропала пропали вчера сегодня иногда подключено включено зависает стал перестал ' +
    'вернуться пополнение пополнить возобновить работает без ничего повторно повторное украден взяли снимали так ' +
    'вернуть пользуюсь пользования за что а если сделаю понимаю произошел происходит включить выключить'
  ).split(' '));
  // Map inflected words to fixed, non-identifying stems.
  const stems = ['сайт', 'груз', 'сигнал', 'пополн', 'поступ', 'убер', 'подписк', 'добав', 'пакет',
    'детализац', 'отмен', 'поменя', 'открыва', 'гигабайт', 'поговор', 'зачисл', 'пойма'];
  const forms = [
    [/^отключ/iu, 'отключить'], [/^подключ/iu, 'подключить'], [/^роуминг/iu, 'роуминг'],
    [/^оплатил/iu, 'платеж'], [/^дошл/iu, 'поступил'],
    [/^тариф/iu, 'тариф'], [/^модем/iu, 'модем'], [/блокир/iu, 'блокировка'],
    [/^баланс(?:а|е|ом|у)?$/iu, 'баланс'], [/^дат[ау]$/iu, 'дата'],
    [/^страниц/iu, 'сайт'], [/^загружа/iu, 'груз'], [/^разда(?:ч|ть)/iu, 'разда'],
    [/^интернет(?:а|у|ом|е)?$/iu, 'интернет'], [/^трафик(?:а|у|ом|е)?$/iu, 'трафик'],
    [/^оператор(?:а|у|ом|е)?$/iu, 'оператора'],
    [/^средств/iu, 'деньги'], [/^внес/iu, 'пополн'],
    [/^приш/iu, 'пришел'], [/^(сериал|кино)/iu, 'фильм'], [/^шутк/iu, 'анекдот'], [/^куда$/iu, 'куда'],
  ];
  return (text.toLowerCase().match(/[а-яёa-z]+/gu) || [])
    .map(word => forms.find(([pattern]) => pattern.test(word))?.[1] ?? stems.find(stem => word.startsWith(stem)) ?? word)
    .filter(word => (forms.some(([, canonical]) => canonical === word) || stems.includes(word) || vocabulary.has(word)) && word !== 'проверить')
    .join(' ').slice(0, 240);
}
