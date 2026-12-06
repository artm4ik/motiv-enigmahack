import { readFileSync } from 'node:fs';
import { normalizeRequest } from './chat-guard.js';
import { rubles } from './billing/diagnostics.js';
const kb=JSON.parse(readFileSync(new URL('./motiv-public-knowledge.json',import.meta.url),'utf8'));
const topics=['Позови оператора'];
const disclaimer='Справочные данные для Свердловской области, проверены 06.12.2026. Цена и доступность для вашего номера могут отличаться; перед поездкой подтвердите условия у оператора.';
const money=value=>String(value).replace('.',',')+' ₽';
const reply=(intent,text,extra={})=>({type:'text',intent,text,...extra});
const domain=/интернет|инет|смс|sms|сим|esim|связ|сеть|тариф|роуминг|баланс|платеж|пополни|списан|расход|услуг|звон|оператор|гигабайт|пакет|оплат|volte|мега(байт|фон)|гб/iu;
export function isPersonalChat(text){
  const t=normalizeRequest(text);
  return !domain.test(t)&&/(?:как (?:(?:у тебя|у вас) )?дела|как (?:ты|вы) (?:себя чувствуешь|поживаешь|живешь)|давай(?:те)? (?:пообщаемся|поговорим|поболтаем|познакомимся|дружить)|(?:хочу|можно|будешь|можем).{0,30}(?:поговорить|поболтать|пообщаться|дружить|познакомиться)|расскажи о себе|ты (?:меня любишь|замужем|женат)|(?:ты|вы) кто|поговори со мной|поболтай со мной|личн.{0,10}(?:диалог|разговор)|^поговорим[?!. ]*$|^как жизнь[?!. ]*$|^как настроение[?!. ]*$|^что нового[?!. ]*$)/iu.test(t);
}
export function wantsExpenseGraph(text){
  return /(?:график|диаграмм|визуализ|графически).{0,40}(?:расход|трат|списан|затрат|истори.{0,10}платеж)|(?:расход|трат|списан|затрат).{0,40}(?:график|диаграмм|визуализ|графически)/iu.test(text);
}
export function expenseSeries(charges){
  if(!Array.isArray(charges))return null;
  const byDay=new Map();let undated=0,total=0;
  for(const row of charges){
    if(!Number.isSafeInteger(row?.amount)||row.amount<0)return null;
    total+=row.amount;if(!Number.isSafeInteger(total))return null;
    const date=typeof row.date==='string'?row.date.slice(0,10):'';
    const dt=/^\d{4}-\d{2}-\d{2}$/.test(date)?new Date(date+'T00:00:00Z'):null;
    if(!dt||!Number.isFinite(dt.getTime())||dt.toISOString().slice(0,10)!==date){undated+=row.amount;continue;}
    byDay.set(date,(byDay.get(date)||0)+row.amount);
  }
  return {points:[...byDay].sort((a,b)=>a[0].localeCompare(b[0])).map(([date,amount])=>({date,amount})),total,undated};
}
export function expenseReply(charges){
  const chart=expenseSeries(charges);
  if(!chart)return reply('charges','Детализация расходов сейчас недоступна.');
  if(!chart.points.length)return reply('charges',chart.total?'У операций нет подтверждённых дат; график построить нельзя.':'Нет списаний для графика.',{fields:[['Всего по доступным операциям',rubles(chart.total)]]});
  return reply('charges','Расходы по дням из доступной детализации. Это не прогноз и не обязательно полный месяц.',{expenseChart:chart});
}
export function publicReply(text,{roamingContext=false}={}){
  const t=normalizeRequest(text);
  if(isPersonalChat(t))return reply('off_topic','Я виртуальный помощник МОТИВ и не могу вести личные диалоги с абонентом. С удовольствием помогу с вопросами связи, тарифов, услуг или оплаты.');
  // A melody request is informational, not an instruction to play audio,
  // subscribe, or select a specific recording. The song catalog is not verified.
  if(/(?:гудок|гудки|гудка|гудков|мелоди[яиюе]).{0,30}(?:агутин|постав|установ|подключ|замен|выбрат)|(?:постав|установ|подключ|замен|выбрат).{0,30}(?:гудок|гудки|мелоди[яиюе])|агутин.{0,30}(?:гудок|гудки|мелоди[яиюе])/iu.test(t)&&/(?:гудок|гудки|гудка|гудков|мелоди[яиюе]|агутин)/iu.test(t)&&!/(?:не работает|не слыш|не могу|отключ|убрать|не хочу|списан|позови|оператор)/iu.test(t)){
    const service=kb.services.find(x=>x.name==='Вместо гудков');
    return reply('activate','Услуга «Вместо гудков» заменяет обычный сигнал ожидания мелодией. Наличие конкретной песни, включая композиции Агутина, и её отдельная стоимость в доступном каталоге не подтверждены. '+disclaimer+' Уточните мелодию и условия у оператора. Я ничего не подключал.',{fields:[['Услуга',service.name],['Справочная абонплата',service.price],['Наличие мелодии','Не подтверждено']],link:{label:'Официальные условия',url:kb.rules},topics});
  }
  const option=kb.services.find(x=>new RegExp(x.match,'iu').test(t));
  if(option&&!/отключ|не работает|не могу|не приход|не хочу|почему списал/iu.test(t)){
    return reply('roaming',option.description+' '+option.conditions+' '+disclaimer+' Подключение только через оператора.',{fields:[['Услуга',option.name],['Стоимость',option.price]],link:{label:'Официальные условия',url:kb.rules},topics});
  }
  if(/свой тариф.{0,8}вся россия|вся россия.{0,15}тариф/iu.test(t)&&!/(?:мой|у меня|подключ|перейти|сменить|списан)/iu.test(t)){
    const x=kb.tariffExamples[0];
    return reply('tariff',x.note+' '+disclaimer,{fields:[['Тариф',x.name],['Пакет',x.included],['Абонплата',x.price]],link:{label:'Пример условий (PDF)',url:x.url},topics});
  }
  if(/(?:какие|сколько стоит|стоимость|цена|список|доступные|новые|все|подобрать|выбрать|сравнить|предложи|покажи).{0,25}тариф|тариф.{0,20}(?:оператора|мотив)|свой тариф|вся россия|тарифы[?.! ]*$/iu.test(t)&&!/мой тариф|у меня|поменя|сменить|перейти на|списан|подключ|роуминг/iu.test(t)){
    return reply('tariff','У МОТИВ есть конструктор «Свой тариф»: можно выбирать объём интернета, минут, SMS и дополнительные опции. «Свой тариф Вся Россия» — отдельная тарифная линейка для поездок; доступность и состав проверяйте для своего региона. «Везде как дома» позволяет использовать оплаченный пакет ГБ в национальном роуминге по условиям опции. Точные актуальные предложения для новых и действующих абонентов различаются. '+disclaimer+' Ниже пример конфигурации, не универсальная цена.',{fields:kb.tariffExamples.map(x=>[x.name,x.included+' — '+x.price]),link:{label:'Официальные тарифы',url:kb.tariffs},topics:['Проверить мой тариф','Роуминг по России','Позови оператора']});
  }
  const countries=kb.countries.filter(x=>new RegExp(x.match,'iu').test(t));
  const country=countries.length===1?countries[0]:null;
  const aboutRoaming=/роуминг|за границ|за рубеж|в поездк|в путешеств|по россии|по рф|(?:сколько|стоимост|цен[аыу]|почем|почём).{0,35}(?:связ|интернет).{0,25}(?:в москв|в питер|в сочи|в петербург)/iu.test(t);
  const priceQuestion=/сколько|стоимост|цен[аыу]|тариф|почем|почём|дорог/iu.test(t);
  if(!aboutRoaming&&!(country&&(roamingContext||priceQuestion))&&!(roamingContext&&/^(?:а\s+)?(?:в\s+)?[а-я -]{2,45}[?!. ]*$/iu.test(t)&&!domain.test(t)))return null;
  if(/(?:не работает|пропал|не ловит|не регистр|не могу подключ|не приход|отключить|отключи|подключить|подключи|активир)/iu.test(t)&&!priceQuestion)return null;
  if(/(?:позови|позовите|вызови|связаться|поговорить).{0,25}оператор/iu.test(t))return null;
  if(countries.length>1&&aboutRoaming)return reply('roaming','Уточните одно направление, чтобы не смешивать условия разных стран.',{type:'clarification',topics:countries.map(x=>'Роуминг в '+x.name)});
  if(country){
    return reply('roaming','Цены по публичной таблице для направления «'+country.name+'». '+disclaimer+(country.note?' '+country.note:''),{fields:[['Входящие',money(country.incoming)+'/мин'],['Звонки в РФ',money(country.outRussia)+'/мин'],['Местные звонки',money(country.local)+'/мин'],['Исходящие SMS',money(country.sms)+'/шт.'],['Интернет',money(country.mb)+'/МБ']],link:{label:'Условия в '+country.name,url:country.url},topics});
  }
  if(/по россии|по рф|национальн|внутри россии|вся россия|в москв|в питер|в сочи|в петербург/iu.test(t)&&!(/за границ|международн|за рубеж/iu.test(t))){
    return reply('roaming','В поездках по России единая цена не гарантирована: условия зависят от домашнего тарифа, региона и сети. Примеры дополнительных пакетов по РФ для совместимых тарифов: '+disclaimer+' Пакеты могут активироваться и продлеваться автоматически при расходовании трафика; есть территориальные исключения.',{fields:kb.russia,link:{label:'Официальные условия пакетов',url:kb.rules},topics:['Какие тарифы Мотив','Позови оператора']});
  }
  if(!/за границ|международн|за рубеж/iu.test(t)&&/роуминг[?.! ]*$/iu.test(t)&&!roamingContext)return reply('roaming','Куда планируете поездку: по России или за границу? Цена зависит от направления и вашего тарифа.',{type:'clarification',topics:['Роуминг по России','Роуминг за границей','Позови оператора']});
  return reply('roaming','В международном роуминге цена зависит от страны, сети-партнёра и тарифа. Уточните страну поездки. В справочнике есть проверенные таблицы для Египта, Израиля и Абхазии. Для других направлений используйте официальный каталог или оператора; непроверенные цены я не называю. Перед поездкой проверьте доступность роуминга и отключите фоновую передачу данных до уточнения стоимости.',{type:'clarification',link:{label:'Роуминг МОТИВ',url:kb.official},topics:['Роуминг в Египте','Роуминг в Израиле','Роуминг в Абхазии','Роуминг по России','Позови оператора']});
}
