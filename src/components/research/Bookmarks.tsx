"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {Bookmark,bookmarkId,bookmarkHref,decodeBookmarks,storageKey,validBookmark} from "@/lib/researchWorkspace";
const change="research-bookmarks-updated";
function useBookmarks(){
 const [items,setItems]=useState<Bookmark[]>([]);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState("");
 useEffect(()=>{const refresh=()=>{try{setItems(decodeBookmarks(localStorage.getItem(storageKey)));setReady(true)}catch{setError("Browser storage is unavailable.")}};refresh();window.addEventListener("storage",refresh);window.addEventListener(change,refresh);return()=>{window.removeEventListener("storage",refresh);window.removeEventListener(change,refresh)}},[]);
 function update(fn:(old:Bookmark[])=>Bookmark[]){try{const next=fn(decodeBookmarks(localStorage.getItem(storageKey)));if(next.length>200){setError("Bookmark limit reached (200). Remove an item first.");return}localStorage.setItem(storageKey,JSON.stringify(next));setItems(next);setError("");window.dispatchEvent(new Event(change))}catch{setError("Unable to save to browser storage.")}}
 return {items,ready,error,update}
}
export function SavePlayer({league,event,player,name}:Omit<Bookmark,"savedAt">){
 const {items,ready,error,update}=useBookmarks();
 const b={league,event,player,name,savedAt:new Date().toISOString()};
 const saved=items.some(x=>bookmarkId(x)===bookmarkId(b));
 return <div><button type="button" disabled={!ready||!validBookmark(b)} onClick={()=>update(old=>old.some(x=>bookmarkId(x)===bookmarkId(b))?old.filter(x=>bookmarkId(x)!==bookmarkId(b)):[...old,b])} className="rounded-lg border theme-border theme-hover-surface px-3 py-2 text-sm" aria-pressed={saved}>{saved?"Remove bookmark":"Bookmark player"}</button>{error&&<p role="alert" className="text-xs mt-1">{error}</p>}</div>
}
export function SavedPlayers(){
 const {items,ready,error,update}=useBookmarks();
 return <section className="dashboard-panel p-4 space-y-3"><h2 className="dashboard-heading">Bookmarked players</h2><p className="text-sm theme-muted">Saved only in this browser. These are navigation bookmarks, not recorded prices, bets, or database research selections. A matchup may disappear when the data refreshes.</p>{error&&<p role="alert">{error}</p>}{ready&&!items.length&&<p className="text-sm theme-muted">No bookmarks yet. Open an upcoming matchup and select a player to bookmark.</p>}{items.map(b=><div key={bookmarkId(b)} className="flex flex-wrap items-center justify-between gap-3 border theme-border rounded-lg p-3"><Link href={bookmarkHref(b)} className="min-w-0"><strong>{b.name}</strong><p className="text-xs theme-muted">{b.league} · event {b.event}</p></Link><button type="button" onClick={()=>update(old=>old.filter(x=>bookmarkId(x)!==bookmarkId(b)))} className="text-sm underline">Remove</button></div>)}</section>
}
