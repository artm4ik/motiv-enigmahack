// Real HTTP + PostgreSQL, run only against a fresh synthetic CI instance.
import assert from 'node:assert/strict';
const root='http://127.0.0.1:8080/api';
async function api(path,id,body,expected=200){
  const res=await fetch(root+path,{method:body?'POST':'GET',headers:{Authorization:'Bearer demo-'+id,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const data=await res.json();
  assert.equal(res.status,expected,JSON.stringify({path,data}));
  return data;
}
const a=await api('/overview',5),b=await api('/overview',6);
assert.equal(a.balance,-3635);
assert.ok(a.services.every(x=>!/^0[,.]00/.test(x.price)));
const q=await api('/demo-payment/quote',5,{amount:4635},201);
assert.equal(q.amount,4635);assert.equal(q.demo,true);
assert.equal((await api('/overview',5)).balance,a.balance);
await api('/demo-payment/confirm',6,{receiptId:q.receiptId,accepted:true},409);
await api('/demo-payment/confirm',5,{receiptId:q.receiptId,accepted:false},400);
const results=await Promise.all([1,2].map(()=>api('/demo-payment/confirm',5,{receiptId:q.receiptId,accepted:true,amount:1500000})));
assert.equal(results.filter(x=>x.alreadyPaid===false).length,1);
assert.ok(results.every(x=>x.amount===4635));
assert.equal((await api('/overview',5)).balance,1000);
assert.equal((await api('/overview',6)).balance,b.balance);
assert.equal((await api('/chat',5,{text:'Не работает интернет'})).reason,'normal');
const insufficient=await api('/actions/start',5,{code:3003,operation:'activate',accepted:true},400);
assert.match(insufficient.message,/Недостаточно/);
const offer={code:1244,operation:'activate',accepted:true};
const challenges=await Promise.all([1,2].map(()=>api('/actions/start',6,offer,201)));
const confirm={challengeId:challenges[0].challengeId,smsCode:'123456'};
await api('/actions/confirm',6,confirm);
await api('/actions/confirm',6,confirm,400);
await api('/actions/confirm',6,{challengeId:challenges[1].challengeId,smsCode:'123456'},409);
const after=await api('/overview',6);
assert.equal(after.balance,b.balance-5000);
assert.equal(after.charges[0].amount,5000);
assert.equal(after.services.find(x=>x.code===1244).active,true);
console.log('Demo payment and service debit integration passed');
