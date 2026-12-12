import type { Dispatch, SetStateAction } from 'react';
import { Button } from '../../../shared/ui/Button';
import { referenceLevelLabel } from './guidedMeasurementHelpers';

interface Props {
  grouped: readonly [string, string[]][];
  selectedUnits: string[];
  setSelectedUnits: Dispatch<SetStateAction<string[]>>;
  maxSelectable: number;
}

export function MeasurementFloorSelection({grouped,selectedUnits,setSelectedUnits,maxSelectable}:Props){
  return <div className="guided-measurement-picker__list guided-measurement-picker__list--floors aup-floors">{grouped.map(([level,references])=>{const selectedOnFloor=references.filter(reference=>selectedUnits.includes(reference)).length;const allSelected=references.length>0&&selectedOnFloor===references.length;return <section className="guided-measurement-floor aup-floor" key={level}><header><div><strong>{referenceLevelLabel(level)}</strong><Button variant="secondary" size="sm" onClick={()=>setSelectedUnits(current=>{if(allSelected)return current.filter(item=>!references.includes(item));const next=[...current];for(const reference of references){if(next.length>=maxSelectable)break;if(!next.includes(reference))next.push(reference);}return next;})}>{allSelected?'Desmarcar andar':'Selecionar todos'}</Button></div><span>{selectedOnFloor}/{references.length} selecionado(s)</span></header><div className="guided-measurement-floor__units">{references.map(reference=><label key={reference} className={selectedUnits.includes(reference)?'is-selected':''}><input type="checkbox" checked={selectedUnits.includes(reference)} disabled={!selectedUnits.includes(reference)&&selectedUnits.length>=maxSelectable} onChange={()=>setSelectedUnits(current=>current.includes(reference)?current.filter(item=>item!==reference):(current.length<maxSelectable?[...current,reference]:current))}/><span>{reference.startsWith('TR-')?reference.slice(3):reference}</span></label>)}</div></section>})}</div>;
}
