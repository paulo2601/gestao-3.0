import {useEffect,useMemo,useState} from 'react';
import type {FinancialAccountBalance} from '../domain/accounts';
import type {CompanyScope} from '../domain/registries';
import {getFinanceRepositories} from '../infrastructure/createFinanceRepositories';

type Snapshot={key:string;balances:readonly FinancialAccountBalance[]|null;error:string|null;refreshing:boolean};
/** Bank balances must not wait for entries, card limits, or monthly summaries. */
export function useBankBalances(scope:CompanyScope,refreshToken=0){
 const accounts=useMemo(()=>getFinanceRepositories().accounts,[]);
 const {tenantId,companyId}=scope;
 const key=tenantId+':'+companyId;
 const [state,setState]=useState<Snapshot>({key:'',balances:null,error:null,refreshing:true});
 useEffect(()=>{
  let active=true,sequence=0,timer:number|undefined;
  const load=()=>{
   const request=++sequence;
   setState(previous=>({key,balances:previous.key===key?previous.balances:null,error:null,refreshing:true}));
   void accounts.listBalances({tenantId,companyId}).then(balances=>{
    if(active&&request===sequence)setState({key,balances,error:null,refreshing:false});
   }).catch(()=>{
    if(active&&request===sequence)setState(previous=>({key,balances:previous.key===key?previous.balances:null,error:'Não foi possível atualizar os saldos. Tentando novamente automaticamente.',refreshing:false}));
   });
  };
  const schedule=()=>{if(timer!==undefined)window.clearTimeout(timer);timer=window.setTimeout(load,0);};
  const visible=()=>{if(document.visibilityState==='visible')schedule();};
  load();
  window.addEventListener('finance-data-changed',schedule);
  window.addEventListener('finance-bank-order-changed',schedule);
  window.addEventListener('focus',visible);
  document.addEventListener('visibilitychange',visible);
  const interval=window.setInterval(visible,30_000);
  return()=>{active=false;sequence++;if(timer!==undefined)window.clearTimeout(timer);window.clearInterval(interval);window.removeEventListener('finance-data-changed',schedule);window.removeEventListener('finance-bank-order-changed',schedule);window.removeEventListener('focus',visible);document.removeEventListener('visibilitychange',visible);};
 },[accounts,tenantId,companyId,key,refreshToken]);
 return state.key===key?state:{key,balances:null,error:null,refreshing:true};
}
