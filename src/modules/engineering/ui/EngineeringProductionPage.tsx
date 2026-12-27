import { useCallback,useEffect,useMemo,useRef,useState } from 'react';
import {useScreenRefreshTask} from '../../../shared/ui/screenRefresh';
import type { CompanySummary } from '../../platform/domain/AccessContext';
import { Button } from '../../../shared/ui/Button';
import { Card } from '../../../shared/ui/Card';
import { Dialog } from '../../../shared/ui/Dialog';
import { EmptyState, LoadingState } from '../../../shared/ui/Feedback';
import { Input } from '../../../shared/ui/Input';
import { EngineeringProductionWorkspace } from './EngineeringProductionWorkspace';
import { listProductionWorks } from '../infrastructure/EngineeringProductionReadRepository';
import './engineering.css';
import './engineering-parity-overview.css';
import './engineering-parity-contracts.css';
import './engineering-parity-production.css';
interface Props{companies:readonly CompanySummary[];initialCompanyId?:string}
type Work={workName:string;companyId:string;contractNumber:string};
export function EngineeringProductionPage({companies,initialCompanyId}:Props){
 const [refresh,setRefresh]=useState(0),[search,setSearch]=useState(''),[selected,setSelected]=useState<Work|null>(null);
 const selectedCompany=initialCompanyId?companies.find(c=>c.id===initialCompanyId)??null:null;
 const key=JSON.stringify((selectedCompany?[selectedCompany]:companies).map(c=>({tenantId:c.tenantId,companyId:c.id})));
 const scopes=useMemo(()=>JSON.parse(key) as {tenantId:string;companyId:string}[],[key]);
 const [result,setResult]=useState<{key:string;works:Work[];error:string;loading:boolean}|null>(null);
 const current=useRef('');const pending=useRef<{key:string;promise:Promise<void>}|null>(null);
 const reload=useCallback(()=>{if(pending.current?.key===key)return pending.current.promise;current.current=key;
  setResult(prev=>({key,works:prev?.key===key?prev.works:[],loading:true,error:''}));
  const promise=Promise.all(scopes.map(listProductionWorks)).then(groups=>{if(current.current===key)setResult({key,works:groups.flat(),error:'',loading:false});}).catch(error=>{if(current.current===key)setResult(prev=>({key,works:prev?.key===key?prev.works:[],error:'Não foi possível carregar a Produção.',loading:false}));throw error;}).finally(()=>{if(pending.current?.promise===promise)pending.current=null;});
  pending.current={key,promise};return promise;},[key,scopes]);
 useEffect(()=>{void reload().catch(()=>undefined);},[reload,refresh]);useScreenRefreshTask(reload);
 if(!result||result.key!==key||result.loading&&!result.works.length)return <LoadingState label="Carregando Produção…"/>;
 if(result.error&&!result.works.length)return <EmptyState title="Produção indisponível" message={result.error}/>;
 const works=Array.from(new Map(result.works.map(c=>[`${c.companyId}:${c.workName}`,c])).values());
 const term=search.trim().toLocaleLowerCase('pt-BR'),visible=works.filter(w=>!term||w.workName.toLocaleLowerCase('pt-BR').includes(term));
 const company=selected?companies.find(c=>c.id===selected.companyId)??null:null,scope=company?{tenantId:company.tenantId,companyId:company.id}:null;
 return <section className="engineering-overview engineering-parity-overview" aria-labelledby="production-title">{result.loading&&<p role="status" className="ui-muted">Atualizando obras…</p>}{result.error&&<p role="alert" className="ui-error">{result.error} Exibindo a última consulta.</p>}<header className="engineering-parity-header"><div><h1 id="production-title">Produção</h1><p className="ui-muted">Lançamentos, valores, competências, fechamentos e relatórios de produção.</p></div></header><section className="engineering-contracts-reference"><div className="engineering-parity-tools"><Input label="Buscar obra" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Digite o nome da obra"/></div>{visible.length===0?<EmptyState title="Nenhuma obra encontrada" message="Não há obras disponíveis para produção neste filtro."/>:<div className="engineering-contract-list engineering-production-work-list">{visible.map(work=><Card key={`${work.companyId}-${work.workName}`} className="engineering-contract-card"><Button variant="tertiary" className="engineering-contract-card__open" onClick={()=>setSelected(work)}><div className="engineering-contract-card__head"><div className="engineering-contract-card__icon" aria-hidden="true">⚒</div><div className="engineering-contract-card__identity"><strong>{work.workName}</strong><span>Produção da obra</span></div><div className="engineering-contract-card__chevron" aria-hidden="true">›</div></div></Button></Card>)}</div>}</section><Dialog open={selected!==null} title={selected?.workName??'Produção'} description="Produção da obra" onClose={()=>setSelected(null)} onBack={()=>setSelected(null)}>{selected&&scope&&<EngineeringProductionWorkspace scope={scope} workName={selected.workName} contractNumber={selected.contractNumber} onChanged={()=>setRefresh(v=>v+1)}/>}</Dialog></section>;
}