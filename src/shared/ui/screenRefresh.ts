import {useEffect,useState} from 'react';
const SCREEN_REFRESH='gestao-screen-refresh';
type RefreshDetail={waitUntil:(task:Promise<unknown>)=>void};
export async function requestScreenRefresh(){
 const tasks:Promise<unknown>[]=[];
 window.dispatchEvent(new CustomEvent<RefreshDetail>(SCREEN_REFRESH,{detail:{waitUntil:task=>tasks.push(task)}}));
 window.dispatchEvent(new Event('gestao-check-update'));
 const results=await Promise.allSettled(tasks);
 return {count:results.length,failed:results.filter(r=>r.status==='rejected').length};
}
/** Register actual data loaders rather than a fixed-duration UI timer. */
export function useScreenRefreshTask(task:()=>Promise<unknown>){
 useEffect(()=>{const listener=(event:Event)=>{const detail=(event as CustomEvent<RefreshDetail>).detail;if(detail?.waitUntil)detail.waitUntil(Promise.resolve().then(task));else void Promise.resolve().then(task).catch(()=>undefined);};window.addEventListener(SCREEN_REFRESH,listener);return()=>window.removeEventListener(SCREEN_REFRESH,listener);},[task]);
}
export function useScreenRefreshRevision(){
 const [revision,setRevision]=useState(0);
 useEffect(()=>{const refresh=()=>setRevision(v=>v+1);window.addEventListener(SCREEN_REFRESH,refresh);return()=>window.removeEventListener(SCREEN_REFRESH,refresh);},[]);
 return revision;
}
// Global toolbar refresh: reload the current route, preserving query parameters, login and company.
export function refreshApplication(){
 const url=new URL(window.location.href);
 url.searchParams.set('atualizar',String(Date.now()));
 window.location.replace(url.toString());
}
