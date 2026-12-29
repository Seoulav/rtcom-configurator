const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve('output/design/assets/3d');
const spec=JSON.parse(fs.readFileSync(path.join(root,'slots.json'),'utf8'));
const manifest=JSON.parse(fs.readFileSync(path.join(root,'models/manifest.json'),'utf8'));
require('../src/catalog.js');
require('../src/core.js');
for(const model of ['XDM-12','XDM-20','XDM-36','XDM-72'])test(model+' 3D slots match canonical slot IDs, directions and allowed cards',()=>{
 const spec=require('../output/design/assets/3d/'+(model==='XDM-36'?'slots.json':'models/slots/'+model.toLowerCase()+'.json'));
 assert.equal(spec.model,model);
 const state=RtCore.checkState({...RtCore.initial(),family:'XDM',model});
 assert.deepEqual(spec.slots.map(s=>[s.id,s.dir]),RtCore.slotsFor(state).map(s=>[s.id,s.dir]));
 for(const slot of spec.slots){
  const allowed=RtCatalog.XDM[slot.dir].map(card=>card[0]);
  assert.deepEqual(slot.allowed.filter(id=>id!=='BLANK').sort(),allowed.sort(),slot.id);
 }
});
test('all 30 equipment products and 87 choices have files; cables have no 3D entry',()=>{
 const products=JSON.parse(fs.readFileSync('data/products/index.json','utf8')).products;
 const equipment=products.filter(p=>p.group!=='cable').map(p=>p.id).sort();
 assert.equal(products.length,34);
 assert.deepEqual(Object.keys(manifest).sort(),equipment);
 assert.equal(Object.values(manifest).flatMap(p=>p.variants).length,87);
 assert.equal(fs.readdirSync(path.join(root,'models'),{recursive:true}).filter(name=>name.endsWith('.glb')).length,91);
 for(const [id,product] of Object.entries(manifest))for(const variant of product.variants){
  assert.ok(fs.existsSync(path.join(root,variant.glb)),`${id}: ${variant.glb}`);
  if(variant.slots){
   const slots=JSON.parse(fs.readFileSync(path.join(root,variant.slots),'utf8'));
   assert.equal(slots.model,variant.label);
   for(const card of Object.values(slots.cards||{}))assert.ok(fs.existsSync(path.join(root,card.file)),card.file);
  }
 }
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
 const products=fs.readFileSync('src/products.js','utf8');
 assert.match(products,/item\.group!=='cable'/);
 assert.match(products,/loadThreeManifest/);
 assert.match(products,/data-product-3d/);
});
