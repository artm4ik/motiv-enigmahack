import { randomUUID } from 'node:crypto';
import { serviceCatalog } from './billing/demo.js';
import { getBilling } from './chat.js';

const DEMO_CODE = '123456';

export async function startChallenge(db, id, { code, operation, accepted } = {}) {
  if (accepted !== true || !Number.isInteger(code) || !Object.hasOwn(serviceCatalog, code) ||
      !['activate', 'deactivate'].includes(operation)) {
    return { status: 400, message: 'Выберите услугу и подтвердите её условия.' };
  }
  const billing = await getBilling(db, id);
  if (billing.services.includes(code) === (operation === 'activate')) {
    return { status: 409, message: 'Услуга уже находится в запрошенном состоянии.' };
  }
  if(operation==='activate'&&billing.balance<serviceCatalog[code].price)
    return {status:400,message:'Недостаточно средств. Сначала пополните баланс.'};
  const challengeId = randomUUID();
  await db.query(
    `INSERT INTO service_challenges (challenge_id, subscriber_id, service_code, operation, expires_at)
     VALUES ($1, $2, $3, $4, now() + interval '5 minutes')`,
    [challengeId, id, code, operation],
  );
  return { challengeId, message: `Демонстрационный код из SMS — ${DEMO_CODE}.` };
}

export async function confirmChallenge(pool, id, { challengeId, smsCode } = {}) {
  if (typeof challengeId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(challengeId) ||
      typeof smsCode !== 'string' || !/^\d{6}$/.test(smsCode)) {
    return { status: 400, message: 'Введите шестизначный код.' };
  }
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    // Serialize updates to the same subscriber and consume each challenge once.
    await db.query('SELECT pg_advisory_xact_lock($1::bigint)', [id]);
    const { rows } = await db.query(
      `SELECT operation, service_code, remaining_attempts FROM service_challenges
       WHERE challenge_id = $1 AND subscriber_id = $2 AND used_at IS NULL
         AND expires_at > now() AND remaining_attempts > 0 FOR UPDATE`,
      [challengeId, id],
    );
    const challenge = rows[0];
    if (!challenge) {
      await db.query('COMMIT');
      return { status: 400, code: 'challenge_closed', message: 'Подтверждение завершено или срок кода истёк. Запросите новый код.' };
    }
    if (smsCode !== DEMO_CODE) {
      await db.query('UPDATE service_challenges SET remaining_attempts = remaining_attempts - 1 WHERE challenge_id = $1', [challengeId]);
      await db.query('COMMIT');
      return challenge.remaining_attempts === 1
        ? { status: 400, code: 'challenge_closed', message: 'Попытки закончились. Запросите новый код.' }
        : { status: 400, code: 'incorrect_code', message: 'Неверный код. Проверьте SMS и попробуйте ещё раз.' };
    }
    const { operation, service_code: code } = challenge;
    const billing = await getBilling(db, id);
    const services = new Set(billing.services);
    if(services.has(code)===(operation==='activate')){
      await db.query('UPDATE service_challenges SET used_at = now() WHERE challenge_id = $1',[challengeId]);
      await db.query('COMMIT');
      return {status:409,code:'challenge_closed',message:'Состояние услуги уже изменилось.'};
    }
    const price=serviceCatalog[code]?.price;
    if(operation==='activate'){
      if(!Number.isSafeInteger(price)||price<=0)throw new Error('Invalid demo price');
      if(billing.balance<price){
        await db.query('UPDATE service_challenges SET used_at = now() WHERE challenge_id = $1',[challengeId]);
        await db.query('COMMIT');
        return {status:400,code:'challenge_closed',message:'Недостаточно средств. Пополните баланс и повторите подключение.'};
      }
      await db.query('INSERT INTO demo_service_debits (challenge_id,subscriber_id,service_code,amount) VALUES ($1,$2,$3,$4)',[challengeId,id,code,price]);
      services.add(code);
    }
    else services.delete(code);
    await db.query(
      `INSERT INTO demo_services (subscriber_id, services) VALUES ($1, $2)
       ON CONFLICT (subscriber_id) DO UPDATE SET services = excluded.services`,
      [id, [...services]],
    );
    await db.query('UPDATE service_challenges SET used_at = now() WHERE challenge_id = $1', [challengeId]);
    await db.query(
      'INSERT INTO chat_events (subscriber_id, intent, result_type) VALUES ($1, $2, $3)',
      [id, operation, 'service_confirmed'],
    );
    await db.query('COMMIT');
    return { message: operation === 'activate' ? 'Услуга подключена. Демо-стоимость списана с тестового баланса.' : 'Услуга отключена.' };
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
