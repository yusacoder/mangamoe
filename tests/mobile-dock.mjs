import {test} from "node:test";
import assert from "node:assert/strict";
import {dockCollapsed,dockKeyboardOpen,dockActivePage} from "../lib/mobile-dock.ts";

test("Dock has two scroll thresholds, survives bounce, and does not open mid-page",()=>{
 let collapsed=false;
 for(const [y,expected] of [[0,false],[7,false],[15,false],[31,false],[32,true],[100,true],[60,true],[9,true],[31,true],[8,false],[-16,false],[40,true],[0,false]]){
  collapsed=dockCollapsed(y,collapsed);
  assert.equal(collapsed,expected,"scrollY "+y);
 }
});
test("Keyboard needs text focus and large viewport loss including normalized zoom",()=>{
 assert.equal(dockKeyboardOpen(false,896,500,1),false);
 assert.equal(dockKeyboardOpen(true,896,816,1),false,"browser toolbar");
 assert.equal(dockKeyboardOpen(true,896,896/1.5,1.5),false,"pinch zoom");
 assert.equal(dockKeyboardOpen(true,896,580,1),true,"keyboard");
 assert.equal(dockKeyboardOpen(true,896,520,1.1),true,"keyboard with Safari focus zoom");
 assert.equal(dockKeyboardOpen(true,896,896,1),false,"keyboard dismissed");
});
test("Catalog details map to discovery without changing unrelated tabs",()=>{
 for(const page of ["manga","turler","populer","yeni-bolumler"])assert.equal(dockActivePage(page),"mangalar");
 for(const page of ["","profil","gecmis","kutuphanem","yonetim","haberler","bildirimler","yardim"])assert.equal(dockActivePage(page),page);
});
