import {useScreenRefreshTask} from '../../../shared/ui/screenRefresh';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import type {EngineeringOverview} from '../domain/overview';
import {getEngineeringOverviewRepository} from '../infrastructure/createEngineeringRepositories';

export type EngineeringOverviewState =
 | {status:'idle'|'loading';data:null;errorMessage:null;refreshing:boolean}
 | {status:'ready';data:EngineeringOverview;errorMessage:string|null;refreshing:boolean}
 | {status:'error';data:null;errorMessage:string;refreshing:boolean};
type Scope={tenantId:string;companyId:string};
const unavailable='Não foi possível carregar a Engenharia para o filtro selecionado.';
export function useEngineeringOverview(scopes:readonly Scope[],refreshToken=0):EngineeringOverviewState{
 const key=JSON.stringify(scopes.map(s=>({tenantId:s.tenantId,companyId:s.companyId})).sort((a,b)=>a.tenantId.localeCompare(b.tenantId)||a.companyId.localeCompare(b.companyId)));
 const stableScopes=useMemo(()=>JSON.parse(key) as Scope[],[key]);
 const repository=useMemo(()=>getEngineeringOverviewRepository(),[]);
 const [state,setState]=useState<EngineeringOverviewState>({status:'idle',data:null,errorMessage:null,refreshing:false});
 const currentKey=useRef('');
 const pending=useRef<{key:string;promise:Promise<void>}|null>(null);
 const reload=useCallback(()=>{
  if(!stableScopes.length){currentKey.current=key;setState({status:'idle',data:null,errorMessage:null,refreshing:false});return Promise.resolve();}
  if(pending.current?.key===key)return pending.current.promise;
  const same=currentKey.current===key;currentKey.current=key;
  setState(previous=>same&&previous.status==='ready'?{...previous,refreshing:true,errorMessage:null}:{status:'loading',data:null,errorMessage:null,refreshing:true});
  const promise=Promise.all(stableScopes.map(scope=>repository.load(scope))).then(results=>{
   if(currentKey.current!==key)return;
   setState({status:'ready',data:{contracts:results.flatMap(i=>i.contracts),measurements:results.flatMap(i=>i.measurements),production:results.flatMap(i=>i.production),addenda:results.flatMap(i=>i.addenda),provisionals:results.flatMap(i=>i.provisionals)},errorMessage:null,refreshing:false});
  }).catch(error=>{if(currentKey.current===key)setState(previous=>previous.status==='ready'?{...previous,refreshing:false,errorMessage:unavailable}:{status:'error',data:null,errorMessage:unavailable,refreshing:false});throw error;}).finally(()=>{if(pending.current?.promise===promise)pending.current=null;});
  pending.current={key,promise};return promise;
 },[repository,key,stableScopes]);
 useEffect(()=>{void reload().catch(()=>undefined);},[reload,refreshToken]);
 useScreenRefreshTask(reload);
 return currentKey.current===key?state:{status:'loading',data:null,errorMessage:null,refreshing:true};
}
