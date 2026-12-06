import { readFileSync } from 'node:fs';
const lex = JSON.parse(readFileSync(new URL('./support-lexicon.json', import.meta.url), 'utf8'));
const aliases = new Map(lex.aliases);
const canonical = new Set(aliases.values());
const exact = new Set(lex.exact);
const knowledge = JSON.parse(readFileSync(new URL('./support-knowledge.json', import.meta.url), 'utf8'));

// Return only fixed, reviewed vocabulary, never unmatched user words.
export function supportWord(word) {
  word = word.toLowerCase().replaceAll('ё', 'е');
  if (canonical.has(word)) return word;
  if (aliases.has(word)) return aliases.get(word);
  return lex.aliases.find(([prefix]) => !exact.has(prefix) && word.startsWith(prefix))?.[1] ?? '';
}

export function isSupportIntent(intent) {
  return typeof intent === 'string' && Object.hasOwn(knowledge, intent);
}

export function supportReply(intent) {
  if (!isSupportIntent(intent)) return null;
  const item = knowledge[intent];
  return { type: 'text', intent, text: item.text, topics: [...item.topics],
    link: { label: 'Инструкция / официальный сайт', url: item.source },
    checked: ['Локальный справочник'] };
}
