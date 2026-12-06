import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { classifyInput, initSecurity, issueSession, sessionFor } from '../src/security.js';
import { registerLive } from '../src/live.js';
import { answerChat } from '../src/chat.js';
import { isSupportIntent, supportReply } from '../src/support-knowledge.js';

const catalog=JSON.parse(readFileSync(new URL('../src/support-knowledge.json',import.meta.url),'utf8'));

test('expanded catalog is a closed read-only allowlist with public HTTPS sources',()=>{
  assert.equal(Object.keys(catalog).length,42);
  for(const intent of Object.keys(catalog)){
    const answer=supportReply(intent),url=new URL(answer.sourceUrl);
    assert.equal(answer.type,'text');
    assert.equal(answer.intent,intent);
    assert.ok(answer.text.length>50);
    assert.equal(url.protocol,'https:');
    assert.ok(['support.apple.com','support.google.com','cell.motivtelecom.ru'].includes(url.hostname));
    assert.equal(url.username+url.password+url.hash,'');
    assert.equal(answer.offer,undefined);
    assert.equal(answer.payment,undefined);
    assert.equal(answer.link,undefined);
    assert.ok(!answer.topics || answer.topics.every(topic=>typeof topic==='string'));
  }
  for(const value of ['constructor','__proto__','activate','payment_link',{},null]){
    assert.equal(isSupportIntent(value),false);assert.equal(supportReply(value),null);
  }
});
test('new live lexicon retains telecom terms but discards arbitrary strings and numbers',()=>{
  const text='Иван Иванов 9000000011 privateuser@example.org SECRET42 не приходят смс';
  assert.equal(classifyInput(text),'не приход sms');
  assert.match(classifyInput('режим 4G, VoLTE и Wi-Fi'),/режим lte volte wifi/);
});
test('all new demo labels render public help without billing, action or handoff calls',async t=>{
  let intent;
  const fetch=t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(new URL(url).pathname,'/classify');
    return Response.json({intent,source:'learned'});
  });
  const db={query(){throw Error('FAQ must not access the database');}};
  for(intent of Object.keys(catalog)){
    const answer=await answerChat(db,'1','Технический вопрос');
    assert.deepEqual(answer,supportReply(intent));
  }
  assert.equal(fetch.mock.callCount(),Object.keys(catalog).length);
});
test('live FAQ only sends filtered vocabulary to ML and never calls stand or opens a ticket',async t=>{
  process.env.DATA_KEY=randomBytes(32).toString('base64');
  initSecurity();
  const routes=new Map(),app={get:(p,f)=>routes.set('GET '+p,f),post:(p,f)=>routes.set('POST '+p,f),use:()=>{}};
  const audits=[];
  registerLive(app,{query:async(sql,params)=>{audits.push([sql,params]);return {rows:[]};}});
  const session=sessionFor('Bearer '+issueSession('fixture-stand-token'));
  let intent;
  const fetch=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(new URL(url).pathname,'/classify');
    const payload=JSON.parse(options.body);
    assert.equal(payload.text,'не приход sms');
    assert.ok(!JSON.stringify(payload).includes('secretmarker'));
    return Response.json({intent,source:'learned'});
  });
  for(intent of Object.keys(catalog)){
    const response={json(body){this.body=body;return this;},status(){return this;}};
    await routes.get('POST /api/chat')({session,body:{text:'secretmarker не приходят смс'}},response);
    assert.deepEqual(response.body,supportReply(intent));
    assert.equal(session.offers.size,0);
    assert.equal(session.pending.size,0);
  }
  assert.equal(fetch.mock.callCount(),Object.keys(catalog).length);
  assert.equal(audits.length,2*Object.keys(catalog).length);
  assert.ok(audits.every(([sql])=>sql.startsWith('INSERT INTO secure_audit')));
});

test('specific guidance is self-contained and optional next steps are not required',()=>{
  const sms=supportReply('sms_receive'),volte=supportReply('volte');
  assert.match(sms.text,/Android:/);assert.match(sms.text,/iPhone:/);assert.match(sms.text,/банк/);
  assert.equal(sms.link,undefined);assert.equal(volte.topics,undefined);
  assert.match(volte.text,/Голос и данные/);
  assert.equal(classifyInput('инет не пашет'),'интернет не работает');
  assert.equal(classifyInput('смски не прилетают'),'sms не приход');
  assert.equal(classifyInput('бабки сняли'),'списали деньги');
});
