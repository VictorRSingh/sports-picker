import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
import {AuthStore,hash,randomToken} from './store.mjs';
import {AuthService,SESSION,FLOW,cookie} from './service.mjs';
import {discordProvider} from './discord.mjs';
const origin='https://owner.example.invalid',owner='111111111111111111',viewer='222222222222222222',unknown='333333333333333333';
const good={method:'POST',origin,host:'owner.example.invalid'};
const mock={
 async authorizationURL(state,verifier){return 'https://mock.example.invalid/authorize?'+new URLSearchParams({state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'})},
 async subject(params,state,verifier){assert.equal(params.get('state'),state);assert.match(verifier,/^[A-Za-z0-9_-]{43}$/);if(params.get('iss')!=='https://discord.com')throw Error('issuer');if(params.get('code')==='failure')throw Error('provider unavailable');return params.get('code')}
};
if(process.env.P3_TEST_ONLY!=='1'||process.env.PGDATABASE!=='sp_auth_test'||process.env.PGUSER!=='sp_auth_app'||process.env.PGHOST!=='auth-db')throw Error('Isolated test environment required');
const pool=new pg.Pool({max:6,connectionTimeoutMillis:3000,statement_timeout:5000});
const store=new AuthStore(pool),svc=new AuthService(store,mock,origin);
const value=(r,name)=>r.cookies.find(x=>x.startsWith(name+'=')).split(';')[0].slice(name.length+1);
async function begin(service=svc){const r=await service.start(good,hash('fixture-source-'+randomToken()),'shadow');assert.equal(r.status,303);return {state:new URL(r.location).searchParams.get('state'),binding:value(r,FLOW)}}
const params=(state,code=owner,iss='https://discord.com')=>new URLSearchParams({state,code,iss});
async function login(subject=owner,prior){const f=await begin();return svc.callback(params(f.state,subject),f.binding,prior)}
test('candidate library produces S256 authorization URL and rejects wrong issuer before network',async()=>{
 const provider=discordProvider({clientId:owner,clientSecret:'fixture-not-a-real-secret-1234567890',origin});const verifier=randomToken(),state=randomToken(),url=new URL(await provider.authorizationURL(state,verifier));
 assert.equal(url.origin,'https://discord.com');assert.equal(url.searchParams.get('scope'),'identify');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('code_challenge'),createHash('sha256').update(verifier).digest('base64url'));
 await assert.rejects(provider.subject(params(state,owner,'https://wrong.invalid'),state,verifier));
});
test('database-backed owner authentication contract',async t=>{
 try{
 await t.test('wrong origin and redirect rejected',async()=>{assert.equal((await svc.start({...good,origin:'null'},hash('a'),'daily')).status,403);assert.equal((await svc.start(good,hash('a'),'https://evil.invalid')).status,400);assert.equal((await svc.start({...good,host:'other.invalid'},hash('a'),'daily')).status,403)});
 await t.test('owner-only identity and no automatic registration',async()=>{assert.equal((await login(viewer)).status,403);assert.equal((await login(unknown)).status,403);assert.equal((await login('failure')).status,403);assert.equal((await pool.query('SELECT count(*)::int n FROM owner_auth.principals')).rows[0].n,2)});
 await t.test('binding, replay, duplicate parameters and issuer',async()=>{const f=await begin();assert.equal((await svc.callback(params(f.state),randomToken())).status,403);const p=params(f.state);p.append('state',f.state);assert.equal((await svc.callback(p,f.binding)).status,400);assert.equal((await svc.callback(params(f.state,owner,'https://wrong.invalid'),f.binding)).status,403);assert.equal((await svc.callback(params(f.state),f.binding)).status,403)});
 await t.test('atomic single use on concurrent callbacks',async()=>{const f=await begin();const rs=await Promise.all([svc.callback(params(f.state),f.binding),svc.callback(params(f.state),f.binding)]);assert.deepEqual(rs.map(r=>r.status).sort(),[303,403]);const r=rs.find(x=>x.status===303);assert.equal(r.location,'/research-preview/bettor-lab/shadow');await store.revoke(value(r,SESSION))});
 await t.test('opaque tokens, session rotation, logout and fresh store',async()=>{const r=await login(),token=value(r,SESSION);assert.equal(r.status,303);assert.match(r.cookies[1],/; Secure; HttpOnly; SameSite=Lax;/);assert.doesNotMatch(r.cookies[1],/Domain=/i);assert.equal((await svc.requireOwner(token)).role,'owner');assert.equal((await pool.query('SELECT count(*)::int n FROM owner_auth.sessions WHERE token_hash=$1',[hash(token)])).rows[0].n,1);const rotated=await login(owner,token),next=value(rotated,SESSION);assert.equal(await svc.requireOwner(token),null);assert.equal((await new AuthStore(pool).owner(next)).role,'owner');assert.equal((await svc.logout({...good,origin:'https://evil.invalid'},next)).status,403);assert.equal((await svc.logout(good,next)).status,303);assert.equal(await new AuthStore(pool).owner(next),null)});
 await t.test('idle and absolute expiry and stale flows',async()=>{for(const clause of ["last_seen=clock_timestamp()-interval '31 minutes'","expires_at=clock_timestamp()-interval '1 second'"]){const token=value(await login(),SESSION);await pool.query('UPDATE owner_auth.sessions SET '+clause+' WHERE token_hash=$1',[hash(token)]);assert.equal(await svc.requireOwner(token),null)}const f=await begin();await pool.query('DELETE FROM owner_auth.flows WHERE state_hash=$1',[hash(f.state)]);await pool.query("INSERT INTO owner_auth.flows VALUES($1,$2,$3,'daily',clock_timestamp()-interval '1 second')",[hash(f.state),hash(f.binding),randomToken()]);assert.equal((await svc.callback(params(f.state),f.binding)).status,403)});
 await t.test('application role cannot enroll owners, create tables or read audit events',async()=>{await assert.rejects(pool.query("INSERT INTO owner_auth.principals(provider,subject,role,active) VALUES('discord',$1,'owner',true)",[unknown]),e=>e.code==='42501');await assert.rejects(pool.query("UPDATE owner_auth.principals SET role='owner' WHERE subject=$1",[viewer]),e=>e.code==='42501');await assert.rejects(pool.query('CREATE TABLE owner_auth.forbidden(id int)'),e=>e.code==='42501');await assert.rejects(pool.query('SELECT * FROM owner_auth.events'),e=>e.code==='42501')});
 await t.test('persistent rate limit under concurrency',async()=>{const source=hash('fixed-source');const r=await Promise.all(Array.from({length:12},()=>store.limit(source)));assert.equal(r.filter(Boolean).length,10);assert.equal(await new AuthStore(pool).limit(source),false)});
 }finally{await pool.end()}
});
