import { serviceCatalog } from './billing/demo.js';
import { kopecks } from './billing/stand.js';
import { rubles } from './billing/diagnostics.js';
import { normalizeRequest } from './chat-guard.js';

const categories = [
  {id:'limited',codes:[2027],pattern:/доступн.{0,10}интернет/iu, name:'Доступный интернет',about:'Режим ограниченного доступа. Перечень доступных ресурсов и условия зависят от действующей услуги.'},
  {id:'restart',codes:[1249],pattern:/перезагруз.{0,18}тариф|обновить пакет тарифа/iu,name:'Перезагрузка тарифа',about:'Досрочное обновление пакетов по условиям тарифа. Стоимость, остатки и дата следующего списания могут измениться.'},
  {id:'data',codes:[1740,3003],pattern:/\b\d+\s*(?:гб|gb)|пакет.{0,20}(?:интернет|гигабайт|трафик|гб|gb)|дополнител.{0,15}(?:интернет|трафик)|добав.{0,15}гигабайт/iu,name:'Дополнительный интернет-пакет',about:'Дополнительный объём мобильного трафика. Размер, срок действия, цена и порядок расходования зависят от конкретного пакета.'},
  {id:'mobile',codes:[1244],pattern:/мобильн.{0,12}интернет|(?:подключ|включ|активир).{0,15}интернет/iu,name:'Мобильный интернет',about:'Доступ к мобильной передаче данных в рамках тарифа; требуются подходящее устройство, покрытие и доступный трафик.'},
  {id:'esim',codes:[],pattern:/esim|е-?сим|электронн.{0,10}сим/iu,name:'eSIM',about:'Цифровой профиль SIM для совместимого телефона. Нужны поддержка оператора и устройства и выдача профиля после проверки владельца.'},
  {id:'volte',codes:[],pattern:/volte|волте|вольте/iu,name:'VoLTE',about:'Голосовые вызовы через LTE; требуется совместимость сети, SIM и телефона.'},
  {id:'wifi',codes:[],pattern:/vowifi|wi[- ]?fi.{0,15}звон|звон.{0,15}wi[- ]?fi/iu,name:'Звонки по Wi-Fi',about:'Обычные телефонные вызовы через Wi-Fi на совместимом устройстве при поддержке оператора.'},
  {id:'roaming',codes:[],pattern:/роуминг|за границ/iu,name:'Роуминг',about:'Связь вне домашней сети. Стоимость зависит от страны, сети-партнёра, тарифа и подключённого пакета.'},
  {id:'spam',codes:[],pattern:/антиспам|защит.{0,12}спам|блокир.{0,12}спам/iu,name:'Защита от спама',about:'Фильтрация нежелательных вызовов или сообщений; возможности и условия зависят от конкретной услуги.'},
  {id:'forward',codes:[],pattern:/переадрес/iu,name:'Переадресация',about:'Направление входящих вызовов на другой номер по выбранному условию. Тарификация зависит от оператора и тарифа.'},
  {id:'voice',codes:[],pattern:/голосов.{0,10}почт|автоответ/iu,name:'Голосовая почта',about:'Приём голосовых сообщений при недоступности абонента, если услуга поддерживается.'},
  {id:'caller',codes:[],pattern:/антиаон|определител.{0,10}номер/iu,name:'Определение номера',about:'Отображение или скрытие номера при звонках, если это поддерживает сеть и тариф.'},
  {id:'sms',codes:[],pattern:/пакет.{0,12}(?:sms|смс)|(?:sms|смс).{0,12}пакет/iu,name:'Пакет SMS',about:'Пакет обычных SMS. Количество, срок, направления и цена зависят от предложения.'},
  {id:'minutes',codes:[],pattern:/пакет.{0,12}минут|дополнител.{0,12}минут/iu,name:'Пакет минут',about:'Дополнительные минуты звонков; направления и срок действия определяются условиями тарифа.'}
];
const action = /подключ(?:ить|и|ите|ать|ай|аем)(?![а-я])|активир(?:овать|уй|уйте)|добав(?:ь|ить|ьте)|заказать|оформить|перезагруз(?:ить|и|ите)|(?:до)?купить|(?:хочу|нужен|нужна|нужно).{0,30}(?:услуг|пакет|роуминг|esim|е-?сим|volte|антиспам|переадрес)|(?:сколько стоит|условия|стоимость).{0,25}(?:подключ|услуг|пакет)/iu;

export function isServiceRequest(text) {
  const t=normalizeRequest(text);
  if(/(?:отключ|убрать|отмен|деактивир).{0,35}(?:услуг|пакет|интернет|подписк)|не\s+(?:хочу|надо|нужно)\s+подключ|не\s+(?:подключается|активируется)|не могу подключить|не получается подключить|не работает.{0,25}подключ|подключени.{0,25}(?:не работает|нестабиль|пропада|обрыв)|(?:мобильн.{0,10}|сотов.{0,10})данн|(?:настроить|подключить).{0,12}(?:wifi|wi-fi|вайфай)/iu.test(t))return false;
  if(/(?:купить|заказать|оформить)/iu.test(t)&&!/(?:услуг|пакет|тариф|гигабайт|гиги|гб|gb|сим|номер|подписк)/iu.test(t)&&!categories.some(c=>c.pattern.test(t)))return false;
  if(/(?:хочу|нужно|надо|нужен|дайте|докупить).{0,20}\d+\s*(?:гб|gb)/iu.test(t))return true;
  return action.test(t) && !/как.{0,15}подключить.{0,20}(?:к сети|ноутбук|телефон к|роутер к)/iu.test(t);
}
const safeText = (value,max=500) => typeof value==='string' ? value.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,max) : '';
const nameKey = x=>normalizeRequest(x).replace(/[^а-яa-z0-9]+/gu,' ').trim();
function matchName(text,name) {
  const q=' '+nameKey(text)+' ', n=nameKey(name);
  return n.length>=3 && q.includes(' '+n+' ');
}
export function demoServiceRows(billing) {
  return Object.entries(serviceCatalog).map(([id,s])=>({id:Number(id),name:s.name,priceKopecks:s.price,conditions:s.terms,active:billing.services.includes(Number(id)),canActivate:!billing.services.includes(Number(id))}));
}
export function liveServiceRows(profile) {
  if(!Array.isArray(profile?.available_services))return null;
  const rows=[],seen=new Set();
  for(const s of profile.available_services) {
    if(!s || typeof s!=='object')continue;
    const id=Number(s.id),name=safeText(s.name,120);
    if(!Number.isSafeInteger(id)||id<=0||!name||seen.has(id))continue;
    seen.add(id);
    let priceKopecks=null;
    try{const price=kopecks(s.price_rub);if(price>=0)priceKopecks=price;}catch{}
    rows.push({id,name,priceKopecks,conditions:safeText(s.conditions),period:safeText(s.period,120),
      active:typeof s.is_active==='boolean'?s.is_active:null,canActivate:typeof s.can_activate==='boolean'?s.can_activate:null});
  }
  return rows;
}

export function serviceFollowup(text) {
  const t=normalizeRequest(text);
  // Only short, recognizable service descriptions; unrelated questions
  // continue through normal routing. This context grants no action rights.
  return t.length<=100 && !/не работает|почему|сколько осталось|остаток|баланс|списали|не приход|не хочу|отключ|позови|оператор/iu.test(t)
    && categories.some(c=>c.pattern.test(t));
}

export function serviceConsultation(text, rows, demo=false) {
  const t=normalizeRequest(text);
  let category=categories.find(c=>c.pattern.test(t));
  let matches=Array.isArray(rows)?rows.filter(row=>matchName(t,row.name)):[];
  // Prefer the longest explicitly named service. Never pick an arbitrary package
  // on a generic request; multiple equally specific matches require clarification.
  if(matches.length>1) {
    matches=matches.filter(x=>!matches.some(y=>x!==y && nameKey(y.name)!==nameKey(x.name) && (' '+nameKey(y.name)+' ').includes(' '+nameKey(x.name)+' ')));
  }
  if(matches.length>1){
    return {type:'clarification',intent:'activate',text:'Вы указали несколько услуг. Уточните, какую из них обсудим первой. Я ничего не подключал.',topics:['Позови оператора']};
  }
  if(!matches.length && category && Array.isArray(rows)){
    // Only the known 3 GB alias maps to the specific 3 GB service.
    const specific=category.id!=='data'||/\b3\s*(?:гб|gb)/iu.test(t);
    if(specific)matches=rows.filter(x=>category.codes.includes(x.id));
  }
  if(matches.length===1){
    const row=matches[0];
    category=categories.find(c=>c.codes.includes(row.id))||category;
    const fields=[['Услуга',row.name],['Стоимость',Number.isSafeInteger(row.priceKopecks)&&row.priceKopecks>=0?rubles(row.priceKopecks):'Не подтверждена'],
      ['Условия',row.conditions||'Не указаны в каталоге']];
    if(row.period)fields.push(['Период',row.period]);
    fields.push(['Статус',row.active===true?'Уже подключена':row.active===false?'Не подключена':'Не подтверждён']);
    fields.push(['Доступность',row.active===true?'Уже активна':row.canActivate===true?'Доступна по каталогу':row.canActivate===false?'Подключение сейчас недоступно':'Требуется проверка оператора']);
    const ending=row.active===true?'Услуга уже активна; повторное подключение не требуется. Если есть вопросы по работе услуги, могу передать их оператору.':
      'Для подключения и подтверждения окончательных условий передам вопрос оператору по вашему согласию. Услуга пока не изменена.';
    return {type:'text',intent:'activate',text:(category?.about||'Условия услуги приведены в карточке.')+'\n'+ending,fields,topics:['Позови оператора'],checked:[demo?'Демо-каталог услуг':'Каталог услуг номера']};
  }
  if(category){
    const requested=category.id==='data'?/\b(\d{1,3})\s*(?:гб|gb)/iu.exec(t)?.[1]:null;
    const fields=[['Услуга',category.name],...(requested?[['Запрошенный объём',requested+' ГБ']]:[]),['Стоимость','Не подтверждена'],['Доступность','Требуется проверка оператора']];
    return {type:'text',intent:'activate',fields,text:category.name+'. '+category.about+'\n'+(matches.length>1?'Есть несколько вариантов. Уточните конкретный пакет.':rows===null?'Каталог сейчас недоступен.':'В каталоге номера нет однозначного подтверждения этой услуги.')+' Стоимость и доступность уточнит оператор. Я ничего не подключал.',topics:['Позови оператора']};
  }
  return {type:'clarification',intent:'activate',text:'Какую именно услугу хотите подключить? Назовите её или опишите, что вам нужно: дополнительный интернет, звонки, SMS, роуминг или другое. Я объясню условия, а для подключения предложу обратиться к оператору. Услуги пока не изменены.',topics:['Хочу подключить мобильный интернет','Хочу подключить пакет 3 ГБ','Хочу подключить роуминг','Позови оператора']};
}
