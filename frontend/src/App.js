import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { request } from './api';
import ActionButton from './components/ActionButton';
import Message from './components/Message';

const welcome = { text: 'Чем могу помочь?', topics: ['Не работает интернет', 'Проверить баланс', 'Почему списали деньги?'] };

export default function App() {
  const [accounts, setAccounts] = useState([]);
  const [mode, setMode] = useState(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [account, setAccount] = useState(null);
  const [messages, setMessages] = useState([welcome]);
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [smsCode, setSmsCode] = useState('');
  const [error, setError] = useState('');
  const scroll = useRef(null);
  const inFlight = useRef(false);

  function loadAccounts() {
    setError('');
    setStatus('Загружаю тестовых абонентов…');
    request('/demo')
      .then(async ({ accounts: records, mode: serverMode }) => {
        setAccounts(records);
        setMode(serverMode || 'demo');
        setAccount(records[0] ?? null);
        if (serverMode === 'stand' && Platform.OS === 'web' && typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          const token = url.searchParams.get('token');
          if (token) {
            url.searchParams.delete('token');
            window.history.replaceState(null, '', url.pathname + url.search + url.hash);
            const { account: record } = await request('/session', { data: { token } });
            await enterAccount(record);
          }
        }
      })
      .catch(cause => setError(cause.message))
      .finally(() => setStatus(''));
  }

  useEffect(loadAccounts, []);

  async function enterAccount(record) {
    setAccount(record);
    setPassword('');
    setUsername('');
    setMessages([welcome]);
    const profile = await request('/profile', { token: record.token });
    setMessages([{ text: 'Ваш баланс', fields: [['Баланс', profile.balance], ['Тариф', profile.tariff],
      ['Следующее списание', profile.nextCharge]] }, ...(profile.proactive ? [{text:profile.proactive,topics:['Проверить баланс']}] : []), welcome]);
  }

  async function signIn() {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus('Вхожу в приложение…'); setError('');
    try {
      const { account: record } = await request('/login', { data: { username, password } });
      await enterAccount(record);
    } catch (cause) { setError(cause.message); }
    finally { setPassword(''); setStatus(''); inFlight.current = false; }
  }

  function signOut() {
    run('Завершаю сеанс…', async token => {
      await request('/logout', { token, data: {} });
      setAccount(null); setMessages([welcome]); setChallenge(null); setSmsCode(''); setText('');
    });
  }

  function selectAccount(selected) {
    setAccount(selected);
    setMessages([welcome]);
    setText('');
    setError('');
    setChallenge(null);
    setSmsCode('');
  }

  async function run(message, operation) {
    if (!account || inFlight.current) return;
    inFlight.current = true;
    setStatus(message);
    setError('');
    try {
      await operation(account.token);
    } catch (cause) {
      if (mode === 'stand' && cause.status === 401) { setAccount(null); setMessages([welcome]); setChallenge(null); setSmsCode(''); setText(''); }
      setError(cause.message);
    } finally {
      inFlight.current = false;
      setStatus('');
    }
  }

  function send(input) {
    const body = input.trim();
    if (!body) return;
    run('Проверяю данные…', async token => {
      setText('');
      setMessages(previous => [...previous, { text: body, user: true }]);
      const answer = await request('/chat', { token, data: { text: body } });
      setMessages(previous => [...previous, answer]);
    });
  }

  function start(offer) {
    run('Запрашиваю код…', async token => {
      const { challengeId, message } = await request('/actions/start', {
        token, data: { code: offer.code, operation: offer.operation, offerId: offer.offerId, accepted: true },
      });
      setChallenge({ challengeId, message });
      setSmsCode('');
    });
  }

  function openLink(link) {
    run('Открываю ссылку…', async () => {
      if (!link || typeof link.url !== 'string' || !link.url.startsWith('https://')) throw new Error('Ссылка недоступна.');
      await Linking.openURL(link.url);
    });
  }

  function pay(payment) {
    run('Создаю ссылку на оплату…', async token => {
      const result = await request('/payment/link', { token, data: { offerId: payment.offerId, accepted: true } });
      setMessages(previous => [...previous, { text: result.message, link: { label: 'Перейти к оплате', url: result.url } }]);
    });
  }

  function phone() {
    run('Открываю виртуальный телефон…', async token => {
      const { url } = await request('/phone-link', { token });
      if (!url.startsWith('https://')) throw new Error('Ссылка недоступна.');
      await Linking.openURL(url);
    });
  }

  function cancel() {
    if (mode !== 'stand') { setChallenge(null); setSmsCode(''); setError(''); return; }
    run('Отменяю запрос…', async token => {
      await request('/actions/cancel', { token, data: { challengeId: challenge.challengeId } });
      setChallenge(null); setSmsCode('');
    });
  }

  function confirm() {
    run('Проверяю код…', async token => {
      const { message } = await request('/actions/confirm', {
        token, data: { challengeId: challenge.challengeId, smsCode },
      });
      setMessages(previous => [...previous, { text: message }]);
      setChallenge(null);
      setSmsCode('');
    });
  }

  const disabled = !account || Boolean(status);
  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.screen}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={styles.title}>Поддержка Мотива</Text>
          <Text style={styles.subtitle}>{mode === 'stand' ? (account ? 'Ваш номер' : 'Вход в приложение') : 'Тестовый абонент'}</Text>
          {mode === 'stand' && account ? <ActionButton label="Выйти" onPress={signOut} disabled={Boolean(status)} secondary /> : null}
          <View style={styles.accounts}>
            {accounts.map(record => (
              <ActionButton key={record.id} label={record.id} selected={record.id === account?.id} secondary
                onPress={() => selectAccount(record)} disabled={Boolean(status)} />
            ))}
          </View>
        </View>
        <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.messages}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}>
          {messages.map((entry, index) => (
            <Message key={index} entry={entry} canAct={!disabled && !challenge} send={send} start={start} pay={pay} openLink={openLink} />
          ))}
          {status ? <View style={styles.progress}><ActivityIndicator color="#893407" /><Text accessibilityLiveRegion="polite">{status}</Text></View> : null}
          {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : null}
          {!account && !status && mode !== 'stand' ? <ActionButton label="Подключиться снова" onPress={loadAccounts} secondary /> : null}
        </ScrollView>
        <View style={styles.composer}>
          {mode === 'stand' && !account ? (
            <>
              <TextInput accessibilityLabel="Номер абонента" keyboardType="number-pad" maxLength={11}
                value={username} onChangeText={value => setUsername(value.replace(/[^0-9]/g, ''))} placeholder="Номер абонента" style={styles.input} />
              <TextInput accessibilityLabel="Пароль" secureTextEntry value={password}
                onChangeText={setPassword} placeholder="Пароль" style={styles.input} />
              <ActionButton label="Войти" onPress={signIn} disabled={Boolean(status) || username.length < 10 || !password} />
            </>
          ) : challenge ? (
            <>
              <Text>{challenge.message}</Text>
              {mode === 'stand' ? <ActionButton label="Открыть SMS" onPress={phone} disabled={disabled} secondary /> : null}
              <TextInput accessibilityLabel="Код из SMS" keyboardType="number-pad" maxLength={6} value={smsCode}
                onChangeText={value => setSmsCode(value.replace(/[^0-9]/g, ''))} placeholder="Код из SMS" style={styles.input} />
              <View style={styles.actions}>
                <ActionButton label="Подтвердить" onPress={confirm} disabled={disabled || smsCode.length !== 6} />
                <ActionButton label="Отмена" onPress={cancel} disabled={disabled} secondary />
              </View>
            </>
          ) : (
            <View style={styles.actions}>
              <TextInput accessibilityLabel="Сообщение" maxLength={1000} value={text} onChangeText={setText}
                placeholder="Напишите вопрос" style={styles.input} onSubmitEditing={() => send(text)} editable={!disabled} />
              <ActionButton label="Отправить" onPress={() => send(text)} disabled={disabled || !text.trim()} />
            </View>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F3E9DF', alignItems: 'center' },
  screen: { flex: 1, width: '100%', maxWidth: 480, backgroundColor: '#FBF7F1' },
  header: { gap: 7, padding: 15, backgroundColor: '#FFFFFF' },
  title: { color: '#251A14', fontSize: 23, fontWeight: '800' },
  subtitle: { color: '#635246', fontSize: 13 },
  accounts: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  messages: { gap: 11, padding: 14 },
  progress: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  error: { color: '#8D241B', fontSize: 15 },
  composer: { gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: '#E8D9CA', backgroundColor: '#FFFFFF' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  input: { flex: 1, minHeight: 44, paddingHorizontal: 10, backgroundColor: '#FCF8F3', borderWidth: 1, borderColor: '#DAC8B9', borderRadius: 10, color: '#251A14', fontSize: 16 },
});
