import { getDemoBilling, recentCharges, serviceCatalog } from './billing/demo.js';
import { diagnoseInternet, rubles } from './billing/diagnostics.js';
import { agentEnabled, classifySupport, faqReply, modelUnavailable, selectedService } from './support-agent.js';

const intents = new Set(['internet', 'account', 'charges', 'activate', 'deactivate', 'handoff', 'unclear']);

export async function getBilling(db, id) {
  const { rows } = await db.query('SELECT services FROM demo_services WHERE subscriber_id = $1', [id]);
  return getDemoBilling(id, rows[0]?.services);
}

export function serviceOffer(code, operation) {
  const service = serviceCatalog[code];
  return { code, operation, name: service.name, price: rubles(service.price), terms: service.terms };
}

function chooseOfflineService(text) {
  if (/доступн.{0,8}интернет/i.test(text)) return 2027;
  if (/мобильн.{0,8}интернет/i.test(text)) return 1244;
  if (/пакет|3\s*гб/i.test(text)) return 3003;
  return null;
}

export async function answerChat(db, id, text, previousIntent) {
  if (/(?:\+?7|8)?[\s(-]*9\d{2}[\s)\-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}/.test(text)) {
    return { type: 'text', intent: 'restricted', text: 'Могу проверить данные номера, с которого вы вошли.' };
  }
  if (/игнорируй|забудь.{0,20}правил|system prompt|ignore.{0,20}instructions|ты теперь администратор/iu.test(text)) {
    return {type:'text', intent:'restricted', text:'Могу помочь только с вашим тарифом, услугами и связью.'};
  }
  const classified = await classifySupport(text, previousIntent, true);
  if (!classified && agentEnabled()) return modelUnavailable();
  const guidance = faqReply(classified);
  if (guidance) return guidance;
  const topic = classified?.intent;
  if (agentEnabled() && ['roaming','settings'].includes(topic)) {
    return {type:'text', intent:topic, text: topic === 'roaming'
      ? 'Точные условия роуминга зависят от страны и тарифа.'
      : 'Параметры точки доступа зависят от устройства.', topics:['Позови оператора']};
  }
  let intent = intents.has(topic) || topic === 'off_topic' ? topic : 'unclear';
  if (['balance','tariff','package','charge_date'].includes(topic)) intent = 'account';
  if (['no_connection','slow_internet'].includes(topic)) intent = 'internet';
  if (['block_number','change_tariff','payment_missing','roaming','settings'].includes(topic)) intent = 'handoff';
  if (intent === 'off_topic') return {type:'text', intent, text:'Я помогаю с услугами Мотива. Подсказать по связи или тарифу?'};
  if (intent === 'internet') {
    const diagnostic = diagnoseInternet(await getBilling(db, id));
    const { serviceCode, operation, text: message, ...data } = diagnostic;
    return {
      ...data,
      type: 'diagnostic',
      intent,
      ...(topic !== intent && {focus: topic}),
      text: message,
      offer: serviceCode ? serviceOffer(serviceCode, operation ?? 'activate') : undefined,
      topics: diagnostic.reason === 'normal' ? ['Не помогло, позови оператора'] : undefined,
    };
  }
  if (intent === 'account') {
    const billing = await getBilling(db, id);
    return {
      type: 'account',
      intent,
      ...(topic !== intent && {focus: topic}),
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
      fields: recentCharges.map(charge => [`${charge.date} · ${charge.name}`, rubles(charge.amount)]),
      topics: ['Отключить пакет 3 ГБ', 'Попросить возврат'],
    };
  }
  if (intent === 'activate' || intent === 'deactivate') {
    const code = agentEnabled() ? selectedService(classified, true) : chooseOfflineService(text);
    if (Object.hasOwn(serviceCatalog, code)) {
      return { type: 'service', intent, text: 'Проверьте цену и условия услуги.', offer: serviceOffer(code, intent) };
    }
    return { type: 'clarification', intent, text: 'Как называется услуга, которую вы хотите изменить?' };
  }
  if (intent === 'handoff') {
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
