export function normalizeCardSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('pt-BR').trim();
}

// Stable semantic colors, independent of amount, date or ordering.
export function cardCategoryTone(category: string | undefined): string {
  const name = normalizeCardSearch(category ?? '');
  if (!name) return 'neutral';
  if (/^(mercado|supermercado)s?$/.test(name)) return 'market';
  if (/^alimentacao$/.test(name)) return 'food';
  if (/^presentes?$/.test(name)) return 'gift';
  if (/^saude$/.test(name)) return 'health';
  if (/^bens e aquisicoes$/.test(name)) return 'goods';
  if (/^(veiculos|combustivel|combustiveis)$/.test(name)) return 'vehicle';
  if (/^lazer$/.test(name)) return 'leisure';
  if (/^moradia$/.test(name)) return 'home';
  if (/^emprestimos?$/.test(name)) return 'loan';
  if (/^assinaturas?$/.test(name)) return 'subscription';
  if (/^vestuario$/.test(name)) return 'clothing';
  if (/^cuidados pessoais$/.test(name)) return 'care';
  if (/^(acertos pessoais|taxas|juros|outros)$/.test(name)) return 'neutral';
  const palette=['market','food','health','goods','vehicle','leisure','home','loan','subscription','clothing','care'];
  const hash=Array.from(name).reduce((n,ch)=>(Math.imul(n,31)+ch.charCodeAt(0))>>>0,0);
  return palette[hash%palette.length] ?? 'neutral';
}
