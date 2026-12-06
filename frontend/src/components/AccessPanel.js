import { View } from 'react-native';
import { Text, useAccess } from '../accessibility';
import ActionButton from './ActionButton';
import { ui } from '../theme';
const options=[['largeText','Крупный текст'],['largeTargets','Крупные кнопки'],['contrast','Высокий контраст'],['reduceMotion','Без анимации'],['readAloud','Озвучивание ответов']];
export default function AccessPanel({close}){
  const {settings,toggle}=useAccess();
  return <View style={ui.card}>
    <Text accessibilityRole="header" style={ui.heading}>Специальные возможности</Text>
    <Text style={ui.muted}>Включайте настройки независимо друг от друга. Озвучивание запускается отдельной кнопкой и может использовать системный сервис речи.</Text>
    {options.map(([key,label])=><ActionButton key={key} label={label+' · '+(settings[key]?'Вкл':'Выкл')} selected={settings[key]} secondary onPress={()=>toggle(key)}/>)}
    <ActionButton secondary label="Закрыть настройки" onPress={close}/>
  </View>;
}
