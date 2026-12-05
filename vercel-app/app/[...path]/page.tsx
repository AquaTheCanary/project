import Workspace from '@/components/Workspace';
export default async function Routed({params}:{params:Promise<{path:string[]}>}){const {path}=await params;return <Workspace initialRoute={path.join('/')}/>;}
