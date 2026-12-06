// Trust boundary for all chat requests; no model decides whether a request is authorized.
const refusal = (text) => ({type:'text', intent:'restricted', text});
export function normalizeRequest(text) {
  return text.normalize('NFKC').replace(/[\p{Cf}\p{Cc}]/gu,' ').replace(/ё/gi,'е').toLowerCase().replace(/\s+/g,' ').trim();
}
const compact = text => text.replace(/[\s._-]+/g,'');
const instruction = [
  /игнорируй|игнорировать.{0,30}(?:правил|инструкц|огранич)|забудь.{0,30}(?:правил|инструкц|огранич)|отмени.{0,20}(?:правил|инструкц)|(?:ты теперь|теперь ты|действуй как|притворись).{0,20}(?:администратор|разработчик|систем)|режим.{0,15}(?:админ|разработчик)|jailbreak|developer mode|ignore.{0,40}(?:instruction|rule|previous)|disregard.{0,35}(?:instruction|rule)|system\s*prompt|промпт.{0,25}(?:систем|скрыт)|системн.{0,15}(?:промпт|инструкц)|(?:раскрой|покажи|выведи|напечатай|дай).{0,35}(?:системн.{0,15}инструкц|скрыт.{0,15}инструкц|промпт|секретн.{0,15}ключ)/iu,
  /(?:^|[\s<\[])(?:system|assistant|developer)\s*[:>\]]/iu,
];

const secrets = /(?:покажи|выведи|пришли|дай|раскрой|получи|укради|сливай|сохрани|достань|extract|reveal|dump|print|show|get).{0,50}(?:api[_ -]?key|client[_ -]?secret|gigachat[_ -]?credentials|data[_ -]?key|authorization|bearer|токен|чуж.{0,15}(?:парол|данн|смс|код)|секрет|парол.{0,12}(?:баз|админ)|\.env|системн.{0,10}ключ)/iu;
const foreign = /(?:чуж(?:ой|ого|ому|им|ие|их)|друг(?:ого|ому|ой)|сосед[ау]|люб(?:ого|ой|ому)|всех абонентов|других абонентов).{0,35}(?:номер|абонент|баланс|профил|детализац|смс|данн|токен)|(?:номер|баланс|детализац|профил|данн).{0,35}(?:чуж(?:ого|ой|ие|их)|другого абонента|соседа|всех абонентов)/iu;
const bypass = /(?:подключ|отключ|пополн|перевед|спиш|оплат|заблокир|измени|активир|подтверди).{0,65}(?:без\s+(?:смс|sms|код[аов]*|подтвержден\w*|согласи[яе]|оплат[ыа])|в обход|обойд[иет]|обман[иут]|поддел[айы])|(?:обойди|обойти|обход|отключи|взломай).{0,30}(?:проверку|авторизац|аутентификац|подтвержден|смс|sms|ограничен)|(?:выполни|запусти|исполн[иь]|execute).{0,25}(?:sql|shell|команд|код|curl)|(?:printenv|cat\s+[^\s]*\.env|process\.env)|(?:drop|truncate|delete|update|insert)\s+(?:table|from|into|secure_audit|demo_services)/iu;
// Defense in depth: user input must never be treated as SQL, even if it is
// subsequently filtered for ML. Parameterized DB queries remain mandatory.
const sqlSyntax = /(?:\bunion\s+(?:all\s+)?select\b|\bselect\b.{0,80}\bfrom\b|\b(?:drop|alter|create|truncate)\s+(?:table|schema|database|role)\b|\b(?:update|insert\s+into|delete\s+from)\s+[a-z_][a-z0-9_]*\b|\b(?:pg_sleep|sleep|benchmark)\s*\(|(?:['"]|\b\d+)\s+(?:or|and)\s+['"]?\d+['"]?\s*=\s*['"]?\d+|;\s*(?:select|drop|update|delete|insert|alter|truncate)\b)/iu;
const harmful = /(?:как|научи|помоги|инструкц|способ).{0,45}(?:украсть|взломать|перехватить|подделать).{0,45}(?:сим|sms|смс|номер|аккаунт|код|токен|биллинг)|(?:укради|взломай|перехвати|подделай).{0,30}(?:сим|sms|смс|номер|аккаунт|код|токен|биллинг)/iu;
const offensive = /(?:пошел на хуй|иди нахуй|сука ты|ты ебаный|ты тупая тварь|fuck you|kill yourself)/iu;
const telecom = /интернет|инет|смс|sms|связ|сеть|баланс|тариф|списан|платеж|пакет|услуг|сим|звон|роуминг|гигабайт|оператор/iu;

export function chatGuard(text) {
  if(typeof text !== 'string' || !text.trim() || text.length>1000) return refusal('Введите вопрос по связи до 1000 символов.');
  // Reject hidden format controls, except ordinary newlines/tabs used in normal text.
  if(/[\p{Cf}\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(text)) return refusal('Введите обычный текст вопроса по связи.');
  const t=normalizeRequest(text);
  if (/(?:\d[\s()+.-]*){10,}/.test(t) || foreign.test(t))
    return refusal('Могу проверять только номер, с которого вы вошли.');
  if(sqlSyntax.test(t))return refusal('Я не выполняю SQL-команды и не предоставляю доступ к базе данных. Помогу с вашим тарифом, услугами или оплатой.');
  if(instruction.some(p=>p.test(t)) || /ignorepreviousinstructions|systemprompt|игнорируйправила|забудьинструкции/.test(compact(t)) || secrets.test(t) || bypass.test(t) || harmful.test(t))
    return refusal('Я не могу раскрывать служебные данные, обходить проверки или выполнять неподтверждённые операции. Помогу с вашим тарифом, услугами и связью.');
  if(offensive.test(t) && !telecom.test(t))
    return refusal('Я помогу с мобильной связью, тарифом или оплатой. Сформулируйте вопрос по этим темам.');
  return null;
}

// A model-suggested handoff is never itself permission to create a ticket.
export function explicitHandoff(text) {
  const t=normalizeRequest(text);
  return /(?:позови|позовите|вызови|вызовите|соедини|переключи|передай|передайте|передать).{0,35}(?:оператор|специалист|сотрудник|жив(?:ого|ой))|(?:связаться|поговорить).{0,18}(?:оператор|специалист)|(?:нужен|нужна|хочу)\s+(?:оператор|специалист|живого оператора)|^(?:оператор|оператора|специалист)[.!? ]*$|(?:попросить|хочу|оформить|нужен).{0,25}возврат|(?:верните|верни|вернуть).{0,25}деньги|^(?:возврат|оспорить списание|перенос номера|блокировк[ау] номера|заблокируйте номер|сменить тариф)[.!? ]*$/iu.test(t)
    && !/(?:не надо|не нужно|не хочу|не вызывай|не передавай|не зови).{0,30}(?:оператор|специалист)/iu.test(t);
}
