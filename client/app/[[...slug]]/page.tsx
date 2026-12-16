import Store from '../../components/Store';
import type {Query} from '../../components/types';
export default async function Page({params,searchParams}:{params:Promise<{slug?:string[]}>;searchParams:Promise<Query>}){
 const p=await params, q=await searchParams;
 return <Store slug={p.slug || []} query={q || {}}/>;
}
