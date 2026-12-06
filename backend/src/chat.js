import { getDemoBilling, recentCharges, serviceCatalog } from './billing/demo.js';
import { diagnoseInternet, rubles } from './billing/diagnostics.js';
import { isSupportIntent, supportReply } from './support-knowledge.js';
import { classifyInput } from './security.js';
import { publicReply, wantsExpenseGraph, expenseReply } from './public-help.js';
import { chatGuard, explicitHandoff } from './chat-guard.js';
import { isServiceRequest, serviceFollowup, demoServiceRows, serviceConsultation } from './service-consultation.js';

const intents = new Set(['internet', 'account', 'charges', 'activate', 'deactivate', 'handoff', 'unclear']);

export async function getBilling(db, id) {
  const { rows } = await db.query(
    `SELECT services, (SELECT COALESCE(SUM(amount),0)::text FROM demo_payments
      WHERE subscriber_id=$1 AND paid_at IS NOT NULL) AS topup,
      (SELECT COALESCE(SUM(amount),0)::text FROM demo_service_debits WHERE subscriber_id=$1) AS debit
      FROM (SELECT $1::text AS subscriber_id) AS account
      LEFT JOIN demo_services USING (subscriber_id)`, [id]);
  const billing=getDemoBilling(id, rows[0]?.services);
  const credit=Number(rows[0]?.topup ?? 0);
  const debit=Number(rows[0]?.debit ?? 0);
  if(!Number.isSafeInteger(credit)||credit<0||!Number.isSafeInteger(debit)||debit<0||!Number.isSafeInteger(billing.balance+credit-debit))throw new Error('Invalid demo balance');
  return {...billing,balance:billing.balance+credit-debit};
}

export async function getDemoCharges(db,id) {
  const {rows}=await db.query('SELECT challenge_id,service_code,amount,created_at FROM demo_service_debits WHERE subscriber_id=$1 ORDER BY created_at DESC LIMIT 20',[id]);
  return [...rows.map(x=>({id:x.challenge_id,name:serviceCatalog[x.service_code]?.name??'Услуга',serviceCode:x.service_code,amount:x.amount,date:new Date(x.created_at).toISOString()})),...recentCharges];
}
export function serviceOffer(code, operation) {
  const service = serviceCatalog[code];
  return { code, operation, name: service.name, price: rubles(service.price), terms: service.terms };
}

async function classify(text) {
  try {
    const url = process.env.ML_URL ?? 'http://127.0.0.1:8000';
    const response = await fetch(new URL('/classify', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: classifyInput(text) || 'уточнить вопрос' }),
      redirect:'error',
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return 'unclear';
    const { intent } = await response.json();
    if (['balance','tariff','package','charge_date'].includes(intent)) return 'account';
    if (['no_connection','slow_internet'].includes(intent)) return 'internet';
    if (['block_number','change_tariff','payment_missing','roaming','settings'].includes(intent)) return 'handoff';
    if (intent === 'off_topic' || isSupportIntent(intent)) return intent;
    return intents.has(intent) ? intent : 'unclear';
  } catch {
    return 'unclear';
  }
}

function chooseService(text) {
  if (/доступн.{0,8}интернет/i.test(text)) return 2027;
  if (/мобильн.{0,8}интернет/i.test(text)) return 1244;
  if (/пакет|3\s*гб/i.test(text)) return 3003;
  return null;
}

export async function answerChat(db, id, text, awaitingService=false, awaitingRoaming=false) {
  const blocked=chatGuard(text);
  if(blocked)return blocked;
  if(wantsExpenseGraph(text))return expenseReply(await getDemoCharges(db,id));
  const publicAnswer=publicReply(text,{roamingContext:awaitingRoaming===true});
  if(publicAnswer)return publicAnswer;
  if(/^(?:хочу\s+|как\s+|можно\s+)?пополн(?:ить|и|ите)\s+(?:мой\s+)?(?:баланс|счет|счёт)[?.! ]*$/iu.test(text))return {type:'text',intent:'payment_methods',text:'Выберите сумму на главной странице. Оплата демонстрационная: настоящие деньги не списываются.',demoTopup:{label:'Пополнить баланс'}};
  if(isServiceRequest(text)||(awaitingService===true&&serviceFollowup(text)))return serviceConsultation(text,demoServiceRows(await getBilling(db,id)),true);
  const intent = explicitHandoff(text) ? 'handoff' : await classify(text);
  if (isSupportIntent(intent)) return supportReply(intent);
  if (intent === 'off_topic') return {type:'text', intent, text:'Я помогаю с услугами Мотива. Подсказать по связи или тарифу?'};
  if (intent === 'internet') {
    const diagnostic = diagnoseInternet(await getBilling(db, id));
    const { serviceCode, operation, text: message, ...data } = diagnostic;
    return {
      ...data,
      type: 'diagnostic',
      intent,
      text: message,
      ...(Number.isSafeInteger(data.amount)&&data.amount>0&&data.amount<=1500000?{demoTopup:{label:'Пополнить на '+rubles(Math.max(100,data.amount)),amount:Math.max(100,data.amount)}}:{}),
      offer: serviceCode ? serviceOffer(serviceCode, operation ?? 'activate') : undefined,
      topics: diagnostic.reason === 'normal' ? ['Не помогло, позови оператора'] : undefined,
    };
  }
  if (intent === 'account') {
    const billing = await getBilling(db, id);
    return {
      type: 'account',
      intent,
      text: 'Данные по вашему номеру',
      fields: [
        ['Тариф', billing.tariff],
        ['Баланс', rubles(billing.balance)],
        ['Остаток', `${billing.remainingGb} ГБ`],
        ['Следующее списание', billing.nextCharge],
      ],
    };
  }
  if (intent === 'charges') {
    return {
      type: 'charges',
      intent,
      text: 'Последние операции по вашему номеру',
      fields: (await getDemoCharges(db,id)).map(charge => [`${charge.date} · ${charge.name}`, rubles(charge.amount)]),
      topics: ['Отключить пакет 3 ГБ', 'Попросить возврат'],
    };
  }
  if (intent === 'activate') return serviceConsultation(text,demoServiceRows(await getBilling(db,id)),true);
  if (intent === 'deactivate') {
    const code = chooseService(text);
    if (code) {
      return { type: 'service', intent, text: 'Проверьте цену и условия услуги.', offer: serviceOffer(code, intent) };
    }
    return { type: 'clarification', intent, text: 'Как называется услуга, которую вы хотите изменить?' };
  }
  if (intent === 'handoff') {
    if(!explicitHandoff(text) && !/плат[её]ж не зачисл|не приш[её]л плат[её]ж/iu.test(text))
      return {type:'text',intent:'unclear',text:'Могу передать вопрос оператору по вашему согласию.',topics:['Позови оператора']};
    return {
      type: 'handoff',
      intent,
      text: 'В деморежиме обращение отмечено для передачи оператору.',
    };
  }
  return {
    type: 'clarification',
    intent,
    text: 'Подскажите, с чем помочь?',
    topics: ['Не работает интернет', 'Проверить баланс', 'Почему списали деньги?'],
  };
}
