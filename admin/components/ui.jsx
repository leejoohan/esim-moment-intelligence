'use client';
import {useEffect, useState, useCallback} from 'react';
import paths from './icons';

export function Icon({name, className='', ...props}) {
  return <svg viewBox="0 0 24 24" className={className} aria-hidden="true" dangerouslySetInnerHTML={{__html:paths[name] || paths.grid}} {...props}/>;
}
export function Btn({children,icon,primary=false,soft=false,className='',...props}) {
  return <button type="button" className={'btn '+(primary?'primary ':'')+(soft?'soft ':'')+className} {...props}>{icon&&<Icon name={icon}/>} {children}</button>;
}
export function Pill({children,color,kind, className=''}) {const cls=color||kind||'gray';return <span className={'pill '+cls+' '+className}>{children}</span>}
export const labels={WEB:'Web',SHOPEE:'Shopee',LAZADA:'Lazada'};
export function Channel({channel,name}) {let c=String(channel||name||'WEB').toUpperCase();return <span className="ch"><span className={'ch-logo '+c.toLowerCase()}>{c==='WEB'?<Icon name="globe"/>:c==='SHOPEE'?'S':'L'}</span>{labels[c]||c}</span>}
export function PageHead({title,description,subtitle,children}) {return <div className="page-head"><div><h1>{title}</h1><p>{description||subtitle}</p></div>{children&&<div className="actions">{children}</div>}</div>}
export function CardHead({title,subtitle,description,children}) {return <div className="card-h"><div><h2>{title}</h2>{(subtitle||description)&&<p className="muted">{subtitle||description}</p>}</div>{children}</div>}
export function Metric({title,value,n,description,desc,icon='grid',featured=false}) {return <div className={'card metric '+(featured?'featured':'')}><div className="metric-title"><span className="ic-tile"><Icon name={icon}/></span>{title}</div><h2>{value??n}</h2><p className="muted">{description??desc}</p></div>}
export function money(n, currency='RM') { const v=Number(n??0);return (v<0?'−':'')+currency+' '+Math.abs(v).toLocaleString('en-MY',{minimumFractionDigits:2,maximumFractionDigits:2})}
export const num=n=>Number(n??0).toLocaleString('en-MY');
export const price=n=>Number(n??0).toFixed(2);
export function formatDate(val) {const d=new Date(val);return isNaN(d)?'—':d.toLocaleString('en-MY',{dateStyle:'medium',timeStyle:'short'});}
export function dateOnly(val) {const d=new Date(val);return isNaN(d)?String(val??'—'):d.toLocaleDateString('en-MY',{day:'numeric',month:'short'});}
export function formatStatus(status) {return String(status||'—').toLowerCase().replaceAll('_',' ').replace(/(^\w| \w)/g,s=>s.toUpperCase())}
export const statusColor=s=>['PUBLISHED','SYNCED','ISSUED','COMPLETED','DELIVERED','ACTIVE','INUSE'].includes(String(s).toUpperCase())?'green':['DRAFT','PROCESSING','PENDING','QUEUED','REQUESTED','APPROVED'].includes(String(s).toUpperCase())?'amber':['FAILED','REJECTED','ERROR'].includes(String(s).toUpperCase())?'red':'gray';
export function Status({status}) {return <Pill color={statusColor(status)}>{formatStatus(status)}</Pill>}
const flags={'CN':'🇨🇳','China':'🇨🇳','TH':'🇹🇭','Thailand':'🇹🇭','SG':'🇸🇬','Singapore':'🇸🇬','VN':'🇻🇳','Vietnam':'🇻🇳','HK|MO':'🇭🇰','HK-MO':'🇭🇰','Hong Kong & Macau':'🇭🇰','Hong Kong & Macao':'🇭🇰'};
export function Country({name,code}) {return <span className="country"><i>{flags[code]||flags[name]||'🌐'}</i>{name||code||'—'}</span>}
export const typeName=t=>t==='DAILY_PACK'?'Day pass':t==='DATA_PACK'?'Data plan':t||'—';
export async function api(path,options={}) {
  const url=path.startsWith('/api/')?path:'/api'+(path.startsWith('/')?path:'/'+path);
  const res=await fetch(url,{...options,headers:{'Content-Type':'application/json',...(options.headers||{})},body:options.body!==undefined&&typeof options.body!=='string'?JSON.stringify(options.body):options.body,cache:'no-store'});
  let json;try{json=await res.json()}catch{throw new Error('Backend response unavailable ('+res.status+'). Check the backend service.')}
  if(!res.ok)throw new Error(json?.error||'Request failed ('+res.status+')');
  return json;
}
export function useApi(path) {const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[rev,setRev]=useState(0);useEffect(()=>{let mounted=true;setLoading(true);setError('');api(path).then(d=>{if(mounted){setData(d);setLoading(false)}}).catch(e=>{if(mounted){setError(e.message);setLoading(false)}});return()=>{mounted=false}},[path,rev]);return {data,error,loading,reload:useCallback(()=>setRev(r=>r+1),[]),setData}}
export function ErrorBox({error,onRetry}){return error?<div className="banner-error"><span><Icon name="alert"/> {error}</span>{onRetry&&<Btn icon="refresh" onClick={onRetry}>Retry</Btn>}</div>:null}
export function Notice({children}){return children?<div className="banner-success"><Icon name="checkcircle"/> {children}</div>:null}
export function Loading({loading}){return loading?<div className="card loading">Loading backend data…</div>:null}
export function Empty({text='No records match your filters.'}){return <div className="empty">{text}</div>}
export function FilterSelect({value,onChange,options,label}){const chosen=options.find(o=>typeof o==='string'?o===value:o.value===value),caption=typeof chosen==='string'?chosen:chosen?.label||label||'';return <label className="filter"><select style={{width:Math.max(68,Math.min(178,caption.length*6.05+16))+'px'}} aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>{options.map((o,i)=>typeof o==='string'?<option key={i} value={o}>{o}</option>:<option key={i} value={o.value}>{o.label}</option>)}</select></label>}
export function SearchBox({value,onChange,placeholder='Search…'}){return <label className="filter searchbox"><Icon name="search"/><input aria-label={placeholder} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/></label>}
export function Table({head,children, className=''}){return <div className="table-scroll"><table className={'table '+className}><thead><tr>{head.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>}
export function Pagination({page,setPage,limit,total}){let pages=Math.max(1,Math.ceil(total/limit));const nums=[...new Set([1,Math.min(2,pages),Math.min(3,pages),Math.max(1,page-1),page,Math.min(pages,page+1),pages])].sort((a,b)=>a-b);return <div className="pagination"><span>Showing {total?((page-1)*limit+1):0}–{Math.min(page*limit,total)} of {total} records</span><div className="pages"><button className="pg" onClick={()=>setPage(Math.max(1,page-1))} disabled={page<=1}><Icon name="back"/></button>{nums.map((n,i)=><span key={n} style={{display:'flex',gap:6}}>{i>0&&n-nums[i-1]>1&&<span className="pg">…</span>}<button className={'pg '+(page===n?'on':'')} onClick={()=>setPage(n)}>{n}</button></span>)}<button className="pg" onClick={()=>setPage(Math.min(pages,page+1))} disabled={page>=pages}><Icon name="chev"/></button></div></div>}
export function Download({rows=[],filename='report.csv',children='Export',primary=false}){return <Btn icon="download" primary={primary} onClick={()=>downloadCsv(rows,filename)}>{children}</Btn>}
export function downloadCsv(rows,filename='report.csv'){
 if(!rows?.length) return;
 const fields=Object.keys(rows[0]),esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';
 const csv=[fields.map(esc).join(','),...rows.map(r=>fields.map(k=>esc(typeof r[k]==='object'?JSON.stringify(r[k]):r[k])).join(','))].join('\n');
 const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
}
