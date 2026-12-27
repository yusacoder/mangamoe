import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PGlite} from "@electric-sql/pglite";
import {answerSupport,defaultSupport,safeSupportLink,supportSchema,parseSupport} from "../lib/support.ts";
const a={online:true,google:false,mal:false};
test("MOE support deterministic categories and capability availability",()=>{
 assert.match(answerSupport("Google giriş",defaultSupport,a).answer,/yapılandırılmış olarak görünmüyor/);
 assert.match(answerSupport("MAL hesabımı bağla",defaultSupport,a).answer,/henüz etkin görünmüyor/);
 assert.match(answerSupport("Google ile nasıl giriş yapabilirim?",defaultSupport,{...a,google:true}).answer,/Google ile Oturum Aç/);
 assert.match(answerSupport("Şifremi unuttum",defaultSupport,a).answer,/şifre sıfırlama özelliği bulunmamaktadır/);
 assert.equal(answerSupport("abcdef benzersiz anlaşılmaz",defaultSupport,a),null);
 assert.equal(parseSupport("no json").name,"MOE Destek");
 assert.ok(supportSchema.safeParse(defaultSupport).success);
 for(const x of ["javascript:alert(1)","//evil.example","/\\evil.example","https://example.com","mailto:attacker@example.com","/%2f%2fexample.com"])assert.equal(safeSupportLink(x),false);
 assert.ok(safeSupportLink("mailto:destek@mangamoe.net"));
});
test("Aggregate-only support diagnostics and atomic settings key",async()=>{
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create table public.settings(id boolean primary key default true check(id),data jsonb not null default '{}');insert into settings(data) values('{"hero":"preserve"}');grant select,update on public.settings to service_role;`);
 await db.exec(readFileSync("supabase/migrations/008_support.sql","utf8"));
 await db.exec("set role service_role;select count_support_unanswered('Teknik');select count_support_unanswered('Teknik');select save_support_config('example');reset role;");
 const count=(await db.query("select category,count::int count from support_unanswered")).rows;
 assert.deepEqual(count,[{category:"Teknik",count:2}]);
 assert.deepEqual((await db.query("select data from settings")).rows[0].data,{hero:"preserve",supportConfig:"example"});
 await assert.rejects(db.exec("select count_support_unanswered('private text')"));
 for(const role of ["anon","authenticated"]){
  await db.exec("set role "+role);
  for(const q of ["select * from support_unanswered","select count_support_unanswered('Teknik')","select save_support_config('x')"])await assert.rejects(db.exec(q));
  await db.exec("reset role");
 }
 await db.close();
});
