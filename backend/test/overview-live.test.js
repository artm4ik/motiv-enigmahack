import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { registerLive } from '../src/live.js';
import { initSecurity, sessionFor } from '../src/security.js';
import { buildOverview, normalizeCharges, displayDate } from '../src/billing/overview.js';
import { availableOffer } from '../src/billing/stand.js';

function profile() {
  return {regional_restriction:false,billing:{balance:[{sum:'133.54'},{sum:'0.01'}],
    tariff:{tariffPlan:{name:'Тариф',nextChargeDate:'15.01.2027'}},
    resourcePack:[{unit_name:'Гб',volume:0}],services:{service:[{id:1244,fullName:'Мобильный интернет'}]}},
    roaming:{status_id:3,tariff:{constructor:{abon:'350.00'}}},
    detalization:{operations:[{type:'fee',price:'12.34',date:'05.12.2026'}]},
    available_services:[{id:1740,name:'3 ГБ',price_rub:'230.00',conditions:'Пакет',is_active:false,can_activate:true},
      {id:9999,name:'Неподдерживаемая услуга',price_rub:'1.00',conditions:'Не менять',is_active:false,can_activate:true}],
    payment_limit:{left_rub:'15000.00'}};
}
test('cabinet keeps integer kopecks, ISO dates, active services and only safe offers',()=>{
  const p=profile(),x=buildOverview(p,(code,op)=>({...availableOffer(p,code,op),offerId:'quote'}));
  assert.equal(x.balance,13355);assert.equal(x.subscriptionFee,35000);
  assert.equal(x.nextCharge,'2027-01-15T00:00:00.000Z');
  assert.equal(x.charges[0].amount,1234);
  assert.equal(x.services.find(s=>s.code===1740).offerId,'quote');
  assert.equal(x.services.find(s=>s.code===9999).actionable,false);
  assert.equal(x.activeServiceCount,1);
  assert.equal(x.paymentLimit,1500000);
  assert.equal(displayDate('31.02.2027'),null);
});
test('unavailable detail is not fabricated as zero and blocked catalog is read-only',()=>{
  const p=profile();delete p.detalization;delete p.available_services;
  const x=buildOverview(p,()=>{throw Error('must not offer');});
  assert.equal(x.charges,null);assert.equal(x.catalogAvailable,false);assert.equal(x.services[0].actionable,false);
  assert.equal(normalizeCharges({detalization:{operations:[]}}).length,0);
  assert.equal(normalizeCharges({detalization:{operations:[{price:'bad'}]}}),null);
});
test('explicitly active package cannot be activated again',()=>{
  const p=profile();p.available_services[0].is_active=true;
  assert.equal(availableOffer(p,1740,'activate'),null);
});
test('mocked live entry, cabinet, consent, SMS retries/cancel, payment receipt isolation',async t=>{
  process.env.DATA_KEY=randomBytes(32).toString('base64');
  initSecurity();
  const p=profile(),calls=[];
  let checks=0,confirms=0,payments=0;
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    const u=new URL(url),body=options.body?JSON.parse(options.body):null;
    const token=options.headers.Authorization;
    if(u.pathname==='/classify')return Response.json({intent:'internet',source:'gigachat'});
    if(u.pathname==='/explain')return Response.json({explanation:null});
    calls.push({path:u.pathname,body,token});
    assert.ok(['Bearer stand-a','Bearer stand-b'].includes(token));
    const result=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
    if(u.pathname==='/profile')return result(p);
    if(u.pathname==='/services/check'){checks++;assert.equal(body.service_id,1740);return result({query_id:'test-query'});}
    if(u.pathname==='/services/confirm'){
      confirms++;return body.verify_code==='111111'?result({code:10213},400):result({ok:true});
    }
    if(u.pathname==='/payment/link'){payments++;return result({payment_id:'test-payment',url:'/pay/test-payment',amount_rub:body.amount});}
    if(u.pathname==='/payment/test-payment')return result({status:'paid'});
    throw Error('Forbidden mock route: '+u.pathname);
  });
  const routes=new Map(),middlewares=[];
  const app={get:(p,f)=>routes.set('GET '+p,f),post:(p,f)=>routes.set('POST '+p,f),use:(_p,f)=>middlewares.push(f)};
  registerLive(app,{query:async()=>({rows:[]})});
  async function invoke(method,path,token,body){
    const req={body,ip:'mock-fixture',get:k=>k==='authorization'&&token?'Bearer '+token:undefined};
    const res={code:200,status(n){this.code=n;return this;},json(x){this.body=x;return this;}};
    if(!['/api/demo','/api/session','/api/login'].includes(path)){
      let ok=false;middlewares[0](req,res,()=>{ok=true;});if(!ok)return res;
    }
    await routes.get(method+' '+path)(req,res);return res;
  }
  assert.deepEqual((await invoke('GET','/api/demo')).body,{accounts:[],mode:'stand'});
  assert.equal((await invoke('GET','/api/overview')).code,401);
  const a=(await invoke('POST','/api/session',null,{token:'stand-a'})).body.account.token;
  const b=(await invoke('POST','/api/session',null,{token:'stand-b'})).body.account.token;
  assert.notEqual(a,'stand-a');assert.notEqual(a,b);
  const previousLegacy=process.env.STAND_LEGACY_TOKEN_LINKS;
  const previousOrigin=process.env.STAND_URL;
  process.env.STAND_URL='https://hackathon.motivtelecom.ru';
  t.after(() => {
    if(previousLegacy===undefined) delete process.env.STAND_LEGACY_TOKEN_LINKS;
    else process.env.STAND_LEGACY_TOKEN_LINKS=previousLegacy;
    if(previousOrigin===undefined) delete process.env.STAND_URL;
    else process.env.STAND_URL=previousOrigin;
  });
  process.env.STAND_LEGACY_TOKEN_LINKS='false';
  assert.equal((await invoke('GET','/api/phone-link',a)).code,404);
  process.env.STAND_LEGACY_TOKEN_LINKS='true';
  assert.equal((await invoke('GET','/api/phone-link',a)).code,409);
  process.env.STAND_LEGACY_TOKEN_LINKS='false';
  const cabinet=(await invoke('GET','/api/overview',a)).body;
  assert.equal(cabinet.balance,13355);
  assert.ok(!JSON.stringify(cabinet).includes('stand-a'));
  const id=cabinet.services.find(x=>x.code===1740).offerId;
  assert.equal((await invoke('GET','/api/overview',a)).body.services.find(x=>x.code===1740).offerId,id);
  p.billing.balance = [{sum:'350.00'}];
  const smallTopup = (await invoke('POST','/api/chat',a,{text:'Не работает интернет'})).body;
  assert.equal(smallTopup.amount, 1);
  assert.match(smallTopup.text,/0,01/);
  assert.match(smallTopup.text,/Минимальная сумма платежа — 1,00/);
  assert.equal(sessionFor('Bearer '+a).offers.get(smallTopup.payment.offerId).amount, 100);
  assert.equal((await invoke('POST','/api/actions/start',b,{offerId:id,accepted:true})).code,409);
  assert.equal((await invoke('POST','/api/actions/start',a,{offerId:id,accepted:false})).code,409);
  assert.equal(checks,0);
  p.available_services[0].price_rub='231.00';
  assert.equal((await invoke('POST','/api/actions/start',a,{offerId:id,accepted:true})).code,409);
  assert.equal(checks,0);
  const fresh=(await invoke('GET','/api/overview',a)).body.services.find(x=>x.code===1740).offerId;
  const started=await invoke('POST','/api/actions/start',a,{offerId:fresh,accepted:true});
  assert.equal(started.code,201);assert.equal(checks,1);
  assert.equal(started.body.virtualPhoneAvailable,false);
  process.env.STAND_LEGACY_TOKEN_LINKS='true';
  assert.equal((await invoke('GET','/api/phone-link',b)).code,409);
  const phone=(await invoke('GET','/api/phone-link',a)).body.url;
  assert.equal(new URL(phone).pathname,'/phone');
  process.env.STAND_LEGACY_TOKEN_LINKS='false';
  const challengeId=started.body.challengeId;
  sessionFor('Bearer '+a).pending.get(challengeId).issued=Date.now()-4000;
  assert.equal((await invoke('POST','/api/actions/confirm',b,{challengeId,smsCode:'222222'})).code,400);
  assert.equal((await invoke('POST','/api/actions/confirm',a,{challengeId,smsCode:'111111'})).body.code,'incorrect_code');
  assert.equal(confirms,1);
  await invoke('POST','/api/actions/cancel',a,{challengeId});
  assert.equal((await invoke('POST','/api/actions/confirm',a,{challengeId,smsCode:'222222'})).body.code,'challenge_closed');
  assert.equal(confirms,1);
  const quote=(await invoke('POST','/api/payment/quote',a,{amount:12345})).body;
  assert.equal((await invoke('POST','/api/payment/link',b,{offerId:quote.offerId,accepted:true})).code,400);
  assert.equal((await invoke('POST','/api/payment/link',a,{offerId:quote.offerId,accepted:false})).code,400);
  assert.equal(payments,0);
  const link=(await invoke('POST','/api/payment/link',a,{offerId:quote.offerId,accepted:true})).body;
  assert.equal(payments,1);assert.ok(link.url.includes('/pay/test-payment'));
  assert.equal(new URL(link.url).hash,'');
  assert.equal((await invoke('POST','/api/payment/status',b,{receiptId:link.receiptId})).code,404);
  assert.equal((await invoke('POST','/api/payment/status',a,{receiptId:link.receiptId})).body.status,'paid');
  assert.equal((await invoke('POST','/api/payment/link',a,{offerId:quote.offerId,accepted:true})).code,400);
  assert.ok(!calls.some(x=>x.path==='/sms'||x.path.endsWith('/pay')));
  await invoke('POST','/api/logout',a,{});
  assert.equal((await invoke('GET','/api/overview',a)).code,401);
});
