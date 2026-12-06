import Ionicons from '@expo/vector-icons/Ionicons';
import { Image, StyleSheet, View } from 'react-native';
import { Text, useAccess } from '../accessibility';
import ActionButton from './ActionButton';
import FeedbackPressable from './FeedbackPressable';
import { color, ui } from '../theme';

const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const dates = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const money = kopecks => Number.isSafeInteger(kopecks)?rubles.format(kopecks / 100):'Недоступно';
const date = value => value&&Number.isFinite(Date.parse(value))?dates.format(new Date(value)):'Дата недоступна';

export function ServiceOffer({ offer, onAccept, disabled }) {
  return (
    <View style={ui.card}>
      <View style={ui.between}>
        <Text style={[ui.heading, styles.grow]}>{offer.name}</Text>
        <Text style={ui.heading}>{offer.price ?? 'Цена недоступна'}</Text>
      </View>
      <Text style={ui.muted}>{offer.terms}</Text>
      {offer.actionable===false ? <Text style={ui.muted}>Самостоятельное изменение недоступно</Text> : <ActionButton
        label={offer.operation === 'activate' ? 'Подключить и получить SMS' : 'Отключить и получить SMS'}
        onPress={() => onAccept(offer)}
        disabled={disabled}
        secondary={offer.operation === 'deactivate'}
      />}
    </View>
  );
}

export default function Overview({ page, data, go, ask, start, disabled }) {
  const {settings}=useAccess();
  if (page === 'home') {
    return (
      <>
        <Text accessibilityRole="header" style={ui.title}>Моя связь</Text>
        {data && (
          <View style={[styles.hero,settings.contrast&&{backgroundColor:'#FFC978'}]}>
            <Ionicons name="cellular-outline" size={158} color={color.onAccent} style={styles.signal} accessible={false} />
            <Text style={styles.caption}>Баланс</Text>
            <Text selectable style={styles.balance}>{money(data.balance)}</Text>
            <View style={styles.heroRule} />
            <View style={ui.between}>
              <Text style={styles.caption}>{data.tariff}</Text>
              <Text style={styles.caption}>Списание {date(data.nextCharge)}</Text>
            </View>
          </View>
        )}
        {data && (
          <View style={styles.shortcuts}>
            <FeedbackPressable accessibilityRole="button" onPress={() => go('plan')} style={[ui.card, styles.tile,settings.largeTargets&&{minHeight:96}]}>
              <Ionicons name="cellular-outline" size={23} color={color.orange} accessible={false} />
              <Text style={styles.metric}>{data.remainingGb} ГБ</Text>
              <Text style={ui.muted}>Остаток интернета</Text>
            </FeedbackPressable>
            <FeedbackPressable accessibilityRole="button" onPress={() => go('services')} style={[ui.card, styles.tile,settings.largeTargets&&{minHeight:96}]}>
              <Ionicons name="grid-outline" size={23} color={color.orange} accessible={false} />
              <Text style={styles.metric}>{data.activeServiceCount ?? data.services.filter(service => service.active).length}</Text>
              <Text style={ui.muted}>Активные услуги</Text>
            </FeedbackPressable>
          </View>
        )}
        <View style={ui.card}>
          <View style={ui.between}>
            <View style={styles.grow}>
              <Text style={ui.heading}>Помощь со связью</Text>
              <Text style={ui.muted}>Проверьте интернет или узнайте, за что списались деньги.</Text>
            </View>
            <Image accessible={false} source={require('../../assets/support-assistant.png')} style={styles.art} />
          </View>
          <ActionButton label="Проверить интернет" onPress={() => ask('Не работает интернет')} />
        </View>
      </>
    );
  }

  if (page === 'plan') {
    return (
      <>
        <Text accessibilityRole="header" style={ui.title}>Тариф</Text>
        {data && (
          <View style={ui.card}>
            <Text style={ui.heading}>{data.tariff}</Text>
            <Text style={styles.metric}>{money(data.subscriptionFee)}</Text>
            <Text style={ui.muted}>Абонентская плата</Text>
            <View style={styles.rule} />
            <View style={ui.between}>
              <Text style={[ui.muted, styles.grow]}>Следующее списание</Text>
              <Text style={ui.body}>{date(data.nextCharge)}</Text>
            </View>
            <View style={ui.between}>
              <Text style={[ui.muted, styles.grow]}>Баланс</Text>
              <Text style={ui.body}>{money(data.balance)}</Text>
            </View>
          </View>
        )}
        {data && (
          <View style={[ui.card, ui.between]}>
            <View style={styles.grow}>
              <Text style={ui.heading}>Пакет интернета</Text>
              <Text style={ui.muted}>Остаток по тарифу</Text>
            </View>
            <Text style={styles.metric}>{data.remainingGb} ГБ</Text>
          </View>
        )}
      </>
    );
  }

  if (page === 'services') {
    return (
      <>
        <Text accessibilityRole="header" style={ui.title}>Услуги</Text>
        {data?.catalogAvailable===false&&<Text style={ui.muted}>Каталог доступных услуг сейчас недоступен.</Text>}
        {data?.services.map(offer => (
          <View key={offer.code} style={styles.service}>
            <View style={[styles.badge, offer.active && styles.activeBadge]}>
              <Text style={offer.active ? styles.active : ui.muted}>{offer.active ? 'Подключена' : 'Доступна'}</Text>
            </View>
            <ServiceOffer offer={offer} onAccept={start} disabled={disabled} />
          </View>
        ))}
      </>
    );
  }

  return (
    <>
      <Text accessibilityRole="header" style={ui.title}>Расходы</Text>
      {data && (
        <View style={[ui.card, ui.between]}>
          <View style={styles.grow}>
            <Text style={ui.muted}>Сумма последних списаний</Text>
            <Text style={styles.metric}>{money(Array.isArray(data.charges)?data.charges.reduce((total, charge) => total + charge.amount, 0):null)}</Text>
          </View>
          <Ionicons name="wallet-outline" size={30} color={color.orange} accessible={false} />
        </View>
      )}
      {data && (
        <View style={ui.card}>
          <Text style={ui.heading}>Последние операции</Text>
          {data.charges===null && <Text style={ui.muted}>Детализация сейчас недоступна.</Text>}
          {data.charges?.length === 0 && <Text style={ui.muted}>Списаний пока нет.</Text>}
          {data.charges?.map(charge => (
            <View key={charge.id ?? charge.date + charge.name} style={[ui.between, styles.operation]}>
              <View style={styles.operationIcon}>
                <Ionicons name={charge.serviceCode ? 'layers-outline' : 'receipt-outline'} size={18} color={color.orange} accessible={false} />
              </View>
              <View style={styles.grow}>
                <Text style={ui.body}>{charge.name}</Text>
                <Text style={ui.muted}>{date(charge.date)}</Text>
              </View>
              <Text style={ui.heading}>−{money(charge.amount)}</Text>
            </View>
          ))}
          <ActionButton label="Показать график расходов" onPress={() => ask('Покажи график расходов')} disabled={disabled} />
          <ActionButton label="Объяснить списания" onPress={() => ask('Почему списали деньги?')} secondary />
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  hero: { padding: 20, backgroundColor: color.orange, borderRadius: 24, gap: 8, overflow: 'hidden' },
  signal: { position: 'absolute', top: -22, right: -3, opacity: 0.16 },
  art: { width: 86, height: 86, resizeMode: 'contain' },
  caption: { color: color.onAccent, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  balance: { color: color.onAccent, fontSize: 46, fontWeight: '800', letterSpacing: -2 },
  heroRule: { height: 1, backgroundColor: '#C16025', marginVertical: 8 },
  rule: { height: 1, backgroundColor: color.line },
  metric: { color: color.orange, fontSize: 27, fontWeight: '800' },
  grow: { flex: 1 },
  shortcuts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: 135, gap: 4, padding: 13 },
  service: { gap: 6 },
  badge: { alignSelf: 'flex-start', borderRadius: 12, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: color.paper },
  activeBadge: { backgroundColor: color.greenSurface },
  active: { color: color.green, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  operationIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: color.peach, alignItems: 'center', justifyContent: 'center' },
  operation: { borderTopWidth: 1, borderTopColor: color.line, paddingVertical: 10 },
});
