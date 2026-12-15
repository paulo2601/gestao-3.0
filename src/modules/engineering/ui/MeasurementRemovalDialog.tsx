import { createPortal } from 'react-dom';
import { Dialog } from '../../../shared/ui/Dialog';
import { Button } from '../../../shared/ui/Button';
import './measurement-removal.css';

interface Props {open:boolean;onCancel:()=>void;onConfirm:()=>void;}
export function MeasurementRemovalDialog({open,onCancel,onConfirm}:Props){
 if(!open)return null;
 return createPortal(
  <div className="measurement-removal-layer" onKeyDown={event=>event.stopPropagation()}>
   <Dialog open variant="measurement-removal" title="Retirar serviço da medição" onClose={onCancel} onBack={onCancel}
    footer={<><Button variant="secondary" onClick={onCancel}>Cancelar</Button><Button variant="danger" onClick={onConfirm}>Confirmar exclusão</Button></>}>
    <p>Ao confirmar, todas as unidades deste serviço serão retiradas desta medição em rascunho. As execuções vinculadas às unidades retiradas serão ajustadas pelo banco, com histórico de auditoria. O contrato e as demais medições serão preservados.</p>
   </Dialog>
  </div>,document.body);
}
