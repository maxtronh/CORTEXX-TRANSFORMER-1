// Isolated PostgreSQL only. Never connect to a hosted service.
const fs=require('node:fs');
const path=require('node:path');
let pgPath=path.resolve(__dirname,'../../.git/pgtest/package/dist/index.cjs');
if(!fs.existsSync(pgPath)){
 const dotGit=path.resolve(__dirname,'../../.git');
 if(fs.existsSync(dotGit)&&fs.statSync(dotGit).isFile()){
  const line=fs.readFileSync(dotGit,'utf8').trim();
  if(line.startsWith('gitdir:'))pgPath=path.resolve(path.dirname(dotGit),line.slice(7).trim(),'../../pgtest/package/dist/index.cjs');
 }
}
const {PGlite}=fs.existsSync(pgPath)?require(pgPath):require('@electric-sql/pglite');
const assert=require('node:assert/strict');
const sql=fs.readFileSync(__dirname+'/review-only.sql','utf8');
const db=new PGlite(),owner='00000000-0000-4000-8000-000000000001',other=owner.slice(0,-1)+'2';
const t='public.cortex_source_status';
(async()=>{
 await db.exec(`create schema auth;
 create role authenticated; create role anon; create role service_role;
 grant usage on schema auth to authenticated;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean,deleted_at timestamptz);
 create table auth.identities(user_id uuid,provider text);
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims')::jsonb$$;
 create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;`);
 await assert.rejects(db.exec(sql),/no rows/);
 await db.exec('rollback');
 await db.exec(`insert into auth.users values ('${owner}','owner@example.invalid',now(),false,null),('${other}','other@example.invalid',now(),false,null);
 insert into auth.identities values ('${owner}','google');`);
 await assert.rejects(db.exec(sql),/no rows/);
 await db.exec('rollback');
 await db.query("select set_config('cortex.owner_email',$1,false)",['owner@example.invalid']);
 await db.exec(sql);
 await assert.rejects(db.exec(sql),/already exists/);
 await db.exec('rollback');
 console.log('PASS missing owner rollback and collision preservation');
 const seed=(id,p,kind)=>`insert into ${t} values ('${id}',${p},'fixture-test','${kind}',null,null,null)`;
 for(let n=1;n<=20;n++)await db.exec(seed(owner,n,'unknown'));
 await db.exec(seed(other,1,'fixture'));
 for(const q of [seed(owner,21,'fixture'),seed(owner,1,'observed'),seed(owner,1,'fixture').replace('null,null,null','now(),now(),now()')])await assert.rejects(db.exec(q),/check constraint/);
 await db.exec(`insert into ${t} values ('${owner}',1,'FIRMS','observed',now(),now(),null)`);
 console.log('PASS 20 project IDs, evidence dates, fixture and unknown separation');
 const read=()=>db.query('select source from '+t);
 await db.exec('set role anon');await assert.rejects(read(),/permission denied/);
 await db.exec('reset role; set role authenticated');
 async function check(sub,is_anonymous,provider,email,n){
  const jwt={sub,is_anonymous,app_metadata:{provider},email};
  await db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify(jwt)]);
  assert.equal((await read()).rows.length,n);
 }
 const mail='owner@example.invalid';
 await check(other,false,'google',mail,0);
 await check(owner,true,'google',mail,0);
 await check(owner,false,'email',mail,0);
 await check(owner,false,'google','other@example.invalid',0);
 await check(owner,false,'google',mail,21);
 console.log('PASS pinned owner read, deny anonymous, wrong UUID, email and provider');
 for(const q of [seed(owner,2,'fixture'),'select owner_id from '+t,'delete from '+t,'update '+t+" set source='X'"])await assert.rejects(db.exec(q),/permission denied/);
 console.log('PASS writes and owner_id reads denied');
 await db.exec('reset role');
 const propSql=require('node:fs').readFileSync(__dirname+'/metadata-proposal.sql','utf8');
 await db.exec(propSql);
 await db.exec('set role authenticated');
 await check(other,false,'google',mail,0);
 await check(owner,false,'google',mail,21);
 assert.equal((await db.query("select source from "+t+" where provenance='observed'")).rows.length,5);
 console.log('PASS review-only metadata-proposal.sql verified in isolated PGlite');
 await db.close();
})().catch(e=>{console.error(e.message);process.exitCode=1});
