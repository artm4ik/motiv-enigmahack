import { StyleSheet, Text, View } from 'react-native';
import ActionButton from './ActionButton';
import { ServiceOffer } from './Overview';
import { color, ui } from '../theme';

const headings = { diagnostic: 'Диагностика интернета', charges: 'Списания', account: 'Ваш номер', handoff: 'Передача оператору' };

export default function Message({ entry, canAct, send, start, pay, openLink, checkPayment }) {
  const { text, user, fields, topics, offer, type } = entry;
  const replacesText = entry.explanation && (type === 'clarification' || entry.intent === 'off_topic');
  return (
    <View style={[styles.bubble, user && styles.user, type === 'welcome' && styles.welcome]}>
      {headings[type] && <Text style={ui.heading}>{headings[type]}</Text>}
      {entry.explanation && (replacesText || entry.explanation !== text) && <Text style={ui.body}>{entry.explanation}</Text>}
      {!replacesText && <Text style={[ui.body, user && styles.userText]}>{text}</Text>}
      {fields?.map(([label, value]) => (
        <View key={label} style={styles.field}>
          <Text style={ui.muted}>{label}</Text>
          <Text style={ui.heading}>{value}</Text>
        </View>
      ))}
      {offer && <ServiceOffer offer={offer} onAccept={start} disabled={!canAct} />}
      {entry.extraOffer && <ServiceOffer offer={entry.extraOffer} onAccept={start} disabled={!canAct} />}
      {entry.payment && <ActionButton label={entry.payment.label} onPress={()=>pay(entry.payment)} disabled={!canAct} />}
      {entry.link && <ActionButton label={entry.link.label} onPress={()=>openLink(entry.link.url)} disabled={!canAct} secondary />}
      {entry.receiptId && <ActionButton label="Проверить статус платежа" onPress={()=>checkPayment(entry.receiptId)} disabled={!canAct} secondary />}
      {topics?.map(topic => (
        <ActionButton key={topic} label={topic} onPress={() => send(topic)} disabled={!canAct} secondary />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bubble: { alignSelf: 'flex-start', width: '100%', gap: 10, padding: 14, borderRadius: 20, backgroundColor: color.paper, borderWidth: 1, borderColor: color.line },
  welcome: { borderLeftWidth: 3, borderLeftColor: color.orange },
  user: { alignSelf: 'flex-end', width: 'auto', maxWidth: '90%', backgroundColor: color.dark, borderColor: color.dark },
  userText: { color: color.ink },
  field: { gap: 3, borderTopWidth: 1, borderColor: color.line, paddingTop: 9 },
});
