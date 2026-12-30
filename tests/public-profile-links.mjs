import assert from "node:assert/strict";
import {test} from "node:test";
import {publicProfileLinks} from "../lib/public-profile-links.ts";
test("new private contact platforms do not appear through legacy profile link rendering",()=>{
  assert.equal(publicProfileLinks("https://www.instagram.com/example, https://discord.gg/example, https://discord.com./users/1, https://example.org/"),"https://example.org/");
  assert.equal(publicProfileLinks("https://ig.me/a\nhttps://discordapp.com/users/1\nhttps://www.example.net"),"https://www.example.net");
  assert.equal(publicProfileLinks("javascript:alert(1), https://user@example.org"),"");
});
