import type { CSSProperties } from 'react';

const paths:Readonly<Record<string,string>>={
  home:'<path d="m3 10 9-7 9 7v11H15v-7H9v7H3z"/>',
  logo:'<path d="M3 10.5a14 14 0 0 1 18 0M6 14a9 9 0 0 1 12 0M9.5 17.5a4 4 0 0 1 5 0"/><circle cx="12" cy="20" r=".8" fill="currentColor" stroke="none"/>',
  globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  user:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/>',
  cart:'<path d="M3 3h2l2.5 13h11.7l2-9H6"/><circle cx="9" cy="20" r="1"/><circle cx="18" cy="20" r="1"/>',
  search:'<circle cx="10.7" cy="10.7" r="6.5"/><path d="m16 16 4 4"/>',
  arrow:'<path d="M4 12h15m-6-6 6 6-6 6"/>',
  pin:'<path d="M20 10c0 5-8 10-8 10S4 15 4 10a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  bolt:'<path d="m13 2-9 12h7l-1 8 10-12h-7l1-8Z"/>',
  phone:'<rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/>',
  shield:'<path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  qr:'<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15v3h3v3M21 15v3M15 21h1M12 3v3M12 12h3v2M9 12v2M3 12h3M21 12h-2"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  wifi:'<path d="M3 9a14 14 0 0 1 18 0M6 13a9 9 0 0 1 12 0M9.5 17a4 4 0 0 1 5 0"/><circle cx="12" cy="20" r=".8" fill="currentColor" stroke="none"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m5 5h6"/>',
  gauge:'<path d="M5 19a9 9 0 1 1 14 0zM12 13l4-4"/><circle cx="12" cy="13" r="1"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8v.1"/>',
  mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  lock:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>',
  help:'<path d="M3 12a9 9 0 1 1 5 8l-5 1 1-5a9 9 0 0 1-1-4z"/><path d="M10 9a2.5 2.5 0 1 1 4 2c-1.3 1-2 1.3-2 3m0 3v.1"/>',
};

export default function Icon({name,className='',style}:{name:string;className?:string;style?:CSSProperties}){return <svg className={className} style={style} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{__html:paths[name]||''}}/>}