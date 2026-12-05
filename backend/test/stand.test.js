import test from 'node:test';
import assert from 'node:assert/strict';
import { kopecks, normalizeProfile, availableOffer } from '../src/billing/stand.js';
import { diagnoseInternet } from '../src/billing/diagnostics.js';
function fixture() {
  return { regional_restriction: false, billing: { balance: [{sum:'133.54'},{sum:'0.01'}],
    tariff:{tariffPlan:{name:'Тариф',nextChargeDate:'15.01.2027'}},
    resourcePack:[{unit_name:'Гб',volume:0}],services:{service:[{id:1244}]} },
    roaming:{status_id:3,tariff:{constructor:{abon:'350.00'}}},
    available_services:[{id:1740,name:'3 ГБ',price_rub:'230.00',conditions:'Пакет',can_activate:true}] };
}
test('exact kopecks and strict invalid data', () => {
  assert.equal(kopecks('0.01'),1); assert.equal(kopecks('-36.35'),-3635);
  assert.throws(()=>kopecks('1.001')); assert.throws(()=>kopecks(null));
  assert.throws(()=>normalizeProfile({}));
});
test('real profile normalization and exact topup', () => {
  const b=normalizeProfile(fixture()); assert.equal(b.balance,13355);
  assert.equal(diagnoseInternet(b).amount,21646);
});
test('only allowlisted offers explicitly available from stand', () => {
  const p=fixture(); assert.equal(availableOffer(p,1740,'activate').priceKopecks,23000);
  assert.equal(availableOffer(p,1740,'deactivate'),null);
  assert.equal(availableOffer(p,3003,'activate'),null);
});
