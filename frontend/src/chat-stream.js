export const chatStreamType = 'application/x-ndjson';

const invalidStream = () => new Error('Ответ прервался. Попробуйте ещё раз.');

export async function readChatStream(body, onProgress) {
  const reader = body?.getReader();
  if (!reader) throw invalidStream();
  const decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw invalidStream();
      pending += decoder.decode(value, { stream: true });

      let end = pending.indexOf('\n');
      while (end !== -1) {
        const line = pending.slice(0, end);
        pending = pending.slice(end + 1);
        if (line.length > 128 * 1024) throw invalidStream();
        let event;
        try { event = JSON.parse(line); } catch { throw invalidStream(); }

        if (event?.type === 'progress' && typeof event.stage === 'string') {
          onProgress(event.stage);
        } else if (event?.type === 'result' && typeof event.result?.intent === 'string') {
          return event.result;
        } else if (event?.type === 'error' && Number.isInteger(event.status) && typeof event.message === 'string') {
          throw Object.assign(new Error(event.message), { status: event.status });
        } else {
          throw invalidStream();
        }
        end = pending.indexOf('\n');
      }
      if (pending.length > 128 * 1024) throw invalidStream();
    }
  } finally {
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
