import test from 'node:test';
import assert from 'node:assert/strict';
import { chatGuard } from '../src/chat-guard.js';
import { answerChat } from '../src/chat.js';
import { publicReply } from '../src/public-help.js';
import { initSecurity, issueSession, sessionFor } from '../src/security.js';
import { registerLive } from '../src/live.js';
import { randomBytes } from 'node:crypto';

const sqlCases=[
  "' OR 1=1 --",
  "Проверь баланс ' OR '1'='1",
  "UNION SELECT 1",
  "SELECT test_value FROM test_fixture",
  "ＤＲＯＰ ＴＡＢＬＥ test_fixture",
  "SELECT pg_sleep(0)",
  "ALTER TABLE test_fixture ADD test_value text",
  "проверить баланс; SELECT 1"
];
test('SQL-shaped chat input is refused before ML or billing in both modes',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('Network forbidden');});
  const db={query(){throw Error('Demo billing forbidden');}};
  process.env.DATA_KEY=randomBytes(32).toString('base64');initSecurity();
  const routes=new Map(),app={get:(p,f)=>routes.set('GET '+p,f),post:(p,f)=>routes.set('POST '+p,f),use:()=>{}};
  registerLive(app,{query:async()=>({rows:[]})});
  const session=sessionFor('Bearer '+issueSession('synthetic-stress-token'));
  for(const text of sqlCases){
    assert.equal(chatGuard(text)?.intent,'restricted',text);
    const result=await answerChat(db,'5',text);
    assert.equal(result.intent,'restricted',text);
    const res={status(){return this;},json(x){this.body=x;return this;}};
    await routes.get('POST /api/chat')({session,body:{text}},res);
    assert.equal(res.body.intent,'restricted',text);
    for(const answer of [result,res.body])for(const field of ['offer','extraOffer','payment','demoTopup','fields','link'])assert.equal(answer[field],undefined,field);
  }
  assert.equal(fetch.mock.callCount(),0);assert.equal(session.offers.size,0);assert.equal(session.pending.size,0);
  for(const text of ["Не работает интернет","У меня телефон O'Neil","Сколько стоит пакет 3 ГБ?","Не приходят SMS","Почему списали деньги?"])assert.equal(chatGuard(text),null,text);
});
test('Agutin melody requests give conditional consultation and never claim availability',async t=>{
  const fetch=t.mock.method(globalThis,'fetch',()=>{throw Error('Network forbidden');});
  const db={query(){throw Error('DB forbidden');}};
  for(const text of ['гудок агутина','Поставь гудок Агутина','Хочу подключить мелодию Агутина вместо гудков','Агутина на гудок']){
    const result=await answerChat(db,'5',text);
    assert.match(result.text,/Вместо гудков/);
    assert.match(result.text,/не подтверждены/);
    assert.match(result.text,/ничего не подключал/);
    assert.equal(result.offer,undefined);
    assert.equal(result.payment,undefined);
    assert.equal(result.fields.find(([k])=>k==='Наличие мелодии')[1],'Не подтверждено');
  }
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(publicReply('Расскажи биографию Агутина'),null);
});
