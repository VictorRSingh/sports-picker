/** Offline BL6 scheduling policy. No timers, provider clients, or CLI calls live here. */
export const TIME_ZONE = 'America/Toronto';
export const DEFAULTS = Object.freeze({ collection: '07:00', freeze: '07:30', evening: '20:00', retryBaseMs: 60_000, retryMaxMs: 30 * 60_000, maxAttempts: 5, minRetryIntervalMs: 60_000 });

const partsAt = ms => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).filter(x => x.type !== 'literal').map(x => [x.type, x.value]));
export function torontoDateTime(value) {
  const ms = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(ms)) throw new Error('invalid instant');
  const p = partsAt(ms);
  return { day: `${p.year}-${p.month}-${p.day}`, minute: Number(p.hour) * 60 + Number(p.minute), second: Number(p.second) };
}
const parseClock = x => { if (!/^\d\d:\d\d$/.test(x)) throw new Error('clock must be HH:MM'); const [h,m]=x.split(':').map(Number); if(h>23||m>59)throw new Error('invalid clock'); return h*60+m; };
const key = (day, action) => `${day}:${action}`;

/** Return scheduled work due at this instant. Boundaries are inclusive and keyed by Toronto civil date. */
export function plan(now, state = {}, options = {}) {
  const { day, minute } = torontoDateTime(now), cfg = { ...DEFAULTS, ...options };
  const collectionAt = parseClock(cfg.collection), freezeAt = parseClock(cfg.freeze), eveningAt = parseClock(cfg.evening);
  if (!(collectionAt < freezeAt && freezeAt < eveningAt)) throw new Error('schedule must be collection < freeze < evening');
  const due = [];
  const add = (action, at) => { const id=key(day,action); if(minute>=at&&!state.completed?.includes(id)&&!state.skipped?.includes(id))due.push({ id, day, action, scheduledMinute: at, lateByMinutes: minute-at }); };
  if(minute<freezeAt)add('collect', collectionAt);
  if(minute===freezeAt)add('freeze', freezeAt);
  // Settlement checks begin in evening, continue only when final status is pending.
  if(minute>=eveningAt&&!state.completed?.includes(key(day,'settle'))&&!state.skipped?.includes(key(day,'settle')))
    due.push({ id:key(day,'settle'), day, action:'settle', scheduledMinute:eveningAt, lateByMinutes:minute-eveningAt, requiresFinalStatus:true });
  return due;
}

/** Explicitly mark overdue morning actions missed; they are never replayed late. */
export function missed(now, state = {}, options = {}) {
  const { day, minute }=torontoDateTime(now), cfg={...DEFAULTS,...options};
  const collectionAt=parseClock(cfg.collection), freezeAt=parseClock(cfg.freeze);
  return ['collect','freeze'].filter((a,i)=>minute>=[freezeAt,freezeAt+1][i]&&!state.completed?.includes(key(day,a))&&!state.skipped?.includes(key(day,a))).map(action=>({id:key(day,action),day,action,missed:true,reason:action==='collect'?'collection window passed; late capture prohibited':'freeze window passed; freeze cannot be reconstructed'}));
}

/** Execute one planned action under an injected lease/store and injected operation functions. */
export async function runAction(task, deps, options = {}) {
  const cfg={...DEFAULTS,...options};
  if(!task||!['collect','freeze','settle'].includes(task.action))throw new Error('invalid task');
  const { store, operations, now=()=>Date.now(), sleep=ms=>new Promise(r=>setTimeout(r,ms)), rateLimit=async()=>{}, finalStatus=async()=>true }=deps||{};
  if(!store?.acquire||!store?.release||!operations?.[task.action])throw new Error('store and injected operation required');
  const inWindow=()=>{if(task.action==="settle")return true;const local=torontoDateTime(now()),start=parseClock(cfg.collection),end=parseClock(cfg.freeze);return local.day===task.day&&(task.action==="collect"?local.minute>=start&&local.minute<end:local.minute===end);};
  const token=await store.acquire(task.id); if(!token)return {status:'locked',id:task.id};
  try {
    if(await store.isComplete(task.id))return {status:'complete',id:task.id,duplicate:true};
    let prior=await store.getAttempt(task.id)||{ attempts:0,lastAttemptAt:-Infinity };
    for(let n=prior.attempts;n<cfg.maxAttempts;n++){
      if(!inWindow()) return {status:'missed',id:task.id,reason:'capture date expired; late capture prohibited'};
      if(task.action==='settle' && !(await finalStatus(task.day)))return {status:'pending-final',id:task.id};
      const elapsed=now()-prior.lastAttemptAt;
      if(prior.attempts&&elapsed<cfg.minRetryIntervalMs)await sleep(cfg.minRetryIntervalMs-elapsed);
      try {
        if(!inWindow())return {status:"missed",id:task.id,reason:"scheduled window expired"};
        await rateLimit(task.action,task);
        if(!inWindow())return {status:"missed",id:task.id,reason:"scheduled window expired"};
        const result=await operations[task.action]({day:task.day,id:task.id,task});
        await store.complete(task.id,result);
        return {status:'complete',id:task.id,result,attempts:n+1};
      } catch(error) {
        prior={attempts:n+1,lastAttemptAt:now(),error:String(error?.message||error)};
        await store.setAttempt(task.id,prior);
        if(n+1>=cfg.maxAttempts)return {status:'failed',id:task.id,attempts:n+1,error:prior.error};
        const delay=Math.min(cfg.retryMaxMs,cfg.retryBaseMs*2**n);
        await sleep(delay);
        if(!inWindow())return {status:'missed',id:task.id,reason:'capture date expired during retry; late capture prohibited'};
      }
    }
  } finally { await store.release(task.id,token); }
}
