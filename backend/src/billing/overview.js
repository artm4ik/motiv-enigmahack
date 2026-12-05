import { normalizeProfile, kopecks, allowedServices } from './stand.js';
import { rubles } from './diagnostics.js';

// One cabinet contract for demo and live. Never substitute demo data or zero for missing data.
export function displayDate(value) {
  if (typeof value !== 'string') return null;
  const match = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value);
  const iso = match ? match[3]+'-'+match[2]+'-'+match[1] : value;
  if (!/^\d{4}-\d{2}-\d{2}(?:$|T)/.test(iso)) return null;
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return null;
  if (iso.length===10 && d.toISOString().slice(0,10)!==iso) return null;
  return d.toISOString();
}
export function normalizeCharges(p) {
  const ops=p.detalization?.operations;
  if (!Array.isArray(ops)) return null;
  try {
    const rows=ops.map((x,i)=>{
      const amount=kopecks(x.price);
      if(amount<0) throw new Error('Unsupported charge sign');
      const code=Number(x.service_id);
      const names={fee:'Абонентская плата',call:'Звонок',sms:'SMS'};
      return {id:String(i), name:typeof x.name==='string'&&x.name.trim()?x.name.slice(0,200):typeof x.description==='string'&&x.description.trim()?x.description.slice(0,200):names[x.type]||'Операция', date:displayDate(x.date||x.datetime), amount, serviceCode:Number.isSafeInteger(code)&&code>0?code:null};
    });
    if(!Number.isSafeInteger(rows.reduce((a,x)=>a+x.amount,0))) return null;
    return rows;
  } catch { return null; }
}
export function buildOverview(p, makeOffer) {
  const b=normalizeProfile(p);
  const active=new Set(b.services);
  const catalog=Array.isArray(p.available_services)?p.available_services:null;
  const services=[];
  const seen=new Set();
  for(const s of catalog||[]) {
    const code=Number(s.id);
    if(!Number.isSafeInteger(code)||code<=0||seen.has(code)||typeof s.name!=='string') continue;
    seen.add(code);
    const isActive=typeof s.is_active==='boolean'?s.is_active:active.has(code);
    if(isActive) active.add(code); else active.delete(code);
    const operation=isActive?'deactivate':'activate';
    const action=allowedServices.has(code)&&typeof s.is_active==='boolean'?makeOffer(code,operation):null;
    let price=null;
    try {const n=kopecks(s.price_rub);if(n>=0)price=rubles(n);} catch {}
    services.push({code,name:s.name,active:isActive,price,terms:[s.conditions,s.period].filter(x=>typeof x==='string'&&x).join(' · '),operation,...(action||{}),actionable:!!action});
  }
  for(const s of [...p.billing.services.service,...(p.billing.services.ownTariffService||p.billing.ownTariffService||[])]) {
    const code=Number(s.id);
    if(!active.has(code)||seen.has(code))continue;
    seen.add(code);
    services.push({code,name:typeof s.fullName==='string'?s.fullName:'Услуга '+code,active:true,price:null,terms:'Управление через оператора',actionable:false});
  }
  const nextCharge=displayDate(b.nextCharge);
  const days=nextCharge?(Date.parse(nextCharge)-Date.parse(new Date().toISOString().slice(0,10)))/86400000:NaN;
  let paymentLimit=null;
  try {const n=kopecks(p.payment_limit?.left_rub);if(n>=0)paymentLimit=n;} catch {}
  return {mode:'stand',tariff:b.tariff,balance:b.balance,subscriptionFee:b.subscriptionFee,remainingGb:b.remainingGb,nextCharge,
    charges:normalizeCharges(p),services,activeServiceCount:active.size,catalogAvailable:catalog!==null,paymentLimit,
    proactive:days>=0&&days<=3?'Скоро списание абонплаты. Проверить баланс?':null};
}
