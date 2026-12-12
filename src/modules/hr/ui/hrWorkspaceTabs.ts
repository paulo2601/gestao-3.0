import {BarChart3,CalendarCheck,Clock3,FileText,FolderUp,HardHat,ReceiptText,ShieldCheck,Upload,UsersRound,WalletCards} from 'lucide-react';
export type HrWorkspaceTab='dashboard' | 'colaboradores' | 'epis' | 'compliance' | 'salarios' | 'presenca' | 'ponto_mensal' | 'banco_horas' | 'fechamento' | 'relatorios' | 'recibos' | 'importacoes' | 'documentos';
export const tabs:Array<{ id:HrWorkspaceTab; label:string; icon:typeof BarChart3 }>=[
{ id:'dashboard',label:'Dashboard',icon:BarChart3 },{ id:'colaboradores',label:'Colaboradores',icon:UsersRound },{ id:'epis',label:'EPIs',icon:HardHat },{ id:'compliance',label:'ASO,NR e Férias',icon:ShieldCheck },{ id:'salarios',label:'Salários e pagamentos',icon:WalletCards },{ id:'presenca',label:'Presença e ponto',icon:CalendarCheck },{ id:'ponto_mensal',label:'Ponto Digital · Fechamento mensal',icon:Clock3 },{ id:'banco_horas',label:'Banco de horas',icon:Clock3 },{ id:'fechamento',label:'Fechamento quinzenal',icon:WalletCards },{ id:'relatorios',label:'Relatórios',icon:FileText },{ id:'recibos',label:'Recibos',icon:ReceiptText },{ id:'importacoes',label:'Importações',icon:Upload },{ id:'documentos',label:'Importações RH',icon:FolderUp },
];

// The route, rather than component memory, is the authoritative selected HR screen.
export function resolveHrWorkspaceTab(params:URLSearchParams):HrWorkspaceTab {
 const requested=params.get('tab');
 return tabs.find(item=>item.id===requested)?.id??'dashboard';
}
export function withHrWorkspaceTab(params:URLSearchParams,tab:HrWorkspaceTab):URLSearchParams{
 const next=new URLSearchParams(params);
 next.set('tab',tab);
 return next;
}
