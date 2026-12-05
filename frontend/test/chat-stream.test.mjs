import assert from 'node:assert/strict';
import test from 'node:test';
import { readChatStream } from '../src/chat-stream.js';

function stream(...events) {
  const encoded = new TextEncoder().encode(events.map(event => JSON.stringify(event)).join('\n') + '\n');
  return new ReadableStream({
    start(controller) {
      for (let offset = 0; offset < encoded.length; offset += 3) {
        controller.enqueue(encoded.slice(offset, offset + 3));
      }
      controller.close();
    },
  });
}

test('reads streaming steps and an UTF-8 reply split across chunks', async () => {
  const stages = [];
  const result = { intent: 'balance', text: 'Ваш баланс' };
  assert.deepEqual(await readChatStream(stream(
    { type: 'progress', stage: 'classifying' },
    { type: 'progress', stage: 'profile' },
    { type: 'result', result },
  ), stage => stages.push(stage)), result);
  assert.deepEqual(stages, ['classifying', 'profile']);
});

test('preserves session expiry errors and handles interrupted streams', async () => {
  await assert.rejects(readChatStream(stream(
    { type: 'error', status: 401, message: 'Сессия истекла.' },
  ), () => {}), { status: 401, message: 'Сессия истекла.' });
  await assert.rejects(readChatStream(stream(
    { type: 'progress', stage: 'classifying' },
  ), () => {}), { message: 'Ответ прервался. Попробуйте ещё раз.' });
});
