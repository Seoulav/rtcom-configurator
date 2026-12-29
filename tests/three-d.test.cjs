const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve('output/design/assets/3d');
const spec=JSON.parse(fs.readFileSync(path.join(root,'slots.json'),'utf8'));
const manifest=JSON.parse(fs.readFileSync(path.join(root,'models/manifest.json'),'utf8'));
require('../src/catalog.js');
require('../src/core.js');
test('XDM-36 3D slots match canonical slot IDs, directions and allowed cards',()=>{
 const state=RtCore.checkState({...RtCore.initial(),family:'XDM',model:'XDM-36'});
 assert.deepEqual(spec.slots.map(s=>[s.id,s.dir]),RtCore.slotsFor(state).map(s=>[s.id,s.dir]));
 for(const slot of spec.slots){
  const allowed=RtCatalog.XDM[slot.dir].map(card=>card[0]);
  assert.deepEqual(slot.allowed.filter(id=>id!=='BLANK').sort(),allowed.sort(),slot.id);
 }
});
test('every registered 3D model exists and only XDM is available now',()=>{
 assert.deepEqual(Object.keys(manifest),['xdm']);
 for(const variant of manifest.xdm.variants) assert.ok(fs.existsSync(path.join(root,variant.glb)),variant.key);
 for(const card of Object.values(spec.cards)) assert.ok(fs.existsSync(path.join(root,card.file)),card.file);
});
test('3D remains opt-in and publication excludes offline demo',()=>{
 const app=fs.readFileSync('src/app.js','utf8');
 const html=fs.readFileSync('index.html','utf8');
 assert.match(app,/data-open-3d/);
 assert.doesNotMatch(html,/<script[^>]+(?:runtime\.min|xdm-3d)\.js/);
 const pkg=fs.readFileSync('scripts/package-site.cjs','utf8');
 assert.match(pkg,/output\/design\/assets\/3d/);
 assert.doesNotMatch(pkg,/demo\/offline\.js/);
});
