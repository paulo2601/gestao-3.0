import { useState } from 'react';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { Feedback } from '../../../shared/ui/Feedback';
import { generateCompanyBudget,type ProposalRow } from '../application/generateCompanyBudget';
import './enterprise-budget-assistant.css';

type Props={tenantId:string;companyId:string;competence:string;costCenterId:string;onChanged:()=>void};
const money=new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
const statusLabel={new:'Nova previsão',existing:'Orçamento preservado',review:'Revisar classificação',created:'Previsão criada'};
export function EnterpriseBudgetAssistant({tenantId,companyId,competence,costCenterId,onChanged}:Props){
 const [annual,setAnnual]=useState(false);
 const [rows,setRows]=useState<ProposalRow[]|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const [flow,setFlow]=useState<'income'|'expense'>('expense');
 async function run(apply:boolean){
  if(busy)return;
  setBusy(true);setError('');setMessage('');
  try{
   const result=await generateCompanyBudget({tenantId,companyId,competence,costCenterId,annual,apply});
   setRows(result);
   if(apply){setMessage(result.filter(row=>row.status==='created').length+' previsões criadas. Os orçamentos anteriores foram preservados.');onChanged();}
  }catch(e){setError(e instanceof Error?e.message:'Não foi possível consultar as previsões.');}
  finally{setBusy(false);}
 }
 const visible=(rows??[]).filter(r=>r.flow===flow);
 const grouped=new Map<string,ProposalRow[]>();
 for(const row of visible){const k=row.categoryId??'';grouped.set(k,[...(grouped.get(k)??[]),row]);}
 return <Card title="Orçamento automático por categoria" description="Valores registrados e recorrências previstas. Gere somente previsões ainda não cadastradas; nenhuma movimentação financeira será alterada.">
 <div className="enterprise-budget-controls"><Button disabled={busy} variant={annual?'secondary':'primary'} onClick={()=>{setAnnual(false);setRows(null);setMessage('');}}>Mês selecionado</Button><Button disabled={busy} variant={annual?'primary':'secondary'} onClick={()=>{setAnnual(true);setRows(null);setMessage('');}}>Ano completo</Button><Button loading={busy} onClick={()=>void run(false)}>Gerar proposta automática</Button></div>
 {error&&<Feedback tone="danger" title="Falha no orçamento" message={error}/>}
 {message&&<Feedback tone="success" title="Orçamento atualizado" message={message}/>}
 {rows&&<><div className="enterprise-budget-controls"><Button variant={flow==='expense'?'primary':'secondary'} onClick={()=>setFlow('expense')}>Despesas</Button><Button variant={flow==='income'?'primary':'secondary'} onClick={()=>setFlow('income')}>Receitas</Button></div>
 <p className="ui-muted">Comprometido: {money.format(visible.reduce((n,r)=>n+r.amount,0))} · Novas previsões: {money.format(visible.filter(r=>r.status==='new').reduce((n,r)=>n+r.amount,0))}</p>
 <div className="enterprise-budget-categories">{Array.from(grouped.entries()).map(([id,group],index)=><details key={id} className={'enterprise-budget-category tone-'+index%6}><summary><strong>{group[0]?.category}</strong><span>{money.format(group.reduce((n,r)=>n+r.amount,0))}</span></summary><div className="enterprise-budget-values"><span>Realizado / consumido <b>{money.format(group.reduce((n,r)=>n+r.realized,0))}</b></span><span>Pendente <b>{money.format(group.reduce((n,r)=>n+r.pending,0))}</b></span></div><div className="enterprise-budget-details">{group.map((r,i)=><div key={r.month+r.center+i}><strong>{r.month.slice(0,7).split('-').reverse().join('/')} · {r.center}</strong><span>{money.format(r.amount)}</span><small>{statusLabel[r.status]}</small></div>)}</div></details>)}</div>
 {visible.length===0&&<p className="ui-muted">Nenhum lançamento nesta seleção.</p>}
 <p className="ui-muted">As previsões existentes (inclusive anuais), retenções e itens sem classificação válida não serão substituídos. O valor de compras no cartão é consumo, não pagamento bancário.</p>
 <Button disabled={busy||!rows.some(r=>r.status==='new')} loading={busy} onClick={()=>void run(true)}>Criar previsões novas ({rows.filter(r=>r.status==='new').length})</Button></>}
 </Card>;
}
