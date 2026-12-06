import { randomUUID } from 'node:crypto';
import * as stand from './billing/stand.js';
import { buildOverview, normalizeCharges } from './billing/overview.js';
import { diagnoseInternet, rubles } from './billing/diagnostics.js';
import { issueSession, sessionFor, revoke, throttle, loginAllowed, accountActionAllowed, subscriberNumber, audit, classifyInput } from './security.js';
import { sendChat } from './chat-response.js';
import { isSupportIntent, supportReply } from './support-knowledge.js';
import { publicReply, wantsExpenseGraph, expenseReply } from './public-help.js';
import { chatGuard, explicitHandoff } from './chat-guard.js';
import { isServiceRequest, serviceFollowup, liveServiceRows, serviceConsultation } from './service-consultation.js';

const intents = new Set(['internet','account','charges','activate','deactivate','handoff','unclear','roaming','settings','payment_missing','no_connection','slow_internet','balance','tariff','charge_date','package']);
const topics = ['Не работает интернет','Проверить баланс','Почему списали деньги?'];
const reply = (intent,text,extra={}) => ({type:'text',intent,text,...extra});
const operator = ['Позови оператора'];
const expiry = 5 * 60 * 1000;
const clock = () => Date.now();
function prune(map) { for(const [id,v] of map) if(v.expires <= clock()) map.delete(id); }
function offer(s,p,code,operation) {
  const x = stand.availableOffer(p,code,operation);
  if (!x || (operation === 'deactivate' && [1740,1249].includes(code))) return undefined;
  prune(s.offers);
  const existing=[...s.offers].find(([,v])=>same(v,x));
  if(existing) return {offerId:existing[0],code,operation,name:x.name,price:rubles(x.priceKopecks),terms:x.terms};
  if(s.offers.size >= 30) return undefined;
  const offerId = randomUUID();
  s.offers.set(offerId,{...x,expires:clock()+expiry});
  return {offerId,code,operation,name:x.name,price:rubles(x.priceKopecks),terms:x.terms};
}
const same = (a,b) => b && a.code === b.code && a.operation === b.operation &&
  a.priceKopecks === b.priceKopecks && a.name === b.name && a.terms === b.terms;
const officialStandOrigin = 'https://hackathon.motivtelecom.ru';
function legacyTokenLinksEnabled() {
  return process.env.STAND_LEGACY_TOKEN_LINKS === 'true'
    && (process.env.STAND_URL || officialStandOrigin).replace(/\/$/, '') === officialStandOrigin;
}
function link(path, expectedPath, token) {
  const base = new URL(process.env.STAND_URL || officialStandOrigin);
  const u = new URL(path,base);
  if(u.origin !== base.origin || u.protocol !== 'https:' || u.username || u.password
    || u.pathname !== expectedPath || u.search || u.hash) throw new Error('Untrusted stand URL');
  if(token && legacyTokenLinksEnabled()) u.hash = 'token='+encodeURIComponent(token);
  return u.href;
}
function localRoute(text) {
  if (/возврат|верни|оспорить|оператор|не помог|перенос номера|ошибочн.{0,15}плат|блокировк|сменить тариф/iu.test(text)) return 'handoff';
  if (/плат[её]ж не зачисл|не приш[её]л плат[её]ж/iu.test(text)) return 'payment_missing';
  if (/роуминг/iu.test(text)) return 'roaming';
  if (/модем|точка доступа|настройки apn/iu.test(text)) return 'settings';
  if (/отключ|убрать/iu.test(text) && /услуг|интернет|пакет/iu.test(text)) return 'deactivate';
  if (/подключ|добавить|перезагруз/iu.test(text) && /услуг|интернет|пакет|тариф|гб/iu.test(text)) return 'activate';
  if (/дат[ау].{0,12}списан|когда.{0,12}спиш/iu.test(text)) return 'account';
  if (/списал|списание|детализац|куда.{0,12}деньг/iu.test(text)) return 'charges';
  if (/инт[еи]рн[еи]т|инет|нет связи|медленн|мобильн.{0,8}данн/iu.test(text)) return 'internet';
  if (/баланс|тариф|остат|абонплат/iu.test(text)) return 'account';
  return 'unclear';
}

async function classify(text, previousIntent) {
  const input = classifyInput(text);
  if (!input) return localRoute(text);
  try {
    const response = await fetch(new URL('/classify', process.env.ML_URL || 'http://127.0.0.1:8000'), {
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:input, previous_intent:previousIntent}),
      redirect:'error',signal:AbortSignal.timeout(4500)
    });
    if(!response.ok) return localRoute(text);
    const {intent} = await response.json();
    if (['block_number','change_tariff'].includes(intent)) return 'handoff';
    if (intent === 'unclear') return localRoute(text);
    return intents.has(intent) || intent === 'off_topic' || isSupportIntent(intent) ? intent : 'unclear';
  } catch { return localRoute(text); }
}
function choose(text) {
  if (/доступн.{0,8}интернет/iu.test(text)) return 2027;
  if (/мобильн.{0,8}интернет/iu.test(text)) return 1244;
  if (/перезагруз.{0,15}тариф/iu.test(text)) return 1249;
  if (/пакет.{0,10}3\s*гб|3\s*гб/iu.test(text)) return 1740;
  return null;
}
async function answer(db,s,text,progress) {
  const blocked=chatGuard(text);
  if(blocked)return blocked;
  if(wantsExpenseGraph(text)){
    progress('profile');
    return expenseReply(normalizeCharges(await stand.profile(s.token)));
  }
  const publicAnswer=publicReply(text,{roamingContext:s.history.at(-1)?.intent==='roaming'});
  if(publicAnswer)return publicAnswer;
  if(isServiceRequest(text)||(s.history.at(-1)?.intent==='activate'&&s.history.at(-1)?.type==='clarification'&&serviceFollowup(text))){
    progress('profile');
    return serviceConsultation(text,liveServiceRows(await stand.profile(s.token)));
  }
  progress('classifying');
  const intent = explicitHandoff(text) ? 'handoff' : await classify(text, s.history.at(-1)?.intent);
  if (isSupportIntent(intent)) return supportReply(intent);
  if (intent === 'off_topic') return reply(intent,'Я помогаю с услугами Мотива. Подсказать по тарифу, связи или списаниям?');
  if(intent === 'unclear') return reply(intent,'Подскажите, с чем помочь?',{topics});
  if(intent === 'handoff' || intent === 'payment_missing') {
    const direct = localRoute(text);
    if (!explicitHandoff(text) && direct !== 'payment_missing') {
      return reply('unclear','Передать вопрос оператору?',{topics:operator});
    }
    if(!accountActionAllowed(s,'handoff',5))return reply('restricted','Слишком много обращений к оператору. Попробуйте позже.');
    progress('handoff');
    const checked = [...new Set(s.history.flatMap(x=>x.checked || []))].slice(-12);
    const summary = s.history.map(x=>[x.text,...(x.fields||[]).map(([k,v])=>k+': '+v)].join('\n')).join('\n').slice(-3000) || 'Диагностика ещё не проводилась.';
    const serviceContext=s.history.at(-1)?.intent==='activate';
    const question = serviceContext ? 'Консультация и подключение услуги' : intent === 'payment_missing' ? 'Платёж не зачислен' : /возврат|верни|оспорить/iu.test(text) ? 'Спор о списании или запрос возврата' : /блокировк/iu.test(text) ? 'Блокировка номера' : /перенос номера/iu.test(text) ? 'Перенос номера' : /сменить тариф/iu.test(text) ? 'Смена тарифа' : 'Запрошен оператор';
    await audit(db,s,'handoff','requested',{intent,checked});
    const result = await stand.handoff(s.token,{summary,question,checked,intent});
    if(!result.ticket_id) throw new Error('No handoff ticket');
    await audit(db,s,'handoff','completed',{ticket:result.ticket_id});
    return reply(intent,'Передал оператору результаты проверки. Повторять их не нужно.',{type:'handoff'});
  }
  if(intent === 'roaming' || intent === 'settings') {
    progress('knowledge');
    const data = await stand.searchKB(s.token,intent==='roaming'?'роуминг':'настройки точки доступа APN режим модема');
    const hits = Array.isArray(data) ? data : data.results || data.hits || [];
    const article = hits.find(x=>typeof x.text==='string' && x.text.trim());
    return article ? reply(intent,article.text.slice(0,2000),{topics:operator,checked:['База знаний']})
      : reply(intent,'В базе знаний нет подтверждённого ответа. Могу передать вопрос оператору.',{topics:operator});
  }
  progress('profile');
  const p = await stand.profile(s.token);
  if(intent === 'activate')return serviceConsultation(text,liveServiceRows(p));
  const b = stand.normalizeProfile(p);
  if (['internet','slow_internet','no_connection'].includes(intent)) {
    const d = diagnoseInternet(b);
    const checkNames = ['Региональные ограничения','Период охлаждения SIM','Абонплата и пакеты','Остаток пакета','Баланс','Мобильный интернет','Доступный интернет','Настройки APN'];
    const reasonOrder=['whitelist','cooldown','unpaid','package_empty','negative_balance','no_mobile_internet','limited_internet','normal'];
    const result = {...d,type:'diagnostic',intent,checked:checkNames.slice(0,reasonOrder.indexOf(d.reason)+1),topics:operator};
    delete result.serviceCode; delete result.operation;
    if(d.reason === 'whitelist') result.link = {label:'Список доступных ресурсов',url:'https://whitelist.motivtelecom.ru/'};
    if(d.reason === 'cooldown') {
      const configured = process.env.CAPTCHA_URL;
      const url = configured && URL.canParse(configured) ? new URL(configured) : null;
      if(url?.protocol === 'https:' && !url.username && !url.password) {
        result.link = {label:'Пройти проверку',url:url.href};
      } else {
        result.text += ' Ссылка проверки сейчас недоступна. Могу передать вопрос оператору.';
      }
    }
    if(d.serviceCode) result.offer = offer(s,p,d.serviceCode===3003?1740:d.serviceCode,d.operation||'activate');
    if(d.reason === 'package_empty') {
      result.offer = result.offer || offer(s,p,1249,'activate');
      if(result.offer?.code !== 1249) result.extraOffer = offer(s,p,1249,'activate');
    }
    if(Number.isSafeInteger(d.amount) && d.amount > 0) {
      const amount=Math.max(100,d.amount);
      if(p.payment_limit && amount <= stand.kopecks(p.payment_limit.left_rub)) {
        prune(s.offers);
        if(s.offers.size<30) {
          const paymentOfferId=randomUUID();
          s.offers.set(paymentOfferId,{amount,reason:d.reason,expires:clock()+expiry});
          result.payment={offerId:paymentOfferId,label:'Пополнить на '+rubles(amount)};
          if(amount!==d.amount) result.text += ' Минимальная сумма платежа — '+rubles(amount)+'.';
        }
      }
    }
    return result;
  }
  if (['account','balance','tariff','charge_date','package'].includes(intent)) return reply(intent,'Данные по вашему номеру',{
    type:'account',fields:[['Тариф',b.tariff],['Баланс',rubles(b.balance)],['Абонплата',rubles(b.subscriptionFee)],['Остаток',b.remainingGb+' ГБ'],['Следующее списание',b.nextCharge]],checked:['Тариф','Баланс','Пакеты']});
  if(intent === 'charges') {
    const ops=normalizeCharges(p);
    if(ops===null) return reply(intent,'Детализация сейчас недоступна.',{topics:operator});
    if(!ops.length) return reply(intent,'В детализации нет доступных операций.',{topics:operator});
    const fields=ops.slice(0,8).map((x,i)=>[(x.date?x.date.slice(0,10)+' · ':'')+x.name+' ('+(i+1)+')',rubles(x.amount)]);
    const paid=ops.find(x=>stand.allowedServices.has(x.serviceCode));
    return reply(intent,'Операции из детализации вашего номера',{type:'charges',fields,offer:paid?offer(s,p,paid.serviceCode,'deactivate'):undefined,topics:['Попросить возврат'],checked:['Детализация']});
  }
  if(intent === 'deactivate') {
    const code=choose(text);
    if(!code) return reply(intent,'Уточните название услуги.',{topics:operator});
    const o=offer(s,p,code,intent);
    return o ? reply(intent,'Проверьте цену и условия услуги.',{type:'service',offer:o,checked:['Каталог услуг']})
      : reply(intent,'Самостоятельное изменение этой услуги сейчас недоступно.',{topics:operator});
  }
  return reply('unclear','Подскажите, с чем помочь?',{topics});
}

export function registerLive(app,db) {
  app.get('/api/demo',(_req,res)=>res.json({accounts:[],mode:'stand'}));
  app.post('/api/login',async(req,res)=>{
    const {username,password}=req.body||{};
    const number=subscriberNumber(username);
    if(!loginAllowed(req.ip,number)) return res.status(429).json({message:'Слишком много попыток. Попробуйте позже.'});
    if(!number||typeof password!=='string'||!password||password.length>128)
      return res.status(400).json({message:'Введите номер и пароль.'});
    try {
      const result=await stand.login(username,password);
      const token=issueSession(result.access_token,result.expires_in,number);
      const s=sessionFor('Bearer '+token);
      try { await audit(db,s,'login','completed'); } catch(e) { revoke('Bearer '+token); throw e; }
      return res.json({account:{id:'current',label:'Ваш номер',token}});
    } catch(e) { if(e instanceof stand.StandError && e.status<500) return res.status(401).json({message:'Не удалось войти. Проверьте номер и пароль.'}); throw e; }
  });
  app.post('/api/session',async(req,res)=>{
    if(!loginAllowed(req.ip)) return res.status(429).json({message:'Слишком много попыток.'});
    const {token}=req.body||{};
    if(typeof token!=='string'||!token||token.length>12000) return res.status(400).json({message:'Нет токена WebView.'});
    const profile=await stand.profile(token); // Never trust unverified JWT claims.
    const id=issueSession(token,undefined,profile.owner?.msisdn);
    const s=sessionFor('Bearer '+id);
    try { await audit(db,s,'webview_login','completed'); } catch(e) { revoke('Bearer '+id); throw e; }
    res.json({account:{id:'current',label:'Ваш номер',token:id}});
  });
  app.use('/api',(req,res,next)=>{
    const s=sessionFor(req.get('authorization'));
    if(!s) return res.status(401).json({message:'Войдите в приложение снова.'});
    if(!throttle(s.limits,'requests',60)) return res.status(429).json({message:'Слишком много запросов.'});
    req.session=s; next();
  });
  app.post('/api/logout',async(req,res)=>{const s=req.session;revoke(req.get('authorization'));await audit(db,s,'logout','completed');res.json({ok:true});});
  app.get('/api/overview',async(req,res)=>{
    const s=req.session,p=await stand.profile(s.token);
    const data=buildOverview(p,(code,operation)=>offer(s,p,code,operation));
    await audit(db,s,'overview','read');
    res.json(data);
  });
  app.get('/api/profile',async(req,res)=>{
    const b=stand.normalizeProfile(await stand.profile(req.session.token));
    await audit(db,req.session,'profile','read');
    const iso = /^\d{2}\.\d{2}\.\d{4}$/.test(b.nextCharge) ? b.nextCharge.split('.').reverse().join('-') : b.nextCharge.slice(0,10);
    const today = new Date().toISOString().slice(0,10);
    const days = (Date.parse(iso)-Date.parse(today))/86400000;
    const proactive = days >= 0 && days <= 3 ? 'Скоро списание абонплаты. Проверить баланс?' : null;
    res.json({tariff:b.tariff,balance:rubles(b.balance),remainingGb:b.remainingGb,nextCharge:b.nextCharge,proactive});
  });
  app.post('/api/chat',async(req,res)=>{
    const s=req.session,text=typeof req.body?.text==='string'?req.body.text.trim():'';
    if(!text||text.length>1000) return res.status(400).json({message:'Введите сообщение до 1000 символов.'});
    return sendChat(req,res,async progress => {
      const start=performance.now();
      await audit(db,s,'chat','requested');
      let result;
      try { result=await answer(db,s,text,progress); }
      catch(e) { await audit(db,s,'chat','failed',{standCode:e instanceof stand.StandError?e.code:null,durationMs:Math.round(performance.now()-start)}); throw e; }
      // Keep only assistant output for the operator; never keep raw user text.
      s.history.push({type:result.type,intent:result.intent,text:result.text,checked:result.checked,fields:result.fields});
      if(s.history.length>8) s.history.shift();
      await audit(db,s,'chat','completed',{intent:result.intent,reason:result.reason,durationMs:Math.round(performance.now()-start)});
      return result;
    });
  });
  app.post('/api/actions/start',async(req,res)=>{
    const s=req.session,{offerId,accepted}=req.body||{};
    prune(s.offers); prune(s.pending);
    const o=s.offers.get(offerId);
    if(accepted!==true||!o||!o.code||s.pending.size||s.actionBusy)
      return res.status(409).json({code:'offer_closed',message:'Выберите актуальное предложение услуги.'});
    if(!accountActionAllowed(s,'service_start',4)) return res.status(429).json({message:'Слишком много запросов SMS.'});
    s.offers.delete(offerId); s.actionBusy=true;
    try {
      const p=await stand.profile(s.token);
      if(!same(o,stand.availableOffer(p,o.code,o.operation))) return res.status(409).json({code:'offer_closed',message:'Условия изменились. Запросите предложение заново.'});
      await audit(db,s,'service_check','requested',{code:o.code,operation:o.operation,price:o.priceKopecks});
      const result=await stand.checkService(s.token,o.code,o.operation);
      if(typeof result.query_id!=='string'||!result.query_id) throw new Error('Missing stand challenge');
      const challengeId=randomUUID();
      s.pending.set(challengeId,{...o,queryId:result.query_id,expires:clock()+expiry,issued:clock(),attempts:3});
      await audit(db,s,'service_check','completed',{code:o.code,operation:o.operation});
      const virtualPhoneAvailable = legacyTokenLinksEnabled();
      res.status(201).json({challengeId,virtualPhoneAvailable,message:virtualPhoneAvailable
        ? 'Введите код из SMS, полученный на виртуальном телефоне.'
        : 'Введите код из SMS.'});
    } finally {s.actionBusy=false;}
  });
  app.get('/api/phone-link',async(req,res)=>{
    const s=req.session;
    if(!legacyTokenLinksEnabled()) return res.status(404).json({message:'Виртуальный телефон недоступен.'});
    prune(s.pending);
    if(s.actionBusy || !s.pending.size) return res.status(409).json({message:'Сначала запросите код SMS.'});
    await audit(db,s,'phone_link','issued');
    res.json({url:link('/phone','/phone',s.token)});
  });
  app.post('/api/actions/cancel',async(req,res)=>{
    const s=req.session;
    if(s.actionBusy) return res.status(409).json({message:'Дождитесь окончания операции.'});
    s.pending.delete(req.body?.challengeId);
    await audit(db,s,'service_cancel','requested');
    res.json({ok:true});
  });
  app.post('/api/actions/confirm',async(req,res)=>{
    const s=req.session,{challengeId,smsCode}=req.body||{};
    prune(s.pending);
    const o=s.pending.get(challengeId);
    if(!o||o.attempts<=0) return res.status(400).json({code:'challenge_closed',message:'Срок подтверждения истёк. Запросите новый SMS.'});
    if(s.actionBusy||typeof smsCode!=='string'||!/^\d{6}$/.test(smsCode)||clock()-o.issued<2000)
      return res.status(400).json({code:'retry_later',message:'Проверьте код и повторите через несколько секунд.'});
    if(!accountActionAllowed(s,'service_confirm',12))
      return res.status(429).json({code:'retry_later',message:'Слишком много подтверждений. Попробуйте позже.'});
    s.pending.delete(challengeId); s.actionBusy=true; // Consume before any network call, including ambiguous timeouts.
    try {
      const p=await stand.profile(s.token);
      if(!same(o,stand.availableOffer(p,o.code,o.operation))) return res.status(409).json({code:'challenge_closed',message:'Условия изменились. Запросите новую услугу.'});
      await audit(db,s,'service_confirm','requested',{code:o.code,operation:o.operation});
      try {
        const result=await stand.confirmService(s.token,o.queryId,smsCode);
        if(result.ok!==true) throw new Error('Unconfirmed service result');
        await audit(db,s,'service_confirm','completed',{code:o.code,operation:o.operation});
        res.json({message:o.operation==='activate'?'Услуга подключена.':'Услуга отключена.'});
      } catch(e) {
        const incorrect=e instanceof stand.StandError && Number(e.code)===10213;
        const retry=incorrect && --o.attempts>0 && o.expires>clock();
        if(retry) s.pending.set(challengeId,o);
        await audit(db,s,'service_confirm','failed',{code:o.code,standCode:e.code||null});
        if(retry) return res.status(400).json({code:'incorrect_code',message:'Неверный код. Попробуйте ещё раз.'});
        if(e instanceof stand.StandError && e.status===401) throw e;
        return res.status(400).json({code:'challenge_closed',message:incorrect?'Попытки закончились. Запросите новый код.':'Подтверждение закрыто. Проверьте состояние услуги, при необходимости обратитесь к оператору.'});
      }
    } finally {s.actionBusy=false;}
  });
  app.post('/api/payment/quote',async(req,res)=>{
    const s=req.session,amount=req.body?.amount;
    if(!Number.isSafeInteger(amount)||amount<100||amount>1500000) return res.status(400).json({message:'Введите сумму от 1 ₽ в копейках.'});
    if(!accountActionAllowed(s,'payment_quote',10)) return res.status(429).json({message:'Слишком много запросов.'});
    const p=await stand.profile(s.token);
    if(amount>stand.kopecks(p.payment_limit?.left_rub)) return res.status(400).json({message:'Сумма превышает доступный лимит.'});
    prune(s.offers);
    if(s.offers.size>=30) return res.status(409).json({message:'Слишком много предложений. Повторите позже.'});
    const offerId=randomUUID();
    s.offers.set(offerId,{amount,reason:'manual_topup',expires:clock()+expiry});
    await audit(db,s,'payment_quote','issued',{amount});
    res.json({offerId,label:'Пополнить на '+rubles(amount)});
  });
  app.post('/api/payment/link',async(req,res)=>{
    const s=req.session,{offerId,accepted}=req.body||{};
    prune(s.offers);
    const o=s.offers.get(offerId);
    if(accepted!==true||!o||!Number.isSafeInteger(o.amount)||o.amount<100)
      return res.status(400).json({message:'Выберите актуальную сумму пополнения.'});
    if(!accountActionAllowed(s,'payment_link',5)) return res.status(429).json({message:'Слишком много запросов.'});
    s.offers.delete(offerId);
    const p=await stand.profile(s.token);
    const d=o.reason==='manual_topup'?null:diagnoseInternet(stand.normalizeProfile(p));
    if((d&&(d.reason!==o.reason||Math.max(100,d.amount)!==o.amount))||o.amount>stand.kopecks(p.payment_limit?.left_rub))
      return res.status(409).json({message:'Баланс изменился. Проверьте сумму заново.'});
    await audit(db,s,'payment_link','requested',{amount:o.amount});
    const result=await stand.paymentLink(s.token,o.amount);
    if(stand.kopecks(result.amount_rub)!==o.amount||typeof result.url!=='string') throw new Error('Invalid payment link');
    const paymentId=result.payment_id;
    if(typeof paymentId!=='string'||!paymentId||paymentId.length>200||!/^[a-zA-Z0-9_-]+$/.test(paymentId)) throw new Error('Invalid payment id');
    const url=link(result.url,'/pay/'+paymentId,s.token);
    await audit(db,s,'payment_link','issued',{amount:o.amount});
    s.payments??=new Map();
    prune(s.payments);
    const receiptId=randomUUID();
    s.payments.set(receiptId,{paymentId,expires:clock()+30*60*1000});
    res.json({url,receiptId,message:'Оплатите самостоятельно на странице стенда.'});
  });
  app.post('/api/payment/status',async(req,res)=>{
    const s=req.session;
    if(!s.payments) return res.status(404).json({message:'Платёж не найден.'});
    prune(s.payments);
    const p=s.payments.get(req.body?.receiptId);
    if(!p) return res.status(404).json({message:'Платёж не найден или срок проверки истёк.'});
    const result=await stand.paymentStatus(s.token,p.paymentId);
    if(!['paid','pending','expired'].includes(result.status)) throw new Error('Unknown payment status');
    await audit(db,s,'payment_status',result.status);
    res.json({status:result.status});
  });
}
