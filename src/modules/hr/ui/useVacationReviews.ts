import {useScreenRefreshRevision} from '../../../shared/ui/screenRefresh';
import {useEffect,useState} from 'react';
import {listVacationReviews,type VacationReview} from '../infrastructure/HrVacationRepository';
import type {VacationEmployee} from './hrVacationCycles';
export function useVacationReviews(employees:VacationEmployee[]){
 const scopes=[...new Set(employees.map(e=>e.tenantId+':'+e.companyId))].sort().join(',');
 const [revision,setRevision]=useState(0),[state,setState]=useState<{key:string;rows:VacationReview[];error:string|null}|null>(null);
 const screenRevision=useScreenRefreshRevision();const key=scopes+'|'+revision+'|'+screenRevision;
 useEffect(()=>{
  let cancelled=false;
  const list=scopes?scopes.split(',').map(s=>{const [tenantId='',companyId='']=s.split(':');return {tenantId,companyId};}):[];
  void listVacationReviews(list).then(rows=>{if(!cancelled)setState({key,rows,error:null});}).catch((e:unknown)=>{if(!cancelled)setState({key,rows:[],error:e instanceof Error?e.message:'Não foi possível consultar as férias.'});});
  return()=>{cancelled=true;};
 },[scopes,key]);
 return {reviews:state?.key.startsWith(scopes+'|')?state.rows:[],loading:state?.key!==key,error:state?.key===key?state.error:null,reload:()=>setRevision(v=>v+1)};
}
