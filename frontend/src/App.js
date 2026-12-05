import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { request } from './api';
import ActionButton from './components/ActionButton';
import FeedbackPressable from './components/FeedbackPressable';
import Message from './components/Message';
import Overview from './components/Overview';
import PageTransition from './components/PageTransition';
import { color, ui } from './theme';

const tabs = [
  ['home', 'Главная', 'home-outline'], ['plan', 'Тариф', 'cellular-outline'],
  ['services', 'Услуги', 'grid-outline'], ['charges', 'Расходы', 'receipt-outline'],
  ['chat', 'Помощь', 'chatbubble-ellipses-outline'],
];
const welcome = {
  type: 'welcome',
  text: 'Здравствуйте! Я помогу проверить интернет, разобраться в списаниях или управлять услугами.',
  topics: ['Не работает интернет', 'Проверить баланс', 'Почему списали деньги?'],
};

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <SafeAreaView style={styles.safeArea}>
        <SubscriberApp />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function SubscriberApp() {
  const [accounts, setAccounts] = useState([]);
  const [account, setAccount] = useState(null);
  const [choose, setChoose] = useState(false);
  const [loadError, setLoadError] = useState('');

  function loadAccounts() {
    setLoadError('');
    request('/demo').then(({ accounts: records }) => {
      if (!records?.length) throw new Error('Тестовые абоненты пока недоступны.');
      setAccounts(records);
      setAccount(records[0]);
    }).catch(cause => setLoadError(cause.message));
  }

  useEffect(loadAccounts, []);
  const [history, setHistory] = useState({});
  const [page, setPage] = useState('home');

  return (
    <KeyboardAvoidingView style={styles.shell} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" />
      <View style={styles.screen}>
        <View style={styles.header}>
          <Image accessibilityLabel="МОТИВ"
            source={require('../assets/motiv-logo.png')} style={styles.brandMark} />
          {account && <ActionButton label={choose ? 'Закрыть' : account.label + '  ▾'} onPress={() => setChoose(value => !value)} expanded={choose} secondary />}
        </View>
        {choose && (
          <View style={styles.picker}>
            <Text style={ui.heading}>Тестовый абонент</Text>
            <View style={styles.choices}>
              {accounts.map(record => (
                <ActionButton key={record.id} label={record.id} selected={record.id === account?.id} secondary
                  onPress={() => { setAccount(record); setChoose(false); }} />
              ))}
            </View>
          </View>
        )}
        {account ? (
          <Workspace key={account.id} account={account} page={page} go={setPage}
            messages={history[account.id] ?? [welcome]}
            append={entries => setHistory(previous => ({
              ...previous, [account.id]: [...(previous[account.id] ?? [welcome]), ...entries],
            }))} />
        ) : (
          <View style={ui.content}>
            {loadError ? <>
              <Text accessibilityRole="alert" style={ui.error}>{loadError}</Text>
              <ActionButton label="Повторить подключение" onPress={loadAccounts} />
            </> : <ActivityIndicator accessibilityLabel="Загружаю тестовых абонентов" color={color.orange} />}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Workspace({ account, page, go, messages, append }) {
  const [data, setData] = useState(null);
  const [dataError, setDataError] = useState('');
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [smsCode, setSmsCode] = useState('');
  const [error, setError] = useState('');
  const [retryText, setRetryText] = useState('');
  const inFlight = useRef(false);
  const overviewRequest = useRef(0);
  const scroll = useRef(null);

  function refresh() {
    const id = ++overviewRequest.current;
    setDataError('');
    request('/overview', { token: account.token }).then(value => {
      if (id === overviewRequest.current) setData(value);
    }).catch(cause => {
      if (id === overviewRequest.current) setDataError(cause.message);
    });
  }

  useEffect(refresh, []);

  async function run(label, action) {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus(label);
    setError('');
    try {
      await action();
    } catch (cause) {
      setError(cause.message);
    } finally {
      inFlight.current = false;
      setStatus('');
    }
  }

  function send(input, retry = false) {
    const body = input.trim();
    if (!body || challenge || inFlight.current) return;
    go('chat');
    run('Проверяю данные…', async () => {
      setText('');
      setRetryText(body);
      if (!retry) append([{ text: body, user: true }]);
      const answer = await request('/chat', { token: account.token, data: { text: body } });
      append([answer]);
      setRetryText('');
    });
  }

  function start(offer) {
    if (challenge || inFlight.current) return;
    go('chat');
    setRetryText('');
    run('Запрашиваю SMS…', async () => {
      const result = await request('/actions/start', {
        token: account.token, data: { code: offer.code, operation: offer.operation, accepted: true },
      });
      setChallenge({ ...result, offer });
      setSmsCode('');
    });
  }

  function confirm() {
    if (!challenge || smsCode.length !== 6) return;
    run('Проверяю SMS-код…', async () => {
      try {
        const { message } = await request('/actions/confirm', {
          token: account.token, data: { challengeId: challenge.challengeId, smsCode },
        });
        append([{ text: message }]);
        setChallenge(null);
        setSmsCode('');
        refresh();
      } catch (cause) {
        setSmsCode('');
        if (cause.code === 'challenge_closed') setChallenge(null);
        throw cause;
      }
    });
  }

  return (
    <>
      <PageTransition page={page}>
        {page === 'chat' ? (
          <>
            <View style={[styles.chatTitle, ui.between]}>
              <View>
                <Text accessibilityRole="header" style={ui.title}>Помощь</Text>
                <Text style={ui.muted}>Ассистент Мотива</Text>
              </View>
              <Image accessible={false} source={require('../assets/support-assistant.png')} style={styles.assistant} />
            </View>
            <ScrollView ref={scroll} style={styles.scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={ui.content}
              onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
              {messages.map((entry, index) => (
                <Message key={index} entry={entry} canAct={!status && !challenge} send={send} start={start} />
              ))}
              {status && <View style={ui.row}><ActivityIndicator color={color.orange} />
                <Text accessibilityLiveRegion="polite" style={ui.muted}>{status}</Text></View>}
              {error && !challenge && <View style={ui.card}>
                <Text accessibilityRole="alert" style={ui.error}>{error}</Text>
                {retryText && <ActionButton label="Повторить запрос" onPress={() => send(retryText, true)} secondary />}
              </View>}
            </ScrollView>
            <View style={styles.composer}>
              {challenge ? (
                <>
                  <Text accessibilityRole="header" style={ui.heading}>Код для услуги «{challenge.offer.name}»</Text>
                  <Text style={ui.muted}>{challenge.message}</Text>
                  {error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
                  <TextInput accessibilityLabel="Код из SMS" keyboardType="number-pad" autoComplete="sms-otp"
                    maxLength={6} value={smsCode} editable={!status}
                    onChangeText={value => setSmsCode(value.replace(/[^0-9]/g, ''))} placeholderTextColor={color.muted} placeholder="6 цифр" style={styles.input} />
                  <View style={ui.row}>
                    <ActionButton label="Подтвердить" onPress={confirm} disabled={Boolean(status) || smsCode.length !== 6} />
                    <ActionButton label="Отмена" secondary disabled={Boolean(status)}
                      onPress={() => { setChallenge(null); setSmsCode(''); setError(''); }} />
                  </View>
                </>
              ) : (
                <View style={ui.row}>
                  <TextInput accessibilityLabel="Сообщение" maxLength={1000} value={text} onChangeText={setText}
                    placeholderTextColor={color.muted} placeholder="Напишите вопрос" style={[styles.input, styles.flex]} onSubmitEditing={() => send(text)} editable={!status} />
                  <ActionButton label="Отправить" onPress={() => send(text)} disabled={Boolean(status) || !text.trim()} />
                </View>
              )}
            </View>
          </>
        ) : (
          <ScrollView key={page} style={styles.scroll} contentContainerStyle={ui.content}>
            <Overview page={page} data={data} go={go} ask={send} start={start} />
            {dataError ? <View style={ui.card}>
              <Text accessibilityRole="alert" style={ui.error}>{dataError}</Text>
              <ActionButton label="Обновить данные" onPress={refresh} secondary />
            </View> : !data && <ActivityIndicator accessibilityLabel="Загружаю данные" color={color.orange} />}
          </ScrollView>
        )}
      </PageTransition>
      <View accessibilityRole="tablist" accessibilityLabel="Разделы приложения" style={styles.nav}>
        {tabs.map(([id, label, icon]) => (
          <FeedbackPressable key={id} accessibilityRole="tab" accessibilityLabel={label}
            accessibilityState={{ selected: page === id, disabled: Boolean(challenge || status) }}
            disabled={Boolean(challenge || status)} onPress={() => go(id)}
            style={[styles.tab, page === id && styles.selected]}>
            <Ionicons name={icon} size={21} color={page === id ? color.orange : color.muted} accessible={false} />
            <Text style={[styles.tabLabel, page === id && styles.selectedLabel]}>{label}</Text>
          </FeedbackPressable>
        ))}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: color.canvas },
  shell: { flex: 1, backgroundColor: color.canvas, alignItems: 'center' },
  screen: { flex: 1, minHeight: 0, width: '100%', maxWidth: 480, backgroundColor: color.base },
  header: { ...ui.between, minHeight: 65, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: color.paper, borderBottomWidth: 1, borderColor: color.line },
  brandMark: { width: 126, height: 26, resizeMode: 'contain' },
  picker: { gap: 8, padding: 14, backgroundColor: color.paper, borderBottomWidth: 1, borderColor: color.line },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  chatTitle: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 4 },
  assistant: { width: 62, height: 62, resizeMode: 'contain' },
  scroll: { flex: 1, minHeight: 0 },
  composer: { gap: 8, padding: 12, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.paper },
  input: { minHeight: 46, minWidth: 0, paddingHorizontal: 12, borderRadius: 13, borderWidth: 1, borderColor: color.line,
    backgroundColor: color.base, color: color.ink, fontSize: 16 },
  flex: { flex: 1 },
  nav: { flexDirection: 'row', backgroundColor: color.paper, borderWidth: 1, borderColor: color.line, marginHorizontal: 12, marginTop: 4, marginBottom: 10, borderRadius: 22, padding: 5, gap: 2 },
  tab: { flex: 1, minWidth: 0, minHeight: 50, alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 5, borderRadius: 15 },
  selected: { backgroundColor: color.peach },
  tabLabel: { fontSize: 12, fontWeight: '700', color: color.muted, textAlign: 'center' },
  selectedLabel: { color: color.orange },
});
