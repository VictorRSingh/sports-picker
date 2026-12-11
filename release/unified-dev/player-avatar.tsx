"use client";
import {createContext,useContext,useEffect,useState,type ReactNode} from "react";
import {playerImageUrl} from "@/lib/unifiedPlayerImage";
const Photos=createContext(false);
export function PlayerPhotos({children}:{children:ReactNode}){
 const [enabled,setEnabled]=useState(false);
 useEffect(()=>{try{setEnabled(sessionStorage.getItem("sp-unified-nba-photos")==="1")}catch{}},[]);
 const toggle=(value:boolean)=>{setEnabled(value);try{sessionStorage.setItem("sp-unified-nba-photos",value?"1":"0")}catch{}};
 return <Photos.Provider value={enabled}><div className="space-y-3"><label className="flex flex-wrap items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={enabled} onChange={e=>toggle(e.target.checked)}/> Show NBA player photos</label><p className="text-xs text-slate-400">Optional external NBA thumbnails. Enabling sends displayed player IDs to the NBA image CDN; no session credentials or page referrer are sent.</p>{children}</div></Photos.Provider>;
}
function Thumbnail({src}:{src:string}){
 const [failed,setFailed]=useState(false);
 return failed?null:<img src={src} alt="" width={52} height={40} loading="lazy" decoding="async" referrerPolicy="no-referrer" crossOrigin="anonymous" onError={()=>setFailed(true)} className="absolute inset-0 h-full w-full object-contain object-bottom"/>;
}
export default function PlayerAvatar({id,name,large=false}:{id:string;name:string;large?:boolean}){
 const enabled=useContext(Photos),src=playerImageUrl(id);
 const initials=name===id?"NBA":name.trim().split(/\s+/).slice(0,2).map(s=>s[0]?.toUpperCase()??"").join("");
 return <span aria-hidden="true" className={"relative flex shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-300 "+(large?"h-14 w-[72px]":"h-10 w-[52px]")}><span>{initials||"NBA"}</span>{enabled&&src&&<Thumbnail key={src} src={src}/>}</span>;
}
