import { useRef, useState } from 'react';
import { Coins, ListChecks, Landmark, CalendarDays, Check, Info } from 'lucide-react';
import { Dialog } from '../../../shared/ui/Dialog';
import { Button } from '../../../shared/ui/Button';
import { Input } from '../../../shared/ui/Input';
import { Select } from '../../../shared/ui/Select';
import { Feedback } from '../../../shared/ui/Feedback';
import { getFinanceRepositories } from '../infrastructure/createFinanceRepositories';
import { recordExpensePaymentBatch, type ExpenseBatchItem } from '../infrastructure/recordExpensePaymentBatch';
import type { FinancialAccount } from '../domain/registries';
import { expenseBatchKey } from './useExpenseBatchSelection';
import './expense-batch.css';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; };
const total = (items: readonly ExpenseBatchItem[]) => items.reduce((sum,item)=>sum+Math.round(item.amount*100),0)/100;
export function ExpenseBatchCheckbox({item,checked,onToggle}:{item:ExpenseBatchItem;checked:boolean;onToggle:()=>void}) {
  return <label className="expense-batch__checkbox"><input type="checkbox" checked={checked} onChange={onToggle} aria-label={`Selecionar ${item.description}`}/><span>Selecionar</span></label>;
}
interface Props {
  items: readonly ExpenseBatchItem[];
  selectedKeys: readonly string[];
  onSelectionChange: (keys: readonly string[])=>void;
  onChanged: ()=>void;
}
export function ExpenseBatchToolbar({items,selectedKeys,onSelectionChange,onChanged}:Props) {
  const [preview,setPreview] = useState<readonly ExpenseBatchItem[]|null>(null);
  const [accounts,setAccounts] = useState<readonly FinancialAccount[]>([]);
  const [accountId,setAccountId] = useState('');
  const [date,setDate] = useState(today);
  const [batchId,setBatchId] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState<string|null>(null);
  const [message,setMessage] = useState<string|null>(null);
  const inFlight = useRef(false);
  const selected = items.filter(item=>selectedKeys.includes(expenseBatchKey(item)));
  const allSelected = items.length>0 && selected.length===items.length;
  const sameCompany = selected.every(item=>item.tenantId===selected[0]?.tenantId && item.companyId===selected[0]?.companyId);
  const selectionChanged = preview!==null && (selected.length!==preview.length || preview.some(item=>!selectedKeys.includes(expenseBatchKey(item)) || !selected.some(current=>expenseBatchKey(current)===expenseBatchKey(item))));
  function closePreview(){if(inFlight.current)return;setPreview(null);setError(null);}
  async function prepare(){
    const first=selected[0];if(!first||!sameCompany||inFlight.current)return;
    inFlight.current=true;setBusy(true);setError(null);setMessage(null);setPreview(null);
    try{
      const scope={tenantId:first.tenantId,companyId:first.companyId};
      const finance=getFinanceRepositories();
      const [balances,accountList]=await Promise.all([finance.settlements.listBalances(scope),finance.registries.listAccounts(scope)]);
      const byId=new Map(balances.map(item=>[item.installmentId,item]));
      const fresh=selected.map(item=>{const balance=byId.get(item.installmentId);if(!balance||balance.financialStatus==='paid'||balance.remainingAmount<=0)throw new Error('Há títulos já baixados ou indisponíveis. Atualize a lista antes de continuar.');return {...item,amount:balance.remainingAmount};});
      const active=accountList.filter(account=>account.status==='active'&&account.tenantId===scope.tenantId&&account.companyId===scope.companyId);
      setAccounts(active);setAccountId(active.length===1?active[0]!.id:'');setDate(today());setBatchId(crypto.randomUUID());setPreview(fresh);
    }catch(cause){setError(cause instanceof Error?cause.message:'Não foi possível conferir o saldo dos títulos.');}
    finally{inFlight.current=false;setBusy(false);}
  }
  async function confirm(){
    const first=preview?.[0];if(!first||!preview||inFlight.current||selectionChanged||!accountId||!date||date>today()||!batchId)return;
    if(!accounts.some(account=>account.id===accountId))return;
    inFlight.current=true;setBusy(true);setError(null);
    try{
      const count=await recordExpensePaymentBatch({tenantId:first.tenantId,companyId:first.companyId,accountId,settledOn:date,batchId,items:preview});
      setMessage(`${count} conta(s) baixada(s): ${currency.format(total(preview))}.`);
      setPreview(null);onSelectionChange([]);onChanged();window.dispatchEvent(new Event('finance-data-changed'));
    }catch{setError('Não foi possível confirmar o lote. Confira a lista e o extrato. Se necessário, repita a confirmação com os mesmos dados; o lote possui identificação única.');}
    finally{inFlight.current=false;setBusy(false);}
  }
  if(items.length===0&&!message&&!preview&&!error)return null;
  return <div className="expense-batch">
    {message&&<Feedback tone="success" title="Pagamento em lote" message={message}/>}
    {error&&!preview&&<Feedback tone="danger" title="Atenção" message={error}/>}
    {items.length>0&&<div className="expense-batch__bar"><label className="expense-batch__checkbox"><input type="checkbox" checked={allSelected} disabled={busy||preview!==null} onChange={()=>{onSelectionChange(allSelected?[]:items.map(expenseBatchKey));setMessage(null);setError(null);}}/> Selecionar todas</label><div><small>{selected.length} selecionada(s)</small><strong>{currency.format(total(selected))}</strong></div><Button variant="success" size="sm" disabled={!selected.length||!sameCompany||selected.length>500||busy||preview!==null} loading={busy&&preview===null} onClick={()=>void prepare()}>Pagar selecionadas</Button></div>}
    {selected.length>0&&!sameCompany&&<p className="ui-muted">Selecione despesas de uma única empresa por lote.</p>}
    {selected.length>500&&<p className="ui-muted">Selecione até 500 despesas por lote.</p>}
    {preview&&<div onKeyDown={event=>event.stopPropagation()}>
      <Dialog open={true} variant="expense-batch" title="Confirmar pagamento" description={preview.length+' conta(s) selecionada(s)'} onClose={closePreview} loading={busy}
        footer={<><Button variant="secondary" disabled={busy} onClick={closePreview}>Cancelar</Button><Button loading={busy} disabled={selectionChanged||!accountId||!date||date>today()} onClick={()=>void confirm()}><Check size={18}/> Confirmar baixa</Button></>}>
        <div className="expense-batch__payment">
          <div className="expense-batch__metrics">
            <div className="expense-batch__metric expense-batch__metric--total"><Coins aria-hidden="true"/><div><small>Valor total</small><strong>{currency.format(total(preview))}</strong></div></div>
            <div className="expense-batch__metric"><ListChecks aria-hidden="true"/><div><small>Contas selecionadas</small><strong>{preview.length}</strong></div></div>
          </div>
          <Select id="batch-payment-account" label="Conta bancária" icon={<Landmark/>} value={accountId} options={[{value:'',label:'Selecione…'},...accounts.map(account=>({value:account.id,label:account.name}))]} onChange={event=>setAccountId(event.target.value)} disabled={busy} required/>
          <Input id="batch-payment-date" label="Data efetiva de pagamento" icon={<CalendarDays/>} type="date" value={date} max={today()} onChange={event=>setDate(event.target.value)} disabled={busy} required/>
          <div className="expense-batch__notice"><Info size={18} aria-hidden="true"/><span>As contas selecionadas serão baixadas individualmente no financeiro, utilizando a mesma conta bancária e data informadas acima.</span></div>
          {selectionChanged&&<Feedback tone="danger" title="Seleção alterada" message="Cancele e selecione as contas novamente."/>}
          {error&&<Feedback tone="danger" title="Atenção" message={error}/>}
        </div>
      </Dialog>
    </div>}
  </div>;
}
