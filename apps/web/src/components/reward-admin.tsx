import { useState, type FormEvent } from 'react';
import { useApi } from './auth-provider';
import { ErrorNotice, useResource } from './workspace-ui';
import type { Row } from '@/lib/types';

const actions: Record<string,string>={crop:'Registrar parcela',report:'Registrar observación',activity:'Registrar labor sin tarea',task:'Registrar resultado de tarea',training_video:'Ver una capacitación'};

export function RewardAdministration({onChange}:{onChange:()=>void}) {
  const {post,patch}=useApi();
  const [revision,setRevision]=useState(0);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const rules=useResource<Row[]>('/admin/rewards/rules',revision);
  const levels=useResource<Row[]>('/admin/rewards/levels',revision);
  async function save(event:FormEvent<HTMLFormElement>,path:string,kind:'rule'|'level',create=false) {
    event.preventDefault();
    if(busy) return;
    const form=event.currentTarget;
    const fields=new FormData(form);
    const body=kind==='rule' ? {points:Number(fields.get('points')),repeatable:fields.has('repeatable')} :
      {label:String(fields.get('label')).trim(),minimum_points:Number(fields.get('minimum_points'))};
    setBusy(true);setError('');
    try {
      await (create ? post(path,body) : patch(path,body));
      if(create) form.reset();
      setRevision(value=>value+1);onChange();
    } catch(failure){setError((failure as Error).message);} finally{setBusy(false);}
  }
  return <section className="card rewards-settings">
    <details><summary>Puntos y niveles</summary>
      {(error||rules.error||levels.error) && <ErrorNotice message={error||rules.error||levels.error} />}
      {rules.data?.map(rule=><form key={`${rule.action}-${revision}`} onSubmit={event=>void save(event,`/admin/rewards/rules/${rule.action}`,'rule')}>
        <strong>{actions[rule.action]}</strong>
        <label className="field">Puntos (0 desactiva)<input name="points" type="number" min="0" max="100000" step="1" defaultValue={rule.points} required /></label>
        <label className="check-label"><input type="checkbox" name="repeatable" defaultChecked={rule.repeatable} /> Otorgar por cada registro elegible</label>
        <button className="button button-outline" disabled={busy}>Guardar puntos</button>
      </form>)}
      {levels.data?.map(level=><form key={`${level.id}-${revision}`} onSubmit={event=>void save(event,`/admin/rewards/levels/${level.id}`,'level')}>
        <label className="field">Nivel<input name="label" maxLength={80} defaultValue={level.label} required /></label>
        <label className="field">Puntos acumulados requeridos<input name="minimum_points" type="number" min="0" step="1" defaultValue={level.minimum_points} required /></label>
        <button className="button button-outline" disabled={busy}>Guardar nivel</button>
      </form>)}
      <form onSubmit={event=>void save(event,'/admin/rewards/levels','level',true)}>
        <label className="field">Nuevo nivel<input name="label" maxLength={80} required /></label>
        <label className="field">Puntos acumulados requeridos<input name="minimum_points" type="number" min="0" step="1" required /></label>
        <button className="button button-green" disabled={busy}>Agregar nivel</button>
      </form>
    </details>
  </section>;
}
