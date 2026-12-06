import test from 'node:test';
import assert from 'node:assert/strict';
import { publicReply, isPersonalChat, wantsExpenseGraph, expenseSeries, expenseReply } from '../src/public-help.js';
import { answerChat } from '../src/chat.js';
import { initSecurity, issueSession, sessionFor } from '../src/security.js';
import { registerLive } from '../src/live.js';
import { randomBytes } from 'node:crypto';

test('personal chat politely refused without rejecting support questions',()=>{
  for(const text of ['Как дела?','Как у вас дела?','Давай поговорим','Хочу поболтать','Расскажи о себе','Как жизнь?']){
    assert.equal(isPersonalChat(text),true,text);
    assert.match(publicReply(text).text,/не могу вести личные диалоги/);
  }
  for(const text of ['Как дела с интернетом?','Хочу поговорить с оператором','Давай обсудим тариф','Проверить баланс','Не работают SMS'])assert.equal(isPersonalChat(text),false,text);
});
test('roaming reference returns scoped facts, known tariffs and no invented unknown prices',()=>{
  let result=publicReply('Сколько стоит роуминг в Египте?');
  assert.equal(result.intent,'roaming');assert.deepEqual(result.fields.find(([k])=>k==='Интернет'),['Интернет','2,5 ₽/МБ']);
  assert.match(result.text,/06\.12\.2026/);assert.equal(result.link.url,'https://rg.motivtelecom.ru/egypt');
  result=publicReply('А в Израиле?',{roamingContext:true});assert.equal(result.fields[0][1],'26 ₽/мин');
  result=publicReply('Роуминг в Абхазии');assert.equal(result.fields[1][1],'15 ₽/мин');assert.match(result.text,/другую цену/);
  result=publicReply('Роуминг по России');assert.equal(result.fields.find(([k])=>k==='1 ГБ по РФ')[1],'185 ₽');
  result=publicReply('Роуминг в Турции');assert.equal(result.type,'clarification');assert.equal(result.fields,undefined);
  result=publicReply('Какие тарифы Мотив?');assert.match(result.text,/Свой тариф/);assert.match(result.fields[0][1],/1 200/);
  result=publicReply('Сколько стоит Свой тариф Вся Россия?');assert.equal(result.intent,'tariff');assert.equal(result.fields[2][1],'1 200 ₽ / 30 суток');
  result=publicReply('Сколько стоит Выгодная Россия');assert.match(result.fields[1][1],/1,90/);
  assert.equal(publicReply('Подключи роуминг'),null);
  assert.equal(publicReply('Не работает интернет в роуминге'),null);
  assert.equal(publicReply('Какой у меня тариф?'),null);
  assert.equal(publicReply('Позови оператора',{roamingContext:true}),null);
});
test('expense chart groups exact kopecks, sorts dates, reports undated entries',()=>{
  assert.equal(wantsExpenseGraph('Покажи график расходов'),true);
  assert.equal(wantsExpenseGraph('Расходы покажи диаграммой'),true);
  assert.equal(wantsExpenseGraph('Покажи график погоды'),false);
  assert.deepEqual(expenseSeries([{amount:23000,date:'2026-12-03'},{amount:50000,date:'2026-12-01'},{amount:100,date:'2026-12-03T13:00:00Z'},{amount:75,date:null}]),{
    points:[{date:'2026-12-01',amount:50000},{date:'2026-12-03',amount:23100}],total:73175,undated:75});
  assert.equal(expenseSeries([{amount:-1,date:'2026-12-01'}]),null);
  assert.equal(expenseReply(null).expenseChart,undefined);
  assert.equal(expenseReply([]).expenseChart,undefined);
});
test('public help and personal refusal do not call model or subscriber billing',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('Network forbidden');});
  const db={query(){throw Error('DB forbidden');}};
  for(const text of ['Как дела?','Роуминг по России','Какие тарифы Мотив?','Сколько стоит роуминг в Египте']){
    assert.ok((await answerChat(db,'5',text)).text);
  }
  assert.equal(fetch.mock.callCount(),0);
});
test('demo chart reads only current subscriber charges',async()=>{
  const db={query:async(sql,params)=>{
    assert.match(sql,/FROM demo_service_debits WHERE subscriber_id=\$1/);
    assert.deepEqual(params,['5']);return {rows:[{challenge_id:'fixture',service_code:1244,amount:5000,created_at:'2026-12-06'}]};
  }};
  const result=await answerChat(db,'5','Покажи график расходов');
  assert.equal(result.expenseChart.total,78000);
});
test('live chart reads only authenticated profile, no calls to payment or model',async t=>{
  process.env.DATA_KEY=randomBytes(32).toString('base64');initSecurity();
  const routes=new Map(),app={get:(p,f)=>routes.set('GET '+p,f),post:(p,f)=>routes.set('POST '+p,f),use:()=>{}};
  registerLive(app,{query:async()=>({rows:[]})});
  const session=sessionFor('Bearer '+issueSession('fixture-chart-token'));
  const fetch=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(new URL(url).pathname,'/profile');
    assert.equal(options.headers.Authorization,'Bearer fixture-chart-token');
    return Response.json({detalization:{operations:[{type:'fee',price:'12.34',date:'05.12.2026'}]}});
  });
  const res={status(){return this;},json(x){this.body=x;return this;}};
  await routes.get('POST /api/chat')({session,body:{text:'Покажи график расходов'}},res);
  assert.equal(res.body.expenseChart.total,1234);
  assert.deepEqual(res.body.expenseChart.points,[{date:'2026-12-05',amount:1234}]);
  assert.equal(fetch.mock.callCount(),1);assert.equal(session.offers.size,0);
});
