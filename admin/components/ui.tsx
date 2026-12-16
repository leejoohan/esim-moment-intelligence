'use client';
import {useEffect, useState, useCallback} from 'react';
import paths from './icons';
import type { ReactNode, SVGProps, ButtonHTMLAttributes } from 'react';

export function Icon({name, className='', ...props}: SVGProps<SVGSVGElement> & {name: string}) {
  return <svg viewBox="0 0 24 24" className={className} aria-hidden="true" dangerouslySetInnerHTML={{__html:paths[name] || paths.grid}} {...props}/>;
}
export function Btn({children,icon,primary=false,soft=false,className='',...props}: ButtonHTMLAttributes<HTMLButtonElement> & {icon?: string; primary?: boolean; soft?: boolean}) {
  return <button type="button" className={'btn '+(primary?'primary ':'')+(soft?'soft ':'')+className} {...props}>{icon&&<Icon name={icon}/>} {children}</button>;
}
export function Pill({children,color,kind, className=''}: {children?: ReactNode; color?: string; kind?: string; className?: string}) {const cls=color||kind||'gray';return <span className={'pill '+cls+' '+className}>{children}</span>}
export const labels: Record<string,string>={WEB:'Web',SHOPEE:'Shopee',LAZADA:'Lazada'};
export function Channel({channel,name}: {channel?: string; name?: string}) {let c=String(channel||name||'WEB').toUpperCase();return <span className="ch"><span className={'ch-logo '+c.toLowerCase()}>{c==='WEB'?<Icon name="globe"/>:c==='SHOPEE'?'S':'L'}</span>{labels[c]||c}</span>}
export function PageHead({title,description,subtitle,children}: {title: ReactNode; description?: ReactNode; subtitle?: ReactNode; children?: ReactNode}) {return <div className="page-head"><div><h1>{title}</h1><p>{description||subtitle}</p></div>{children&&<div className="actions">{children}</div>}</div>}
export function CardHead({title,subtitle,description,children}: {title: ReactNode; description?: ReactNode; subtitle?: ReactNode; children?: ReactNode}) {return <div className="card-h"><div><h2>{title}</h2>{(subtitle||description)&&<p className="muted">{subtitle||description}</p>}</div>{children}</div>}
export function Metric({title,value,n,description,desc,icon='grid',featured=false}: {title: ReactNode; value?: ReactNode; n?: ReactNode; description?: ReactNode; desc?: ReactNode; icon?: string; featured?: boolean}) {return <div className={'card metric '+(featured?'featured':'')}><div className="metric-title"><span className="ic-tile"><Icon name={icon}/></span>{title}</div><h2>{value??n}</h2><p className="muted">{description??desc}</p></div>}
export function money(n: unknown, currency='RM') { const v=Number(n??0);return (v<0?'−':'')+currency+' '+Math.abs(v).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})}
export const num=(n: unknown)=>Number(n??0).toLocaleString('en-MY');
export const price=(n: unknown)=>Number(n??0).toFixed(2);
export function formatDate(val: Date | string | number | null | undefined) {const d=new Date(val instanceof Date ? val.getTime() : val as string | number);return isNaN(d.getTime())?'—':d.toLocaleString('en-MY',{dateStyle:'medium',timeStyle:'short'});}
export function dateOnly(val: Date | string | number | null | undefined) {const d=new Date(val instanceof Date ? val.getTime() : val as string | number);return isNaN(d.getTime())?String(val??'—'):d.toLocaleDateString('en-MY',{day:'numeric',month:'short'});}
export function formatStatus(status: unknown) {return String(status||'—').toLowerCase().replaceAll('_',' ').replace(/(^\w| \w)/g,s=>s.toUpperCase())}
export const statusColor=(s: unknown)=>['PUBLISHED','SYNCED','ISSUED','COMPLETED','DELIVERED','ACTIVE','INUSE'].includes(String(s).toUpperCase())?'green':['DRAFT','PROCESSING','PENDING','QUEUED','REQUESTED','APPROVED'].includes(String(s).toUpperCase())?'amber':['FAILED','REJECTED','ERROR'].includes(String(s).toUpperCase())?'red':'gray';
export function Status({status}: {status?: string | null}) {return <Pill color={statusColor(status)}>{formatStatus(status)}</Pill>}
const flags: Record<string,string>={'CN':'🇨🇳','China':'🇨🇳','TH':'🇹🇭','Thailand':'🇹🇭','SG':'🇸🇬','Singapore':'🇸🇬','VN':'🇻🇳','Vietnam':'🇻🇳','HK|MO':'🇭🇰','HK-MO':'🇭🇰','Hong Kong & Macau':'🇭🇰','Hong Kong & Macao':'🇭🇰'};
export function Country({name,code}: {name?: string | null; code?: string | null}) {return <span className="country"><i>{flags[code||'']||flags[name||'']||'🌐'}</i>{name||code||'—'}</span>}
export const typeName=(t?: string | null)=>t==='DAILY_PACK'?'Day pass':t==='DATA_PACK'?'Data plan':t||'—';
export function errorMessage(error: unknown): string {return error instanceof Error ? error.message : String(error)}
export async function api<T=unknown>(path: string,options: Omit<RequestInit,'body'> & {body?: unknown}={}): Promise<T> {
  const url=path.startsWith('/api/')?path:'/api'+(path.startsWith('/')?path:'/'+path);
  const res=await fetch(url,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})},body: options.body!==undefined&&typeof options.body!=='string'?JSON.stringify(options.body):options.body as string | undefined,cache:'no-store'});
  let json: unknown;try{json=await res.json()}catch{throw new Error('Backend response unavailable ('+res.status+'). Check the backend service.')}
  if(!res.ok)throw new Error((typeof json==='object' && json!==null && 'error' in json ? String(json.error) : '')||'Request failed ('+res.status+')');
  return json as T;
}
export function useApi<T=unknown>(path: string) {const [data,setData]=useState<T | null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[rev,setRev]=useState(0);useEffect(()=>{let mounted=true;setLoading(true);setError('');api<T>(path).then(d=>{if(mounted){setData(d);setLoading(false)}}).catch(e=>{if(mounted){setError(errorMessage(e));setLoading(false)}});return()=>{mounted=false}},[path,rev]);return {data,error,loading,reload:useCallback(()=>setRev(r=>r+1),[]),setData}}
export function ErrorBox({error,onRetry}: {error?: string; onRetry?: ()=>void}){return error?<div className="banner-error"><span><Icon name="alert"/> {error}</span>{onRetry&&<Btn icon="refresh" onClick={onRetry}>Retry</Btn>}</div>:null}
export function Notice({children}: {children?: ReactNode}){return children?<div className="banner-success"><Icon name="checkcircle"/> {children}</div>:null}
export function Loading({loading}: {loading: boolean}){return loading?<div className="card loading">Loading backend data…</div>:null}
export function Empty({text='No records match your filters.'}: {text?: string}){return <div className="empty">{text}</div>}
export function FilterSelect({value,onChange,options,label}: {value: string; onChange: (v:string)=>void; options: (string|{value:string; label:string})[]; label?: string}){const chosen=options.find(o=>typeof o==='string'?o===value:o.value===value),caption=typeof chosen==='string'?chosen:chosen?.label||label||'';return <label className="filter"><select style={{width:Math.max(68,Math.min(178,caption.length*6.05+16))+'px'}} aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map((o,i)=>typeof o==='string'?<option key={i} value={o}>{o}</option>:<option key={i} value={o.value}>{o.label}</option>)}</select></label>}
export function SearchBox({value,onChange,placeholder='Search…'}: {value:string; onChange:(v:string)=>void; placeholder?:string}){return <label className="filter searchbox"><Icon name="search"/><input aria-label={placeholder} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/></label>}
export function Table({head,children, className=''}: {head: ReactNode[]; children?: ReactNode; className?: string}){return <div className="table-scroll"><table className={'table '+className}><thead><tr>{head.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>}
export function Pagination({page,setPage,limit,total}: {page: number; setPage:(p:number)=>void; limit:number; total:number}){let pages=Math.max(1,Math.ceil(total/limit));const nums=[...new Set([1,Math.min(2,pages),Math.min(3,pages),Math.max(1,page-1),page,Math.min(pages,page+1),pages])].sort((a,b)=>a-b);return <div className="pagination"><span>Showing {total?((page-1)*limit+1):0}–{Math.min(page*limit,total)} of {total} records</span><div className="pages"><button className="pg" onClick={()=>setPage(Math.max(1,page-1))} disabled={page<=1}><Icon name="back"/></button>{nums.map((n,i)=><span key={n} style={{display:'flex',gap:6}}>{i>0&&n-nums[i-1]>1&&<span className="pg">…</span>}<button className={'pg '+(page===n?'on':'')} onClick={()=>setPage(n)}>{n}</button></span>)}<button className="pg" onClick={()=>setPage(Math.min(pages,page+1))} disabled={page>=pages}><Icon name="chev"/></button></div></div>}
export function Download({rows=[],filename='report.csv',children='Export',primary=false}: {rows?: object[]; filename?: string; children?: ReactNode; primary?: boolean}){return <Btn icon="download" primary={primary} onClick={()=>downloadCsv(rows,filename)}>{children}</Btn>}
export function downloadCsv(rows: object[],filename='report.csv'){
 if(!rows?.length) return;
 const fields=Object.keys(rows[0]),esc=(v: unknown)=>'"'+String(v??'').replaceAll('"','""')+'"';
 const csv=[fields.map(esc).join(','),...rows.map(r=>fields.map(k=>esc(typeof (r as Record<string,unknown>)[k]==='object'?JSON.stringify((r as Record<string,unknown>)[k]):(r as Record<string,unknown>)[k])).join(','))].join('\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
}
