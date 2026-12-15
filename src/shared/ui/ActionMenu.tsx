import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Ellipsis, ChevronDown } from 'lucide-react';
import { Button } from './Button';
import './action-menu.css';

interface ActionMenuProps {
  label?: string;
  title?: string;
  disabled?: boolean;
  children: ReactNode;
}

/** A compact group of existing secondary actions, with no permanent footer. */
export function ActionMenu({label='Mais',title='Mais ações',disabled=false,children}:ActionMenuProps){
  const [open,setOpen]=useState(false);
  const panelId=useId();
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLDivElement>(null);
  const visible=open&&!disabled;
  useEffect(()=>{
    if(!visible)return;
    function outside(event:PointerEvent){
      if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false);
    }
    document.addEventListener('pointerdown',outside);
    return ()=>document.removeEventListener('pointerdown',outside);
  },[visible]);
  function dismiss(){
    setOpen(false);
    trigger.current?.querySelector('button')?.focus();
  }
  return <div ref={root} className="ui-action-menu" onKeyDown={event=>{
    if(visible&&event.key==='Escape'){event.preventDefault();event.stopPropagation();dismiss();}
  }} onBlur={event=>{
    if(event.relatedTarget instanceof Node&&!event.currentTarget.contains(event.relatedTarget))setOpen(false);
  }}>
    <div ref={trigger} className="ui-action-menu__trigger-wrap"><Button size="sm" variant="secondary" className="ui-action-menu__trigger" disabled={disabled} aria-expanded={visible} aria-controls={panelId} onClick={()=>setOpen(value=>!value)}><Ellipsis size={17} aria-hidden="true"/>{label}<ChevronDown size={13} aria-hidden="true"/></Button></div>
    {visible&&<div id={panelId} className="ui-action-menu__panel" role="group" aria-label={title} onClick={event=>{
      const button=event.target instanceof Element?event.target.closest('button'):null;
      if(button&&!button.disabled){setOpen(false);}
    }}>
      <strong className="ui-action-menu__title">{title}</strong>
      {children}
    </div>}
  </div>;
}
