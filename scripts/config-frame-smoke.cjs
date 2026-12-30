const assert=require('node:assert/strict');
const {chromium}=require('playwright');
require('../src/catalog.js');
require('../src/core.js');
const base=process.env.RTCOM_TEST_URL||'http://127.0.0.1:4173/';
const manifest=require('../output/design/assets/3d/models/manifest.json');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:900},hasTouch:width===390,colorScheme:width===390?'dark':'light'});
   page.setDefaultTimeout(15000);
   const files=[],errors=[];
   page.on('request',r=>{if(/\/3d\/|xdm-3d.js/.test(r.url()))files.push(r.url())});
   page.on('pageerror',e=>errors.push(e.message));
   page.on('dialog',d=>{errors.push(d.message());d.dismiss()});
   const saved=()=>page.evaluate(()=>localStorage.getItem('rtcom.configuration.v1'));
   await page.goto(base+'#matrix-configurator');
   for(const family of ['XDM','SPX','VDM']){
    for(const model of RtCatalog[family].models){
     const frame=manifest[family.toLowerCase()].variants.find(v=>v.label===model);
     const layout=require('../output/design/assets/3d/'+frame.slots);
     for(const step of [1,2]){
      const state=RtCore.checkState({...RtCore.initial(),family,model,step,maxStep:2});
      const slots=RtCore.slotsFor(state);
      if(model!=='VDM-288X')assert.deepEqual(layout.slots.map(s=>[s.id,s.dir]),slots.map(s=>[s.id,s.dir]));
      for(const dir of ['input','output']){
       const group=slots.filter(s=>s.dir===dir);
       state.placements[group[0].id]=layout.slots.find(s=>s.id===group[0].id)?.allowed[0]||RtCatalog[family][dir][0][0];
       if(group.length>1)state.placements[group[1].id]='BLANK';
      }
      await page.evaluate(doc=>localStorage.setItem('rtcom.configuration.v1',JSON.stringify(doc)),RtCore.document(RtCore.checkState(state)));
      files.length=0;
      await page.reload();
      const button=page.locator('[data-open-3d]');
      await button.waitFor();
      assert.equal(await button.getAttribute('data-open-3d'),model);
      const before=await saved();
      assert.equal(files.length,0);
      await button.evaluate(b=>b.scrollIntoView({block:'center'}));
      if(model==='XDM-36'&&process.env.RTCOM_CAPTURE)await page.screenshot({path:'step'+(step+1)+'-'+width+'.png'});
      await button.click();
      await page.locator('.rt-three-progress[hidden]').waitFor({state:'attached'});
      assert.ok(files.some(u=>u.endsWith(frame.glb)),model);
      const editable=step===2&&['XDM-12','XDM-20','XDM-36','XDM-72'].includes(model);
      assert.equal(await page.locator('[data-three-slot]').count(),editable?slots.length:0);
      if(step===2&&layout.slots.length){
       for(const id of Object.values(state.placements))assert.ok(files.some(u=>u.endsWith(layout.cards[id].file)),model+' '+id);
      }else assert.ok(!files.some(u=>u.includes('/cards/')&&!u.endsWith('blank.glb')));
      await page.locator('[data-view=back]').click();
      if(step===2&&process.env.RTCOM_CAPTURE)await page.locator('.rt-three-stage canvas').screenshot({path:model+'-'+width+'.png'});
      await page.locator('[data-three-close]').click();
      assert.equal(await saved(),before);
      assert.deepEqual(errors,[]);
     }
     console.log('PASS',width,model);
    }
   }
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
