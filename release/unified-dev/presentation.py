"""Presentation-only transforms applied exclusively to the unified staging tree."""
from pathlib import Path

def apply(dest, replace_once):
    avatar='import PlayerAvatar from "@/components/research/UnifiedPlayerAvatar";\n'
    def edit(rel,changes,client=False):
        p=dest/rel;s=p.read_text()
        if client:
            s=replace_once(s,'"use client";\n','"use client";\n'+avatar)
        else:s=avatar+s
        for old,new in changes:s=replace_once(s,old,new)
        p.write_text(s)
    comp="src/components/research/"
    edit(comp+"DailyResearch.tsx",[
      ('<div><h3 className="text-lg font-bold break-words">{r.name}</h3><p className="text-sm text-slate-300">{metricLabel(r.metric)} · {bookLabel(r.book)}</p></div>',
       '<div className="flex min-w-0 items-center gap-2"><PlayerAvatar id={r.player} name={r.name}/><div className="min-w-0"><h3 className="text-lg font-bold break-words">{r.name}</h3><p className="text-sm text-slate-300">{metricLabel(r.metric)} · {bookLabel(r.book)}</p></div></div>')
    ],True)
    edit(comp+"FeaturedMarkets.tsx",[
      (' const initials=group.name.trim().split(/\\s+/).slice(0,2).map(x=>x[0]??"").join("").toUpperCase();\n',''),
      ('<div className="sp-player-portrait" aria-hidden="true"><svg viewBox="0 0 64 68" className="sp-portrait-art" fill="currentColor"><circle cx="32" cy="20" r="12"/><path d="M10 64v-9c0-12 9-19 22-19s22 7 22 19v9z"/></svg><span>{initials}</span><small>{team||league}</small></div>',
       '<div className="flex flex-col items-center justify-center gap-1"><PlayerAvatar id={group.player} name={group.name} large/><small className="text-xs text-slate-400">{team||league}</small></div>')
    ],True)
    edit(comp+"MarketCards.tsx",[
      ('<div><h4 className="font-semibold">{g.name}</h4><p className="text-xs theme-muted">{metricLabel(g.metric)} · {g.quotes.length} captured quotes</p></div>',
       '<div className="flex items-center gap-2"><PlayerAvatar id={g.player} name={g.name}/><div className="min-w-0"><h4 className="font-semibold">{g.name}</h4><p className="text-xs theme-muted">{metricLabel(g.metric)} · {g.quotes.length} captured quotes</p></div></div>')
    ])
    edit(comp+"Bookmarks.tsx",[
      ('<Link href={bookmarkHref(b)} className="min-w-0"><strong>{b.name}</strong><p className="text-xs theme-muted">{b.league} · event {b.event}</p></Link>',
       '<Link href={bookmarkHref(b)} className="flex min-w-0 items-center gap-2"><PlayerAvatar id={b.player} name={b.name}/><span><strong>{b.name}</strong><span className="block text-xs theme-muted">{b.league} · event {b.event}</span></span></Link>')
    ],True)
    edit(comp+"SelectionTracker.tsx",[
      ('<strong className="break-words">{s.name}</strong>','<span className="flex min-w-0 items-center gap-2"><PlayerAvatar id={s.player} name={s.name}/><strong className="break-words">{s.name}</strong></span>')
    ],True)
    edit(comp+"PicksDock.tsx",[
      ('<div className="min-w-0 flex-1"><p className="font-semibold text-sm break-words">{p.name}</p>','<PlayerAvatar id={p.player} name={p.name}/><div className="min-w-0 flex-1"><p className="font-semibold text-sm break-words">{p.name}</p>')
    ],True)
    edit("src/app/research-preview/page.tsx",[
      ('<div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="font-semibold break-words">{p.provider_name??p.provider_player_id}</p>',
       '<div className="flex items-start justify-between gap-2"><PlayerAvatar id={p.provider_player_id} name={p.provider_name??p.provider_player_id}/><div className="min-w-0 flex-1"><p className="font-semibold break-words">{p.provider_name??p.provider_player_id}</p>'),
      ('<h2 className="mt-1 text-2xl font-bold">{player.provider_name??player.provider_player_id}</h2>',
       '<div className="mt-1 flex items-center gap-3"><PlayerAvatar id={player.provider_player_id} name={player.provider_name??player.provider_player_id} large/><h2 className="text-2xl font-bold">{player.provider_name??player.provider_player_id}</h2></div>')
    ])
    edit("src/app/research-preview/prices/page.tsx",[
      ('<strong>{p.provider_name}</strong>','<span className="flex items-center gap-2"><PlayerAvatar id={p.player_id??""} name={p.provider_name}/><strong>{p.provider_name}</strong></span>'),
      ('<h3 className="text-lg font-semibold">{chosen.provider_name}</h3>','<div className="flex items-center gap-2"><PlayerAvatar id={chosen.player_id??""} name={chosen.provider_name} large/><h3 className="text-lg font-semibold">{chosen.provider_name}</h3></div>')
    ])
    edit(comp+"BettorLabDashboard.tsx",[
      ('<div className="flex justify-between gap-2"><span className="font-medium text-slate-200">{l.playerName||l.playerId} / {l.metric} {l.side} {l.line}</span><span className={tone(l.result)}>{label(l.result)}</span></div>',
       '<div className="flex items-start gap-2"><PlayerAvatar id={l.playerId} name={l.playerName||l.playerId}/><div className="min-w-0 flex-1"><p className="font-semibold text-slate-100">{l.playerName||l.playerId}</p><p className="mt-1 capitalize text-sm text-slate-200">{l.metric} · {l.side} {l.line}</p></div><span className={tone(l.result)}>{label(l.result)}</span></div>'),
      ('return <article key={bot.id} className={block}><BotHeader bot={bot}/><div className="mt-4 flex items-center justify-between text-xs">',
       'return <article key={bot.id} className={block+" relative overflow-hidden"} style={{borderTop:"3px solid "+bot.color}}><BotHeader bot={bot}/><div className="mt-4 flex items-center justify-between text-xs">'),
      ('<span className={tone(latest?.result??"unresolved")}>{data.error?"Archive unavailable":latest?label(latest.result):"Awaiting capture"}</span>',
       '<span className={"rounded-full border border-slate-600 px-2 py-1 "+tone(latest?.result??"unresolved")}>{data.error?"Archive unavailable":latest?label(latest.result):"Awaiting capture"}</span>'),
      ('<div className="mt-4 rounded-xl border border-slate-700/70 p-3"><p className="text-xs font-semibold text-slate-300">Selected day’s simulated decision</p>',
       '<div className="mt-4 rounded-xl border border-slate-700/70 bg-slate-950/35 p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-semibold text-slate-300">Selected day’s simulated decision</p>{latest&&<span className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-300">{latest.legs.length} recorded legs</span>}</div>'),
      ('<Stat name="Ticket accuracy" value={pct(p?.ticketHitRate)}/><Stat name="Virtual ROI" value={pct(p?.roi)} detail="Resolved tickets only"/>',
       '<Stat name="Ticket accuracy" value={pct(p?.ticketHitRate)} detail="Resolved tickets"/><Stat name="Leg accuracy" value={pct(p?.legHitRate)} detail="Resolved legs"/><Stat name="Virtual ROI" value={pct(p?.roi)} detail="Resolved tickets only"/><Stat name="Abstentions" value={data.error?"N/A":p?.noBets??0} detail="Not losses"/>'),
      ('<section className="grid gap-4 sm:grid-cols-2">{BOT_PROFILES.map(bot=>{\n const p=data.profiles',
       '<section aria-label="Eight bettor profiles" className="grid gap-4 sm:grid-cols-2">{BOT_PROFILES.map(bot=>{\n const p=data.profiles')
    ])

    edit(comp+"HistoricalDecisionExplorer.tsx",[
      ('<span>{names[s.playerId]??"NBA player "+s.playerId} · {s.team} vs {s.opponent}</span>',
       '<span className="inline-flex items-center gap-2 align-middle"><PlayerAvatar id={/^[1-9]\\d{0,11}$/.test(s.playerId)?"nba:"+s.playerId:s.playerId} name={names[s.playerId]??"NBA player "+s.playerId}/><span>{names[s.playerId]??"NBA player "+s.playerId} · {s.team} vs {s.opponent}</span></span>')
    ],True)

    p=dest/(comp+"BettorLabDashboard.tsx")
    s=p.read_text()
    s=replace_once(s,'import PlayerAvatar from "@/components/research/UnifiedPlayerAvatar";','import PlayerAvatar from "@/components/research/UnifiedPlayerAvatar";\nimport PerformancePanel from "@/components/research/UnifiedPerformance";')
    s=replace_once(s,'<section aria-label="Eight bettor profiles"','<PerformancePanel tickets={data.tickets} bots={BOT_PROFILES} cohort={cohort} day={day} error={data.error}/>\n <section aria-label="Eight bettor profiles"')
    p.write_text(s)
