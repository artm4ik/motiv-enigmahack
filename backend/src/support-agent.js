import { classifyInput, throttle } from './security.js';

const faq = new Set(['dispute_help', 'sim_safety', 'payment_help', 'apn_help']);
const scenarios = new Set(['account', 'charges', 'service']);
const generationBudget = new Map();
const routingBudget = new Map();
const services = new Map([['mobile_data', 1244], ['limited_data', 2027], ['extra_data', 1740], ['restart_plan', 1249]]);

export const agentEnabled = () => process.env.GIGACHAT_AGENT_ENABLED === 'true';
export const selectedService = (route, demo) =>
  demo && route?.service === 'extra_data' ? 3003 : services.get(route?.service);
export const modelUnavailable = () => ({
  type:'text', intent:'unavailable', text:'GigaChat сейчас недоступен. Попробуйте ещё раз.',
});

export async function classifySupport(text, previousIntent, demo = false) {
  const agent = agentEnabled();
  const input = agent || !demo ? classifyInput(text) : text;
  if (agent && !throttle(routingBudget, 'process', 30)) return null;
  try {
    const result = await callMl('/classify', {text: input || 'уточнить вопрос', previous_intent: previousIntent, agent});
    return agent && result?.source !== 'gigachat' ? null : result;
  } catch {
    return null;
  }
}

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
  if (!['examples', 'gigachat'].includes(classified?.source) || !faq.has(classified.intent) ||
      typeof classified.guidance !== 'string' || classified.guidance.length > 400) return null;
  return {type: 'text', intent: classified.intent, text: classified.guidance,
    topics: ['Позови оператора']};
}

export async function withExplanation(result, progress, question) {
  if (!agentEnabled()) return result;
  const scenario = result.type === 'diagnostic' ? result.reason :
    scenarios.has(result.type) ? result.type :
      faq.has(result.intent) || ['off_topic', 'roaming', 'settings'].includes(result.intent) ? result.intent :
        result.type === 'clarification' ? 'unclear' : null;
  if (!scenario || !throttle(generationBudget, 'process', 30)) return result;
  try {
    progress('explaining');
    const data = await callMl('/explain', {scenario, focus: result.focus ?? result.intent,
      question: typeof question === 'string' ? classifyInput(question) : undefined});
    if (typeof data?.explanation === 'string' && data.explanation.trim() && data.explanation.length <= 300) {
      return {...result, explanation: data.explanation, explanationSource: 'gigachat'};
    }
  } catch {
    // The verified answer is already available if the model fails.
  }
  return result;
}
