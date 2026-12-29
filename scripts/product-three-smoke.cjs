// Run against node scripts/serve.cjs with CHROMIUM_PATH set to a local Chromium browser.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const manifest=require('../output/design/assets/3d/models/manifest.json');
const base='http://127.0.0.1:4173/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 try{
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  page.on('dialog',dialog=>dialog.dismiss());
  for(const id of [...Object.keys(manifest),'ahoc','hoc-ux','lhoc','umc']){
   await page.goto(base+'#products/'+id,{waitUntil:'networkidle'});
   await page.locator('#rt-pg-title').waitFor();
   const labels=await page.locator('[data-product-3d]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-product-3d')));
   if(!manifest[id])assert.equal(labels.length,0,id);
   else if(['xdm','vdm','spx'].includes(id)){
    assert.deepEqual(labels,manifest[id].variants.filter(v=>v.kind==='frame').map(v=>v.label),id);
    for(const row of await page.locator('[data-pg-card]').all()){
     await row.click();
     const dialog=page.locator('dialog.rt-card-info-modal[open]');
     await dialog.waitFor();
     assert.equal(await dialog.locator('[data-product-3d]').count(),0);
     await dialog.locator('.rt-card-modal-close').click();
    }
   }
   else for(const v of manifest[id].variants)assert.ok(labels.some(l=>l.includes(v.label))||manifest[id].variants.length===1&&labels.length,id+' '+v.label);
   console.log(id,labels.length);
  }
  for(const id of ['ct101-u-cr101-u','xdm','vdm','spx','qms-88ux']){
   const requests=[];
   page.on('request',track);
   function track(request){if(request.url().endsWith('.glb'))requests.push(request.url().split('/').pop())}
   await page.goto(base+'#products/'+id,{waitUntil:'networkidle'});
   assert.deepEqual(requests,[],id+' must not download GLB before click');
   const buttons=page.locator('[data-product-3d]');
   const count=await buttons.count();
   for(let i=0;i<count;i++){
    const button=buttons.nth(i),label=await button.getAttribute('data-product-3d');
    const selected=manifest[id].variants.find(v=>label.includes(v.label))||manifest[id].variants[0];
    const inline=await button.evaluate(b=>b.hasAttribute('aria-pressed'));
    const h=await button.evaluate(b=>b.parentElement.nextElementSibling?.offsetHeight);
    const start=requests.length;
    await button.press('Enter');
    await page.locator('.rt-three-status').getByText('모형을 표시합니다.').waitFor({timeout:15000});
    assert.equal(await page.locator('.rt-three-panel').count(),1);
    const expected=[selected.glb.split('/').pop()];
    if(selected.kind==='frame'){
      const spec=require('../output/design/assets/3d/'+selected.slots);
      if(spec.slots.length)expected.push(spec.cards.BLANK.file.split('/').pop());
      assert.equal(await page.locator('[data-three-slot]').count(),0);
    }
    assert.deepEqual(requests.slice(start),expected,selected.key);
    if(selected.notice)assert.equal(await page.locator('.rt-three-notice').textContent(),selected.notice);
    if(inline){
      assert.equal(await button.evaluate(b=>b.parentElement.nextElementSibling.offsetHeight),h);
      await button.click();
    }else await page.locator('[data-three-close]').click();
    assert.equal(await page.locator('.rt-three-panel').count(),0);
   }
   page.off('request',track);
   console.log('PASS',id);
  }
  await page.close();
  const mobile=await browser.newPage({colorScheme:'dark',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await mobile.goto(base+'#products/hd-210u',{waitUntil:'networkidle'});
  await mobile.locator('[data-product-3d]').click();
  await mobile.locator('.rt-three-status').getByText('모형을 표시합니다.').waitFor({timeout:30000});
  assert.ok(await mobile.locator('.rt-three-stage canvas').isVisible());
  await mobile.getByRole('button',{name:'확대',exact:true}).filter({visible:true}).last().click();
  await mobile.locator('[data-three-close]').click();
  await mobile.close();
  console.log('PASS mobile equipment');
  const race=await browser.newPage();
  await race.route('**/models/qms-88ux.glb',async route=>{
   await new Promise(resolve=>setTimeout(resolve,1400));
   await route.continue().catch(()=>{});
  });
  await race.goto(base+'#products/qms-88ux',{waitUntil:'networkidle'});
  await race.locator('[data-product-3d]').click();
  await race.locator('.rt-three-panel').waitFor();
  await race.evaluate(()=>{location.hash='#products/hd-210u'});
  await race.locator('#rt-pg-title').getByText('HD-210U').waitFor();
  assert.equal(await race.locator('.rt-three-panel').count(),0,'old loading panel must close on product change');
  await race.locator('[data-product-3d]').click();
  await race.locator('.rt-three-status').getByText('모형을 표시합니다.').waitFor({timeout:30000});
  assert.equal(await race.locator('.rt-three-panel').count(),1,'new product can open during old download');
  await race.close();
  console.log('PASS product change during loading');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
