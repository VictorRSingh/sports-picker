import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes,scryptSync} from 'node:crypto';
import {config,passwordMatches,issue,validSession,sessionCookie,originAllowed,makeLimiter,TTL,destination,loginPath} from './auth-core.ts';
const password=randomBytes(32).toString('base64url');
const c={passwordHash:createHash('sha256').update(password).digest('hex'),sessionKey:randomBytes(32).toString('hex')};
test('configuration fails closed and correct password only',()=>{
 assert.equal(config({}),null);assert.equal(config({SPORTS_UNIFIED_DEV:'1',SPORTS_UNIFIED_PASSWORD_SHA256:c.passwordHash,SPORTS_UNIFIED_SESSION_KEY:c.sessionKey})?.sessionKey,c.sessionKey);
 assert.equal(passwordMatches(password,c),true);assert.equal(passwordMatches('wrong',c),false);
});
test('signed session expiry, tampering and key rotation',()=>{
 const now=Date.parse('2026-12-10T23:00:00Z'),token=issue(c,now);
 assert.equal(validSession(token,c,now),true);
 assert.equal(validSession(token,c,now+TTL*1000),false);
 assert.equal(validSession(token.slice(0,-1)+(token.endsWith('a')?'b':'a'),c,now),false);
 assert.equal(validSession(token,{...c,sessionKey:'f'.repeat(64)},now),false);
 assert.equal(validSession(token,c,now-1000),false);
});
test('development cookie flags and clearing',()=>{
 const cookie=sessionCookie('abc');assert.match(cookie,/HttpOnly; SameSite=Strict/);assert.match(cookie,/Max-Age=28800/);assert.match(sessionCookie('',true),/Max-Age=0/);
});
test('same origin only and rate limit',()=>{
 const request=(origin,host)=>new Request('http://127.0.0.1:3014/api/owner-session',{headers:{origin,host}});
 assert.equal(originAllowed(request('http://127.0.0.1:3014','127.0.0.1:3014')),true);
 assert.equal(originAllowed(request('https://example.com','127.0.0.1:3014')),false);
 assert.equal(originAllowed(request('http://127.0.0.1:3014','example.com')),false);
 const allow=makeLimiter(2,1000);assert.equal(allow(100),true);assert.equal(allow(101),true);assert.equal(allow(102),false);assert.equal(allow(1100),true);
});

test('return destinations are allowlisted and preserve private section',()=>{
 assert.equal(destination('shadow'),'/research-preview/bettor-lab/shadow');
 assert.equal(destination('history'),'/research-preview/bettor-lab/retrospective');
 for(const value of ['https://evil.invalid','//evil.invalid','../api','<script>'])assert.equal(destination(value),'/research-preview/bettor-lab');
 assert.equal(loginPath('shadow',true),'/owner-login?target=shadow&failed=1');
});

test('owner-selected passphrase uses salted scrypt and rejects legacy fallback',()=>{
 const password='test-only four random words';
 const salt=randomBytes(16);
 const encoded=salt.toString('hex')+':'+scryptSync(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex');
 const env={SPORTS_UNIFIED_DEV:'1',SPORTS_UNIFIED_SESSION_KEY:randomBytes(32).toString('hex'),SPORTS_UNIFIED_PASSWORD_SCRYPT:encoded};
 const next=config(env);
 assert.ok(next);assert.equal(passwordMatches(password,next),true);
 assert.equal(passwordMatches(password+'!',next),false);assert.equal(passwordMatches('short',next),false);
 assert.equal(config({...env,SPORTS_UNIFIED_PASSWORD_SHA256:c.passwordHash}),null);
 assert.equal(config({...env,SPORTS_UNIFIED_PASSWORD_SCRYPT:'bad'}),null);
 assert.equal(validSession(issue(c),next),false);
});
