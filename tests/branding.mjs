import assert from "node:assert/strict";
import {test} from "node:test";
import fs from "node:fs";
import vm from "node:vm";
import sharp from "sharp";
const ROOT=new URL("../",import.meta.url);
const read=(path)=>fs.readFileSync(new URL(path,ROOT),"utf8");
test("all public PWA assets use the existing violet brand", async()=>{
  assert.match(read("public/moe-logo.svg"),/#8b5cf6/i);
  for(const file of ["icon-32.png","icon-180.png","icon-192.png","icon-512.png","icon-maskable-512.png","moe-logo.png","moe-logo.jpg","moe-logo.webp"]){
    const {data,info}=await sharp(new URL("public/"+file,ROOT).pathname).removeAlpha().raw().toBuffer({resolveWithObject:true});
    let violet=0,red=0;
    for(let i=0;i<data.length;i+=info.channels){
      const [r,g,b]=data.subarray(i,i+3);
      if(b>r+35&&r>g+15&&b>105)violet++;
      if(r>g+40&&r>b+40&&r>100)red++;
    }
    assert.ok(violet>info.width*info.height*.10,file+" has no purple artwork");
    assert.equal(red,0,file+" contains old red artwork");
  }
  assert.match(read("app/manifest.ts"),/brandIcon\(n\)/);
  assert.match(read("app/manifest.ts"),/purpose: "maskable"/);
  assert.match(read("app/layout.tsx"),/brandIcon\(32\)/);
  assert.match(read("app/layout.tsx"),/brandIcon\(180\)/);
});
test("branding worker replaces old caches immediately without touching other data",async()=>{
  const handlers={},cacheData=new Map([["moe-1",new Map([["/moe-logo.svg","red"]])],["moe-violet-1",new Map([["/icon-192.png","old"]])],["unrelated-cache",new Map()]]);
  let skipped=false,claimed=false;
  class MockRequest { constructor(url,opts){this.url=url;this.opts=opts;} }
  const context={
    URL,Request:MockRequest,
    self:{location:{origin:"https://www.mangamoe.net"},addEventListener:(event,fn)=>handlers[event]=fn,skipWaiting:async()=>{skipped=true},clients:{claim:async()=>{claimed=true}}},
    caches:{open:async(name)=>{if(!cacheData.has(name))cacheData.set(name,new Map());const c=cacheData.get(name);return {addAll:async(reqs)=>{for(const req of reqs){assert.equal(req.opts.cache,"reload");c.set(req.url,"purple")}},match:async(url)=>c.get(url)}},keys:async()=>[...cacheData.keys()],delete:async(name)=>cacheData.delete(name)},
    fetch:async()=>{throw Error("expected cache hit")}
  };
  vm.runInNewContext(read("public/sw.js"),context);
  for(const event of ["install","activate"]){let promise;handlers[event]({waitUntil:p=>promise=p});await promise;}
  assert.ok(skipped&&claimed);
  assert.deepEqual([...cacheData.keys()],["unrelated-cache","moe-violet-2"]);
  for(const path of ["/moe-logo.svg","/moe-logo.svg?v=old","/icon-192.png","/icon-maskable-512.png?v=violet-2"]){
    let promise;handlers.fetch({request:{method:"GET",url:"https://www.mangamoe.net"+path},respondWith:p=>promise=p});
    assert.equal(await promise,"purple");
  }
  for(const url of ["https://www.mangamoe.net/api/reader","https://www.mangamoe.net/profil","https://other.test/icon-192.png"]){
    handlers.fetch({request:{method:"GET",url},respondWith:()=>assert.fail("unrelated route intercepted")});
  }
});
