import test from 'node:test';
import assert from 'node:assert/strict';
import { validDemoAmount, quoteDemoPayment, confirmDemoPayment } from '../src/demo-payments.js';
import { getBilling, answerChat } from '../src/chat.js';
import { getDemoBilling, serviceCatalog } from '../src/billing/demo.js';

test('invalid demo amounts and missing consent rejected before accessing DB',async()=>{
  const db={query(){throw Error('Unexpected query');},connect(){throw Error('Unexpected connection');}};
  for(const amount of [null,undefined,'100',NaN,Infinity,-100,0,99,100.5,1500001]){
    assert.equal(validDemoAmount(amount),false);
    assert.equal((await quoteDemoPayment(db,'1',{amount})).status,400);
  }
  for(const amount of [100,4635,1500000])assert.equal(validDemoAmount(amount),true);
  assert.equal((await confirmDemoPayment(db,'1',{receiptId:'wrong',accepted:true})).status,400);
  assert.equal((await confirmDemoPayment(db,'1',{receiptId:'12345678-1234-1234-1234-123456789abc',accepted:false})).status,400);
});
test('quote stores amount and scoped confirmation is idempotent',async()=>{
  const calls=[];
  const conn={async query(sql,params){calls.push([sql,params]);return {rows:[{count:0}]};},release(){calls.push(['released']);}};
  const q=await quoteDemoPayment({connect:async()=>conn},'5',{amount:4635});
  assert.equal(q.status,201);assert.equal(q.demo,true);
  assert.deepEqual(calls.find(([s])=>s.startsWith('INSERT'))[1],[q.receiptId,'5',4635]);
  assert.match(calls.find(([s])=>s.startsWith('INSERT'))[0],/10 minutes/);
  let paid=false;
  const db={async query(sql,params){
    assert.equal(params[0],q.receiptId);
    if(sql.startsWith('UPDATE')){
      assert.match(sql,/subscriber_id=\$2 AND paid_at IS NULL AND expires_at>now/);
      if(params[1]!=='5'||paid)return {rows:[]};
      paid=true;return {rows:[{amount:4635}]};
    }
    return {rows:paid&&params[1]==='5'?[{amount:4635}]:[]};
  }};
  assert.equal((await confirmDemoPayment(db,'6',{receiptId:q.receiptId,accepted:true})).status,409);
  const a=await confirmDemoPayment(db,'5',{receiptId:q.receiptId,accepted:true,amount:1500000});
  assert.equal(a.amount,4635);assert.equal(a.alreadyPaid,false);
  const b=await confirmDemoPayment(db,'5',{receiptId:q.receiptId,accepted:true});
  assert.equal(b.amount,4635);assert.equal(b.alreadyPaid,true);
});
test('balance reflects only ledger credit and debit; catalog prices are positive',async()=>{
  const db={query:async(sql,params)=>{
    assert.match(sql,/paid_at IS NOT NULL/);assert.match(sql,/demo_service_debits/);
    assert.deepEqual(params,['5']);return {rows:[{topup:'4635',debit:'500'}]};
  }};
  assert.equal((await getBilling(db,'5')).balance,getDemoBilling('5').balance+4635-500);
  for(const service of Object.values(serviceCatalog))assert.ok(Number.isSafeInteger(service.price)&&service.price>0);
});
test('chat requests do not create or confirm payments',async()=>{
  const answer=await answerChat({query(){throw Error('Unexpected query');}},'5','Хочу пополнить баланс');
  assert.equal(answer.demoTopup.label,'Пополнить баланс');
  assert.equal(answer.payment,undefined);
  assert.equal(answer.receiptId,undefined);
});
