import { throttle } from './security.js';

const faq = new Set(['dispute_help', 'sim_safety', 'payment_help', 'apn_help']);
const scenarios = new Set(['account', 'charges', 'service']);
const generationBudget = new Map();

export async function callMl(path, payload) {
  const url = process.env.ML_URL || 'http://127.0.0.1:8000';
  const response = await fetch(new URL(path, url), {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload),
    redirect: 'error',
    signal: AbortSignal.timeout(4200),
  });
  return response.ok ? response.json() : null;
}

export function faqReply(classified) {
  if (classified?.source !== 'examples' || !faq.has(classified.intent) ||
      typeof classified.guidance !== 'string' || classified.guidance.length > 400) return null;
  return {type: 'text', intent: classified.intent, text: classified.guidance,
    topics: ['Позови оператора']};
}

export async function withExplanation(result, progress) {
  if (process.env.GIGACHAT_AGENT_ENABLED !== 'true') return result;
  const scenario = result.type === 'diagnostic' ? result.reason :
    scenarios.has(result.type) ? result.type :
      faq.has(result.intent) ? result.intent : result.intent === 'unclear' ? 'unclear' : null;
  if (!scenario || !throttle(generationBudget, 'process', 30)) return result;
  try {
    progress('explaining');
    const data = await callMl('/explain', {scenario, focus: result.focus ?? result.intent});
    if (typeof data?.explanation === 'string' && data.explanation.trim() && data.explanation.length <= 300) {
      return {...result, explanation: data.explanation, explanationSource: 'gigachat'};
    }
  } catch {
    // The verified answer is already available if the model fails.
  }
  return result;
}
