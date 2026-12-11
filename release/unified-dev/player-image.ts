// Only exact canonical NBA IDs can select a fixed public asset URL.
export function playerImageUrl(id:unknown){
 if(typeof id!=="string"||!/^nba:[1-9]\d{0,11}$/.test(id))return null;
 return "https://cdn.nba.com/headshots/nba/latest/260x190/"+id.slice(4)+".png";
}
