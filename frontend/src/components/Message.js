import { Platform, StyleSheet, View } from 'react-native';
import { useEffect, useState } from 'react';
import { Text, useAccess } from '../accessibility';
import { speakText } from '../speech';
import ExpenseChart from './ExpenseChart';
import ActionButton from './ActionButton';
import { ServiceOffer } from './Overview';
import { color, ui } from '../theme';

const headings = { diagnostic: 'Диагностика интернета', charges: 'Списания', account: 'Ваш номер', handoff: 'Передача оператору' };

export default function Message({ entry, canAct, send, start, pay, openDemoTopup, openLink, checkPayment }) {
  const {settings}=useAccess();
  const [speechNotice,setSpeechNotice]=useState('');
  useEffect(()=>()=>{if(Platform.OS==='web')globalThis.speechSynthesis?.cancel();},[]);
  const { text, user, fields, topics, offer, type } = entry;
  return (
    <View style={[styles.bubble, user && styles.user, type === 'welcome' && styles.welcome, settings.contrast&&{backgroundColor:'#000000',borderColor:'#FFFFFF',borderWidth:2}]}>
      {headings[type] && <Text style={ui.heading}>{headings[type]}</Text>}
      <Text style={[ui.body, user && styles.userText]}>{text}</Text>
      {fields?.map(([label, value]) => (
        <View key={label} style={styles.field}>
          <Text style={ui.muted}>{label}</Text>
          <Text style={ui.heading}>{value}</Text>
        </View>
      ))}
      {entry.expenseChart && <ExpenseChart chart={entry.expenseChart}/>}
      {!user&&settings.readAloud&&<><ActionButton label="Озвучить ответ" secondary onPress={()=>{const spoken=[text,...(fields||[]).map(([k,v])=>k+': '+v),...(entry.expenseChart?.points||[]).map(p=>p.date+': '+p.amount/100+' рублей')].join('. ');try{setSpeechNotice(Platform.OS==='web'&&speakText(globalThis,spoken)?'':'Озвучивание недоступно. Используйте системный экранный диктор.');}catch{setSpeechNotice('Не удалось озвучить ответ. Используйте системный экранный диктор.');}}}/>{Platform.OS==='web'&&<ActionButton label="Остановить озвучивание" secondary onPress={()=>globalThis.speechSynthesis?.cancel()}/>}{speechNotice&&<Text accessibilityLiveRegion="polite" style={ui.muted}>{speechNotice}</Text>}</>}
      {offer && <ServiceOffer offer={offer} onAccept={start} disabled={!canAct} />}
      {entry.extraOffer && <ServiceOffer offer={entry.extraOffer} onAccept={start} disabled={!canAct} />}
      {entry.demoTopup && openDemoTopup && <ActionButton label={entry.demoTopup.label} onPress={()=>openDemoTopup(entry.demoTopup)} disabled={!canAct} />}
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
