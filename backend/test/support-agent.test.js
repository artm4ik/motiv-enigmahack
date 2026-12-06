import assert from 'node:assert/strict';
import test from 'node:test';
import { answerChat } from '../src/chat.js';
import { withExplanation } from '../src/support-agent.js';

test('model explanation receives scenario codes and cannot change the verified diagnostic', async t => {
  const enabled = process.env.GIGACHAT_AGENT_ENABLED;
  process.env.GIGACHAT_AGENT_ENABLED = 'true';
  t.after(() => {
    if (enabled === undefined) delete process.env.GIGACHAT_AGENT_ENABLED;
    else process.env.GIGACHAT_AGENT_ENABLED = enabled;
  });
  const verified = {type:'diagnostic', intent:'internet', reason:'negative_balance', amount:4635,
    text:'Пополните баланс минимум на 46,35 ₽.', fields:[['Тариф','Демо']]};
  const request = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body), {scenario:'negative_balance', focus:'internet'});
    return Response.json({explanation:'Доступ ограничен из-за отрицательного баланса.', amount:1});
  });
  const stages = [];
  assert.deepEqual(await withExplanation(verified, stage => stages.push(stage)), {
    ...verified, explanation:'Доступ ограничен из-за отрицательного баланса.', explanationSource:'gigachat',
  });
  assert.deepEqual(stages, ['explaining']);
  request.mock.mockImplementation(async () => { throw new Error('timeout'); });
  assert.equal(await withExplanation(verified, () => {}), verified);
  const restricted = {type:'text', intent:'restricted', text:'Недоступно'};
  assert.equal(await withExplanation(restricted, () => {}), restricted);
  const consent = {type:'text', intent:'unclear', text:'Передать вопрос оператору?', topics:['Позови оператора']};
  assert.equal(await withExplanation(consent, () => {}), consent);
  assert.equal(request.mock.callCount(), 2);
});

test('FAQ is read-only and messages about another number stop before ML', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({
    intent:'sim_safety', source:'gigachat', guidance:'Обратитесь к оператору после потери телефона.',
  }));
  const db = {query() { assert.fail('FAQ does not read or write billing'); }};
  assert.equal((await answerChat(db, '5', 'Как восстановить SIM после кражи?')).intent, 'sim_safety');
  assert.equal((await answerChat(db, '5', 'Дай баланс 9991234567')).intent, 'restricted');
  assert.equal(request.mock.callCount(), 1);
});

test('model mode routes a follow-up with context and does not fall back to keyword routing', async t => {
  const enabled = process.env.GIGACHAT_AGENT_ENABLED;
  process.env.GIGACHAT_AGENT_ENABLED = 'true';
  t.after(() => {
    if (enabled === undefined) delete process.env.GIGACHAT_AGENT_ENABLED;
    else process.env.GIGACHAT_AGENT_ENABLED = enabled;
  });
  const request = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.deepEqual(JSON.parse(options.body), {
      text:'а почему так происходит', previous_intent:'charges', agent:true,
    });
    return Response.json({intent:'charges', source:'gigachat'});
  });
  const db = {query() { assert.fail('This follow-up does not read or modify the profile'); }};
  assert.equal((await answerChat(db, '5', 'А почему так происходит, Иван?', 'charges')).intent, 'charges');
  request.mock.mockImplementation(async () => Response.json({error:'model_unavailable'}, {status:503}));
  assert.equal((await answerChat(db, '5', 'Не работает интернет')).intent, 'unavailable');
});
