// Secondary build only: exclude known corporate resources registered in the personal company.
// Keep historical database rows intact and leave the primary build unchanged.
declare const __GESTAO_APP_VARIANT__: 'primary' | 'secondary';
const corporateNames = new Set(['CR ENGENHARIA', 'PR', 'PR INSTALAÇÕES', 'PRAENGE', 'NUBANK CR', 'INTER CR', 'CR ITAU', 'CR ITAÚ', 'NUBANK PRAENGE']);
export function isVisiblePersonalResource(row: { name: string }): boolean {
  return typeof __GESTAO_APP_VARIANT__ === 'undefined' || __GESTAO_APP_VARIANT__ !== 'secondary' || !corporateNames.has(row.name.trim().toUpperCase());
}
