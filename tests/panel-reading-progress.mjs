import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
test('Panel metadata is member-bound, exact-match, reversible and cannot resurrect deleted progress',async()=>{
 const db=new PGlite();
 try{
 await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create function auth.uid() returns uuid language sql as 'select null::uuid';create table auth.users(id uuid primary key default gen_random_uuid(),email_confirmed_at timestamptz,raw_user_meta_data jsonb);create table storage.buckets(id text,name text,public boolean,file_size_limit int,allowed_mime_types text[])");
 for(const f of ['001_moe.sql','013_content_engine.sql','015_reading_progress.sql','017_panel_reading_progress.sql']) await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
 const a='12345678-1111-4111-8111-111111111111',b='22345678-2222-4222-8222-222222222222';
 await db.query("insert into auth.users(id) values ($1),($2)",[a,b]);
 await db.exec("insert into items(id,kind,data,publish_at) values ('one','manga','{}',now()),('two','manga','{}',now());");
 // Fictional metadata (no network request or real manga assets).
 await db.exec("insert into moe_matches(source,external,book,title,meta,score,reasons,automatic,decision,links) select id,'https://toontaku.com/sitemap-series/fiction-fixture.xml','one','Fixture','{}',100,'{}',true,'yes',array['https://toontaku.com/seri/fiction-fixture/bolum/1','https://toontaku.com/seri/fiction-fixture/bolum/1.10'] from moe_sources where name='Toontaku'");
 const l='https://toontaku.com/seri/fiction-fixture/bolum/1',n=l+'.10';
 const t=Date.now()-200;
 const save=async(member,book='one',label='1',link=l,time=t,page=2,total=3)=>(await db.query('select public.moe_save_panel_progress($1,$2,$3,$4,$5,$6,$7,$8,$9) ok',[member,book,label,link,total,page,time,'1.10',n])).rows[0].ok;
 assert.equal(await save(a),true);
 assert.equal(await save(a,'one','1',l,t-1,0),false);
 assert.equal(await save(b,'one','1',l,t,0),true);
 const history=async(member)=>(await db.query('select data from moe_panel_history($1,null)',[member])).rows.map(x=>x.data);
 const [p]=await history(a);
 assert.equal(p.readerType,'panel');assert.equal(p.page,2);assert.equal(p.completed,true);assert.equal(p.nextLabel,'1.10');assert.equal(p.chapter,'panel:1');assert.equal('link' in p,false);
 assert.equal((await history(b))[0].page,0);
 assert.equal((await db.query('select data from moe_home_progress($1)',[a])).rows[0].data.page,2);
 await assert.rejects(save(a,'two'));
 await assert.rejects(save(a,'one','1.1',n));
 await assert.rejects(save(a,'one','1',l,t+1,3));
 for(const role of ['anon','authenticated']){
 await db.exec('set role '+role);
 await assert.rejects(db.query('select * from panel_reading_progress'));
 await assert.rejects(history(a));
 await assert.rejects(save(a));
 await db.exec('reset role');
 }
 await db.query('select moe_manage_progress($1,$2,false)',[a,'one']);
 assert.equal((await history(a))[0].hidden,true);
 assert.equal(await save(a,'one','1',l,t),false);
 assert.equal(await save(a,'one','1',l,Date.now()+1000),true);
 assert.equal((await history(a))[0].hidden,false);
 await db.query('select moe_manage_progress($1,$2,true)',[a,'one']);
 assert.equal(await save(a),false);
 assert.equal((await history(a)).length,0);assert.equal((await history(b)).length,1);
 await db.exec("update moe_sources set enabled=false where name='Toontaku'");
 assert.equal((await history(b)).length,0);
 await assert.rejects(save(b));
 }finally{await db.close()}
});
