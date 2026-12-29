// Run with local server: node scripts/serve.cjs, then CHROMIUM_PATH=... node scripts/three-d-smoke.cjs.
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
  try{
    for(const width of [1440,390])for(const n of [12,20,36,72]){
      const page=await browser.newPage({viewport:{width,height:840},hasTouch:width===390,colorScheme:width===390?'dark':'light'});
      const files=[];
      page.on('request',request=>{if(request.url().includes('/3d/'))files.push(request.url())});
      await page.goto('http://127.0.0.1:4173/',{waitUntil:'networkidle'});
      assert.equal(files.length,0,'3D files must not load before click');
      await page.locator('button[data-family="XDM"]').first().click();
      await page.locator('.rt-cg-preview [data-action="preview-next"]').click();
      await page.locator('button[data-model="XDM-'+n+'"]').click();
      await page.locator('[data-action="preview-next"]').click();
      assert.equal(await page.locator('[data-open-3d]').count(),1);
      assert.equal(files.length,0,'3D files must remain lazy');
      const before=await page.evaluate(()=>localStorage.getItem('rtcom.configuration.v1'));
      await page.locator('[data-open-3d]').click();
      await page.locator('.rt-three-status').getByText('현재 카드 구성을 표시합니다.').waitFor({timeout:20000});
      assert.equal(await page.locator('[data-three-slot]').count(),n/2);
      assert.ok(files.some(url=>url.endsWith(n===36?'xdm-36-frame.glb':'xdm-'+n+'.glb')));
      assert.equal(await page.evaluate(()=>localStorage.getItem('rtcom.configuration.v1')),before);
      await page.locator('[data-three-slot="in-1"]').click();
      await page.locator('[data-install="BLANK"]').click();
      await page.locator('[data-three-slot="in-1"][aria-label*="BLANK"]').waitFor({timeout:10000});
      const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('rtcom.configuration.v1')).state.placements['in-1']);
      assert.equal(saved,'BLANK');
      await page.locator('[data-three-slot="in-1"]').click();
      await page.locator('[data-install="XDM-HI100"]').click();
      await page.locator('[data-three-slot="in-1"][aria-label*="XDM-HI100"]').waitFor({timeout:10000});
      await page.locator('.rt-three-panel:not([aria-busy])').waitFor();
      assert.ok(files.some(url=>url.endsWith('/cards/hi100.glb')));
      await page.locator('[data-three-slot="in-1"]').click();
      await page.locator('[data-eject]').last().click();
      await page.locator('[data-three-slot="in-1"][aria-label*="비어 있음"]').waitFor({timeout:10000});
      await page.locator('.rt-three-panel:not([aria-busy])').waitFor();
      assert.equal(files.filter(url=>url.endsWith('/cards/blank.glb')).length,1);
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('rtcom.configuration.v1')).state.placements['in-1']),undefined);
      await page.locator('[data-three-undo]').click();
      await page.locator('[data-three-slot="in-1"][aria-label*="XDM-HI100"]').waitFor({timeout:10000});
      await page.locator('[data-three-slot="in-1"]').click();
      await page.locator('[data-install="XDM-HIS100"]').click();
      await page.locator('[data-three-slot="in-1"][aria-label*="XDM-HIS100"]').waitFor({timeout:10000});
      await page.locator('[data-three-slot="out-1"]').click();
      await page.locator('[data-install="XDM-HOS100"]').click();
      await page.locator('[data-three-slot="out-1"][aria-label*="XDM-HOS100"]').waitFor({timeout:10000});
      await page.locator('.rt-three-panel:not([aria-busy])').waitFor();
      assert.ok(await page.locator('.rt-three-slots').evaluate(el=>el.scrollWidth<=el.clientWidth));
      await page.locator('[data-three-close]').click();
      assert.equal(await page.locator('.rt-three-panel').count(),0);
      await page.reload({waitUntil:'networkidle'});
      assert.equal(await page.locator('[data-open-3d]').count(),1);
      await page.locator('[data-open-3d]').click();
      await page.locator('[data-three-slot="in-1"][aria-label*="XDM-HIS100"]').waitFor({timeout:20000});
      await page.locator('[data-three-slot="out-1"][aria-label*="XDM-HOS100"]').waitFor({timeout:20000});
      await page.locator('[data-install]:enabled').first().waitFor();
      if(n===72){
        await page.locator('.rt-three-panel:not([aria-busy])').waitFor();
        await page.evaluate(()=>{
          for(const s of document.querySelectorAll('[data-three-slot]')){
            s.click();
            document.querySelector('[data-install]').click();
          }
        });
        await page.locator('.rt-three-panel:not([aria-busy])').waitFor({timeout:10000});
        assert.match(await page.locator('.rt-three-panel strong').innerText(),/36 \/ 36/);
        assert.equal(files.filter(u=>u.endsWith('/cards/hi100.glb')).length,2);
        console.log('PASS full load and cache',width);
      }
      await page.close();
      console.log('PASS 3D lazy load, '+n/2+' slots, BLANK state, close at '+width+'px');
    }
    const fallback=await browser.newPage();
    await fallback.addInitScript(()=>{
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:original.call(this,type,...args)};
    });
    fallback.on('dialog',dialog=>dialog.accept());
    await fallback.goto('http://127.0.0.1:4173/',{waitUntil:'networkidle'});
    await fallback.locator('button[data-family="XDM"]').first().click();
    await fallback.locator('.rt-cg-preview [data-action="preview-next"]').click();
    await fallback.locator('button[data-model="XDM-36"]').click();
    await fallback.locator('[data-action="preview-next"]').click();
    const beforeFallback=await fallback.evaluate(()=>localStorage.getItem('rtcom.configuration.v1'));
    await fallback.locator('[data-open-3d]').click();
    assert.equal(await fallback.locator('.rt-three-panel').count(),0);
    assert.equal(await fallback.evaluate(()=>localStorage.getItem('rtcom.configuration.v1')),beforeFallback);
    assert.equal(await fallback.locator('.rt-rack-photo').count(),1);
    await fallback.close();
    console.log('PASS WebGL 2 unavailable keeps the 2D configurator');
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
