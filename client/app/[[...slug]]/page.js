import Store from '../../components/Store';
export default async function Page({params,searchParams}){
 const p=await params, q=await searchParams;
 return <Store slug={p.slug || []} query={q || {}}/>;
}
