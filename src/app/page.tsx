import Link from "next/link";
import { redirect } from "next/navigation";
import { IoArrowForward, IoAnalyticsOutline, IoBasketballOutline, IoBaseballOutline, IoFlashOutline, IoFootballOutline, IoIceCreamOutline, IoSearchOutline, IoShieldCheckmarkOutline, IoStatsChartOutline, IoTrendingUpOutline } from "react-icons/io5";

const leagues = [
  { name: "NBA", subtitle: "Basketball", href: "/nba", icon: IoBasketballOutline, color: "#f59e0b", glow: "rgba(245,158,11,.12)" },
  { name: "NFL", subtitle: "Football", href: "/nfl", icon: IoFootballOutline, color: "#60a5fa", glow: "rgba(96,165,250,.12)" },
  { name: "NHL", subtitle: "Hockey", href: "/nhl", icon: IoIceCreamOutline, color: "#a78bfa", glow: "rgba(167,139,250,.12)" },
  { name: "MLB", subtitle: "Baseball", href: "/mlb", icon: IoBaseballOutline, color: "#34d399", glow: "rgba(52,211,153,.12)" },
];

const features = [
  { icon: IoStatsChartOutline, title: "Player performance", description: "Explore player stats, recent game logs, and performance trends in one place." },
  { icon: IoAnalyticsOutline, title: "Matchup insights", description: "Compare teams and dig into the numbers behind upcoming matchups." },
  { icon: IoFlashOutline, title: "AI-assisted research", description: "Use research tools to help evaluate matchups and player props with more context." },
];

export default function Home() {
  if (process.env.NODE_ENV === "development" && process.env.SPORTS_DESKTOP_RESEARCH === "1") redirect("/research-preview");
  return (
    <div className="relative isolate overflow-hidden pb-16 text-[#f3f6fc]">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[620px] w-[900px] max-w-full -translate-x-1/2 rounded-full bg-[#263f7a]/20 blur-[110px]" />
      <section className="mx-auto grid max-w-7xl items-center gap-12 py-14 md:py-20 lg:grid-cols-[1.05fr_.95fr] lg:gap-16 lg:py-28">
        <div>
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-[#34445f] bg-[#172235]/75 px-4 py-2 text-xs font-semibold tracking-[.14em] text-[#9fc0ff] uppercase">
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_12px_#34d399]" /> Sports research, simplified
          </div>
          <h1 className="max-w-3xl text-5xl font-extrabold leading-[1.08] tracking-[-.055em] sm:text-6xl xl:text-7xl">
            Less guessing.<br /><span className="bg-gradient-to-r from-[#77aaff] via-[#a3bfff] to-[#9b8cfb] bg-clip-text text-transparent">More game.</span>
          </h1>
          <p className="mt-7 max-w-xl text-base leading-8 text-[#aab6c9] sm:text-lg">
            Your home for player statistics, matchup breakdowns, and smarter sports research. Explore the numbers across your favorite leagues—all in one place.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/nba" className="inline-flex items-center gap-3 rounded-xl bg-[#7ca9ff] px-6 py-3.5 text-sm font-bold text-[#091426] shadow-[0_10px_35px_rgba(91,140,245,.22)] transition hover:-translate-y-0.5 hover:bg-[#a0c0ff]">Explore matchups <IoArrowForward size={18} /></Link>
            <a href="#leagues" className="inline-flex items-center gap-2 rounded-xl border border-[#3b475a] bg-[#192335]/80 px-6 py-3.5 text-sm font-semibold text-[#e2e9f5] transition hover:border-[#7797ce] hover:bg-[#24324a]">Browse leagues</a>
          </div>
          <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-medium text-[#93a2b8]">
            <span className="flex items-center gap-2"><IoShieldCheckmarkOutline className="text-emerald-400" size={17} /> Research-first approach</span>
            <span className="flex items-center gap-2"><IoTrendingUpOutline className="text-[#8fb4ff]" size={17} /> Stats & trends</span>
            <span className="flex items-center gap-2"><IoSearchOutline className="text-[#b8a5ff]" size={17} /> Four major leagues</span>
          </div>
        </div>
        <div className="relative mx-auto w-full max-w-[550px]">
          <div aria-hidden className="absolute -inset-5 rounded-[36px] bg-gradient-to-br from-[#456bc1]/20 to-[#7c3aed]/10 blur-3xl" />
          <div className="relative overflow-hidden rounded-[24px] border border-[#34415b] bg-[#111a2a] shadow-[0_30px_90px_rgba(0,0,0,.4)]">
            <div className="flex items-center justify-between border-b border-[#2a3548] px-5 py-4">
              <div className="flex items-center gap-2 text-sm font-semibold"><span className="grid h-8 w-8 place-items-center rounded-lg bg-[#263b64] text-[#9fc0ff]"><IoAnalyticsOutline size={18}/></span> Analytics overview</div>
              <span className="rounded-full border border-[#354762] bg-[#1a2a40] px-3 py-1 text-[10px] font-semibold tracking-wider text-[#a8bad7]">PREVIEW</span>
            </div>
            <div className="p-5 sm:p-6">
              <div className="mb-5 flex items-center justify-between"><div><p className="text-xs text-[#94a5bf]">Research workspace</p><p className="mt-1 text-xl font-bold">See the bigger picture</p></div><IoTrendingUpOutline className="text-[#85aaff]" size={26}/></div>
              <div className="grid grid-cols-3 gap-2.5">
                {[{label:"Leagues",value:"04"},{label:"Focus",value:"Stats"},{label:"Tools",value:"AI +"}].map(item=><div key={item.label} className="rounded-xl border border-[#2c3a50] bg-[#1b283c] p-3"><p className="text-[10px] text-[#9aacc5]">{item.label}</p><p className="mt-2 text-lg font-bold text-white sm:text-xl">{item.value}</p></div>)}
              </div>
              <div className="mt-5 rounded-xl border border-[#2c3a50] bg-[#172337] p-4">
                <div className="flex items-center justify-between"><span className="text-xs font-semibold">Performance trends</span><span className="text-[10px] text-[#8c9db5]">Illustrative preview</span></div>
                <svg className="mt-4 w-full" viewBox="0 0 420 150" role="img" aria-label="Decorative example of a performance trend chart">
                  <defs><linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#7ca9ff" stopOpacity=".3"/><stop offset="1" stopColor="#7ca9ff" stopOpacity="0"/></linearGradient></defs>
                  {[25,65,105,145].map(y=><line key={y} x1="0" x2="420" y1={y} y2={y} stroke="#344259" strokeDasharray="4 7" />)}
                  <path d="M0 120 L45 108 L90 115 L135 75 L180 86 L225 56 L270 72 L315 35 L360 51 L420 15 L420 150 L0 150Z" fill="url(#trendFill)"/>
                  <path d="M0 120 L45 108 L90 115 L135 75 L180 86 L225 56 L270 72 L315 35 L360 51 L420 15" fill="none" stroke="#87b3ff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"/>
                  <circle cx="420" cy="15" r="5" fill="#a9c7ff"/>
                </svg>
                <p className="mt-2 text-[11px] text-[#8194b0]">Visual example only — not live performance data</p>
              </div>
              <div className="mt-4 flex items-center justify-between rounded-xl border border-[#2c3a50] bg-[#1b283c] px-4 py-3"><div className="flex items-center gap-3"><span className="rounded-lg bg-[#2b3157] p-2 text-[#b5a9ff]"><IoFlashOutline size={18}/></span><div><p className="text-xs font-semibold">Dig deeper with AI</p><p className="mt-0.5 text-[11px] text-[#91a1b9]">Research tools for game analysis</p></div></div><IoArrowForward className="text-[#8fa7cc]" /></div>
            </div>
          </div>
        </div>
      </section>
      <section id="leagues" className="mx-auto max-w-7xl scroll-mt-28 py-10">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-xs font-bold uppercase tracking-[.2em] text-[#85adff]">Choose your league</p><h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Every game starts here.</h2></div><p className="max-w-sm text-sm leading-6 text-[#9aa9bf]">Jump into your league to explore schedules, matchups, standings, and more.</p></div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{leagues.map(league=>{const Icon=league.icon;return <Link key={league.name} href={league.href} className="group relative overflow-hidden rounded-2xl border border-[#303d53] bg-[#151f30] p-6 transition duration-200 hover:-translate-y-1 hover:border-[#6b87b9] hover:bg-[#1b2940]" style={{backgroundImage:`radial-gradient(circle at 95% 0%, ${league.glow}, transparent 65%)`}}><div className="mb-8 flex items-start justify-between"><span className="grid h-14 w-14 place-items-center rounded-2xl border border-[#3a4960] bg-[#223149]" style={{color:league.color}}><Icon size={29}/></span><IoArrowForward className="text-[#788ca9] transition group-hover:translate-x-1 group-hover:text-white" size={19}/></div><h3 className="text-2xl font-extrabold tracking-tight">{league.name}</h3><p className="mt-1 text-sm text-[#9babc1]">{league.subtitle}</p></Link>})}</div>
      </section>
      <section className="mx-auto max-w-7xl py-16"><div className="mb-8"><p className="mb-2 text-xs font-bold uppercase tracking-[.2em] text-[#85adff]">Built for curious fans</p><h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Go beyond the scoreboard.</h2><p className="mt-3 max-w-2xl text-sm leading-7 text-[#9babc1]">Find the context behind the numbers and make your own informed decisions.</p></div><div className="grid gap-4 md:grid-cols-3">{features.map(feature=>{const Icon=feature.icon;return <div key={feature.title} className="rounded-2xl border border-[#303d53] bg-[#151f30]/90 p-7"><div className="mb-6 grid h-12 w-12 place-items-center rounded-xl bg-[#253858] text-[#95b8ff]"><Icon size={24}/></div><h3 className="text-lg font-bold">{feature.title}</h3><p className="mt-3 text-sm leading-7 text-[#9babc1]">{feature.description}</p></div>})}</div></section>
      <section className="mx-auto max-w-7xl"><div className="flex flex-col items-start justify-between gap-6 rounded-3xl border border-[#405681] bg-gradient-to-r from-[#1c3153] to-[#1a2039] px-7 py-10 sm:px-10 md:flex-row md:items-center"><div><h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Ready to explore the numbers?</h2><p className="mt-2 text-sm leading-6 text-[#b2c1d8]">Pick a league and start your research.</p></div><Link href="/nba" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#8db5ff] px-6 py-3.5 text-sm font-bold text-[#101a2c] transition hover:bg-[#b2ceff]">Get started <IoArrowForward size={17}/></Link></div></section>
      <p className="mx-auto mt-12 max-w-7xl text-center text-xs leading-6 text-[#73859f]">Sports Picker is a research tool. Statistics and AI-generated insights are informational, not guarantees of outcomes.</p>
    </div>
  );
}
