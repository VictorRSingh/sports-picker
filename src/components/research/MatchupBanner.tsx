const colors:Record<string,string>={
 ATL:"#78242a",BOS:"#16593f",BKN:"#303747",CHA:"#235572",CHI:"#872437",CLE:"#6b2442",DAL:"#17537a",DEN:"#4c3c79",DET:"#1d4f90",GSW:"#284c8e",HOU:"#892a37",IND:"#273b74",LAC:"#263d85",LAL:"#532179",MEM:"#314b77",MIA:"#81264b",MIL:"#1e503c",MIN:"#214e55",NOP:"#3c315f",NYK:"#244c87",OKC:"#12598e",ORL:"#1d508b",PHI:"#194e8a",PHX:"#6c3179",POR:"#782b3a",SAC:"#51327e",SAS:"#374659",TOR:"#78253d",UTA:"#51418b",WAS:"#333e74",
 ARI:"#6e263a",BAL:"#402975",BUF:"#23539a",CAR:"#175d86",CIN:"#91411a",GB:"#215c47",JAX:"#18585c",KC:"#8a2c38",LV:"#414c57",NE:"#294c7d",PIT:"#755c20",SEA:"#224b62",SF:"#812b32",TB:"#873037",TEN:"#254f7a"
};
const nba:Record<string,string>={ATL:"Hawks",BOS:"Celtics",BKN:"Nets",CHA:"Hornets",CHI:"Bulls",CLE:"Cavaliers",DAL:"Mavericks",DEN:"Nuggets",DET:"Pistons",GSW:"Warriors",HOU:"Rockets",IND:"Pacers",LAC:"Clippers",LAL:"Lakers",MEM:"Grizzlies",MIA:"Heat",MIL:"Bucks",MIN:"Timberwolves",NOP:"Pelicans",NYK:"Knicks",OKC:"Thunder",ORL:"Magic",PHI:"76ers",PHX:"Suns",POR:"Trail Blazers",SAC:"Kings",SAS:"Spurs",TOR:"Raptors",UTA:"Jazz",WAS:"Wizards"};
const nfl:Record<string,string>={ARI:"Cardinals",ATL:"Falcons",BAL:"Ravens",BUF:"Bills",CAR:"Panthers",CHI:"Bears",CIN:"Bengals",CLE:"Browns",DAL:"Cowboys",DEN:"Broncos",DET:"Lions",GB:"Packers",HOU:"Texans",IND:"Colts",JAX:"Jaguars",KC:"Chiefs",LAC:"Chargers",LAR:"Rams",LA:"Rams",LV:"Raiders",MIA:"Dolphins",MIN:"Vikings",NE:"Patriots",NO:"Saints",NYG:"Giants",NYJ:"Jets",PHI:"Eagles",PIT:"Steelers",SEA:"Seahawks",SF:"49ers",TB:"Buccaneers",TEN:"Titans",WAS:"Commanders"};
function initials(team:string){return team.length<=4?team.toUpperCase():team.split(/\s+/).map(x=>x[0]).join("").slice(0,4).toUpperCase()}
export default function MatchupBanner({away,home,center,sub,tag,league}:{away:string;home:string;center:string;sub:string;tag:string;league:string}){
 const a=initials(away),h=initials(home),names=league==="NBA"?nba:nfl;
 return <div className="sp-matchup" style={{"--sp-away":colors[a]??"#51217a","--sp-home":colors[h]??"#084a80"} as React.CSSProperties}>
 <div className="sp-team"><span className="sp-team-emblem" aria-hidden="true">{a}</span><div className="min-w-0"><p className="font-black text-lg sm:text-2xl break-words">{away}</p><p className="text-xs text-white/80">{names[away]??league}</p></div></div>
 <div className="text-center min-w-0"><p className="text-[10px] font-bold uppercase tracking-widest text-violet-200">{tag}</p><p className="font-bold text-sm sm:text-lg mt-1">{center}</p><p className="text-[11px] text-slate-300 mt-1 break-words">{sub}</p></div>
 <div className="sp-team"><span className="sp-team-emblem" aria-hidden="true">{h}</span><div className="min-w-0"><p className="font-black text-lg sm:text-2xl break-words">{home}</p><p className="text-xs text-white/80">{names[home]??league}</p></div></div>
 </div>
}
