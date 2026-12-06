import test from 'node:test';
import assert from 'node:assert/strict';
import { recognitionConstructor, startRecognition, speakText } from '../src/speech.js';
test('speech adapter requires supported browser and only returns editable transcript',()=>{
  assert.equal(recognitionConstructor({}),null);
  assert.throws(()=>startRecognition({},{}),/недоступен/);
  let instance,words=[],errors=[],ends=0;
  class MockRecognition {
    constructor(){instance=this;}
    start(){this.started=true;}
    stop(){this.onend();}
    abort(){this.aborted=true;}
  }
  const control=startRecognition({webkitSpeechRecognition:MockRecognition},{onText:x=>words.push(x),onError:x=>errors.push(x),onEnd:()=>ends++});
  assert.equal(instance.lang,'ru-RU');assert.equal(instance.started,true);
  instance.onresult({results:[Object.assign([{transcript:'проверить баланс'}],{isFinal:true})]});
  assert.deepEqual(words,['проверить баланс']);assert.deepEqual(errors,[]);
  control.stop();assert.equal(ends,1);
  instance.onresult({results:[[{transcript:'late'}]]});assert.equal(words.length,1);
});
test('speech cancellation discards late results; errors do not expose raw data',()=>{
  let engine,errors=[],end=0,text=[];
  class R{constructor(){engine=this;}start(){}abort(){this.onend();}}
  const handle=startRecognition({SpeechRecognition:R},{onText:x=>text.push(x),onError:x=>errors.push(x),onEnd:()=>end++});
  handle.cancel();engine.onresult({results:[[{transcript:'ignored'}]]});assert.deepEqual(text,[]);
  startRecognition({SpeechRecognition:R},{onText:x=>text.push(x),onError:x=>errors.push(x),onEnd:()=>end++});
  engine.onerror({error:'not-allowed'});assert.deepEqual(errors,['Доступ к микрофону запрещён.']);assert.equal(end,1);
  assert.equal(speakText({},'text'),false);
});
