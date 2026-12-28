import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {defaultSupport,safeSupportLink,supportSchema,parseSupport,resolveQuestion} from "../lib/support.ts";
const availability={online:true,google:false,mal:false};
const byId=id=>defaultSupport.categories.flatMap(c=>c.questions).find(q=>q.id===id);
test("Complete deterministic FAQ catalog, safe paths and provider truth",()=>{
 assert.deepEqual(defaultSupport.categories.map(c=>c.name),["Manga Moe Hakkında","Hesap ve Üyelik","Profil ve Kişiselleştirme","Manga Okuma","MyAnimeList","Yorumlar ve Değerlendirmeler","Teknik Destek","İletişim ve Güvenlik"]);
 assert.equal(defaultSupport.categories.reduce((n,c)=>n+c.questions.length,0),50);
 assert.ok(supportSchema.safeParse(defaultSupport).success);
 assert.match(resolveQuestion(byId("google"),defaultSupport,availability).answer,/yapılandırılmış olarak görünmüyor/);
 assert.match(resolveQuestion(byId("mal-connect"),defaultSupport,availability).answer,/henüz etkin görünmüyor/);
 assert.match(resolveQuestion(byId("google"),defaultSupport,{...availability,google:true}).answer,/Google ile Oturum Aç/);
 assert.match(resolveQuestion(byId("password"),defaultSupport,availability).answer,/şifre sıfırlama özelliği bulunmamaktadır/);
 assert.equal(parseSupport('{"enabled":false,"questions":[]}').enabled,false);
 assert.equal(parseSupport("bad payload").email,"destek@mangamoe.net");
 assert.equal(parseSupport(JSON.stringify(defaultSupport),"yardim@mangamoe.net").email,"yardim@mangamoe.net");
 for(const x of ["javascript:alert(1)","//evil.example","/\\evil.example","https://example.com","mailto:attacker@example.com","/%2f%2fexample.com"])assert.equal(safeSupportLink(x),false);
 assert.ok(safeSupportLink("mailto:destek@mangamoe.net"));
 assert.ok(safeSupportLink("/iletisim#hata"));
 assert.equal(resolveQuestion(byId("password"),{...defaultSupport,email:"yardim@mangamoe.net"},availability).link,"mailto:yardim@mangamoe.net");
});
test("Retire old collection; retain rows; atomic support and shared email config",async()=>{
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create table public.settings(id boolean primary key default true check(id),data jsonb not null default '{}');insert into settings(data) values('{"hero":"preserve"}');grant select,update on public.settings to service_role;`);
 await db.exec(readFileSync("supabase/migrations/008_support.sql","utf8"));
 await db.exec("set role service_role;select count_support_unanswered('Teknik');reset role;");
 await db.exec(readFileSync("supabase/migrations/012_support_center.sql","utf8"));
 await db.exec("set role service_role");
 await assert.rejects(db.exec("select count_support_unanswered('Teknik')"));
 const config={...defaultSupport,email:"yardim@mangamoe.net"};
 await db.query("select save_support_config($1)",[JSON.stringify(config)]);
 await db.exec("reset role");
 assert.deepEqual((await db.query("select category,count::int count from support_unanswered")).rows,[{category:"Teknik",count:1}]);
 const raw=(await db.query("select data from settings")).rows[0].data;
 assert.equal(raw.hero,"preserve");assert.equal(raw.supportEmail,config.email);assert.deepEqual(JSON.parse(raw.supportConfig),config);
 for(const role of ["anon","authenticated"]){
  await db.exec("set role "+role);
  for(const q of ["select * from support_unanswered","select count_support_unanswered('Teknik')","select save_support_config('x')"])await assert.rejects(db.exec(q));
  await db.exec("reset role");
 }
 await db.close();
});
