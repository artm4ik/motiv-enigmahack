// Only explicitly allowed billing endpoints are exposed. No SMS reads, payments or admin API.
const origin = process.env.STAND_URL || 'https://hackathon.motivtelecom.ru';
export class StandError extends Error {
  constructor(status, code) { super('Billing request failed'); this.status = status; this.code = code; }
}
async function call(path, { token, data, form, basic } = {}) {
  const base = new URL(origin);
  if (base.protocol !== 'https:' || base.username || base.password) throw new Error('Invalid STAND_URL');
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (basic) headers.Authorization = 'Basic ' + basic;
  if (data) headers['Content-Type'] = 'application/json';
  if (form) headers['Content-Type'] = 'application/x-www-form-urlencoded';
  const response = await fetch(new URL(path, base), {
    method: data || form ? 'POST' : 'GET', headers,
    body: data ? JSON.stringify(data) : form,
    redirect: 'error', signal: AbortSignal.timeout(8000),
  });
  const result = await response.json();
  if (!response.ok) throw new StandError(response.status, result.code);
  return result;
}
export async function login(username, password) {
  if (!process.env.CLIENT_ID || !process.env.CLIENT_SECRET) throw new Error('Stand credentials missing');
  return call('/oauth/token', {
    basic: Buffer.from(process.env.CLIENT_ID + ':' + process.env.CLIENT_SECRET).toString('base64'),
    form: new URLSearchParams({ grant_type: 'password', username, password }),
  });
}
export const profile = token => call('/profile', { token });
export const checkService = (token, service_id, action) => call('/services/check', { token, data: { service_id, action } });
export const confirmService = (token, query_id, verify_code) => call('/services/confirm', { token, data: { query_id, verify_code } });
export const paymentLink = (token, amount) => call('/payment/link', { token, data: { amount: amount / 100 } });
export const paymentStatus = (token, id) => call('/payment/' + encodeURIComponent(id), { token });
export const handoff = (token, data) => call('/handoff', { token, data });
export const searchKB = (token, query) => call('/kb/search?' + new URLSearchParams({ q: query, limit: '3' }), { token });

export function kopecks(value) {
  if (typeof value !== 'string' && typeof value !== 'number') throw new Error('Missing monetary value');
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) throw new Error('Invalid monetary value');
  const n = Number(match[2]) * 100 + Number((match[3] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(n)) throw new Error('Monetary value out of range');
  return match[1] ? -n : n;
}
export function normalizeProfile(p) {
  const b = p.billing, roaming = p.roaming;
  if (!Array.isArray(b?.balance) || !b.balance.length || !Array.isArray(b?.resourcePack) ||
      !Array.isArray(b?.services?.service) || typeof p.regional_restriction !== 'boolean') {
    throw new Error('Incomplete billing profile');
  }
  const packs = b.resourcePack.filter(x => /^гб$/i.test(x.unit_name));
  if (!packs.length || packs.some(x => x.volume === null || x.volume === '' || !Number.isFinite(Number(x.volume)) || Number(x.volume) < 0)) throw new Error('Missing data pack');
  const services = [...b.services.service, ...(b.services.ownTariffService || b.ownTariffService || [])]
    .filter(x => x.is_blocked !== true && x.is_blocked !== 1 && x.is_blocked !== '1').map(x => Number(x.id));
  if (services.some(x => !Number.isSafeInteger(x))) throw new Error('Invalid service ID');
  const balance = b.balance.reduce((sum, item) => sum + kopecks(item.sum), 0);
  if (!Number.isSafeInteger(balance)) throw new Error('Invalid balance');
  const tariff = b.tariff?.tariffPlan;
  const nextCharge = tariff?.nextChargeDate || roaming?.charge_date;
  if (typeof tariff?.name !== 'string' || typeof nextCharge !== 'string' || !nextCharge) throw new Error('Missing tariff data');
  return { tariff: tariff.name, balance, subscriptionFee: kopecks(roaming?.tariff?.constructor?.abon),
    billingStatus: Number(roaming?.status_id ?? 1), remainingGb: packs.reduce((s,x) => s + Number(x.volume), 0),
    nextCharge, restricted: p.regional_restriction, services: [...new Set(services)] };
}
export const allowedServices = new Set([1244, 2027, 1740, 1249]);
export function availableOffer(p, code, operation) {
  if (!allowedServices.has(code) || !['activate','deactivate'].includes(operation) || (operation === 'deactivate' && [1740,1249].includes(code))) return null;
  const s = p.available_services?.find(x => Number(x.id) === code);
  if (!s || (operation === 'activate' ? s.can_activate !== true : s.can_deactivate !== true)) return null;
  if (typeof s.is_active === 'boolean' && s.is_active === (operation === 'activate')) return null;
  let price;
  try { price = kopecks(s.price_rub); } catch { return null; }
  if (price < 0 || typeof s.name !== 'string' || typeof s.conditions !== 'string') return null;
  return { code, operation, name: s.name, priceKopecks: price, terms: [s.conditions, s.period].filter(Boolean).join(' · ') };
}
