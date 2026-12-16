'use client';
import {useState} from 'react';
import Link from 'next/link';
import {useRouter} from 'next/navigation';
import {Icon,useApi} from './ui';
import Dashboard from './Dashboard';
import Catalogue from './Catalogue';
import Operations from './Operations';
const groups: Array<[string, Array<[string, string, string]>]> = [
 ['WORKSPACE',[['','grid','Overview'],['catalogue','catalog','Provider catalogue'],['listings','listing','Channel listings'],['pricing','tag','Pricing']]],
 ['OPERATIONS',[['orders','orders','Orders'],['fulfilment','sim','eSIM fulfilment'],['refunds','refresh','Refunds']]],
 ['INSIGHTS',[['reports','chart','Reports']]],
 ['SYSTEM',[['integrations','link','Integrations'],['webhooks','activity','Webhook logs'],['settings','settings','Settings']]]
];
function Sidebar({active}: { active: string }) {const health=useApi('/health');return <aside className="sidebar"><Link href="/" className="brand"><div className="brand-icon"><Icon name="sim"/></div><div><strong>roamly.</strong><span>COMMERCE ADMIN</span></div></Link>{groups.map(([name,links])=><div key={name}><div className="sidebar-label">{name}</div>{links.map(([id,icon,label])=><Link key={id} href={'/'+id} className={'nav '+(active===id?'active':'')}><Icon name={icon}/><span>{label}</span></Link>)}</div>)}<div className="side-bottom"><Link href="/integrations" className="sync" style={{display:'block'}}><div className="sync-row"><span className={'green-dot '+((health.error||health.loading)?'sync-dot-off':'')}/>{health.error?'Backend offline':health.loading?'Connecting…':'Backend connected'}<span style={{marginLeft:'auto'}}>↗</span></div><p>{health.error?'Check Docker services':'Mock integrations · local demo'}</p></Link></div></aside>}
function Header({title}: { title: string }) {const [q,setQ]=useState('');const router=useRouter();return <header className="topbar"><div className="breadcrumb">Workspace <Icon name="chev"/> <b>{title}</b></div><div className="topright"><form className="search" onSubmit={e=>{e.preventDefault();router.push('/orders?q='+encodeURIComponent(q));}}><Icon name="search"/><input aria-label="Find orders" placeholder="Find orders…" value={q} onChange={e=>setQ(e.target.value)}/><span className="shortcut">↵</span></form><Link className="top-icon" href="/webhooks" aria-label="Webhook logs"><Icon name="bell"/></Link><Link href="/settings" className="user"><span className="avatar">AL</span><div><div className="user-title">Alex Lee</div><div className="user-sub">Administrator · Demo</div></div><Icon name="down"/></Link></div></header>}
export default function Admin({slug=[]}: { slug?: string[] }){const route=slug[0]||'',active=route==='grouping'?'listings':route,meta=groups.flatMap(g=>g[1]).find(r=>r[0]===active),title=meta?.[2]||'Workspace';return <div className="admin-app"><Sidebar active={active}/><main className="workspace"><Header title={title}/><div className="main">{!route?<Dashboard/>:['catalogue','listings','grouping','pricing'].includes(route)?<Catalogue route={route} slug={slug}/>:<Operations route={route} segments={slug} slug={slug}/>}</div></main></div>}
