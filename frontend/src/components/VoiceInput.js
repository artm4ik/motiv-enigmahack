import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Text } from '../accessibility';
import { ui } from '../theme';
import ActionButton from './ActionButton';
import { recognitionConstructor, startRecognition } from '../speech';

export default function VoiceInput({disabled,onText}){
  const [consent,setConsent]=useState(false),[listening,setListening]=useState(false),[notice,setNotice]=useState('');
  const active=useRef(null);
  const supported=Platform.OS==='web'&&Boolean(recognitionConstructor(globalThis));
  useEffect(()=>()=>{active.current?.cancel();},[]);
  useEffect(()=>{if(disabled&&active.current){active.current.cancel();active.current=null;setListening(false);}},[disabled]);
  function start(){
    if(disabled||active.current)return;
    setNotice('');
    try{
      active.current=startRecognition(globalThis,{onText:value=>{onText(value);setNotice('Текст распознан. Проверьте его и нажмите «Отправить».');},onError:setNotice,onEnd:()=>{active.current=null;setListening(false);}});
      setListening(true);
    }catch(e){setNotice(e.message||'Не удалось включить микрофон.');}
  }
  if(!supported)return <Text style={ui.muted}>Голосовой ввод недоступен в этом браузере. Можно использовать диктовку системной клавиатуры.</Text>;
  return <View style={{gap:6}}>
    {!consent?<ActionButton secondary label="Голосовой ввод" disabled={disabled} onPress={()=>setConsent(true)}/>:<>
      <Text style={ui.muted}>Речь распознаёт браузер; звук может передаваться его поставщику. Не диктуйте пароли, SMS-коды и персональные данные. Запись начинается только по кнопке.</Text>
      <View style={{flexDirection:'row',flexWrap:'wrap',gap:6}}>
        <ActionButton label={listening?'Остановить запись':'Начать запись'} onPress={()=>listening?active.current?.stop():start()} disabled={disabled}/>
        <ActionButton secondary label="Закрыть" onPress={()=>{active.current?.cancel();active.current=null;setListening(false);setConsent(false);setNotice('');}}/>
      </View>
    </>}
    {notice&&<Text accessibilityLiveRegion="polite" style={ui.muted}>{notice}</Text>}
  </View>;
}
