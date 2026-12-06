import { createContext, useContext, useState } from 'react';
import { StyleSheet, Text as NativeText, TextInput as NativeInput } from 'react-native';
import { color } from './theme';

const initial={largeText:false,largeTargets:false,contrast:false,reduceMotion:false,readAloud:false};
const Settings=createContext({settings:initial,toggle:()=>{}});
export function AccessibilityProvider({children}){
  const [settings,setSettings]=useState(initial);
  const toggle=key=>{if(Object.hasOwn(initial,key))setSettings(s=>({...s,[key]:!s[key]}));};
  return <Settings.Provider value={{settings,toggle}}>{children}</Settings.Provider>;
}
export function useAccess(){return useContext(Settings);}
function adjusted(style,settings,input=false){
  const flat=StyleSheet.flatten(style)||{};
  const change={};
  if(settings.largeText){
    change.fontSize=Math.ceil((flat.fontSize||16)*1.3);
    if(flat.lineHeight)change.lineHeight=Math.ceil(flat.lineHeight*1.3);
  }
  if(settings.contrast){
    change.color=flat.color===color.onAccent?'#000000':'#FFFFFF';
    if(input){change.backgroundColor='#000000';change.borderColor='#FFFFFF';change.borderWidth=2;}
  }
  if(input&&settings.largeTargets)change.minHeight=64;
  return change;
}
export function Text({style,...props}){
  const {settings}=useAccess();
  return <NativeText {...props} style={[style,adjusted(style,settings)]}/>;
}
export function TextInput({style,placeholderTextColor,...props}){
  const {settings}=useAccess();
  return <NativeInput {...props} placeholderTextColor={settings.contrast?'#FFFFFF':placeholderTextColor} style={[style,adjusted(style,settings,true)]}/>;
}
