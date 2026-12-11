import {createHash,randomBytes} from 'node:crypto';
export const randomToken=()=>randomBytes(32).toString('base64url');
export const hash=x=>createHash('sha256').update(x).digest('hex');
export const validToken=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
export const validSubject=x=>typeof x==='string'&&/^[1-9][0-9]{16,19}$/.test(x);
export class AuthStore {
 constructor(pool){this.pool=pool}
 async tx(fn){const c=await this.pool.connect();try{await c.query('BEGIN');const r=await fn(c);await c.query('COMMIT');return r}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}}
 async event(category,principal=null){await this.pool.query('INSERT INTO owner_auth.events(category,principal_id) VALUES($1,$2)',[category,principal])}
 async limit(source){
  if(typeof source!=='string'||!/^[a-f0-9]{64}$/.test(source))throw Error('Trusted source digest required');
  return this.tx(async c=>{
   const w=(await c.query("SELECT floor(extract(epoch FROM clock_timestamp())/900)::bigint AS w")).rows[0].w;
   // Fixed windows; acquire global before source for consistent lock order.
   for(const [key,max] of [['global',30],['source:'+source,10]]){
    const r=await c.query('INSERT INTO owner_auth.limits(bucket,window_start,count) VALUES($1,$2,1) ON CONFLICT(bucket,window_start) DO UPDATE SET count=owner_auth.limits.count+1 WHERE owner_auth.limits.count<$3 RETURNING count',[key,w,max]);
    if(!r.rowCount)return false;
   }return true
  })
 }
 async flow(state,binding,verifier,target){
  if(![state,binding,verifier].every(validToken)||!['daily','history','shadow'].includes(target))throw Error('Invalid flow');
  await this.pool.query("INSERT INTO owner_auth.flows VALUES($1,$2,$3,$4,clock_timestamp()+interval '5 minutes')",[hash(state),hash(binding),verifier,target])
 }
 async consume(state,binding){
  if(!validToken(state)||!validToken(binding))return null;
  return (await this.pool.query('DELETE FROM owner_auth.flows WHERE state_hash=$1 AND binding_hash=$2 AND expires_at>clock_timestamp() RETURNING verifier,target',[hash(state),hash(binding)])).rows[0]??null
 }
 async issue(subject,prior){
  if(!validSubject(subject))return null;
  return this.tx(async c=>{
   // Owner role is checked by the database, never supplied by the OAuth caller.
   const p=(await c.query("SELECT id FROM owner_auth.principals WHERE provider='discord' AND subject=$1 AND active AND role='owner'",[subject])).rows[0];
   if(!p)return null;
   const token=randomToken();
   if(validToken(prior))await c.query('UPDATE owner_auth.sessions SET revoked_at=clock_timestamp() WHERE token_hash=$1 AND principal_id=$2 AND revoked_at IS NULL',[hash(prior),p.id]);
   await c.query("INSERT INTO owner_auth.sessions(token_hash,principal_id,expires_at) SELECT $1,id,clock_timestamp()+interval '8 hours' FROM owner_auth.principals WHERE id=$2 AND active AND role='owner'",[hash(token),p.id]).then(r=>{if(r.rowCount!==1)throw Error('Owner authorization changed')});
   await c.query("INSERT INTO owner_auth.events(category,principal_id) VALUES('login-ok',$1)",[p.id]);
   return token
  })
 }
 async owner(token){
  if(!validToken(token))return null;
  const r=await this.pool.query("UPDATE owner_auth.sessions s SET last_seen=clock_timestamp() FROM owner_auth.principals p WHERE s.token_hash=$1 AND s.principal_id=p.id AND p.active AND p.role='owner' AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp() AND s.last_seen>clock_timestamp()-interval '30 minutes' RETURNING p.id,p.role",[hash(token)]);
  return r.rows[0]??null
 }
 async revoke(token){
  if(!validToken(token))return;
  await this.tx(async c=>{const r=await c.query('UPDATE owner_auth.sessions SET revoked_at=clock_timestamp() WHERE token_hash=$1 AND revoked_at IS NULL RETURNING principal_id',[hash(token)]);if(r.rowCount)await c.query("INSERT INTO owner_auth.events(category,principal_id) VALUES('logout',$1)",[r.rows[0].principal_id])})
 }
}
