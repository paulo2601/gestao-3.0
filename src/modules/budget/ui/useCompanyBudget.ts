import { useScreenRefreshRevision } from '../../../shared/ui/screenRefresh';
import {useEffect,useState} from 'react';
import {loadBudgetView} from '../infrastructure/companyBudgetViewRepository';
import type {Data} from '../application/companyBudgetViewModel';
export function useCompanyBudget(tenant:string,company:string,period:string,center:string,revision:number){const [state,setState]=useState<{key:string;data:Data|null;error:string}>({key:'',data:null,error:''});const screenRevision=useScreenRefreshRevision();const key=[tenant,company,period,center,revision,screenRevision].join('|');useEffect(()=>{let live=true;if(!tenant||!company)return;void loadBudgetView(tenant,company,period,center).then(data=>{if(live)setState({key,data,error:''});}).catch(e=>{if(live)setState({key,data:null,error:e instanceof Error?e.message:'Não foi possível carregar orçamento.'});});return()=>{live=false;};},[tenant,company,period,center,key]);return state.key===key?state:{key,data:null,error:''};}
