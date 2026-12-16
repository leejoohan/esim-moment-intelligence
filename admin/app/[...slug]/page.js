import Admin from '../../components/Admin';
export default async function Page({params}) {
  const { slug } = await params;
  return <Admin slug={slug || []} />;
}
