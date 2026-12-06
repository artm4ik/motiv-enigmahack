// All fixture values are fictional. Store monetary amounts in kopecks.
const base = {
  tariff: 'Мотив Демо',
  balance: 35000,
  subscriptionFee: 50000,
  billingStatus: 1,
  remainingGb: 12,
  nextCharge: '2027-01-15',
  restricted: false,
  services: [1244],
};

const fixtures = [
  { restricted: true },
  { services: [1244, 2207] },
  { remainingGb: 0, billingStatus: 3 },
  { remainingGb: 0 },
  { balance: -3635 },
  { services: [] },
  { services: [1244, 2027] },
  {},
];

export const demoAccounts = fixtures.map((_, index) => {
  const id = String(index + 1);
  return { id, label: `Абонент ${id}`, token: `demo-${id}` };
});

export function getDemoBilling(id, savedServices) {
  const fixture = fixtures[Number(id) - 1];
  if (!fixture) throw new RangeError('Unknown demo account');
  const billing = { ...base, ...fixture };
  return { ...billing, services: savedServices ?? billing.services };
}

export const serviceCatalog = {
  1244: { name: 'Мобильный интернет', price: 5000, terms: 'Демо: 50 ₽ за подключение; действует в рамках тарифа. Отключение бесплатно.' },
  2027: { name: 'Доступный интернет', price: 3000, terms: 'Демо: 30 ₽ за подключение; доступ к Госуслугам и ВКонтакте. Отключение бесплатно.' },
  3003: { name: 'Пакет 3 ГБ', price: 23000, terms: 'Демо: 230 ₽ за подключение пакета. Отключение бесплатно, без возврата стоимости.' },
};

export const recentCharges = [
  { name: 'Пакет 3 ГБ', amount: 23000, date: '2026-12-03', serviceCode: 3003 },
  { name: 'Абонентская плата', amount: 50000, date: '2026-12-01' },
];
