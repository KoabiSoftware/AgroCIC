import { useState, type FormEvent } from 'react';
import { useApi } from './auth-provider';
import { ErrorNotice, useResource } from './workspace-ui';
import type { Row } from '@/lib/types';

const actions: Record<string,string>={crop:'Registrar parcela',report:'Registrar una observación',task:'Responder una tarea recomendada',training_video:'Completar una capacitación en video'};

export function RewardAdministration({onChange}:{onChange:()=>void}) {
  const {patch}=useApi();
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const rules=useResource<Row[]>('/admin/rewards/rules',revision);
  const levels=useResource<Row[]>('/admin/rewards/levels',revision);
  async function save(event:FormEvent<HTMLFormElement>,action:string) {
    event.preventDefault();
    if(busy) return;
    const fields=new FormData(event.currentTarget);
    setBusy(true);setError('');
    try {
      await patch(`/admin/rewards/rules/${action}`,{points:Number(fields.get('points')),repeatable:fields.has('repeatable')});
      setRevision(value=>value+1);onChange();
    } catch(failure){setError((failure as Error).message);} finally{setBusy(false);}
  }
  return <section className="card rewards-settings">
    <details><summary>Monedas y niveles</summary>
      {(error||rules.error||levels.error) && <ErrorNotice message={error||rules.error||levels.error} />}
      {rules.data?.filter(rule=>actions[rule.action]).map(rule=><form key={`${rule.action}-${revision}`} onSubmit={event=>void save(event,rule.action)}>
        <strong>{actions[rule.action]}</strong>
        <label className="field">Puntos y monedas (0 desactiva)<input name="points" type="number" min="0" max="100000" step="1" defaultValue={rule.points} required /></label>
        <label className="check-label"><input type="checkbox" name="repeatable" defaultChecked={rule.repeatable} /> {rule.action==='report'?'Una vez por día':'Repetir por cada registro elegible'}</label>
        <button className="button button-outline" disabled={busy}>Guardar recompensa</button>
      </form>)}
      <ol>{levels.data?.filter(level=>level.tier).map(level=><li key={level.id}>{level.label} · {level.minimum_points} puntos</li>)}</ol>
    </details>
  </section>;
}
