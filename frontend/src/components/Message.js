import { StyleSheet, Text, View } from 'react-native';
import ActionButton from './ActionButton';

export default function Message({ entry, canAct, send, start, pay, openLink }) {
  const { text, user, fields, topics, offer, extraOffer, payment, link } = entry;
  return (
    <View style={[styles.bubble, user && styles.user]}>
      <Text style={[styles.text, user && styles.userText]}>{text}</Text>
      {fields?.map(([label, value]) => (
        <View key={label} style={styles.field}>
          <Text style={styles.label}>{label}</Text>
          <Text style={styles.value}>{value}</Text>
        </View>
      ))}
      {[offer, extraOffer].filter(Boolean).map(offer => (
        <View style={styles.details} key={offer.offerId || offer.code}>
          <Text style={styles.value}>{offer.name} · {offer.price}</Text>
          <Text style={styles.label}>{offer.terms}</Text>
          <ActionButton
            label={offer.operation === 'activate' ? 'Подключить и получить код' : 'Отключить и получить код'}
            onPress={() => start(offer)}
            disabled={!canAct}
          />
        </View>
      ))}
      {payment && <ActionButton label={payment.label} onPress={() => pay(payment)} disabled={!canAct} />}
      {link && <ActionButton label={link.label} onPress={() => openLink(link)} disabled={!canAct} secondary />}
      {topics?.map(topic => (
        <ActionButton key={topic} label={topic} onPress={() => send(topic)} disabled={!canAct} secondary />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { alignSelf: 'flex-start', maxWidth: '94%', minWidth: '38%', gap: 8, padding: 13, borderRadius: 16, backgroundColor: '#FFFFFF' },
  user: { alignSelf: 'flex-end', backgroundColor: '#71310D' },
  text: { fontSize: 16, lineHeight: 23, color: '#251A14' },
  userText: { color: '#FFFFFF' },
  details: { gap: 8 },
  field: { gap: 2, paddingVertical: 4 },
  label: { fontSize: 14, color: '#635246' },
  value: { fontSize: 16, fontWeight: '700', color: '#251A14' },
});
