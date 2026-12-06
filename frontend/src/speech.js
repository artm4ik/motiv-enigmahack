// Speech recognition is an optional browser capability, not a local GigaChat model.
export function recognitionConstructor(host=globalThis){
  return host.SpeechRecognition||host.webkitSpeechRecognition||null;
}
export function startRecognition(host,{onText,onError,onEnd}){
  const C=recognitionConstructor(host);
  if(!C)throw new Error('В этом браузере голосовой ввод недоступен. Используйте клавиатуру или системную диктовку.');
  const engine=new C();
  engine.lang='ru-RU';engine.continuous=false;engine.interimResults=false;engine.maxAlternatives=1;
  let active=true;
  const finish=()=>{if(!active)return;active=false;onEnd();};
  engine.onresult=e=>{
    if(!active)return;
    const value=Array.from(e.results||[]).filter(r=>r.isFinal!==false).map(r=>r[0]?.transcript||'').join(' ').trim();
    if(value)onText(value.slice(0,1000));
  };
  engine.onerror=e=>{
    if(!active)return;
    const messages={'not-allowed':'Доступ к микрофону запрещён.','service-not-allowed':'Распознавание речи недоступно.','no-speech':'Речь не распознана. Попробуйте ещё раз.','audio-capture':'Микрофон недоступен.',network:'Сервис распознавания речи недоступен.'};
    if(e.error!=='aborted')onError(messages[e.error]||'Не удалось распознать речь.');
    finish();
  };
  engine.onend=finish;
  engine.start();
  return {stop(){if(active)engine.stop();},cancel(){if(!active)return;active=false;engine.abort();}};
}
export function speakText(host,text){
  if(!host.speechSynthesis||!host.SpeechSynthesisUtterance)return false;
  host.speechSynthesis.cancel();
  const utterance=new host.SpeechSynthesisUtterance(text.slice(0,3000));
  utterance.lang='ru-RU';
  host.speechSynthesis.speak(utterance);
  return true;
}
