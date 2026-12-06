import { randomUUID } from 'node:crypto';

export const DEMO_PAYMENT_LIMIT = 1500000;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function validDemoAmount(amount) {
  return Number.isSafeInteger(amount) && amount >= 100 && amount <= DEMO_PAYMENT_LIMIT;
}

// Registered only in demo mode. No provider, card data or external links.
export async function quoteDemoPayment(pool,id,body={}) {
  if(!validDemoAmount(body?.amount))return {status:400,message:'Введите сумму от 1 до 15 000 ₽, не более двух знаков после запятой.'};
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock($1::bigint)',[id]);
    const {rows}=await db.query(
      'SELECT count(*)::integer AS count FROM demo_payments WHERE subscriber_id=$1 AND paid_at IS NULL AND expires_at>now()',[id]);
    if(rows[0].count>=10){
      await db.query('COMMIT');
      return {status:429,message:'Слишком много открытых демо-платежей. Завершите один или дождитесь истечения срока.'};
    }
    const receiptId=randomUUID();
    await db.query(
      "INSERT INTO demo_payments (payment_id,subscriber_id,amount,expires_at) VALUES ($1,$2,$3,now()+interval '10 minutes')",
      [receiptId,id,body.amount]);
    await db.query('COMMIT');
    return {status:201,receiptId,amount:body.amount,demo:true};
  }catch(error){await db.query('ROLLBACK');throw error;}
  finally{db.release();}
}

export async function confirmDemoPayment(db,id,body={}) {
  if(body?.accepted!==true||typeof body.receiptId!=='string'||!uuid.test(body.receiptId))
    return {status:400,message:'Подтвердите демонстрационную оплату.'};
  // Atomic update: simultaneous clicks cannot add another credit.
  // Amount is read from the stored quote, never from confirmation input.
  const {rows}=await db.query(
    'UPDATE demo_payments SET paid_at=now() WHERE payment_id=$1 AND subscriber_id=$2 AND paid_at IS NULL AND expires_at>now() RETURNING amount',
    [body.receiptId,id]);
  if(rows.length)return {status:200,paymentStatus:'paid',amount:rows[0].amount,demo:true,alreadyPaid:false};
  const previous=await db.query('SELECT amount FROM demo_payments WHERE payment_id=$1 AND subscriber_id=$2 AND paid_at IS NOT NULL',[body.receiptId,id]);
  if(previous.rows.length)return {status:200,paymentStatus:'paid',amount:previous.rows[0].amount,demo:true,alreadyPaid:true};
  return {status:409,message:'Демо-платёж недоступен или срок истёк. Создайте новый.'};
}
