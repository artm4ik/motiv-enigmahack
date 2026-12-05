import { StyleSheet, Text, View } from 'react-native';
import ActionButton from './ActionButton';
import { ServiceOffer } from './Overview';
import { color, ui } from '../theme';

const headings = { diagnostic: 'Диагностика интернета', charges: 'Списания', account: 'Ваш номер', handoff: 'Передача оператору' };

export default function Message({ entry, canAct, send, start }) {
  const { text, user, fields, topics, offer, type } = entry;
  return (
    <View style={[styles.bubble, user && styles.user, type === 'welcome' && styles.welcome]}>
      {headings[type] && <Text style={ui.heading}>{headings[type]}</Text>}
      <Text style={[ui.body, user && styles.userText]}>{text}</Text>
      {fields?.map(([label, value]) => (
        <View key={label} style={styles.field}>
          <Text style={ui.muted}>{label}</Text>
          <Text style={ui.heading}>{value}</Text>
        </View>
      ))}
      {offer && <ServiceOffer offer={offer} onAccept={start} disabled={!canAct} />}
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
