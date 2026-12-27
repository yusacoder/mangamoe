import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHeroSlides, normalizeHeroSlides, validHeroImage } from '../lib/hero.ts';
const slide = { id:'s1',title:'T',description:'Desc',book:'book',desktop:'/image.webp',
  mobile:'https://example.com/image.webp',desktopX:0,desktopY:100,mobileX:100,mobileY:0,
  duration:3,enabled:true,order:2 };
test('hero settings preserve distinct images, zero positions and ordered enablement',()=>{
  const other={...slide,id:'s2',enabled:false,order:1};
  assert.deepEqual(parseHeroSlides(JSON.stringify([slide,other])),[other,slide]);
  assert.deepEqual(parseHeroSlides('[]'),[]);
  assert.equal(parseHeroSlides(undefined),null);
});
test('hero settings reject unsafe URLs, duplicate IDs and malformed settings',()=>{
  for (const value of ['//example.com/p','javascript:alert(1)','http://example.com/a','https://u:p@example.com/a','/foo\\bar'])
    assert.equal(validHeroImage(value),false);
  assert.equal(normalizeHeroSlides([slide,slide]),null);
  assert.equal(normalizeHeroSlides([{...slide,mobileX:102}]),null);
  assert.equal(normalizeHeroSlides([{...slide,duration:1}]),null);
  assert.equal(normalizeHeroSlides([{...slide,book:'../secret'}]),null);
  assert.equal(parseHeroSlides('{}'),null);
});
