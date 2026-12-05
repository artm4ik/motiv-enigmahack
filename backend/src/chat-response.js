const streamType = 'application/x-ndjson';

function writeEvent(res, event) {
  if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(event) + '\n');
}

export async function sendChat(req, res, answer) {
  if (req.headers?.accept !== streamType) return res.json(await answer(() => {}));

  res.locals.chatStream = true;
  res.set('Content-Type', streamType + '; charset=utf-8');
  res.set('X-Accel-Buffering', 'no');
  res.flushHeaders();
  const result = await answer(stage => writeEvent(res, { type: 'progress', stage }));
  writeEvent(res, { type: 'result', result });
  res.end();
}

export function sendApiError(res, status, message) {
  if (!res.locals.chatStream) return res.status(status).json({ message });
  writeEvent(res, { type: 'error', status, message });
  res.end();
}
