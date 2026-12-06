import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Linking, Platform, ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { request } from './api';
import { AccessibilityProvider, Text, TextInput, useAccess } from './accessibility';
import AccessPanel from './components/AccessPanel';
import VoiceInput from './components/VoiceInput';
import ActionButton from './components/ActionButton';
import FeedbackPressable from './components/FeedbackPressable';
import Message from './components/Message';
import Overview from './components/Overview';
import PageTransition from './components/PageTransition';
import { color, ui } from './theme';
import { takeWebViewToken } from './webview-token';

const tabs = [
  ['home', 'Главная', 'home-outline'], ['plan', 'Тариф', 'cellular-outline'],
  ['services', 'Услуги', 'grid-outline'], ['charges', 'Расходы', 'receipt-outline'],
  ['chat', 'Помощь', 'chatbubble-ellipses-outline'],
];
const welcome = {
  type: 'welcome',
  text: 'Здравствуйте! Я помогу проверить интернет, разобраться в списаниях или узнать условия подключения услуг.',
  topics: ['Не работает интернет', 'Проверить баланс', 'Почему списали деньги?', 'Хочу подключить услугу','Какие тарифы Мотив','Роуминг по России','Покажи график расходов'],
};
const chatStages = new Map([
  ['classifying', 'Определяю тему обращения…'],
  ['profile', 'Запрашиваю данные у Мотива…'],
  ['knowledge', 'Ищу ответ в базе знаний…'],
  ['handoff', 'Передаю результаты оператору…'],
  ['demo', 'Проверяю демонстрационные данные…'],
]);

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <SafeAreaView style={styles.safeArea}>
        <AccessibilityProvider><SubscriberApp /></AccessibilityProvider>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function SubscriberApp() {
  const [accounts, setAccounts] = useState([]);
  const [account, setAccount] = useState(null);
  const [choose, setChoose] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [mode, setMode] = useState(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const activeToken = useRef(null);
  const loginBusy = useRef(false);
  const [history, setHistory] = useState({});
  const [page, setPage] = useState('home');
  const [accessOpen,setAccessOpen]=useState(false);
  const {settings}=useAccess();

  function acceptAccount(record) {
    if(!record?.token) throw new Error('Сессия не получена.');
    activeToken.current=record.token;
    setHistory({});
    setAccount(record);
    setPage('home');
  }
  async function loadAccounts() {
    if(loginBusy.current) return;
    loginBusy.current=true;
    setLoadError('');
    let hostToken=null;
    if(Platform.OS==='web') {
      hostToken=takeWebViewToken(window.location,window.history);
    }
    try {
      const { accounts:records, mode:kind }=await request('/demo');
      setMode(kind==='stand'?'stand':'demo');
      if(kind==='stand') {
        if(hostToken) {
          const result=await request('/session',{data:{token:hostToken}});
          acceptAccount(result.account);
        }
        return;
      }
      if (!records?.length) throw new Error('Тестовые абоненты пока недоступны.');
      setAccounts(records);
      activeToken.current=records[0].token;
      setAccount(records[0]);
    } catch(cause) {setLoadError(cause.message);}
    finally {loginBusy.current=false;}
  }
  async function login() {
    if(loginBusy.current) return;
    loginBusy.current=true;
    setLoggingIn(true);
    setLoadError('');
    try {
      const result=await request('/login',{data:{username:username.trim(),password}});
      acceptAccount(result.account);
      setUsername('');
    } catch(cause) {setLoadError(cause.message);}
    finally {setPassword('');setLoggingIn(false);loginBusy.current=false;}
  }
  function expire(token) {
    if(activeToken.current!==token)return;
    activeToken.current=null;
    setAccount(null);setHistory({});setPage('home');setChoose(false);
    setLoadError('Сессия завершена. Войдите снова.');
  }
  async function logout() {
    if(!account)return;
    const token=account.token;
    try {await request('/logout',{token,data:{}});}
    catch(cause) {if(cause.status!==401){expire(token);setLoadError('Локальная сессия закрыта. Серверное завершение не подтверждено.');return;}}
    expire(token);
  }
  useEffect(()=>{loadAccounts();},[]);

  return (
    <KeyboardAvoidingView style={styles.shell} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.screen,settings.contrast&&{backgroundColor:'#000000'}]}>
        <View style={[styles.header,{flexWrap:'wrap'},settings.contrast&&{backgroundColor:'#000000',borderColor:'#FFFFFF'}]}>
          <Image accessibilityLabel="МОТИВ"
            source={require('../assets/motiv-logo.png')} style={styles.brandMark} />
          <ActionButton label="Доступность" secondary expanded={accessOpen} onPress={()=>setAccessOpen(v=>!v)} />
          {account && mode==='stand' && <ActionButton label="Выйти" onPress={logout} secondary />}
          {account && mode!=='stand' && <ActionButton label={choose ? 'Закрыть' : account.label + '  ▾'} onPress={() => setChoose(value => !value)} expanded={choose} secondary />}
        </View>
        {accessOpen&&<ScrollView style={{maxHeight:360}} contentContainerStyle={{padding:8}}><AccessPanel close={()=>setAccessOpen(false)}/></ScrollView>}
        {choose && mode!=='stand' && (
          <View style={styles.picker}>
            <Text style={ui.heading}>Тестовый абонент</Text>
            <View style={styles.choices}>
              {accounts.map(record => (
                <ActionButton key={record.id} label={record.id} selected={record.id === account?.id} secondary
                  onPress={() => { activeToken.current=record.token;setAccount(record); setChoose(false); }} />
              ))}
            </View>
          </View>
        )}
        {account ? (
          <Workspace key={account.token} account={account} mode={mode} onExpired={()=>expire(account.token)} page={page} go={setPage}
            messages={history[account.id] ?? [welcome]}
            append={entries => setHistory(previous => mode==='stand'&&activeToken.current!==account.token?previous:({
              ...previous, [account.id]: [...(previous[account.id] ?? [welcome]), ...entries],
            }))} />
        ) : (
          <View style={ui.content}>
            {mode==='stand' ? <>
              <Text style={ui.title}>Вход в Мотив</Text>
              <Text style={ui.muted}>Введите номер и пароль тестового абонента стенда.</Text>
              {loadError && <Text accessibilityRole="alert" style={ui.error}>{loadError}</Text>}
              <TextInput accessibilityLabel="Номер телефона" keyboardType="phone-pad" autoComplete="tel" value={username} onChangeText={setUsername} style={styles.input} placeholder="Номер телефона" placeholderTextColor={color.muted} editable={!loggingIn} />
              <TextInput accessibilityLabel="Пароль" secureTextEntry autoComplete="password" value={password} onChangeText={setPassword} style={styles.input} placeholder="Пароль" placeholderTextColor={color.muted} editable={!loggingIn} />
              <ActionButton label={loggingIn?'Вхожу…':'Войти'} onPress={login} disabled={loggingIn||!username.trim()||!password} />
            </> : loadError ? <>
              <Text accessibilityRole="alert" style={ui.error}>{loadError}</Text>
              <ActionButton label="Повторить подключение" onPress={loadAccounts} />
            </> : <ActivityIndicator accessibilityLabel="Загружаю приложение" color={color.orange} />}
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

function Workspace({ account, mode, onExpired, page, go, messages, append }) {
  const {settings}=useAccess();
  const [data, setData] = useState(null);
  const [dataError, setDataError] = useState('');
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [smsCode, setSmsCode] = useState('');
  const [error, setError] = useState('');
  const [retryText, setRetryText] = useState('');
  const [phone, setPhone] = useState(null);
  const [topup, setTopup] = useState('');
  const [demoReceipt, setDemoReceipt] = useState(null);
  const [topupNotice, setTopupNotice] = useState('');
  const inFlight = useRef(false);
  const overviewRequest = useRef(0);
  const scroll = useRef(null);

  function refresh() {
    const id = ++overviewRequest.current;
    setDataError('');
    request('/overview', { token: account.token }).then(value => {
      if (id === overviewRequest.current) setData(value);
    }).catch(cause => {
      if (id === overviewRequest.current) {if(mode==='stand'&&cause.status===401)onExpired();else setDataError(cause.message);}
    });
  }

  useEffect(()=>{refresh();}, []);
  useEffect(()=>{
    if(Platform.OS!=='web'||mode!=='stand')return;
    const visible=()=>{if(document.visibilityState==='visible')refresh();};
    window.addEventListener('focus',visible);
    document.addEventListener('visibilitychange',visible);
    return ()=>{window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);};
  },[]);
  useEffect(()=>{if(mode==='stand'&&page==='services')refresh();},[page]);

  async function run(label, action) {
    if (inFlight.current) return;
    inFlight.current = true;
    setStatus(label);
    setError('');
    try {
      await action();
    } catch (cause) {
      if(mode==='stand'&&cause.status===401)onExpired();else setError(cause.message);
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
      setRetryText(mode==='stand'?'':body);
      if (!retry) append([{ text: body, user: true }]);
      const answer = await request('/chat', {
        token: account.token,
        data: { text: body, ...(mode==='demo' && messages.at(-1)?.type==='clarification' && messages.at(-1)?.intent==='activate' ? {awaitingService:true} : {}), ...(mode==='demo' && messages.at(-1)?.intent==='roaming' ? {awaitingRoaming:true} : {}) },
        onProgress: stage => {
          const label = chatStages.get(stage);
          if (label) setStatus(label);
        },
      });
      append([answer]);
      setRetryText('');
    });
  }

  function start(offer) {
    if (challenge || inFlight.current) return;
    go('chat');
    setRetryText('');
    run('Запрашиваю SMS…', async () => {
      if(mode==='stand'&&!offer.offerId)throw new Error('Обновите предложение услуги.');
      let result;
      try {result = await request('/actions/start', {
        token: account.token, data: mode==='stand'?{offerId:offer.offerId,accepted:true}:{code:offer.code,operation:offer.operation,accepted:true},
      });} catch(cause) {if(mode==='stand')refresh();throw cause;}
      setPhone(null);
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
        setPhone(null);
        setSmsCode('');
        refresh();
      } catch (cause) {
        setSmsCode('');
        if (cause.code === 'challenge_closed' || (mode==='stand' && !['incorrect_code','retry_later'].includes(cause.code))) {setChallenge(null);setPhone(null);refresh();}
        throw cause;
      }
    });
  }

  function cancel() {
    if(!challenge)return;
    run('Отменяю запрос…',async()=>{
      await request('/actions/cancel',{token:account.token,data:{challengeId:challenge.challengeId}});
      setChallenge(null);setPhone(null);setSmsCode('');refresh();
    });
  }
  function phoneLink() {
    run('Открываю телефон…',async()=>{const result=await request('/phone-link',{token:account.token});setPhone(result.url);});
  }
  function openLink(url) {
    if(typeof url!=='string'||!url.startsWith('https://')){setError('Недопустимая ссылка.');return;}
    if(Platform.OS==='web')window.open(url,'_blank','noopener,noreferrer');
    else Linking.openURL(url).catch(()=>setError('Не удалось открыть ссылку.'));
  }
  function pay(offer) {
    if(challenge||inFlight.current||mode!=='stand')return;
    go('chat');
    run('Готовлю ссылку на оплату…',async()=>{
      const result=await request('/payment/link',{token:account.token,data:{offerId:offer.offerId,accepted:true}});
      append([{text:result.message,link:{label:'Открыть страницу оплаты',url:result.url},receiptId:result.receiptId}]);
    });
  }
  function openDemoTopup(offer) {
    if(mode!=='demo'||challenge||inFlight.current)return;
    setDemoReceipt(null);setTopupNotice('');setError('');
    setTopup(Number.isSafeInteger(offer?.amount)?(offer.amount/100).toFixed(2).replace('.',','):'');
    go('home');
  }
  function confirmDemo() {
    if(mode!=='demo'||!demoReceipt||inFlight.current||challenge)return;
    run('Зачисляю тестовое пополнение…',async()=>{
      const result=await request('/demo-payment/confirm',{token:account.token,data:{receiptId:demoReceipt.receiptId,accepted:true}});
      if(result.demo!==true||result.paymentStatus!=='paid')throw new Error('Демо-пополнение не подтверждено.');
      setDemoReceipt(null);setTopup('');
      setTopupNotice('Демо-пополнение зачислено: '+(result.amount/100).toFixed(2).replace('.',',')+' ₽. Реальные деньги не списаны.');
      refresh();
    });
  }
  function quote() {
    const match=/^(\d+)(?:[.,](\d{1,2}))?$/.exec(topup.trim());
    const amount=match?Number(match[1])*100+Number((match[2]||'').padEnd(2,'0')):NaN;
    if(!Number.isSafeInteger(data?.paymentLimit)||!Number.isSafeInteger(amount)||amount<100||amount>1500000||amount>data.paymentLimit){setDataError('Введите корректную сумму в пределах доступного лимита.');return;}
    if(mode==='demo'){
      setTopupNotice('');setDataError('');
      run('Готовлю демо-платёж…',async()=>{
        const result=await request('/demo-payment/quote',{token:account.token,data:{amount}});
        if(result.demo!==true||result.amount!==amount||!result.receiptId)throw new Error('Не удалось создать демо-платёж.');
        setDemoReceipt(result);
      });
      return;
    }
    go('chat');
    run('Проверяю сумму…',async()=>{
      const payment=await request('/payment/quote',{token:account.token,data:{amount}});
      append([{text:'Подтвердите сумму. Оплату вы выполните самостоятельно.',payment}]);
      setTopup('');
    });
  }
  function checkPayment(receiptId) {
    run('Проверяю платёж…',async()=>{
      const result=await request('/payment/status',{token:account.token,data:{receiptId}});
      append([{text:result.status==='paid'?'Платёж зачислен.':result.status==='pending'?'Платёж ещё не оплачен.':'Срок ссылки истёк.'}]);
      refresh();
    });
  }

  return (
    <>
      <PageTransition page={page} forceReduceMotion={settings.reduceMotion}>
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
                <Message key={index} entry={entry} canAct={!status && !challenge} send={send} start={start} pay={pay} openDemoTopup={mode==='demo'?openDemoTopup:undefined} openLink={openLink} checkPayment={checkPayment} />
              ))}
              {status && <View style={ui.row}><ActivityIndicator color={color.orange} />
                <Text accessibilityLiveRegion="polite" style={ui.muted}>{status}</Text></View>}
              {error && !challenge && <View style={ui.card}>
                <Text accessibilityRole="alert" style={ui.error}>{error}</Text>
                {retryText && <ActionButton label="Повторить запрос" onPress={() => send(retryText, true)} secondary />}
              </View>}
            </ScrollView>
            <View style={[styles.composer,settings.contrast&&{backgroundColor:'#000000',borderColor:'#FFFFFF'}]}>
              {challenge ? (
                <>
                  <Text accessibilityRole="header" style={ui.heading}>Код для услуги «{challenge.offer.name}»</Text>
                  <Text style={ui.muted}>{challenge.message}</Text>
                  {challenge.virtualPhoneAvailable && <ActionButton label={phone?'Открыть виртуальный телефон':'Получить ссылку на SMS'} onPress={()=>phone?openLink(phone):phoneLink()} disabled={Boolean(status)} secondary />}
                  {error && <Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
                  <TextInput accessibilityLabel="Код из SMS" keyboardType="number-pad" autoComplete="sms-otp"
                    maxLength={6} value={smsCode} editable={!status}
                    onChangeText={value => setSmsCode(value.replace(/[^0-9]/g, ''))} placeholderTextColor={color.muted} placeholder="6 цифр" style={styles.input} />
                  <View style={ui.row}>
                    <ActionButton label="Подтвердить" onPress={confirm} disabled={Boolean(status) || smsCode.length !== 6} />
                    <ActionButton label="Отмена" secondary disabled={Boolean(status)}
                      onPress={cancel} />
                  </View>
                </>
              ) : (<>
                <VoiceInput disabled={Boolean(status)} onText={value=>setText(value)}/>
                <View style={ui.row}>
                  <TextInput accessibilityLabel="Сообщение" maxLength={1000} value={text} onChangeText={setText}
                    placeholderTextColor={color.muted} placeholder="Напишите вопрос" style={[styles.input, styles.flex]} onSubmitEditing={() => send(text)} editable={!status} />
                  <ActionButton label="Отправить" onPress={() => send(text)} disabled={Boolean(status) || !text.trim()} />
                </View>
              </>)}
            </View>
          </>
        ) : (
          <ScrollView key={page} style={styles.scroll} contentContainerStyle={ui.content}>
            <Overview page={page} data={data} go={go} ask={send} start={start} disabled={Boolean(status||challenge)} />
            {mode==='demo'&&page==='home'&&data&&<View style={ui.card}>
              <Text style={ui.heading}>Пополнить баланс</Text>
              <Text style={ui.muted}>Демонстрационная оплата · реальные деньги не списываются</Text>
              {topupNotice&&<Text accessibilityLiveRegion="polite" style={ui.body}>{topupNotice}</Text>}
              {demoReceipt?<View style={ui.card}>
                <Text accessibilityRole="header" style={ui.heading}>Демо-оплата</Text>
                <Text style={ui.body}>К зачислению: {(demoReceipt.amount/100).toFixed(2).replace('.',',')} ₽</Text>
                <Text style={ui.muted}>Это заглушка платёжной страницы. Реквизиты карты не нужны. Нажмите «Оплатил», чтобы зачислить сумму на тестовый баланс.</Text>
                <ActionButton label="Оплатил" onPress={confirmDemo} disabled={Boolean(status||challenge)} />
                <ActionButton label="Отмена" secondary disabled={Boolean(status)} onPress={()=>{setDemoReceipt(null);setError('');}} />
              </View>:<>
                <TextInput accessibilityLabel="Сумма пополнения в рублях" keyboardType="decimal-pad" maxLength={8} value={topup} onChangeText={value=>{setTopup(value);setTopupNotice('');setError('');}} editable={!status&&!challenge} style={styles.input} placeholder="Сумма в ₽ (1–15 000)" placeholderTextColor={color.muted}/>
                <View style={ui.row}>{[100,300,500].map(amount=><ActionButton key={amount} label={amount+' ₽'} secondary disabled={Boolean(status||challenge)} onPress={()=>{setTopup(String(amount));setTopupNotice('');setError('');}} />)}</View>
                <ActionButton label="Пополнить" onPress={quote} disabled={Boolean(status||challenge)||!topup.trim()}/>
              </>}
              {status&&<Text accessibilityLiveRegion="polite" style={ui.muted}>{status}</Text>}
              {error&&<Text accessibilityRole="alert" style={ui.error}>{error}</Text>}
            </View>}
            {mode==='stand'&&page==='home'&&data?.proactive&&<View style={ui.card}><Text style={ui.muted}>{data.proactive}</Text><ActionButton label="Проверить баланс" onPress={()=>send('Проверить баланс')} secondary /></View>}
            {mode==='stand'&&page==='home'&&Number.isSafeInteger(data?.paymentLimit)&&data.paymentLimit>=100&&<View style={ui.card}>
              <Text style={ui.heading}>Пополнить баланс</Text>
              <Text style={ui.muted}>Доступный лимит: {data.paymentLimit/100} ₽</Text>
              <TextInput accessibilityLabel="Сумма пополнения в рублях" keyboardType="decimal-pad" value={topup} onChangeText={setTopup} style={styles.input} placeholder="Сумма в ₽" placeholderTextColor={color.muted} />
              <ActionButton label="Проверить сумму" onPress={quote} disabled={Boolean(status||challenge)||!topup.trim()} />
            </View>}
            {dataError ? <View style={ui.card}>
              <Text accessibilityRole="alert" style={ui.error}>{dataError}</Text>
              <ActionButton label="Обновить данные" onPress={refresh} secondary />
            </View> : !data && <ActivityIndicator accessibilityLabel="Загружаю данные" color={color.orange} />}
          </ScrollView>
        )}
      </PageTransition>
      <View accessibilityRole="tablist" accessibilityLabel="Разделы приложения" style={[styles.nav,settings.largeText&&{flexWrap:'wrap'},settings.contrast&&{backgroundColor:'#000000',borderColor:'#FFFFFF'}]}>
        {tabs.map(([id, label, icon]) => (
          <FeedbackPressable key={id} accessibilityRole="tab" accessibilityLabel={label}
            accessibilityState={{ selected: page === id, disabled: Boolean(challenge || status) }}
            disabled={Boolean(challenge || status)} onPress={() => go(id)}
            style={[styles.tab, settings.largeText&&{flexBasis:100}, settings.largeTargets&&{minHeight:64}, page === id && styles.selected]}>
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
