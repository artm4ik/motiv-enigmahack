const formatRubles = new Intl.NumberFormat('ru-RU', {
  style: 'currency',
  currency: 'RUB',
});

export function rubles(kopecks) {
  return formatRubles.format(kopecks / 100);
}

export function diagnoseInternet(billing) {
  const { balance, billingStatus, nextCharge, remainingGb, restricted, services, subscriptionFee } = billing;
  if (restricted) {
    return { reason: 'whitelist', text: 'Действует ограничение «белые списки». Дата снятия неизвестна.' };
  }
  if (services.includes(2207) || services.includes(2208)) {
    return { reason: 'cooldown', text: 'У SIM действует период охлаждения. Для восстановления доступа нужна проверка.' };
  }
  if (remainingGb === 0 && billingStatus === 3) {
    const amount = Math.max(subscriptionFee - balance + 1, 0);
    return {
      reason: 'unpaid',
      amount,
      text: amount > 0
        ? `Абонплата не списалась. Пополните баланс минимум на ${rubles(amount)}, затем включите и выключите авиарежим.`
        : 'Абонплата ещё не списалась, хотя средств достаточно. Включите и выключите авиарежим. Если связь не восстановится, обратитесь к оператору.',
    };
  }
  if (remainingGb === 0) {
    return {
      reason: 'package_empty',
      serviceCode: 3003,
      text: `Объём пакета исчерпан. Скорость снижена до ${nextCharge}. Можно перезагрузить тариф или подключить пакет 3 ГБ.`,
    };
  }
  if (balance < 0) {
    const amount = Math.abs(balance) + 1000;
    return { reason: 'negative_balance', amount, text: `Пополните баланс минимум на ${rubles(amount)}.` };
  }
  if (!services.includes(1244)) {
    return { reason: 'no_mobile_internet', serviceCode: 1244, text: 'Услуга «Мобильный интернет» отключена.' };
  }
  if (services.includes(2027)) {
    return {
      reason: 'limited_internet',
      serviceCode: 2027,
      operation: 'deactivate',
      text: 'Доступны Госуслуги и ВКонтакте. Можно отключить услугу «Доступный интернет».',
    };
  }
  return {
    reason: 'normal',
    text: 'По данным биллинга всё в порядке. Проверьте настройки точки доступа. Если интернет не заработает, передам вопрос оператору.',
  };
}
