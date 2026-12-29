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
   assert.equal(await page.locator('[data-product-3d]').count(),id in manifest?1:0,id);
  }
  for(const id of ['ct101-u-cr101-u','xdm','vdm','qms-88ux']){
   const requests=[];
   page.on('request',track);
   function track(request){if(request.url().endsWith('.glb'))requests.push(request.url().split('/').pop())}
   await page.goto(base+'#products/'+id,{waitUntil:'networkidle'});
   assert.deepEqual(requests,[],id+' must not download GLB before click');
   await page.locator('[data-product-3d]').click();
   await page.locator('.rt-three-status').getByText('모형을 표시합니다.').waitFor({timeout:30000});
   assert.deepEqual(requests,[manifest[id].variants[0].glb.split('/').pop()],id+' first model only');
   const picker=page.locator('.rt-three-variant');
   if(manifest[id].variants.length>1){
    await picker.selectOption(manifest[id].variants[1].key);
    await page.locator('.rt-three-status').getByText('모형을 표시합니다.').waitFor({timeout:30000});
    assert.equal(requests[1],manifest[id].variants[1].glb.split('/').pop(),id+' second model');
    assert.equal(requests.length,2,id+' only selected models');
   }
   const selected=manifest[id].variants[manifest[id].variants.length>1?1:0];
   assert.equal(await page.locator('.rt-three-notice').count(),selected.notice?1:0,id+' notice');
   if(selected.notice)assert.equal(await page.locator('.rt-three-notice').textContent(),selected.notice,id+' exact notice');
   await page.locator('[data-three-close]').click();
   assert.equal(await page.locator('.rt-three-panel').count(),0,id+' close');
   page.off('request',track);
   console.log('PASS',id);
  }
  await page.close();
  const mobile=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  await mobile.goto(base+'#products/hd-210u',{waitUntil:'networkidle'});
  await mobile.locator('[data-product-3d]').click();
  await mobile.locator('.rt-three-status').getByText('모형을 표시합니다.').waitFor({timeout:30000});
  assert.ok(await mobile.locator('.rt-three-stage canvas').isVisible());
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
