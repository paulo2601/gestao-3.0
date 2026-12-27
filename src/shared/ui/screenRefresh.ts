import {useEffect,useState} from 'react';
const SCREEN_REFRESH='gestao-screen-refresh';
export function requestScreenRefresh(){window.dispatchEvent(new Event(SCREEN_REFRESH));}
export function useScreenRefreshRevision(){
 const [revision,setRevision]=useState(0);
 useEffect(()=>{const refresh=()=>setRevision(v=>v+1);window.addEventListener(SCREEN_REFRESH,refresh);return()=>window.removeEventListener(SCREEN_REFRESH,refresh);},[]);
 return revision;
}
// Global toolbar refresh: reload the current route, preserving query parameters, login and company.
export function refreshApplication(){
 try{localStorage.removeItem('gestao-home-overview-v5');}catch{/* storage may be unavailable */}
 const url=new URL(window.location.href);
 url.searchParams.set('atualizar',String(Date.now()));
 window.location.replace(url.toString());
}
