export type Bookmark={league:"NBA"|"NFL";event:string;player:string;name:string;savedAt:string};
export const storageKey="sports-picker.research-bookmarks.v1";
export function bookmarkId(b:Bookmark){return b.league+":"+b.event+":"+b.player}
export function validBookmark(v:unknown):v is Bookmark{
 if(!v||typeof v!=="object")return false;
 const b=v as Partial<Bookmark>;
 return (b.league==="NBA"||b.league==="NFL")&&typeof b.event==="string"&&/^\d{1,24}$/.test(b.event)&&typeof b.player==="string"&&/^(nba|espn):\d{1,24}$/.test(b.player)&&typeof b.name==="string"&&b.name.length>0&&b.name.length<=120&&typeof b.savedAt==="string"&&Number.isFinite(Date.parse(b.savedAt));
}
export function decodeBookmarks(raw:string|null):Bookmark[]{
 try{const d=JSON.parse(raw??"[]");if(!Array.isArray(d))return [];return [...new Map(d.filter(validBookmark).slice(0,200).map(b=>[bookmarkId(b),b])).values()]}catch{return []}
}
export function bookmarkHref(b:Bookmark){return "/research-preview/prices?"+new URLSearchParams({league:b.league,event:b.event,player:b.player})+"#player-context"}
