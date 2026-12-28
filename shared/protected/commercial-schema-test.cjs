// REVIEW ONLY: in-memory PGlite. No URL, credentials, or production connection.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
let pgPath=path.resolve(__dirname,'../../.git/pgtest/package/dist/index.cjs');
if(!fs.existsSync(pgPath)){
 const dotGit=path.resolve(__dirname,'../../.git');
 if(fs.existsSync(dotGit)&&fs.statSync(dotGit).isFile()){
   const line=fs.readFileSync(dotGit,'utf8').trim();
   if(line.startsWith('gitdir:'))pgPath=path.resolve(path.dirname(dotGit),line.slice(7).trim(),'../../pgtest/package/dist/index.cjs');
 }
}
const {PGlite}=fs.existsSync(pgPath)?require(pgPath):require('@electric-sql/pglite');
const db=new PGlite();
const ns='cortex_commercial';
const u=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const [tenant1,tenant2,owner,operator,viewer,other,anonymous]=[1,2,11,12,13,14,15].map(u);
const digest=n=>Buffer.alloc(32,n);
let checks=0;
function check(label,condition){assert.ok(condition,label);checks++;console.log('PASS '+label);}
async function rows(q,args){return (await db.query(q,args)).rows;}
async function scalar(q,args){return Object.values((await rows(q,args))[0])[0];}
function func(name,args,casts){
 const params=args.map((_,i)=>'$'+(i+1)+(casts?.[i]?'::'+casts[i]:'')).join(',');
 return scalar('select '+ns+'.'+name+'('+params+')',args);
}
async function role(r){await db.exec('reset role; set role '+r);}
async function auth(id,provider='google',anonymous=false){
 await role('authenticated');
 await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:id,is_anonymous:anonymous,app_metadata:{provider}})]);
}
async function deny(q,args,label){await assert.rejects(db.query(q,args),/permission denied/);check(label,true);}
(async()=>{
 await db.exec("create schema auth; create role anon; create role authenticated; create role service_role; grant usage on schema auth to authenticated; create table auth.users(id uuid primary key,email_confirmed_at timestamptz,is_anonymous boolean,deleted_at timestamptz); create table auth.identities(user_id uuid, provider text); create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$; create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;");
 await db.exec(fs.readFileSync(path.join(__dirname,'commercial-schema-proposal.sql'),'utf8'));
 await db.query('insert into '+ns+'.tenants(id,name) values ($1,$2),($3,$4)',[tenant1,'Tenant A',tenant2,'Tenant B']);
 for(const person of [owner,operator,viewer,other,anonymous]){
   await db.query('insert into auth.users values ($1,now(),$2,null)',[person,person===anonymous]);
   await db.query("insert into auth.identities values ($1,'google')",[person]);
 }
 for(const [t,p,r] of [[tenant1,owner,'owner'],[tenant1,operator,'operator'],[tenant1,viewer,'viewer'],[tenant2,other,'owner'],[tenant1,anonymous,'viewer']])
   await db.query('insert into '+ns+'.memberships(tenant_id,user_id,member_role) values ($1,$2,$3)',[t,p,r]);
 await role('anon');
 await deny('select id from '+ns+'.tenants',[],'anon tenant read denied');
 await role('service_role');
 await deny('select id from '+ns+'.tenants',[],'service_role not granted schema access');
 await role('cortex_session_worker');
 check('flow register',await func('register_flow',[digest(1)]));
 check('duplicate registration rejected',!(await func('register_flow',[digest(1)])));
 check('first flow claim succeeds',await func('claim_flow',[digest(1)]));
 check('flow replay rejected',!(await func('claim_flow',[digest(1)])));
 check('unknown flow rejected',!(await func('claim_flow',[digest(2)])));
 await deny('select flow_digest from '+ns+'.oauth_flows',[],'worker cannot read raw flow digests');
 check('short malformed digest rejected',!(await func('register_flow',[Buffer.alloc(5)])));
 check('owner session issued',await func('issue_session',[digest(3),tenant1,owner,120]));
 check('duplicate session digest rejected',!(await func('issue_session',[digest(3),tenant1,owner,120])));
 check('wrong tenant membership cannot issue',!(await func('issue_session',[digest(4),tenant2,owner,120])));
 check('TTL cap enforced',!(await func('issue_session',[digest(4),tenant1,owner,3601])));
 check('anonymous user session denied',!(await func('issue_session',[digest(4),tenant1,anonymous,120])));
 check('session owner authorized',await func('session_role',[digest(3),tenant1,owner])==='owner');
 check('session tenant mismatch denied',await func('session_role',[digest(3),tenant2,owner])===null);
 check('session actor mismatch denied',await func('session_role',[digest(3),tenant1,viewer])===null);
 check('session operator issued',await func('issue_session',[digest(5),tenant1,operator,120]));
 check('session viewer issued',await func('issue_session',[digest(6),tenant1,viewer,120]));
 check('other tenant session issued',await func('issue_session',[digest(7),tenant2,other,120]));
 const log=(d,t,p,k,o,m)=>func('record_check',[d,t,p,k,o,m],[null,null,null,null,null,'smallint']);
 check('owner operational audit inserted',await log(digest(3),tenant1,owner,'module_check','ok',1));
 check('operator operational audit inserted',await log(digest(5),tenant1,operator,'source_check','unavailable',20));
 check('viewer audit write denied',!(await log(digest(6),tenant1,viewer,'module_check','ok',1)));
 check('cross-tenant audit event denied',!(await log(digest(3),tenant2,owner,'module_check','ok',1)));
 check('unbounded or secret event payload rejected',!(await log(digest(3),tenant1,owner,'arbitrary','ok',1)));
 check('invalid module rejected',!(await log(digest(3),tenant1,owner,'module_check','ok',21)));
 await deny('select token_digest from '+ns+'.sessions',[],'worker cannot read session digests directly');
 await auth(owner);
 check('owner sees one tenant',String((await rows('select id from '+ns+'.tenants')).map(x=>x.id))===tenant1);
 check('owner sees own membership only',(await rows('select tenant_id,member_role from '+ns+'.memberships')).length===1);
 check('owner sees tenant audit only',(await rows('select tenant_id,event_kind from '+ns+'.audit_events')).every(x=>x.tenant_id===tenant1));
 check('owner audit row count', (await rows('select event_id from '+ns+'.audit_events')).length===5);
 await deny('select actor_id from '+ns+'.audit_events',[],'actor ID not exposed');
 await deny('select token_digest from '+ns+'.sessions',[],'owner cannot read raw sessions');
 await deny('update '+ns+'.memberships set member_role=$1',['owner'],'authenticated cannot elevate role');
 await deny('select '+ns+'.issue_session($1,$2,$3,$4)',[digest(9),tenant1,owner,120],'client cannot issue server session');
 await auth(operator);
 check('operator sees tenant audit',(await rows('select event_id from '+ns+'.audit_events')).length===5);
 await auth(viewer);
 check('viewer cannot see operational audit',(await rows('select event_id from '+ns+'.audit_events')).length===0);
 await auth(other);
 check('other tenant only its own event',(await rows('select tenant_id from '+ns+'.audit_events')).length===1&&await scalar('select tenant_id from '+ns+'.audit_events')===tenant2);
 await auth(owner,'email');
 check('wrong provider denied',(await rows('select id from '+ns+'.tenants')).length===0);
 await auth(owner,'google',true);
 check('anonymous claim denied',(await rows('select id from '+ns+'.tenants')).length===0);
 await role('cortex_session_worker');
 check('wrong tenant revocation rejected',!(await func('revoke_session',[digest(3),tenant2,owner])));
 check('revocation durable row',await func('revoke_session',[digest(3),tenant1,owner]));
 check('revoked session denied',await func('session_role',[digest(3),tenant1,owner])===null);
 check('revocation no replay',!(await func('revoke_session',[digest(3),tenant1,owner])));
 await db.exec('reset role');
 await db.query('update '+ns+'.memberships set active=false where tenant_id=$1 and user_id=$2',[tenant1,operator]);
 await role('cortex_session_worker');
 check('membership deactivation invalidates active session',await func('session_role',[digest(5),tenant1,operator])===null);
 await db.exec('reset role');
 await db.query('update '+ns+'.tenants set active=false where id=$1',[tenant2]);
 await role('cortex_session_worker');
 check('tenant deactivation invalidates active session',await func('session_role',[digest(7),tenant2,other])===null);
 await db.exec('reset role');
 await db.query("insert into "+ns+".oauth_flows values ($1,now()-interval '3 days',now()-interval '3 days'+interval '5 minutes',null)",[digest(10)]);
 await db.query("insert into "+ns+".sessions values ($1,$2,$3,now()-interval '3 days',now()-interval '3 days'+interval '1 hour',null)",[digest(11),tenant1,viewer]);
 await db.query("insert into "+ns+".audit_events(tenant_id,actor_id,occurred_at,event_kind,outcome) values ($1,$2,now()-interval '91 days','source_check','ok')",[tenant1,owner]);
 await role('cortex_session_worker');
 check('expired flow rejected',!(await func('claim_flow',[digest(10)])));
 check('expired session rejected',await func('session_role',[digest(11),tenant1,viewer])===null);
 await deny('select '+ns+'.purge_expired()',[],'session worker cannot sweep retention');
 await role('cortex_retention_worker');
 await db.query('select '+ns+'.purge_expired()');
 await deny('select '+ns+'.session_role($1,$2,$3)',[digest(6),tenant1,viewer],'retention worker cannot authenticate sessions');
 await db.exec('reset role');
 check('expired flow removed',await scalar('select count(*)::int from '+ns+'.oauth_flows where flow_digest=$1',[digest(10)])===0);
 check('expired session removed',await scalar('select count(*)::int from '+ns+'.sessions where token_digest=$1',[digest(11)])===0);
 check('aged audit records removed',await scalar("select count(*)::int from "+ns+".audit_events where occurred_at<now()-interval '90 days'")===0);
 check('non-expired evidence retained',await scalar('select count(*)::int from '+ns+'.audit_events')>0);
 console.log('PASS '+checks+' isolated checks; no hosted DB contacted.');
 await db.close();
})().catch(async e=>{console.error(e.message);process.exitCode=1;await db.close().catch(()=>{})});
