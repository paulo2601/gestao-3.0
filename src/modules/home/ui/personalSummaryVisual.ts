export type PersonalSummaryVisual='card'|'work'|'home'|'fitness'|'health'|'food'|'market'|'car'|'internet'|'energy'|'loan'|'shopping'|'income'|'expense';
const normalize=(v:string)=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
export function classifyPersonalSummary(description:string,category:string|null|undefined,sourceKind:string,entryType:'income'|'expense'):PersonalSummaryVisual {
 const name=normalize(description),cat=normalize(category??'');
 if(sourceKind==='card_statement'||/\bFATURA\b|\bCARTAO DE CREDITO\b/.test(name))return 'card';
 function match(v:string):PersonalSummaryVisual|undefined{
  if(/\bDN\b|APARTAMENTO|CONDOMINIO|ALUGUEL|MORADIA|HABITACAO|IPTU|\bCASA\b|IMOVEL/.test(v))return 'home';
  if(/\bCARRO\b|AUTOMOVEL|VEICUL|LICENCIAMENTO|DETRAN|IPVA|COMBUSTIVEL|GASOLINA|\bUBER\b|TRANSPORTE|\bMOTO\b/.test(v))return 'car';
  if(/EMPRESTIMO|FINANCIAMENTO|CONSIGNADO|PARCELAMENTO/.test(v))return 'loan';
  if(/SALARIO|DECIMO|FERIAS|TRABALHO/.test(v))return 'work';
  if(/ACADEMIA|SMART FIT|FITNESS/.test(v))return 'fitness';
  if(/FARMACIA|MEDIC|SAUDE|DENTISTA/.test(v))return 'health';
  if(/RESTAURANTE|COZINHA|LANCH|REFEICAO/.test(v))return 'food';
  if(/MERCADO|ALIMENT|ACOGUE|PADARIA/.test(v))return 'market';
  if(/\b(?:VIVO|CLARO|TIM|INTERNET|TELEFONE|WIFI|COMUNICACAO)\b/.test(v))return 'internet';
  if(/ENERGIA|ELETRIC|CPFL/.test(v))return 'energy';
  if(/COMPRA|VESTUARIO|AQUISICO/.test(v))return 'shopping';
 }
 return match(name)??match(cat)??(entryType==='income'?'income':'expense');
}
