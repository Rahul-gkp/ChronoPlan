import {PublishedSchedule} from './PublishedSchedule';
export default function PublicSchedule({slug,token,week}:{slug:string;token:string;week?:string}){return <PublishedSchedule scope="public" slug={slug} token={token} week={week}/>;}
