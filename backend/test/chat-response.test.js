import assert from 'node:assert/strict';
import test from 'node:test';
import { sendApiError, sendChat } from '../src/chat-response.js';

function response() {
  return {
    locals: {}, events: [], headers: {},
    set(name, value) { this.headers[name] = value; },
    flushHeaders() { this.flushed = true; },
    write(line) { this.events.push(JSON.parse(line)); },
    end() { this.writableEnded = true; },
    json(payload) { this.payload = payload; },
  };
}

const request = { headers: { accept: 'application/x-ndjson' } };

test('sends a progress event without waiting for the result and preserves JSON clients', async () => {
  const res = response();
  const { promise, resolve } = Promise.withResolvers();
  const sending = sendChat(request, res, async progress => {
    progress('profile');
    return promise;
  });
  assert.equal(res.flushed, true);
  assert.equal(res.headers['X-Accel-Buffering'], 'no');
  assert.deepEqual(res.events, [{ type: 'progress', stage: 'profile' }]);
  const result = { intent: 'balance' };
  resolve(result);
  await sending;
  assert.deepEqual(res.events.at(-1), { type: 'result', result });
  assert.equal(res.writableEnded, true);
  const legacy = response();
  await sendChat({ headers: { accept: 'application/json' } }, legacy, async progress => {
    progress('profile');
    return result;
  });
  assert.deepEqual(legacy.payload, result);
  assert.equal(legacy.flushed, undefined);
});

test('reports an error after headers have already been sent', async () => {
  const res = response();
  await assert.rejects(sendChat(request, res, () => { throw new Error('test'); }), { message: 'test' });
  sendApiError(res, 401, 'Сессия истекла.');
  assert.deepEqual(res.events, [{ type: 'error', status: 401, message: 'Сессия истекла.' }]);
  assert.equal(res.writableEnded, true);
});
