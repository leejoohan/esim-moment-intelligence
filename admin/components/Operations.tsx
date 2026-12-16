"use client";

import React, { useEffect, useMemo, useState, useRef } from 'react';
import Link from 'next/link';
import { QRCodeSVG } from 'qrcode.react';
import './operations.css';
import type {
  ActivityEvent, FinancialTotals, Integration, IntegrationList, MoneyValue,
  Order, OrderList, OrderSummary, ProfitReport, Refund, RefundDecision, RefundList,
  Settings as SettingsData, Unit, UnitList, WebhookEvent, WebhookList
} from './operations-types';

type Node = React.ReactNode;
type DateValue = string | number | null | undefined;
type IconName = keyof typeof iconPaths;
type SelectOption = readonly [string, string];
type TabItem = readonly [string, string, number?];
type FieldItem = readonly [Node, Node, Node?];
type MetricItem = readonly [string, Node, Node, IconName];
type DataQuery<T> = { data: T | null; loading: boolean; error: string; reload: () => void };
type ActionMessage = { error: string; message: string };
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

const n = (v: MoneyValue | undefined): number => Number(v ?? 0);
const money = (v: MoneyValue | undefined, cur = 'RM') => cur + ' ' + n(v).toLocaleString('en-MY', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const fmt = (n0: MoneyValue | undefined) => n(n0).toLocaleString('en-MY');
const signed = (v: MoneyValue | undefined) => (n(v) < 0 ? '−' : n(v) > 0 ? '+' : '') + money(Math.abs(n(v)));
const words = (v: unknown) => String(v || 'Unknown').toLowerCase().replace(/_/g, ' ').replace(/^./, x => x.toUpperCase());
const dtime = (v: DateValue) => !v ? '—' : new Date(v).toLocaleString('en-MY', {
  timeZone: 'Asia/Kuala_Lumpur',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true
});
const day = (v: DateValue) => !v ? '—' : new Date(v).toLocaleDateString('en-MY', {
  timeZone: 'Asia/Kuala_Lumpur',
  day: '2-digit',
  month: 'short',
  year: 'numeric'
});
const ref = (o?: Partial<OrderSummary> | null) => o?.externalId || o?.id || '—';
const unitRef = (u?: Unit | null) => u?.reference || u?.id || '—';
const channelName = (c: string | null | undefined) => ({
  WEB: 'Web',
  SHOPEE: 'Shopee',
  LAZADA: 'Lazada',
  PROVIDER: 'Provider'
} as Record<string, string>)[String(c || '').toUpperCase()] || words(c);
const upper = (v: unknown) => String(v || '').toUpperCase();
const finalRefund = (r?: Partial<Refund> | null) => ['COMPLETED', 'APPROVED'].includes(upper(r?.status));
const displayQr = (u?: Unit | null): u is Unit & { qrCode: string } => Boolean( u?.status === 'ISSUED' && u?.deliveryStatus === 'DELIVERED' && u?.qrCode);
const channelFilter: SelectOption[] = [['', 'All channels'], ['WEB', 'Website'], ['SHOPEE', 'Shopee'], ['LAZADA', 'Lazada']];
const iconPaths = {
  refresh: <><path d="M20 11a8 8 0 1 0-2.3 6M20 4v7h-7" /></>,
  download: <><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" /></>,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
  back: <path d="M19 12H5m6 6-6-6 6-6" />,
  chev: <path d="m9 18 6-6-6-6" />,
  search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
  orders: <><path d="M6 7h12l2 14H4zM8 7V5a4 4 0 0 1 8 0v2" /></>,
  sim: <><rect x="5" y="3" width="14" height="18" rx="3" /><path d="M15 3v5l4 3M8 11h8v7H8zM12 11v7" /></>,
  alert: <><circle cx="12" cy="12" r="9" /><path d="M12 8v5m0 3h.01" /></>,
  time: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  check: <><circle cx="12" cy="12" r="9" /><path d="m8 12 3 3 5-6" /></>,
  wallet: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M17 9h4v6h-4a3 3 0 0 1 0-6z" /></>,
  chart: <><path d="M3 3v18h18M8 16v-4M13 16V8M18 16V5" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></>,
  external: <path d="M13 5h6v6m0-6-8 8M10 5H5v14h14v-5" />,
  edit: <path d="m15 5 4 4M4 20l5-1 11-11-4-4L5 15z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  lock: <><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V6a4 4 0 0 1 8 0v4" /></>,
  qr: <path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15v3h3v3m3-6v3m-9-6h3v3M12 3v3m0 12v3" />,
  link: <path d="m10 7 3-3a5 5 0 0 1 7 7l-3 3m-3 3-3 3a5 5 0 0 1-7-7l3-3m2 5 6-6" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="m12 2 2 3 3-1 2 2-1 3 4 2v2l-4 2 1 3-2 2-3-1-2 3-2-3-3 1-2-2 1-3-4-2v-2l4-2-1-3 2-2 3 1z" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></>,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  activity: <path d="M2 12h5l3-7 4 14 3-7h5" />
};
function Icon({
  name
}: { name: IconName }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{iconPaths[name] || iconPaths.check}</svg>;
}
async function api<T = unknown>(path: string, method = 'GET', body?: object): Promise<T> {
  const r = await fetch('/api' + path, {
    method,
    cache: 'no-store',
    headers: body !== undefined ? {
      'Content-Type': 'application/json'
    } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  let j: unknown;
  try {
    j = await r.json();
  } catch {
    throw Error('Backend returned an invalid response.');
  }
  if (!r.ok) {
    const detail = j && typeof j === 'object' && 'error' in j && typeof j.error === 'string' ? j.error : 'Request failed (' + r.status + ')';
    throw Error(detail);
  }
  // The internal JSON API is typed at its call sites.
  return j as T;
}
function useData<T>(path: string | null): DataQuery<T> {
  const [data, setData] = useState<T | null>(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState(''),
    [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!path) {setData(null);setLoading(false);return;}
    setData(null);
    let active = true;
    setLoading(true);
    setError('');
    api<T>(path).then(x => {
      if (active) setData(x);
    }).catch(e => {
      if (active) {
        setError(errorMessage(e));
        setData(null);
      }
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [path, revision]);
  return {
    data,
    loading,
    error,
    reload: () => setRevision(v => v + 1)
  };
}
function useAction() {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [error, setError] = useState('');
  return {
    busy,
    message,
    error,
    run: async <T,>(fn: () => Promise<T>, success = 'Changes saved'): Promise<T | undefined> => {
      setBusy(true);
      setError('');
      setMessage('');
      try {
        const result = await fn();
        setMessage(success);
        return result;
      } catch (e) {
        setError(errorMessage(e));
        return undefined;
      } finally {
        setBusy(false);
      }
    }
  };
}
function Notice({
  a
}: { a: ActionMessage }) {
  return a?.error ? <Callout color="red">{a.error}</Callout> : a?.message ? <Callout color="green">{a.message}</Callout> : null;
}
function Load({
  q,
  children
}: { q: DataQuery<unknown>; children: Node }) {
  if (q.loading && !q.data) return <div className="card op-state"><Icon name="time" /> Loading backend data…</div>;
  if (q.error) return <div className="card op-state"><Icon name="alert" /><div><b>Unable to load data</b><p>{q.error}</p><button className="btn" onClick={q.reload}>Retry request</button></div></div>;
  return children;
}
function Callout({
  children,
  color = 'blue',
  icon = 'alert'
}: { children: Node; color?: string; icon?: IconName }) {
  return <div className={'op-callout ' + color}><Icon name={icon} /><div>{children}</div></div>;
}
function Pill({
  value,
  color,
  children
}: { value?: unknown; color?: string; children?: Node }) {
  const s = upper(value),
    c = color || (['ISSUED', 'DELIVERED', 'COMPLETED', 'APPROVED', 'ACTIVE', 'INUSE', 'PAID', 'SYNCED', 'CONNECTED', 'PROCESSED', 'SUCCESS', 'AVAILABLE', 'MOCK CONNECTED', 'MOCK_CONNECTED'].includes(s) ? 'green' : ['QUEUED', 'PROCESSING', 'PENDING', 'REQUESTED', 'AWAITING', 'CREDIT_PENDING', 'RETRYING', 'PARTIALLY_REFUNDED'].includes(s) ? 'amber' : ['FAILED', 'EXCEPTION', 'REJECTED', 'REFUNDED', 'BLOCKED', 'ERROR', 'TIMEOUT'].includes(s) ? 'red' : ['DUPLICATE','NOT_ACTIVE','IGNORED','DUPLICATE_IGNORED'].includes(s) ? 'gray' : 'blue');
  return <span className={'pill ' + c}>{children || words(value)}</span>;
}
function Channel({
  value
}: { value?: string | null }) {
  const c = upper(value);
  return <span className="ch"><span className={'ch-logo ' + c.toLowerCase()}>{c === 'WEB' ? <Icon name="globe" /> : c === 'PROVIDER' ? <Icon name="sim" /> : c.charAt(0)}</span>{channelName(value)}</span>;
}
function Btn({
  children,
  icon,
  primary = false,
  onClick,
  disabled = false,
  href,
  type = 'button'
}: { children?: Node; icon?: IconName; primary?: boolean; onClick?: React.MouseEventHandler<HTMLButtonElement>; disabled?: boolean; href?: string; type?: 'button' | 'submit' | 'reset' }) {
  const cl = 'btn' + (primary ? ' primary' : '');
  const inner = <>{icon && <Icon name={icon} />} {children}</>;
  return href ? <Link className={cl} href={href}>{inner}</Link> : <button type={type} className={cl} onClick={onClick} disabled={disabled}>{inner}</button>;
}
function Head({
  title,
  subtitle,
  children,
  back
}: { title: Node; subtitle: Node; children?: Node; back?: readonly [string, string] }) {
  return <>{back && <Link className="op-back" href={back[0]}><Icon name="back" />{back[1]}</Link>}<div className="page-head op-head"><div><h1>{title}</h1><p>{subtitle}</p></div><div className="actions">{children}</div></div></>;
}
function CardHead({
  title,
  subtitle,
  children
}: { title: Node; subtitle?: Node; children?: Node }) {
  return <div className="card-h"><div><h2>{title}</h2>{subtitle && <p className="muted">{subtitle}</p>}</div>{children}</div>;
}
function Metrics({
  items
}: { items: MetricItem[] }) {
  return <div className="op-metrics">{items.map(([label, value, sub, icon], i) => <div key={label} className={'card op-metric ' + (!i ? 'accent' : '')}><div className="op-metric-label"><span className="op-metric-icon"><Icon name={icon} /></span>{label}</div><div className="op-metric-value">{value}</div><p className="op-metric-note">{sub}</p></div>)}</div>;
}
function Tabs({
  items,
  active,
  onChange
}: { items: TabItem[]; active: string; onChange: (value: string) => void }) {
  return <div className="op-tabs">{items.map(([v, label, count]) => <button key={v} className={active === v ? 'active' : ''} onClick={() => onChange(v)}>{label}{count !== undefined && <b>{fmt(count)}</b>}</button>)}</div>;
}
function Search({
  value,
  onChange,
  placeholder
}: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="op-search"><Icon name="search" /><input aria-label={placeholder} placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} /></label>;
}
function Select({
  value,
  onChange,
  options
}: { value: string; onChange: (value: string) => void; options: SelectOption[] }) {
  return <select className="op-input" value={value} onChange={e => onChange(e.target.value)}>{options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}</select>;
}
function Table({
  columns,
  children,
  empty,
  emptyMessage = 'No records match these filters.'
}: { columns: Node[]; children?: Node; empty: boolean; emptyMessage?: string }) {
  return <div className="op-table-wrap"><table className="op-table"><thead><tr>{columns.map((v, i) => <th key={i}>{v}</th>)}</tr></thead><tbody>{empty ? <tr><td colSpan={columns.length} className="op-empty">{emptyMessage}</td></tr> : children}</tbody></table></div>;
}
function Pager({
  size,
  page,
  setPage,
  count,
  label = 'records'
}: { size: number; page: number; setPage: (page: number) => void; count: number; label?: string }) {
  const max = Math.max(1, Math.ceil(count / size));
  return <div className="op-footer"><span>{count ? 'Showing ' + (page * size + 1) + '–' + Math.min((page + 1) * size, count) + ' of ' + fmt(count) + ' ' + label : 'No ' + label}</span><div className="op-pagination"><button disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button><button className="on">{page + 1}</button><button disabled={page >= max - 1} onClick={() => setPage(page + 1)}>›</button></div></div>;
}
function useFilters() {
  return useState('');
}
function usePaging<T>(rows: T[], size = 9) {
  const [page, setPage] = useState(0);
  const max = Math.max(0, Math.ceil(rows.length / size) - 1);
  const p = Math.min(page, max);
  return {
    page: p,
    setPage,
    size,
    shown: rows.slice(p * size, p * size + size)
  };
}
function exportCSV(name: string, headers: string[], rows: (string | number | boolean | null | undefined)[][]) {
  const esc = (x: string | number | boolean | null | undefined) => '"' + String(x ?? '').replace(/"/g, '""') + '"';
  const csv = [headers, ...rows].map(r => r.map(esc).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], {
    type: 'text/csv;charset=utf-8;'
  }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name + '.csv';
  a.click();
  URL.revokeObjectURL(url);
}
function Modal({
  title,
  close,
  children
}: { title: string; close: () => void; children: Node }) {
  return <div className="op-overlay" onClick={close}><section role="dialog" aria-modal="true" aria-label={title} className="op-modal" onClick={e => e.stopPropagation()}><div className="op-modal-head"><h2>{title}</h2><button className="btn" onClick={close} aria-label="Close"><Icon name="close" /></button></div>{children}</section></div>;
}
function Fields({
  items
}: { items: FieldItem[] }) {
  return <div className="op-fields">{items.map(([label, value, subtitle], i) => <div key={i}><label>{label}</label><div className="op-field-value">{value}</div>{subtitle && <small>{subtitle}</small>}</div>)}</div>;
}
function Row({
  label,
  children
}: { label: Node; children: Node }) {
  return <div className="op-row"><span>{label}</span><b>{children}</b></div>;
}
function Entry({
  label,
  value,
  sub,
  color,
  total = false
}: { label: Node; value: Node; sub?: Node; color?: string; total?: boolean }) {
  return <div className={'op-ledger-entry ' + (total ? 'total' : '')}><div>{label}{sub && <small>{sub}</small>}</div><b className={color || ''}>{value}</b></div>;
}
function Timeline({
  events = []
}: { events?: ActivityEvent[] }) {
  return <div className="op-timeline">{events.length ? events.map((e, i) => <div className="op-event" key={e.id || i}><div className={'op-event-icon ' + (upper(e.status) === 'FAILED' ? 'red' : 'green')}><Icon name={upper(e.status) === 'FAILED' ? 'alert' : 'check'} /></div><div><b>{e.title || words(e.type || e.status)}</b><p>{e.description || e.message || String(e.reference || '')}</p></div><time>{dtime(e.createdAt || e.at)}</time></div>) : <p className="muted">No activity records yet.</p>}</div>;
}
function orderTab(o: Order) {
  const units = o.units || [];
  if (units.some(u => u.status === 'FAILED') || upper(o.status) === 'FAILED') return 'EXCEPTION';
  if (units.some(u => ['QUEUED', 'PROCESSING'].includes(u.status)) || ['PENDING', 'PROCESSING'].includes(upper(o.status))) return 'PROCESSING';
  if (n(o.buyerRefundMyr) > 0 || units.some(u => u.status === 'REFUNDED') || upper(o.status).includes('REFUND')) return 'REFUNDED';
  return 'COMPLETED';
}
function orderLabel(o: Order): [string, string] {
  const units = o.units || [],
    failed = units.filter(u => u.status === 'FAILED').length,
    awaiting = units.filter(u => ['QUEUED', 'PROCESSING'].includes(u.status)).length,
    issued = units.filter(u => u.status === 'ISSUED' || u.status === 'REFUNDED').length;
  return failed ? [failed + ' failed', 'red'] : awaiting ? [awaiting + ' awaiting', 'amber'] : issued ? [issued + ' issued', 'green'] : [words(o.status), 'gray'];
}
function Orders() {
  const q = useData<OrderList>('/orders'),
    a = useAction();
  const orders = q.data?.orders || [];
  const [tab, S] = useState(''),
    [query, Q] = useFilters(),
    [ch, C] = useFilters(),
    [status, ST] = useFilters(),
    [dest, D] = useFilters(),
    [date, DateFilter] = useState(''),
    [checked, Check] = useState<string[]>([]);
  const lastSearch=useRef<string | null>(null);
  useEffect(()=>{const update=()=>{const search=window.location.search;if(search!==lastSearch.current){lastSearch.current=search;Q(new URLSearchParams(search).get('q')||'')}};update();window.addEventListener('popstate',update);return()=>window.removeEventListener('popstate',update);});
  const channels = useMemo(() => [...new Set(orders.flatMap(o => (o.units || []).map(u => u.country)).filter(Boolean))], [orders]);
  const rows = orders.filter(o => (!tab || orderTab(o) === tab) && (!ch || o.channel === ch) && (!status || orderTab(o) === status) && (!dest || (o.units || []).some(u => u.country === dest)) && (!date||new Date(o.createdAt).toLocaleDateString('en-CA',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'})===date) && (!query || [ref(o), o.customerName, o.email].join(' ').toLowerCase().includes(query.toLowerCase())));
  const pg = usePaging(rows);
  const count = (t: string) => orders.filter(o => orderTab(o) === t).length;
  const exportRows=checked.length?rows.filter(o=>checked.includes(o.id)):rows;
  const setCheck=(id: string,on: boolean)=>Check(prev=>on?[...new Set([...prev,id])]:prev.filter(x=>x!==id));
  const visibleChecked=pg.shown.length>0&&pg.shown.every(o=>checked.includes(o.id));
  const sync = () => a.run(async () => {
    await api('/integrations/SHOPEE/sync', 'POST', {});
    await api('/integrations/LAZADA/sync', 'POST', {});
    q.reload();
  }, 'Mock marketplace orders synchronised.');
  return <><Head title="Orders" subtitle="Manage purchases, fulfilment and refunds from all three sales channels."><Btn icon="download" onClick={() => exportCSV('orders', ['Order ID', 'Channel', 'Buyer', 'Units', 'Gross MYR', 'Profit MYR'], exportRows.map(o => [ref(o), o.channel, o.customerName, o.units?.length, o.grossMyr, o.profitMyr]))}>{checked.length?'Export selected':'Export orders'}</Btn><Btn primary icon="refresh" onClick={sync} disabled={a.busy}>Sync channels</Btn></Head><Notice a={a} /><Load q={q}><Metrics items={[['Orders', fmt(orders.length), 'Across all sales channels', 'orders'], ['Pending fulfilment', fmt(count('PROCESSING')), 'Awaiting provider callback', 'sim'], ['Fulfilment exceptions', fmt(count('EXCEPTION')), 'Review failed eSIM units', 'alert'], ['Open refund requests', fmt(orders.flatMap(o => o.refunds || []).filter(r => !['COMPLETED','REJECTED'].includes(upper(r.status))).length), 'Awaiting review or credit', 'refresh']]} /><div className="card"><Tabs active={tab} onChange={v => {
          S(v);
          pg.setPage(0);
        }} items={[['', 'All orders', orders.length], ['PROCESSING', 'Processing', count('PROCESSING')], ['COMPLETED', 'Completed', count('COMPLETED')], ['EXCEPTION', 'Exceptions', count('EXCEPTION')], ['REFUNDED', 'Refunded', count('REFUNDED')]]} /><div className="op-toolbar"><Search value={query} onChange={Q} placeholder="Search order ID or buyer…" /><Select value={ch} onChange={C} options={channelFilter} /><Select value={status} onChange={ST} options={[['', 'All statuses'], ['PROCESSING', 'Processing'], ['EXCEPTION', 'Exceptions'], ['COMPLETED', 'Completed'], ['REFUNDED', 'Refunded']]} /><Select value={dest} onChange={D} options={[['', 'All destinations'], ...channels.map(x => [x, x] as const)]} /><label className="op-date op-push">Date <input type="date" value={date} aria-label="Filter by order date" onChange={e=>DateFilter(e.target.value)} /></label></div><Table columns={[<input key="check-all" type="checkbox" checked={visibleChecked} aria-label="Select this page of orders" onChange={e=>{const on=e.target.checked;Check(prev=>on?[...new Set([...prev,...pg.shown.map(o=>o.id)])]:prev.filter(id=>!pg.shown.some(o=>o.id===id)))}} />,'Order ID / placed at', 'Channel', 'Buyer', 'eSIM units', 'Fulfilment', 'Gross sales', 'Net profit', 'Refunds', '']} empty={!rows.length}>{pg.shown.map(o => {
            let [label, color] = orderLabel(o),
              r = (o.units || []).filter(u => u.status === 'REFUNDED').length;
            return <tr key={o.id} className={checked.includes(o.id)?'op-selected':''}><td><input type="checkbox" checked={checked.includes(o.id)} aria-label={'Select '+ref(o)} onChange={e=>setCheck(o.id,e.target.checked)} /></td><td><Link className="op-id" title={ref(o)} href={'/orders/' + o.id}>{ref(o)}</Link><small>{dtime(o.createdAt)}</small></td><td><Channel value={o.channel} /></td><td>{o.customerName || '—'}</td><td>{o.units?.length ?? '—'}</td><td><Pill color={color}>{label}</Pill></td><td className="op-value">{money(o.grossMyr)}</td><td className={n(o.profitMyr) < 0 ? 'negative' : 'positive'}>{['PROCESSING','EXCEPTION'].includes(orderTab(o))?'—':money(o.profitMyr)}</td><td><Pill color={r===o.units?.length&&r?'red':r?'amber':'gray'}>{r===o.units?.length&&r?'Full refund':r?r + ' of ' + o.units.length:'None'}</Pill></td><td><Link className="op-inline-link" href={'/orders/' + o.id} aria-label={'View ' + ref(o)}><Icon name="chev" /></Link></td></tr>;
          })}</Table><Pager {...pg} count={rows.length} label="orders" /></div><p className="op-note">Provider cost and profit are reconciled with recorded channel receipts and refunds. Demo marketplace orders are imported via mock adapters.</p></Load></>;
}
function OrderDetail({
  id
}: { id: string }) {
  const q = useData<Order>('/orders/' + encodeURIComponent(id)),
    [qr, setQr] = useState<(Unit & { qrCode: string }) | null>(null),
    o: Partial<Order> = q.data || {},
    units = o.units || [],
    refunds = o.refunds || [],
    issued = units.filter(u => ['ISSUED', 'REFUNDED'].includes(u.status)).length,
    refunded = units.filter(u => u.status === 'REFUNDED').length,
    latest = refunds[0];
  const p = units[0];
  const providerUsd = units.filter(u=>u.status==='ISSUED'||u.iccid).reduce((a, u) => a + n(u.costUsd), 0);
  const financeBefore = n(o.grossMyr) - n(o.feesMyr);
  return <><Head title={<span className="op-titleline">{ref(o) === '—' ? 'Order detail' : ref(o)} {o.id && <Pill value={o.status} />}</span>} subtitle={o.createdAt ? 'Placed on ' + dtime(o.createdAt) + ' · Order source: ' + channelName(o.channel) : 'Order and per-unit fulfilment'} back={['/orders', 'All orders']}><Btn icon="download" onClick={() => exportCSV('order-' + ref(o), ['Unit', 'Product', 'Provider order', 'Status', 'MYR', 'USD'], units.map(u => [u.id, u.productName, u.providerOrderNo, u.status, u.priceMyr, u.costUsd]))}>Download receipt</Btn>{latest && <Btn primary icon="refresh" href={'/refunds/' + latest.id}>View refund</Btn>}</Head><Load q={q}><div className="op-split"><div className="op-stack"><div className="card"><CardHead title="Order information" subtitle="Payment and fulfilment summary" /><Fields items={[['Sales channel', <Channel value={o.channel} />, o.financeSource], ['Buyer', o.customerName || '—', o.email], ['Payment status', <Pill color="green">{money(o.grossMyr)} received</Pill>, o.financeSource], ['Order total', money(o.grossMyr), 'MYR · before refunds'], ['Units bought', String(units.length), 'One provider order per unit'], ['Order status', <Pill value={o.status} />, refunded + ' refunded · ' + (units.length - refunded) + ' remaining']]} /></div><div className="card"><CardHead title="eSIM fulfilment" subtitle="Each purchased unit has its own provider order and QR record."><Pill color="green">{issued} issued</Pill></CardHead>{p && <div className="op-product"><div className="op-square"><Icon name="sim" /></div><div><b>{p.country || ''} · {p.allowance || p.productName}, {p.days} days</b><small>{money(p.priceMyr)} per unit · {money(p.costUsd, 'USD')} cost per unit</small><small>{p.productName}</small></div></div>}<Table columns={['Unit / provider order', 'ICCID', 'Provider status', 'QR / delivery', 'Refund']} empty={!units.length}>{units.map(u => <tr key={u.id}><td><b className="op-id">{unitRef(u)}</b><small>{u.providerOrderNo || 'Pending provider order'}</small></td><td>{u.iccid ? '•••• ' + String(u.iccid).slice(-4) : '—'}</td><td><Pill value={u.status==='ISSUED'?(u.activation||u.status):u.status} /></td><td>{displayQr(u) ? <button className="op-inline-btn" onClick={() => setQr(u)}><Icon name="qr" /> View QR</button> : <Pill value={u.status === 'REFUNDED' ? 'BLOCKED' : u.deliveryStatus} color={u.status === 'REFUNDED' ? 'red' : 'gray'} />}<small>{words(u.deliveryStatus)}</small></td><td><Pill color={u.status === 'REFUNDED' ? 'red' : 'gray'}>{u.status === 'REFUNDED' ? 'Refunded' : 'None'}</Pill></td></tr>)}</Table>{refunded > 0 && <div className="op-pad"><Callout color="green" icon="check">Refunded units are blocked from QR display and future delivery. Other units remain unaffected.</Callout></div>}</div><div className="card"><CardHead title="Order activity" subtitle="Latest changes and delivery events" /><Timeline events={o.events || []} /></div></div><div className="op-stack"><div className="card op-side"><h2>Order profitability</h2><p className="muted">MYR · payment and provider records reconciled</p><div className="op-ledger-title">{channelName(o.channel)} settlement</div><Entry label="Buyer payment" value={money(o.grossMyr)} sub={o.financeSource} /><Entry label="Payment fees" value={money(o.feesMyr)} /><Entry label="Buyer refund" value={'−' + money(o.buyerRefundMyr)} color="negative" /><Entry label="Net channel proceeds" value={money(o.netProceedsMyr ?? financeBefore - n(o.buyerRefundMyr))} total /><div className="op-ledger-title">Provider settlement</div><Entry label="Purchase cost" value={'−' + money(o.providerCostMyr)} sub={money(providerUsd, 'USD') + ' · order FX'} color="negative" /><Entry label="Provider credit" value={'+' + money(o.providerCreditMyr)} sub="Manual provider credit" color="positive" /><Entry label="Net provider cost" total value={money(n(o.providerCostMyr) - n(o.providerCreditMyr))} /><div className="op-net"><div><b>Net profit</b><strong>{money(o.profitMyr)}</strong></div><small>Channel receipts − fees − refunds − provider cost + provider credits.</small></div><p className="op-note">FX rate recorded at order: {p?.fxRate ? money(p.fxRate) + ' / USD' : '—'}.</p></div>{latest && <div className="card op-side"><h2>Refund summary</h2><p className="muted">{latest.id}</p><Row label="Case">{words(latest.activationAtRequest)}</Row><Row label="Units refunded">{refunded} of {units.length}</Row><Row label="Buyer refund">{money(latest.buyerRefundMyr)}</Row><Row label="Provider credit">{money(latest.providerCreditUsd, 'USD')}</Row><Row label="QR access"><Pill value={finalRefund(latest)?"BLOCKED":"AVAILABLE"} /></Row><Row label="Refund status"><Pill value={latest.status} /></Row><Btn href={'/refunds/' + latest.id} icon="external">View refund record</Btn></div>}</div></div></Load>{qr && <Modal title="eSIM installation record" close={() => setQr(null)}><Callout color="amber">Demo provider credentials — not a live eSIM. Do not share installation details.</Callout><div className="op-modal-qr"><QRCodeSVG value={qr.qrCode} size={180} marginSize={4} title="Demo eSIM installation QR code" /></div><p className="op-modal-code">{qr.qrCode}</p><Btn icon="qr" onClick={() => navigator.clipboard?.writeText(qr.qrCode)}>Copy LPA string</Btn></Modal>}</>;
}
function Fulfilment() {
  const q = useData<UnitList>('/fulfilment'),
    a = useAction(),
    units = q.data?.units || [];
  const [selected, setSelected] = useState(''),
    [tab, T] = useFilters(),
    [search, S] = useFilters(),
    [ch, C] = useFilters(),
    [status, ST] = useFilters();
  const rows = units.filter(u => (!tab || u.status === tab) && (!status || u.status === status) && (!ch || (u.channel || u.order?.channel) === ch) && (!search || [u.id, u.iccid, u.providerOrderNo, u.orderId, u.externalId, u.order?.externalId].join(' ').toLowerCase().includes(search.toLowerCase())));
  const pg = usePaging(rows, 7);
  const sel = rows.find(u => u.id === selected) || rows[0];
  const activity = useData<Order>(sel?.orderId?'/orders/'+encodeURIComponent(sel.orderId):null);
  const cnt = (s: string) => units.filter(u => u.status === s).length;
  const retry = () => a.run(async () => {
    await api('/fulfilment/' + sel.id + '/retry', 'POST', {});
    q.reload();
  }, 'Retry queued using the original idempotency key.');
  const process = () => a.run(async () => {
    await api('/fulfilment/process', 'POST', {});
    q.reload();
  }, 'Pending demo requests processed.');
  return <><Head title="eSIM fulfilment" subtitle="Monitor per-unit provider orders, callbacks and delivery."><Btn icon="download" onClick={() => exportCSV('fulfilment', ['Unit', 'Provider order', 'State', 'Delivery'], rows.map(u => [u.id, u.providerOrderNo, u.status, u.deliveryStatus]))}>Export activity</Btn><Btn icon="refresh" primary onClick={q.reload}>Refresh queue</Btn></Head><Notice a={a} /><Load q={q}><Metrics items={[['Units queued', fmt(cnt('QUEUED')), 'Orders awaiting purchase', 'sim'], ['Awaiting callback', fmt(cnt('PROCESSING')), 'Provider purchase accepted', 'time'], ['Issued', fmt(cnt('ISSUED')), 'Delivery recorded per unit', 'check'], ['Needs attention', fmt(cnt('FAILED')), 'Timeout / provider rejection', 'alert']]} /><div className="op-split"><div className="op-stack"><div className="card"><Tabs active={tab} onChange={T} items={[['', 'All units'], ['QUEUED', 'Queued', cnt('QUEUED')], ['PROCESSING', 'Awaiting', cnt('PROCESSING')], ['FAILED', 'Failed', cnt('FAILED')], ['ISSUED', 'Issued', cnt('ISSUED')]]} /><div className="op-toolbar"><Search value={search} onChange={S} placeholder="Search unit, order or ICCID…" /><Select value={ch} onChange={C} options={channelFilter} /><Select value={status} onChange={ST} options={[['', 'All statuses'], ...['QUEUED', 'PROCESSING', 'FAILED', 'ISSUED', 'REFUNDED'].map(x => [x, words(x)] as const)]} /></div><Table columns={['eSIM unit / order', 'Channel', 'Purchase state', 'Delivery', 'Attempt', 'Updated', '']} empty={!rows.length}>{pg.shown.map(u => <tr key={u.id} onClick={() => setSelected(u.id)} className={'op-select-row ' + (sel?.id === u.id ? 'op-selected' : '')}><td><button className="op-id op-link-button" onClick={() => setSelected(u.id)}>{unitRef(u)}</button><small>{u.order?.externalId || u.externalId || u.orderId || '—'}</small></td><td><Channel value={u.channel || u.order?.channel} /></td><td><Pill value={u.status} /></td><td><Pill value={u.deliveryStatus} /></td><td>{u.attempts ?? u.attempt ?? '—'}</td><td>{dtime(u.updatedAt || u.createdAt)}</td><td><Icon name="chev" /></td></tr>)}</Table><Pager {...pg} count={rows.length} label="units" /></div><div className="card"><CardHead title="Duplicate prevention" /><div className="op-guard-grid">{[['Unique order intake', 'Channel + external order ID'], ['One purchase per unit', 'Persisted idempotency key'], ['Once-only delivery', 'Deduplicate callback and delivery']].map(([t, d]) => <div className="op-guard" key={t}><Icon name="check" /><div><b>{t}</b><small>{d}</small></div></div>)}</div><div className="op-pad"><Callout icon="check" color="green">Latest recorded callbacks are available in <Link href="/webhooks">webhook logs</Link>.</Callout></div></div></div><div className="op-stack"><div className="card op-side"><div className="op-row"><h2>Selected unit</h2>{sel && <Pill value={sel.status} />}</div>{sel ? <><p className="muted">{unitRef(sel)}</p><Row label="Channel order">{sel.order?.externalId || sel.externalId || sel.orderId || '—'}</Row><Row label="Provider order">{sel.providerOrderNo || 'Unknown'}</Row><Row label="Attempt">{sel.attempts ?? sel.attempt ?? '—'}</Row><Row label="Delivery"><Pill value={sel.deliveryStatus} /></Row><div className="op-divider" /><p className="muted">Idempotency key</p><div className="op-code">{sel.idempotencyKey || 'Not available'}</div><div className="op-divider" /><Callout color="amber">Retry uses the same persisted per-unit key. Wait for the asynchronous provider result.</Callout><div className="op-button-stack"><Btn primary icon="refresh" disabled={a.busy || !['FAILED', 'PROCESSING', 'QUEUED'].includes(sel.status)} onClick={retry}>Retry same purchase request</Btn><Btn icon="check" disabled={a.busy} onClick={process}>Process pending mock requests</Btn>{sel.orderId && <Btn href={'/orders/' + sel.orderId} icon="external">View channel order</Btn>}</div></> : <p className="muted">Select a unit to review its provider request.</p>}</div><div className="card"><CardHead title="Selected unit activity" subtitle="Request / callback history" /><Load q={activity}><Timeline events={(activity.data?.events||[]).filter(e=>e.reference===sel?.id||e.reference===sel?.providerOrderNo||e.reference===sel?.idempotencyKey||e.payload?.unitId===sel?.id||e.payload?.idempotencyKey===sel?.idempotencyKey)} /></Load></div></div></div><p className="op-note">Demo queue and retry controls · no real provider purchase requests.</p></Load></>;
}
function Refunds() {
  const q = useData<RefundList>('/refunds'),
    rowsAll = q.data?.refunds || [],
    [tab, T] = useFilters(),
    [search, S] = useFilters(),
    [ch, C] = useFilters(),
    [kind, K] = useFilters(),
    [record, R] = useState(false);
  const statusOf = (r: Refund) => upper(r.status)==='REQUESTED'?'PENDING':upper(r.status);
  const cnt = (s: string) => rowsAll.filter(r => statusOf(r) === s).length;
  const rows = rowsAll.filter(r => (!tab || statusOf(r) === tab) && (!ch || r.order?.channel === ch) && (!kind || (kind === 'USED' ? ['ACTIVE', 'INUSE'].includes(r.activationAtRequest) : r.activationAtRequest === 'NOT_ACTIVE')) && (!search || [r.id, ref(r.order), r.order?.customerName, r.reason].join(' ').toLowerCase().includes(search.toLowerCase())));
  const pg = usePaging(rows, 6);
  const done = rowsAll.filter(finalRefund),
    buyer = done.reduce((a, r) => a + n(r.buyerRefundMyr), 0),
    credit = done.reduce((a, r) => a + n(r.providerCreditMyr), 0),
    usd = done.reduce((a, r) => a + n(r.providerCreditUsd), 0);
  return <><Head title="Refunds" subtitle="Manage buyer reimbursements and provider credits for individual eSIM units."><Btn icon="download" onClick={() => exportCSV('refunds', ['Refund', 'Order', 'Status', 'Buyer refund MYR', 'Provider credit USD'], rows.map(r => [r.id, r.orderId, r.status, r.buyerRefundMyr, r.providerCreditUsd]))}>Export</Btn><Btn primary icon="plus" onClick={() => R(true)}>Record refund</Btn></Head><Load q={q}><Metrics items={[['Open requests', fmt(rowsAll.filter(r => !['COMPLETED','REJECTED'].includes(upper(r.status))).length), 'Awaiting review or provider credit', 'refresh'], ['Buyer reimbursed', money(buyer), 'Confirmed buyer refunds', 'wallet'], ['Provider credits', money(usd, 'USD'), money(credit) + ' converted', 'wallet'], ['Net refund adjustment', signed(credit - buyer), 'Provider credits − buyer refunds', 'chart']]} /><Callout><strong>Provider refunds are manual.</strong> Request a credit with provider support, then record the actual USD amount per refunded eSIM. Record zero if nothing is credited.</Callout><div className="card"><Tabs active={tab} onChange={T} items={[['', 'All refunds', rowsAll.length], ['PENDING', 'Awaiting review', cnt('PENDING')], ['APPROVED', 'Provider credit pending', cnt('APPROVED')], ['COMPLETED', 'Completed', cnt('COMPLETED')], ['REJECTED', 'Rejected', cnt('REJECTED')]]} /><div className="op-toolbar"><Search value={search} onChange={S} placeholder="Find refund, order, buyer…" /><Select value={ch} onChange={C} options={channelFilter} /><Select value={kind} onChange={K} options={[['', 'All refund types'], ['UNUSED', 'Before activation'], ['USED', 'After use']]} /><span className="op-push muted">{rows.length} refunds</span></div><Table columns={['Refund ID', 'Order / buyer', 'Channel', 'Refund scope', 'Status', 'Buyer refund', 'Provider credit', 'QR access', '']} empty={!rows.length}>{pg.shown.map(r => <tr key={r.id}><td><Link className="op-id" title={r.id} href={'/refunds/' + r.id}>{r.id}</Link><small>{dtime(r.createdAt)}</small></td><td><Link className="op-id" href={'/orders/' + r.orderId}>{ref(r.order)}</Link><small>{r.order?.customerName || '—'}</small></td><td><Channel value={r.order?.channel} /></td><td><b>{r.activationAtRequest === 'NOT_ACTIVE' ? 'Before activation' : 'After use'}</b><small>One eSIM unit · {r.reason || 'Refund request'}</small></td><td><Pill value={r.status} /></td><td>{money(r.buyerRefundMyr)}</td><td>{r.providerCreditUsd == null ? 'Not recorded' : money(r.providerCreditUsd, 'USD')}<small>{r.providerCreditMyr != null ? money(r.providerCreditMyr) : ''}</small></td><td><Pill color={finalRefund(r) ? 'red' : 'green'}>{finalRefund(r) ? 'Hidden' : 'Available'}</Pill></td><td><Link href={'/refunds/' + r.id} className="op-inline-link">{finalRefund(r) ? 'View' : 'Review'} →</Link></td></tr>)}</Table><Pager {...pg} count={rows.length} label="refunds" /></div><p className="op-note">Buyer reimbursement and provider credit are separate settlement records.</p></Load>{record && <RecordRefund close={() => R(false)} saved={() => {
      R(false);
      q.reload();
    }} />}</>;
}
function RecordRefund({
  close,
  saved
}: { close: () => void; saved: () => void }) {
  const q = useData<OrderList>('/orders'),
    a = useAction();
  const [order, O] = useState(''),
    [unit, U] = useState(''),
    [reason, R] = useState(''),
    [amount, A] = useState('');
  const orders = q.data?.orders || [],
    o = orders.find(x => x.id === order),
    eligible = (o?.units || []).filter(u => u.status !== 'REFUNDED' && !(o?.refunds || []).some(r => r.unitId === u.id && r.status !== 'REJECTED'));
  const selected = eligible.find(u => u.id === unit);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const result = await a.run(() => api('/refunds', 'POST', {
      orderId: order,
      unitId: unit,
      reason,
      buyerRefundMyr: Number(amount)
    }), 'Refund request recorded.');
    if (result) saved();
  }
  return <Modal title="Record refund request" close={close}><Notice a={a} /><Load q={q}><form className="op-form" onSubmit={submit}><label>Order<Select value={order} onChange={v => {
            O(v);
            U('');
            A('');
          }} options={[['', 'Select an order'], ...orders.map(o => [o.id, ref(o) + ' · ' + o.customerName] as const)]} /></label><label>Affected eSIM<Select value={unit} onChange={v => {
            U(v);
            A(String(eligible.find(u => u.id === v)?.priceMyr ?? ''));
          }} options={[['', 'Select eSIM'], ...eligible.map(u => [u.id, unitRef(u) + ' · ' + u.productName] as const)]} /></label><label>Buyer refund (MYR)<input className="op-input" type="number" min="0" step="0.01" max={selected?.priceMyr??undefined} value={amount} onChange={e => A(e.target.value)} required /></label><label>Reason<textarea className="op-textarea" value={reason} onChange={e => R(e.target.value)} required /></label><Btn primary type="submit" disabled={a.busy || !unit || !reason}>Create refund request</Btn></form></Load></Modal>;
}
function RefundDetail({
  id
}: { id: string }) {
  const q = useData<Refund>('/refunds/' + encodeURIComponent(id)),
    a = useAction(),
    r: Partial<Refund> = q.data || {};
  const orderQuery = useData<Order>(r.orderId?'/orders/'+encodeURIComponent(r.orderId):null),
    o: Partial<Order> = orderQuery.data || r.order || {},
    target = (o.units || []).find(u => u.id === r.unitId) || r.unit;
  const [buyer, B] = useState(''),
    [credit, C] = useState(''),
    [note, N] = useState('');
  useEffect(() => {
    if (q.data) {
      B(String(q.data.buyerRefundMyr ?? 0));
      C(String(q.data.providerCreditUsd ?? 0));
      N(q.data.note || '');
    }
  }, [q.data]);
  const fx = n(target?.fxRate ?? r.fxRate ?? 0),
    net = n(credit) * fx - n(buyer),
    complete = upper(r.status) === 'COMPLETED',
    approved = upper(r.status) === 'APPROVED',
    rejected = upper(r.status) === 'REJECTED';
  const save = (status: RefundDecision) => a.run(async () => {
    await api('/refunds/' + id, 'PATCH', {
      status,
      ...(status!=='REJECTED'?{buyerRefundMyr:Number(buyer)}:{}),
      ...(status==='COMPLETED'?{providerCreditUsd:Number(credit)}:{}),
      note
    });
    q.reload();
    orderQuery.reload();
  }, 'Refund record updated.');
  const orderProfit = n(o.profitMyr),
    before = orderProfit + (finalRefund(r) ? n(r.buyerRefundMyr) - n(r.providerCreditMyr) : 0),
    after = rejected ? orderProfit : before + net;
  const combined={data:q.data&&orderQuery.data?true:null,loading:q.loading||orderQuery.loading||(!orderQuery.data&&!q.error&&!orderQuery.error),error:q.error||orderQuery.error,reload:()=>{q.reload();orderQuery.reload()}};
  return <><Head title={<span className="op-titleline">{r.id || 'Refund detail'} {r.id && <Pill value={r.status} />}</span>} subtitle={r.createdAt ? channelName(o.channel) + ' · ' + ref(o) + ' · requested on ' + day(r.createdAt) : 'Refund request and manual provider credit'} back={['/refunds', 'All refund requests']}><Btn href={r.orderId?'/orders/' + r.orderId:undefined} disabled={!r.orderId} icon="external">View order</Btn><Btn icon="download" onClick={() => exportCSV('refund-' + id, ['Refund', 'Order', 'Buyer MYR', 'Provider USD', 'Status'], [[r.id, r.orderId, r.buyerRefundMyr, r.providerCreditUsd, r.status]])}>Export record</Btn></Head><Notice a={a} /><Load q={combined}><div className="op-split"><div className="op-stack"><div className="card"><CardHead title="Refund request" subtitle="Refund only the requested unit; keep remaining units unaffected."><Pill color="amber">Per-unit refund</Pill></CardHead><Fields items={[['Buyer', o.customerName || '—', o.email], ['Source', <Channel value={o.channel} />, r.reason], ['Order ID', ref(o), money(o.grossMyr) + ' paid']]} /><div className="op-case-grid">{[['Before activation', 'Requested unit not in use'], ['After some usage', 'Provider credit may be reduced'], ['Partial order refund', 'Selected eSIM only']].map(([t, d], i) => <div className={'op-case ' + (i === 0 && r.activationAtRequest === 'NOT_ACTIVE' || i === 1 && r.activationAtRequest !== 'NOT_ACTIVE' || i === 2 && (o.units?.length||0)>1 ? 'active' : '')} key={t}><b>{t}</b><small>{d}</small></div>)}</div><div className="op-pad"><Callout color="green" icon="check">Refund applies to {r.unitId} only. Other units remain unaffected and available.</Callout></div></div><div className="card"><CardHead title="Affected eSIM units" subtitle="Provider activation status is recorded at the time of request."><Pill color="blue">1 selected</Pill></CardHead><Table columns={['Unit / plan', 'Activation at request', 'Refund amount', 'QR access']} empty={!target}>{(o.units?.length ? o.units : target ? [target] : []).map(u => <tr key={u.id} className={u.id === r.unitId ? 'op-selected' : ''}><td><b className="op-id">{unitRef(u)}</b><small>{u.productName || [u.country, u.allowance, u.days + ' days'].join(' · ')}</small></td><td><Pill value={u.id === r.unitId ? r.activationAtRequest : u.activation} /></td><td>{u.id === r.unitId ? money(r.buyerRefundMyr) : '—'}</td><td><Pill value={u.status === 'REFUNDED' ? 'BLOCKED' : u.status==='ISSUED'&&u.deliveryStatus==='DELIVERED'?'AVAILABLE':'PENDING'} color={u.status === 'REFUNDED' ? 'red' : u.status==='ISSUED'&&u.deliveryStatus==='DELIVERED'?'green':'amber'} /></td></tr>)}</Table></div><div className="card"><CardHead title="Refund & provider credit record" subtitle="Buyer refund is processed separately from provider credit."><Pill value={r.status} /></CardHead><form className="op-pad op-form" onSubmit={e => {
              e.preventDefault();
              save('COMPLETED');
            }}><div className="op-form-grid"><label>Buyer refund (MYR)<input className="op-input" type="number" min="0" max={target?.priceMyr??undefined} step=".01" value={buyer} onChange={e => B(e.target.value)} required disabled={rejected||approved||complete} /></label><label>Manual provider credit (USD)<input className="op-input" type="number" min="0" max={target?.costUsd??undefined} step=".01" value={credit} onChange={e => C(e.target.value)} required disabled={rejected} /></label><label>Recorded exchange rate<div className="op-readonly">{fx.toFixed(2)} MYR / USD</div></label><label className="wide">Credit note / manual confirmation<textarea className="op-textarea" value={note} onChange={e => N(e.target.value)} placeholder="Provider confirmation or refund note" disabled={rejected} /></label></div><p className="op-note">Provider credit may be USD 0.00. No refund API is available.</p><div className="op-form-actions">{!complete && !approved && !rejected && <><Btn onClick={() => save('REJECTED')} disabled={a.busy}>Reject request</Btn><Btn onClick={() => save('APPROVED')} disabled={a.busy||buyer===''||n(buyer)<0||n(buyer)>n(target?.priceMyr)}>Approve buyer refund</Btn></>}{!rejected && <Btn primary icon="edit" type="submit" disabled={a.busy}>{complete ? 'Save credit record' : 'Record credit & complete'}</Btn>}</div></form></div></div><div className="op-stack"><div className="card op-side"><h2>Refund reconciliation</h2><p className="muted">Separate settlement amounts</p><Row label="Buyer refund">{money(buyer)}</Row><Row label="Provider credit">{money(credit, 'USD')}</Row><Row label="Converted credit">{money(n(credit) * fx)}</Row><div className="op-divider" /><Row label="Net refund adjustment">{signed(net)}</Row><Row label="Order profit before refund">{money(before)}</Row><div className="op-net"><div><b>{rejected?'Order profit (request rejected)':complete?'Order profit after refund':'Projected order profit'}</b><strong>{money(after)}</strong></div><small>{rejected?'No approved buyer refund or provider credit.':money(before)+' − '+money(buyer)+' + '+money(n(credit)*fx)+' · MYR'}</small></div><p className="op-note">FX 1 USD = {fx.toFixed(2)} MYR.</p></div><div className="card op-side"><h2>Delivery control</h2><Row label="Affected unit QR display"><Pill color={target?.status === 'REFUNDED' ? 'red' : 'amber'}>{target?.status === 'REFUNDED' ? 'Blocked' : 'Pending review'}</Pill></Row><Row label="Other units"><Pill color="green">Unaffected</Pill></Row><Callout color="amber">Local QR access is blocked after refund approval. Carrier-side cancellation must be arranged with the provider separately.</Callout></div><div className="card"><CardHead title="Refund timeline" subtitle="All times MYT" /><Timeline events={r.events || [{
              title: 'Request received',
              description: r.reason,
              createdAt: r.createdAt,
              status: r.status
            }]} /></div></div></div></Load></>;
}
function Reports() {
  const [channel, C] = useState(''),
    [start, S] = useState(''),
    [end, E] = useState('');
  const q = useData<ProfitReport>('/reports?' + new URLSearchParams({
      channel,
      start,
      end
    })),
    d: Partial<ProfitReport> = q.data || {},
    channels = d.channels || [],
    days = d.daily || [],
    dest = d.destinations || [],
    p = n(d.profitMyr),
    proceeds = n(d.proceedsMyr ?? n(d.grossMyr) - n(d.feesMyr)),
    max = Math.max(1, ...days.map(x => Math.abs(n(x.profitMyr)))),
    destMax = Math.max(1, ...dest.map(x => Math.abs(n(x.profitMyr))));
  const total = (k: keyof FinancialTotals) => channels.reduce((s, x) => s + n(x[k]), 0);
  return <><Head title="Profit report" subtitle="Analyse realised order profit by sales channel, day and destination."><label className="op-date">From <input type="date" value={start} onChange={e => S(e.target.value)} /></label><label className="op-date">To <input type="date" value={end} onChange={e => E(e.target.value)} /></label><Btn icon="download" primary onClick={() => exportCSV('profit-report', ['Channel', 'Gross MYR', 'Fees MYR', 'Provider cost MYR', 'Buyer refund MYR', 'Provider credit MYR', 'Profit MYR'], channels.map(x => [x.channel, x.grossMyr, x.feesMyr, x.providerCostMyr, x.buyerRefundMyr, x.providerCreditMyr, x.profitMyr]))}>Export CSV</Btn></Head><Load q={q}><Metrics items={[['Net order profit', money(p), (proceeds ? (p / proceeds * 100).toFixed(1) : '0.0') + '% of proceeds before refunds', 'chart'], ['Channel proceeds', money(proceeds), 'Before buyer refunds · less fees', 'wallet'], ['Provider cost', money(d.providerCostMyr), 'Stored transaction FX rates', 'wallet'], ['Net refund adjustment', signed(d.netRefundMyr), 'Provider credits − buyer refunds', 'refresh']]} /><div className="op-report-grid"><div className="card"><CardHead title="Net profit by day" subtitle="Daily MYR · after refunds"><Select value={channel} onChange={C} options={channelFilter} /></CardHead>{days.length ? <div className="op-chart"><div className="op-y-axis">{[1, .75, .5, .25, 0].map(x => <span key={x}>{fmt(Math.round(x * max))}</span>)}</div><div className="op-bararea">{days.map((x, i) => <div key={i} className="op-bar-item"><div className="op-bar-value">{fmt(n(x.profitMyr).toFixed(2))}</div><div className={'op-chart-bar ' + (n(x.profitMyr) < 0 ? 'loss' : '')} style={{
                  height: Math.max(1, Math.abs(n(x.profitMyr)) / max * 142) + 'px'
                }} /><small>{new Date(x.date).toLocaleDateString('en-MY', {
                    day: 'numeric',
                    month: 'short'
                  })}</small></div>)}</div></div> : <div className="op-empty">No daily profit for these filters.</div>}</div><div className="card"><CardHead title="Profit by destination" subtitle="MYR · all sales channels" /><div className="op-pad op-dest-bars">{dest.length ? dest.map((x, i) => <div key={i}><div className="op-row"><span>{x.country}</span><b>{money(x.profitMyr)}</b></div><div className="op-bar-track"><div style={{
                  width: Math.abs(n(x.profitMyr)) / destMax * 100 + '%',
                  background: n(x.profitMyr) < 0 ? '#d75f79' : undefined
                }} /></div></div>) : <p className="muted">No destination data.</p>}</div></div></div><div className="card"><CardHead title="Channel profitability" subtitle="Comparison in MYR · channel proceeds before buyer refunds" /><Table columns={['Channel', 'Channel proceeds', 'Provider cost', 'Buyer refund', 'Provider credit', 'Net order profit', 'Profit / proceeds']} empty={!channels.length}>{channels.map(x => {
            const base = n(x.proceedsMyr ?? n(x.grossMyr) - n(x.feesMyr));
            return <tr key={x.channel}><td><Channel value={x.channel} /></td><td>{money(base)}</td><td>{money(x.providerCostMyr)}</td><td>{money(x.buyerRefundMyr)}</td><td>{money(x.providerCreditMyr)}</td><td className={n(x.profitMyr) < 0 ? 'negative' : 'positive'}>{money(x.profitMyr)}</td><td>{base ? (n(x.profitMyr) / base * 100).toFixed(1) + '%' : '—'}</td></tr>;
          })}<tr className="op-total"><td>Total</td><td>{money(proceeds)}</td><td>{money(total('providerCostMyr'))}</td><td>{money(total('buyerRefundMyr'))}</td><td>{money(total('providerCreditMyr'))}</td><td>{money(p)}</td><td>{proceeds ? (p / proceeds * 100).toFixed(1) + '%' : '—'}</td></tr></Table><div className="op-report-notes">{[['Finance sources', 'Website settlements · Shopee escrow · Lazada finance transactions'], ['Calculation', 'Proceeds − cost − buyer refunds + provider credits.'], ['Conversion', 'USD provider costs and credits use stored transaction MYR rates.']].map(([x, y]) => <div key={x}><b>{x}</b><p>{y}</p></div>)}</div></div><p className="op-note">Profit is channel receipts less eSIM costs and adjusted refunds; excludes general operating expenses.</p></Load></>;
}
function Integrations() {
  const q = useData<IntegrationList>('/integrations'),
    a = useAction(),
    [config, K] = useState<Integration | null>(null),
    rows = Array.isArray(q.data) ? q.data : q.data?.integrations || [];
  const sync = (x: Integration) => a.run(async () => {
    const r = await api('/integrations/' + x.channel + '/sync', 'POST', {});
    q.reload();
    return r;
  }, channelName(x.channel) + ' mock synchronisation completed.');
  const label: Record<string, string> = {
    PROVIDER: 'eSIM provider',
    WEB: 'Website store',
    SHOPEE: 'Shopee Malaysia',
    LAZADA: 'Lazada Malaysia'
  };
  return <><Head title="Integrations" subtitle="Configure supplier and sales channel connections, synchronisation and order intake."><Btn href="/webhooks" icon="time">Sync history</Btn><Btn primary icon="refresh" onClick={() => a.run(async () => {
        await api('/health');
        q.reload();
      }, 'Backend reachable; mock adapters available.')} disabled={a.busy}>Test connections</Btn></Head><Notice a={a} /><Callout><b>Demo environment.</b> External integrations below use mock adapters. No live provider, Shopee or Lazada credentials are configured.</Callout><Load q={q}><div className="op-integration-grid">{rows.map(x => {
          const c = upper(x.channel),
            isProvider = c === 'PROVIDER',
            web = c === 'WEB';
          return <div key={x.channel} className="card op-integration"><div className="op-integration-head"><div className={'op-square ' + c.toLowerCase()}>{isProvider ? <Icon name="sim" /> : web ? <Icon name="globe" /> : c.charAt(0)}</div><div><h2>{label[c] || channelName(c)}</h2><p className="muted">{x.description || (isProvider ? 'Upstream catalogue & per-unit purchasing' : web ? 'Direct sales · internal order API' : 'Marketplace listings, orders & refunds')}</p></div><Pill color="green">{x.status ? words(x.status) : 'Mock connected'}</Pill></div><div className="op-integration-fields"><div><small>Mode</small><b>{x.mode || 'Mock adapter'}</b></div><div><small>{isProvider ? 'Settlement' : web ? 'Payments' : 'Order intake'}</small><b>{isProvider ? 'USD' : web ? 'Mock gateway' : 'Mock reconciliation'}</b></div><div><small>{isProvider ? 'Catalogue sync' : web ? 'Fulfilment' : 'Price updates'}</small><b>{isProvider ? 'Manual / on demand' : web ? 'My eSIMs' : 'Push on change'}</b></div><div><small>Last sync</small><b>{dtime(x.lastSync)}</b></div></div><div className="op-integration-foot"><span>{c === 'SHOPEE' ? '2 tiers · 50 SKUs · 7× price range' : c === 'LAZADA' ? '2 tiers · 60 SKUs · no price range cap' : isProvider ? '570 product catalogue · async callbacks' : 'Order endpoint · duplicate guard'}</span><Btn icon="settings" onClick={() => K(x)}>Configure</Btn>{!web && <Btn onClick={() => sync(x)} primary icon="refresh" disabled={a.busy}>Sync</Btn>}</div></div>;
        })}</div><div className="card"><CardHead title="Synchronisation settings" subtitle="Current local demo policy" /><div className="op-sync-grid">{[['Provider catalogue', 'On demand', 'Seeded catalogue from provider documentation'], ['Marketplace orders', 'Mock sync', 'Import deterministic demo orders'], ['Price changes', 'On update', 'Mark changes pending and push mock adapters'], ['Provider webhooks', 'Event-driven', 'Handle callback and deduplicate']].map(([x, y, z]) => <div key={x}><small>{x}</small><div><b>{y}</b><Pill color="green">Enabled</Pill></div><small>{z}</small></div>)}</div></div><p className="op-note">Connection labels represent simulated adapters. Live credentials and shop IDs are not configured.</p></Load>{config && <Modal title={(label[upper(config.channel)] || channelName(config.channel)) + ' configuration'} close={() => K(null)}><Callout>Local demonstration only. Live credentials are deliberately disabled.</Callout><Row label="Channel">{channelName(config.channel)}</Row><Row label="Mode">{config.mode || 'Mock adapter'}</Row><Row label="Last sync">{dtime(config.lastSync)}</Row><div className="op-button-stack"><Btn primary icon="refresh" onClick={async () => {
          await sync(config);
          K(null);
        }} disabled={a.busy}>Run mock synchronisation</Btn></div></Modal>}</>;
}
function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, val]) => [key, /qr|lpa|activationcode|token|secret|password|signature|authorization|apikey/i.test(key) ? '[REDACTED]' : key.toLowerCase() === 'iccid' ? '•••• ' + String(val).slice(-4) : redact(val)]));
  return typeof value==='string'&&/^LPA:1\$/i.test(value)?'[REDACTED]':value;
}
function Webhooks() {
  const q = useData<WebhookList>('/webhooks'),
    events = q.data?.events || [],
    [tab, T] = useFilters(),
    [search, S] = useFilters(),
    [source, SR] = useFilters(),
    [type, TY] = useFilters(),
    [selected, SEL] = useState('');
  const key = (e: WebhookEvent) => upper(e.status),
    count = (t: string) => events.filter(e => key(e).includes(t)).length,
    rows = events.filter(e => (!tab || key(e).includes(tab)) && (!source || e.source === source) && (!type || e.type === type) && (!search || [e.id, e.reference, e.type].join(' ').toLowerCase().includes(search.toLowerCase()))),
    pg = usePaging(rows, 6),
    sel = rows.find(e => e.id === selected) || rows[0];
  return <><Head title="Webhook logs" subtitle="Inspect inbound events, provider callbacks and idempotent processing outcomes."><Btn primary icon="refresh" onClick={q.reload}>Refresh logs</Btn></Head><Load q={q}><Metrics items={[['Events received', fmt(events.length), 'Across all channels', 'activity'], ['Processed', fmt(count('PROCESSED') + count('SUCCESS')), 'State updated once', 'check'], ['Duplicates ignored', fmt(count('DUPLICATE')), 'No duplicate purchase or delivery', 'refresh'], ['Needs attention', fmt(count('FAILED') + count('RETRY')), 'Failed or retrying events', 'alert']]} /><div className="card"><Tabs active={tab} onChange={T} items={[['', 'All events', events.length], ['PROCESSED', 'Processed', count('PROCESSED')], ['DUPLICATE', 'Duplicate', count('DUPLICATE')], ['FAILED', 'Needs attention', count('FAILED')]]} /><div className="op-toolbar"><Search value={search} onChange={S} placeholder="Find event, order or reference…" /><Select value={source} onChange={SR} options={[['', 'All sources'], ...[...new Set(events.map(e => e.source).filter(Boolean))].map(x => [x, channelName(x)] as const)]} /><Select value={type} onChange={TY} options={[['', 'All event types'], ...[...new Set(events.map(e => e.type).filter(Boolean))].map(x => [x, words(x)] as const)]} /><span className="op-push muted">{rows.length} events</span></div><Table columns={['Received (MYT)', 'Source', 'Event', 'Reference', 'Processing result', 'Attempt', 'ACK']} empty={!rows.length}>{pg.shown.map(e => <tr key={e.id} className={'op-select-row ' + (sel?.id === e.id ? 'op-selected' : '')} onClick={() => SEL(e.id)}><td><b>{dtime(e.createdAt)}</b><small><button className="op-link-button op-id" onClick={() => SEL(e.id)}>{e.id}</button></small></td><td><Channel value={e.source} /></td><td><b>{words(e.type)}</b></td><td><b>{e.reference || '—'}</b></td><td><Pill value={e.status} /></td><td>{e.attempt ?? '—'}</td><td>{e.ack ?? '—'}</td></tr>)}</Table><Pager {...pg} count={rows.length} label="events" /></div>{sel && <div className="card op-spaced"><CardHead title={'Selected event · ' + sel.id} subtitle={channelName(sel.source) + ' / ' + words(sel.type)}><Pill value={sel.status} /></CardHead><div className="op-event-details"><div><Row label="Order / unit">{sel.reference || '—'}</Row><Row label="Handling">{words(sel.status)}</Row><Row label="Deduplication">Event fingerprint and idempotency key</Row><Row label="Received">{dtime(sel.createdAt)}</Row></div><div className="op-json"><p>Redacted payload <span>JSON</span></p><pre>{JSON.stringify(redact(sel.payload ?? {}), null, 2)}</pre></div></div></div>}<p className="op-note">Sensitive fields are redacted from event payload display.</p></Load></>;
}
function SettingRow({
  title,
  description,
  tag,
  color = 'gray'
}: { title: string; description: string; tag: string; color?: string }) {
  return <div className="op-setting-row"><div><b>{title}</b><p>{description}</p></div><Pill color={color}>{tag}</Pill></div>;
}
function Settings() {
  const q = useData<SettingsData>('/settings'),
    a = useAction(),
    [fx, F] = useState(''),
    [markup, M] = useState('');
  useEffect(() => {
    if (q.data) {
      F(String(q.data.fxRate));
      M(String(q.data.markup));
    }
  }, [q.data]);
  const save = () => a.run(async () => {
    await api('/settings', 'PATCH', {
      fxRate: Number(fx),
      markup: Number(markup)
    });
    q.reload();
  }, 'Pricing defaults saved; eligible marketplace prices are pending push.');
  return <><Head title="Settings" subtitle="Set workspace defaults for pricing, order processing, refunds and eSIM delivery."><Btn icon="refresh" onClick={() => {
        F(String(q.data?.fxRate ?? ''));
        M(String(q.data?.markup ?? ''));
      }}>Reset changes</Btn><Btn primary icon="check" onClick={save} disabled={a.busy || !(n(fx) > 0 && n(markup) > 0)}>Save changes</Btn></Head><Notice a={a} /><Load q={q}><div className="op-settings-grid"><div className="card"><CardHead title="Business & pricing" subtitle="Default selling price rules" /><div className="op-pad"><div className="op-form-grid two"><label>Store name<div className="op-readonly">Roamly Malaysia</div></label><label>Time zone<div className="op-readonly">Asia/Kuala_Lumpur</div></label><label>Provider currency<div className="op-readonly">USD</div></label><label>Selling currency<div className="op-readonly">MYR</div></label><label>Exchange rate (MYR per USD)<input className="op-input" type="number" step=".0001" min=".0001" value={fx} onChange={e => F(e.target.value)} /><small>Stored on order and credit records</small></label><label>Cost multiplier<input className="op-input" type="number" step=".01" min=".01" value={markup} onChange={e => M(e.target.value)} /><small>1.50 means 50% markup on cost</small></label></div><div className="op-net"><small>Default selling price preview</small><div><b>USD 3.90 × {n(fx).toFixed(2)} × {n(markup).toFixed(2)}</b><strong>{money(3.9 * n(fx) * n(markup))}</strong></div><small>Channel-specific variation overrides take precedence.</small></div></div></div><div className="card"><CardHead title="Order processing" subtitle="Purchasing and asynchronous fulfilment" /><div className="op-pad"><SettingRow title="Purchase on confirmed payment" description="Create one provider purchase per paid eSIM unit." tag="Enabled" color="green" /><SettingRow title="Duplicate order protection" description="Use source order ID; prevent repeated order imports." tag="Required" color="green" /><SettingRow title="Idempotent provider purchases" description="Persist and reuse a UUID per eSIM unit on retries." tag="Required" color="green" /><SettingRow title="Retry transient provider failures" description="Queue retries with the original idempotency key." tag="Manual" color="green" /><SettingRow title="Retry controls" description="Manual retry available in the fulfilment queue." tag="Manual" color="gray" /></div></div><div className="card"><CardHead title="Refund policy" subtitle="Per-unit refund handling" /><div className="op-pad"><SettingRow title="Before activation" description="Full buyer refund can be approved after eligibility review." tag="Review" color="blue" /><SettingRow title="After activation / use" description="Review partial buyer refund and actual provider credit." tag="Review" color="blue" /><SettingRow title="Partial order refunds" description="A refund covers the selected eSIM unit only." tag="Enabled" color="green" /><SettingRow title="Revoke refunded QR access" description="Prevent delivery or viewing after refund." tag="Required" color="green" /><SettingRow title="Provider credits" description="Request manually; record actual USD credit including 0." tag="Manual" /></div></div><div className="card"><CardHead title="Delivery & notifications" subtitle="How buyers receive and access issued eSIMs" /><div className="op-pad"><SettingRow title="Delivery confirmation" description="Record successful issuance and show installation details in the buyer portal." tag="Mock" color="blue" /><SettingRow title="My eSIMs portal" description="Store QR/LPA per unit; demo email access." tag="Enabled" color="green" /><SettingRow title="Fulfilment failure review" description="Review failed per-unit purchases in the fulfilment queue." tag="Enabled" color="green" /><Callout icon="lock">Only issued, non-refunded units are eligible for QR display. This demo does not send live email notifications.</Callout></div></div></div><p className="op-note">Pricing updates apply prospectively. Marketplace price changes are queued for synchronisation. Other workflow controls are fixed demo policies.</p></Load></>;
}
export default function Operations({
  route,
  segments = [],
  slug = []
}: { route?: string; segments?: string[]; slug?: string[] }) {
  const active = route || segments[0] || slug[0];
  const id = segments[1] || slug[1];
  const screens: Record<string, Node> = {
    orders: id ? <OrderDetail id={id} /> : <Orders />,
    fulfilment: <Fulfilment />,
    fulfillment: <Fulfilment />,
    refunds: id ? <RefundDetail id={id} /> : <Refunds />,
    reports: <Reports />,
    integrations: <Integrations />,
    webhooks: <Webhooks />,
    settings: <Settings />
  };
  return <div className="ops-root" key={active + '/' + (id || '')}>{screens[active] || <div className="card op-state">Page not found. <Link href="/">Return to overview</Link></div>}</div>;
}
