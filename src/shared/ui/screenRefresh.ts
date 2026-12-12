import {useEffect,useState} from 'react';
const SCREEN_REFRESH='gestao-screen-refresh';
export function requestScreenRefresh(){window.dispatchEvent(new Event(SCREEN_REFRESH));}
export function useScreenRefreshRevision(){
 const [revision,setRevision]=useState(0);
 useEffect(()=>{const refresh=()=>setRevision(v=>v+1);window.addEventListener(SCREEN_REFRESH,refresh);return()=>window.removeEventListener(SCREEN_REFRESH,refresh);},[]);
 return revision;
}
// Full reload is reserved for the Home toolbar. Keep login, company and user settings.
export function refreshApplication(){
 try{localStorage.removeItem('gestao-home-overview-v5');}catch{/* storage may be unavailable */}
 window.location.reload();
}
