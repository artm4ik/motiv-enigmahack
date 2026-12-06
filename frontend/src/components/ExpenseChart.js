import { View } from 'react-native';
import { Text, useAccess } from '../accessibility';
import { color, ui } from '../theme';

const money=n=>new Intl.NumberFormat('ru-RU',{style:'currency',currency:'RUB'}).format(n/100);
export default function ExpenseChart({chart}){
  const {settings}=useAccess();
  if(!chart||!Array.isArray(chart.points)||!chart.points.length)return <Text style={ui.muted}>Нет датированных операций для графика.</Text>;
  const peak=Math.max(1,...chart.points.map(x=>x.amount));
  return <View style={ui.card}>
    <Text accessibilityRole="header" style={ui.heading}>Расходы по дням</Text>
    <Text style={ui.muted}>Всего по доступным операциям: {money(chart.total)}</Text>
    {chart.points.map(({date,amount})=><View key={date} style={{gap:5}}>
      <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'space-between',gap:5}}>
        <Text style={ui.body}>{date}</Text><Text style={ui.heading}>{money(amount)}</Text>
      </View>
      <View accessible={false} style={{height:settings.largeTargets?24:14,backgroundColor:settings.contrast?'#333333':color.line,borderRadius:6,overflow:'hidden'}}>
        <View style={{height:'100%',width:(amount/peak*100)+'%',backgroundColor:settings.contrast?'#FFFFFF':color.orange}}/>
      </View>
    </View>)}
    {chart.undated>0&&<Text style={ui.muted}>Без подтверждённой даты: {money(chart.undated)} (не показаны на графике).</Text>}
    <Text style={ui.muted}>Только доступная детализация, не прогноз и не обязательно полный месяц.</Text>
  </View>;
}
