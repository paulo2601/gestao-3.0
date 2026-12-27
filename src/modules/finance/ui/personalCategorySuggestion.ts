export type PersonalEntryType = 'expense' | 'income';
export type PersonalCategoryHistory = { description: string; categoryId: string; entryType: PersonalEntryType };
type Category = { id: string; name: string };

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, ' ').trim();

// Only infer category, never a payment account, amount, responsible person or schedule.
// History is provided in newest-first order, and categories have already been scoped.
export function suggestPersonalCategory(description: string, entryType: PersonalEntryType, history: readonly PersonalCategoryHistory[], categories: readonly Category[]): string {
  const query = normalize(description);
  if (query.length < 3) return '';
  const allowed = new Set(categories.map(c => c.id));
  const candidates = history.filter(h => h.entryType === entryType && allowed.has(h.categoryId));
  const exact = candidates.find(h => normalize(h.description) === query);
  if (exact) return exact.categoryId;
  const byName = categories.filter(c => normalize(c.name) === query);
  if (byName.length === 1) return byName[0]!.id;
  const partial = candidates.filter(h => {
    const text = normalize(h.description);
    return text.startsWith(query) || (' ' + text).includes(' ' + query);
  });
  const ids = new Set(partial.map(h => h.categoryId));
  if (ids.size === 1) return partial[0]!.categoryId;

  // Conservative defaults, only if the corresponding active category already exists.
  const aliases = entryType === 'expense' ? [
    { words: /\b(cafe|padaria|almoco|jantar|lanche|restaurante|lanchonete|pizzaria)\b/, names: ['alimentacao'] },
    { words: /\b(combustivel|gasolina|etanol|diesel|abastecimento)\b/, names: ['combustivel', 'combustiveis', 'veiculos'] },
  ] : [];
  const matches = aliases.filter(a => a.words.test(query));
  if (matches.length !== 1) return '';
  for (const name of matches[0]!.names) {
    const match = categories.filter(c => normalize(c.name) === name);
    if (match.length === 1) return match[0]!.id;
  }
  return '';
}
