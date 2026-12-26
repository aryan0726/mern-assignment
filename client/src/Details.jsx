import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, errorText } from './api';

const get = (url, params) => ({ queryKey: [url, params ?? {}], queryFn: () => api('get', url, null, params) });
const when = (d) => (d ? new Date(d).toLocaleString() : '-');
const mins = (ms) => (ms == null ? '-' : `${(ms / 60000).toFixed(1)} min`);

function useSave() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ method = 'patch', url, body }) => api(method, url, body),
    onSuccess: () => { qc.invalidateQueries(); toast.success('Saved'); },
    onError: (e) => toast.error(errorText(e)),
  });
}
const State = ({ query }) => query.error ? <p className="text-red-400">{errorText(query.error)}</p>
  : <div className="h-40 animate-pulse rounded-lg bg-zinc-900" />;
const Facts = ({ rows }) => (
  <dl className="panel grid gap-3 text-sm sm:grid-cols-3">
    {rows.map(([k, v]) => <div key={k}><dt className="text-xs text-zinc-500">{k}</dt><dd className="break-words">{v || '-'}</dd></div>)}
  </dl>);
const Rows = ({ title, items = [], to, label }) => (
  <section className="panel text-sm"><h2 className="mb-2 font-medium">{title}</h2>
    {items.length === 0 && <p className="text-zinc-500">None yet.</p>}
    {items.map((i) => <Link key={i._id} to={`/${to}/${i._id}`} className="block py-1 hover:text-indigo-400">{label(i)}</Link>)}
  </section>);

export function ServiceDetails() {
  const { id } = useParams();
  const service = useQuery(get(`/services/${id}`));
  const deps = useQuery(get('/deployments', { serviceId: id, limit: 100 })).data?.items;
  const incidents = useQuery(get('/incidents', { serviceId: id, limit: 100 })).data?.items;
  const overview = useQuery(get('/analytics/overview', { days: 7 }));
  const save = useSave();
  const s = service.data;
  if (!s) return <State query={service} />;
  const done = deps?.filter((d) => ['success', 'failed'].includes(d.status)) ?? [];
  const health = overview.data?.health.find((h) => h.id === id)?.state;
  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.target));
    save.mutate({ url: `/services/${id}`, body });
  };
  return (<div className="space-y-4">
    <h1 className="font-semibold">{s.name}</h1>
    <Facts rows={[['Health', health], ['Latest production version', done.find((d) => d.environment === 'production' && d.status === 'success')?.version],
      ['Success rate (last 100)', done.length ? `${Math.round(done.filter((d) => d.status === 'success').length / done.length * 100)}%` : 'No data']]} />
    <form key={s.updatedAt} onSubmit={submit} className="panel grid gap-2 sm:grid-cols-2">
      {['name', 'description', 'repositoryUrl', 'owner'].map((f) => <label key={f} className="text-xs text-zinc-400">{f}
        <input name={f} defaultValue={s[f]} required={f === 'name'} minLength={f === 'name' ? 2 : undefined} className="input" /></label>)}
      <button className="btn" disabled={save.isPending || s.archived}>Save changes</button>
      <button type="button" className="ghost" disabled={s.archived}
        onClick={() => window.confirm(`Archive ${s.name}?`) && save.mutate({ url: `/services/${id}/archive` })}>{s.archived ? 'Archived' : 'Archive'}</button>
    </form>
    <Rows title="Deployments" items={deps} to="deployments" label={(d) => `${d.version} · ${d.environment} · ${d.status}`} />
    <Rows title="Incidents" items={incidents} to="incidents" label={(i) => `${i.title} · ${i.severity} · ${i.status}`} />
  </div>);
}

export function DeploymentDetails() {
  const { id } = useParams();
  const query = useQuery(get(`/deployments/${id}`));
  const d = query.data;
  const siblings = useQuery({ ...get('/deployments', { serviceId: d?.serviceId, environment: d?.environment, status: 'success', limit: 100 }), enabled: !!d });
  const incidents = useQuery({ ...get('/incidents', { serviceId: d?.serviceId, limit: 100 }), enabled: !!d });
  const save = useSave();
  const [target, setTarget] = useState('');
  const [notes, setNotes] = useState('');
  if (!d) return <State query={query} />;
  const eligible = siblings.data?.items.filter((x) => x.createdAt < d.createdAt) ?? [];
  const next = { pending: ['in_progress', 'cancelled'], in_progress: ['success', 'failed'] }[d.status] ?? [];
  const rollback = () => window.confirm(`Record a rollback to ${eligible.find((x) => x._id === target)?.version}?`)
    && save.mutate({ method: 'post', url: `/deployments/${id}/rollback`, body: { targetId: target, ...(notes.trim() && { notes }) } },
      { onSuccess: () => { setTarget(''); setNotes(''); } });
  return (<div className="space-y-4">
    <h1 className="font-semibold">Deployment {d.version}</h1>
    <Link className="text-sm text-indigo-400" to={`/services/${d.serviceId}`}>View service</Link>
    <Facts rows={[['Environment', d.environment], ['Status', d.status], ['Commit', d.commitHash], ['Branch', d.branch],
      ['Started', when(d.startedAt)], ['Completed', when(d.completedAt)], ['Duration', mins(d.durationMs)], ['Notes', d.notes],
      ['Rollback of', d.rollbackOf && <Link className="text-indigo-400" to={`/deployments/${d.rollbackOf}`}>Original</Link>]]} />
    <div className="flex gap-2">{next.map((status) => <button key={status} className="ghost" disabled={save.isPending}
      onClick={() => window.confirm(`Mark as ${status}?`) && save.mutate({ url: `/deployments/${id}/status`, body: { status } })}>{status}</button>)}</div>
    {['success', 'failed'].includes(d.status) && <div className="panel space-y-2">
      <h2 className="text-sm font-medium">Rollback</h2>
      {eligible.length === 0 ? <p className="text-sm text-zinc-500">No earlier successful deployment in this environment.</p> : <>
        <select aria-label="Rollback target" className="input" value={target} onChange={(e) => setTarget(e.target.value)}>
          <option value="">Select version</option>{eligible.map((x) => <option key={x._id} value={x._id}>{x.version} · {when(x.createdAt)}</option>)}</select>
        <input aria-label="Rollback notes" placeholder="Notes (optional)" className="input" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <button className="btn" disabled={!target || save.isPending} onClick={rollback}>Record rollback</button></>}
    </div>}
    <Rows title="Related incidents" items={incidents.data?.items.filter((i) => i.deploymentId === id)} to="incidents" label={(i) => `${i.title} · ${i.status}`} />
  </div>);
}

export function IncidentDetails() {
  const { id } = useParams();
  const query = useQuery(get(`/incidents/${id}`));
  const save = useSave();
  const i = query.data;
  if (!i) return <State query={query} />;
  const send = (e, request) => {
    e.preventDefault();
    const form = e.target;
    save.mutate(request(Object.fromEntries(new FormData(form))), { onSuccess: () => form.reset() });
  };
  return (<div className="space-y-4">
    <h1 className="font-semibold">{i.title}</h1>
    <Facts rows={[['Severity', i.severity], ['Status', i.status], ['Created', when(i.createdAt)],
      ['Time to resolve', i.resolvedAt ? mins(new Date(i.resolvedAt) - new Date(i.createdAt)) : 'Unresolved'],
      ['Service', <Link className="text-indigo-400" to={`/services/${i.serviceId}`}>View</Link>],
      ['Deployment', i.deploymentId && <Link className="text-indigo-400" to={`/deployments/${i.deploymentId}`}>View</Link>],
      ['Description', i.description], ['Root cause', i.rootCause], ['Resolution', i.resolutionSummary]]} />
    <form key={i.rootCause} onSubmit={(e) => send(e, (body) => ({ url: `/incidents/${id}`, body }))} className="flex gap-2">
      <input name="rootCause" aria-label="Root cause" placeholder="Root cause" defaultValue={i.rootCause} className="input" /><button className="btn">Save</button></form>
    {i.status !== 'resolved' && <form className="flex flex-wrap gap-2" onSubmit={(e) => send(e, ({ status, resolutionSummary }) =>
      ({ url: `/incidents/${id}/status`, body: { status, ...(status === 'resolved' && { resolutionSummary }) } }))}>
      <select name="status" aria-label="New status" className="input !w-auto">{['open', 'investigating', 'monitoring', 'resolved'].filter((s) => s !== i.status).map((s) => <option key={s}>{s}</option>)}</select>
      <input name="resolutionSummary" aria-label="Resolution summary" placeholder="Summary (needed to resolve)" className="input !w-auto flex-1" /><button className="btn">Update status</button></form>}
    <section className="panel space-y-2 text-sm timeline"><h2 className="font-medium">Timeline</h2>
      {i.timeline.map((t) => <p key={t._id}><span className="text-xs text-zinc-500">{when(t.at)} · {t.type}</span><br />{t.message}</p>)}
      <form onSubmit={(e) => send(e, (body) => ({ method: 'post', url: `/incidents/${id}/notes`, body }))} className="flex gap-2">
        <input name="message" required aria-label="Investigation note" placeholder="Add investigation note" className="input" /><button className="btn">Add</button></form>
    </section>
  </div>);
}
