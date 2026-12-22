const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {execFileSync}=require('node:child_process');

const read=file=>fs.readFileSync(file,'utf8');
const runtimeScripts=['src/catalog.js','src/card-specs.js','src/core.js','src/app.js','src/layout-sim.js','src/quad-view.js','src/vdm-wall.js','src/control-example.js','src/products.js'];
const loadCatalog=()=>{const context={globalThis:{}};vm.runInNewContext(read('src/catalog.js'),context);return context.globalThis.RtCatalog};

test('Pretendard Variable font and its OFL license are present and referenced by styles.css',()=>{
  assert.ok(fs.existsSync('fonts/PretendardVariable.woff2'),'fonts/PretendardVariable.woff2 must exist (0.19 이후 제품정보 글래스 디자인, self-hosted font)');
  assert.ok(fs.existsSync('fonts/OFL.txt'),'fonts/OFL.txt (SIL Open Font License) must ship alongside the font file');
  assert.match(read('fonts/OFL.txt'),/SIL OPEN FONT LICENSE/i);
  assert.match(read('src/styles.css'),/url\(["']?\.?\.?\/?fonts\/PretendardVariable\.woff2["']?\)\s*format\("woff2-variations"\)/);
});

test('index.html is a configurator-only page that keeps the legacy anchors',()=>{
  const html=read('index.html');
  for(const id of ['rtcom-design','matrix-configurator','print-report','rtcom-assets'])assert.match(html,new RegExp(`id="${id}"`));
  // 0.142 AI 검색(사내 베타) 스크립트는 라우터보다 먼저 #ai-token을 읽도록 맨 앞에 둔다(docs/implementation/AI_SEARCH_BETA.md).
  assert.deepEqual([...html.matchAll(/<script src="([^"]+)"/g)].map(match=>match[1]),['src/ai-search.js',...runtimeScripts]);
  assert.doesNotMatch(html,/data-route-view|data-route-link|equipment-library|\.pdf/);
  // 0.264 머리의 "AV Portal에서 제품 찾기" 링크를 지웠다(사용자 요청 2026-11-16). 링크와 전용 스타일이 다시 생기지 않게 확인한다.
  assert.doesNotMatch(html,/rt-portal-link|AV-Portal|AV Portal에서 제품 찾기/);
  assert.doesNotMatch(read('src/styles.css'),/rt-portal-link/);
  assert.match(html,/<div class="rt-top-links"><div class="rt-meta">/);
});

test('runtime code has no in-app navigation that would break relative asset paths',()=>{
  // 뒤로가기용 방문 기록(0.14)은 허용하되, 주소는 항상 현재 주소(location.href) 그대로여야 한다.
  // 0.273 예외 한 곳: src/products.js의 syncProductAddress는 제품 상세를 열 때 주소의 "파일 이름"만 product-<id>.html로 바꾼다.
  // 폴더(location.pathname에서 파일 이름을 뺀 부분)는 그대로이므로 src/·data/·output/ 같은 상대 경로가 깨지지 않는다. 아래에서 그 조건을 따로 확인한다.
  const productAddressCall=/^window\.history\.state,'',`\$\{wanted\}\$\{location\.search\}\$\{location\.hash\}`$/;
  for(const file of runtimeScripts){
    const calls=[...read(file).matchAll(/(pushState|replaceState)\(([^)]*)\)/g)];
    for(const call of calls){
      if(file==='src/products.js'&&productAddressCall.test(call[2]))continue;
      assert.match(call[2],/,'',location\.href$/,`${file} must keep the document URL (${call[0]})`);
    }
  }
  const products=read('src/products.js');
  assert.equal([...products.matchAll(/(pushState|replaceState)\(/g)].length,1,'src/products.js에는 주소를 바꾸는 호출이 syncProductAddress 한 곳뿐이어야 함');
  assert.match(products,/const dir=location\.pathname\.replace\(\/\[\^\/\]\*\$\/,''\);\s*const wanted=productId\?`\$\{dir\}product-\$\{productId\}\.html`:dir;/,'바뀌는 주소는 항상 같은 폴더(dir)의 파일 이름이어야 함');
  // 0.142 AI 검색은 ?ai=beta·#ai-token=을 지울 때 경로(location.pathname)는 그대로 둔다(상대 경로 자산이 깨지지 않게).
  for(const call of read('src/ai-search.js').matchAll(/replaceState\(([^;]*?)\);/g))assert.match(call[1],/^null,'',location\.pathname\+/,call[0]);
  assert.doesNotMatch(read('src/ai-search.js'),/pushState/);
});

test('product library sources and the catalog PDF are no longer part of the site',()=>{
  for(const file of ['src/library.js','src/product-catalog.js','src/product-search.js','src/search-synonyms.js','src/catalog-validator.js','src/portal.js','output/design/assets/library'])assert.equal(fs.existsSync(file),false,`${file} should be removed`);
  const runtime=[read('index.html'),read('src/styles.css'),...runtimeScripts.map(read)].join('\n');
  // 0.95: 전체 카탈로그(rtcom-catalog-2026.pdf)는 사용자 결정으로 제품정보 문서 버튼에서 다시 공개하므로 금지 목록에서 뺐다(카탈로그 공개 검사는 package-site 테스트에 있음).
  assert.doesNotMatch(runtime,/RtProductCatalog|RtProductSearch|assets\/library/);
});

test('every XDM card and documented rear photo has an image asset',()=>{
  const catalog=loadCatalog();
  const cards=[...catalog.XDM.input,...catalog.XDM.output];
  assert.ok(cards.length>0);
  for(const card of cards){const id=Array.isArray(card)?card[0]:card.id;assert.ok(fs.existsSync(`output/design/assets/cards/${id}.webp`),`missing card faceplate for ${id}`)}
  assert.ok(fs.existsSync('output/design/assets/cards/XDM-BLANK.webp'),'missing blank slot cover');
  for(const id of ['SPX-HIS8','SPX-HOS10','SPX-HOS12','SPX-COS12','SPX-BLANK'])assert.ok(fs.existsSync(`output/design/assets/cards/${id}.webp`),`missing SPX card image ${id}`);
  for(const card of [...catalog.VDM.input,...catalog.VDM.output])assert.ok(fs.existsSync(`output/design/assets/cards/${card[0]}.webp`),`missing VDM faceplate for ${card[0]}`);
  assert.ok(fs.existsSync('output/design/assets/cards/VDM-BLANK.webp'),'missing VDM blank cover');
  // 0.120: VDM 카드 판넬 사진은 모두 가로:세로 5.7:1(±3%)이어야 슬롯 칸에 늘어나지 않고 맞는다(HOS4S-UW 4.0, CIS4-U·COS4-U 5.2를 잘라 맞춤).
  const webpSize=file=>{const b=fs.readFileSync(file);const chunk=b.toString('ascii',12,16);if(chunk==='VP8X')return [1+b.readUIntLE(24,3),1+b.readUIntLE(27,3)];if(chunk==='VP8 ')return [b.readUInt16LE(26)&0x3fff,b.readUInt16LE(28)&0x3fff];if(chunk==='VP8L'){const v=b.readUInt32LE(21);return [(v&0x3fff)+1,((v>>14)&0x3fff)+1]}throw new Error('unknown webp '+file)};
  for(const id of [...catalog.VDM.input,...catalog.VDM.output].map(card=>card[0]).concat('VDM-BLANK')){const [w,h]=webpSize(`output/design/assets/cards/${id}.webp`);assert.ok(Math.abs(w/h/5.7-1)<0.03,`${id} faceplate ratio ${(w/h).toFixed(2)} should be 5.7:1`)}
  for(const model of ['8x','16x','32x','48x','64x','80x','128x','180x','256x'])assert.ok(fs.existsSync(`output/design/assets/frames/vdm-${model}-front-art.webp`)&&fs.existsSync(`output/design/assets/frames/vdm-${model}-rear-art.webp`),`missing VDM ${model} front/rear image`);
  // 0.135: 프레임 정면·후면은 모두 평면 그림(-art)을 쓰고 실물 사진은 쓰지 않는다(사용자 요청 2026-09-29). VDM 전면 9종·후면 9종.
  const vdmArt=[...read('src/app.js').matchAll(/frames\/(vdm-\d+x-(?:front|rear))-art\.webp/g)].map(match=>match[1]).sort();
  assert.deepEqual(vdmArt,[...['8x','16x','32x','48x','64x','80x','128x','180x','256x'].map(m=>`vdm-${m}-front`),...['8x','16x','32x','48x','64x','80x','128x','180x','256x'].map(m=>`vdm-${m}-rear`)].sort());
  // 0.113: XDM·SPX 후면(구성기 03 카드 슬롯)도 scripts/tools/draw_xdm_spx_rear_frames.cjs 평면 그림을 쓴다(XDM-216 포함 11종).
  const rearArt=[...read('src/app.js').matchAll(/frames\/((?:xdm|spx)-[a-z0-9]+)-rear-art\.webp/g)].map(match=>match[1]).sort();
  assert.deepEqual(rearArt,['spx-m1620','spx-m24120','spx-m2472','spx-m3236','spx-m810','xdm-12','xdm-144','xdm-20','xdm-216','xdm-36','xdm-72']);
  // 0.135: XDM·SPX 정면도 평면 그림(-front-art) 11종이고, 예전 실물 사진(-front.webp·-rear.webp)은 공개 폴더에 남기지 않는다.
  const frontArt=[...read('src/app.js').matchAll(/frames\/((?:xdm|spx)-[a-z0-9]+)-front-art\.webp/g)].map(match=>match[1]).sort();
  assert.deepEqual(frontArt,rearArt);
  const photos=fs.readdirSync('output/design/assets/frames').filter(name=>/^(xdm|spx)-.*-(front|rear)\.webp$|^vdm-(16x|48x)-(front|rear)\.webp$/.test(name));
  assert.deepEqual(photos,[],'frame real photos must not ship');
  for(const family of ['xdm','spx','vdm'])assert.ok(fs.existsSync(`output/design/assets/${family}.jpg`)&&!fs.existsSync(`output/design/assets/${family}-lineup-art.webp`),`${family} lineup must use the original catalog jpg`);
  for(const model of ['m810','m1620','m3236','m2472','m24120'])for(const side of ['front','rear'])assert.ok(fs.existsSync(`output/design/assets/frames/spx-${model}-${side}-art.webp`),`missing SPX ${model} ${side} art`);
  for(const card of [...catalog.SPX.input,...catalog.SPX.output])assert.ok(fs.existsSync(`output/design/assets/cards/${card[0]}.webp`),`missing SPX faceplate for ${card[0]}`);
  const extenders=[...new Set([...read('src/app.js').matchAll(/'(output\/design\/assets\/extenders\/[^']+)'/g)].map(match=>match[1]))];
  assert.equal(extenders.length,10,'XDM 6 + VDM 4 extender photos');
  for(const extender of extenders)assert.ok(fs.existsSync(extender),`missing extender photo ${extender}`);
  assert.match(read('src/app.js'),/const blankPlate='output\/design\/assets\/cards\/XDM-BLANK\.webp'/);
  const frames=[...read('src/app.js').matchAll(/'(output\/design\/assets\/frames\/[^']+)'/g)].map(match=>match[1]);
  assert.ok(frames.length>=2);
  for(const frame of frames)assert.ok(fs.existsSync(frame),`missing frame photo ${frame}`);

});

test('rear photo slot zones stay inside each photo and match the card faceplate ratio',()=>{
  const source=read('src/app.js');
  const literal=source.slice(source.indexOf('const rearPhotos=')+'const rearPhotos='.length,source.indexOf('};',source.indexOf('const rearPhotos='))+1);
  const rearPhotos=new Function('SPX_MANUAL','VDM_MANUAL',`return ${literal}`)('SPX 국문 사용자 매뉴얼(250805)','VDM 국문 매뉴얼 KV07');
  const catalog=loadCatalog();
  assert.deepEqual(Object.keys(rearPhotos),['XDM-12','XDM-20','XDM-36','XDM-72','XDM-144','XDM-216','VDM-16X','VDM-8X','VDM-32X','VDM-48X','VDM-64X','VDM-80X','VDM-128X','VDM-180X','VDM-256X','SPX-M810','SPX-M1620','SPX-M3236','SPX-M2472','SPX-M24120']);
  // [입력 슬롯, 출력 슬롯, 열 수(입력, 출력), 가로 판넬 여부]
  const layout={'XDM-12':[3,3,[1,1],true],'XDM-20':[5,5,[5,5]],'XDM-36':[9,9,[9,9]],'XDM-72':[18,18,[18,18]],'XDM-144':[36,36,[18,18]],'XDM-216':[54,54,[18,18]],'VDM-16X':[4,4,[4,4]],
    'VDM-8X':[2,2,[1,1],true],'VDM-32X':[8,8,[4,4]],'VDM-48X':[12,12,[4,4]],'VDM-64X':[16,16,[4,4]],'VDM-80X':[20,20,[11,11]],'VDM-128X':[32,32,[11,11]],'VDM-180X':[45,45,[15,15]],'VDM-256X':[64,64,[11,11]],
    'SPX-M810':[1,1,[1,1],true],'SPX-M1620':[2,2,[1,1],true],'SPX-M3236':[4,3,[1,1],true],'SPX-M2472':[3,6,[3,6]],'SPX-M24120':[3,10,[3,10]]};
  const faceplateRatio={XDM:9.7,VDM:5.7,SPX:13.8};
  // 0.178: SPX-M1620 후면 그림을 실제 비율(몸체 약 440×177mm)로 넓혀 다시 그렸으므로, 예전 사진 비율 예외(9.8:1)를 없애고 SPX 판넬 비율(13.8:1)로 확인한다.
  // VDM 후면 선 도면은 모델마다 보드 비율이 다르게 그려져 있어 도면 속 비율로 확인한다.
  // 0.120: VDM 그림은 슬롯 칸을 카드 사진 비율(5.7:1)과 똑같이 그려 도면 비율 예외(128X 3.9, 180X 8.2)를 없앴고, VDM은 ±3% 안에 들어야 한다.
  const photoRatio={};
  for(const [model,photo] of Object.entries(rearPhotos)){
    const family=model.split('-')[0];
    assert.ok(catalog[family].models.includes(model));
    assert.ok(fs.existsSync(photo.src),`missing rear photo ${photo.src}`);
    const [width,height]=photo.size,[inputs,outputs,columns,horizontal]=layout[model];
    ['input','output'].forEach((dir,index)=>{
      const rects=Array.isArray(photo[dir][0])?photo[dir]:[photo[dir]];
      for(const [x0,y0,x1,y1] of rects){
      const count=(index?outputs:inputs)/rects.length,cols=columns[index],rows=Math.ceil(count/cols);
      assert.ok(x0>=0&&y0>=0&&x1<=width&&y1<=height&&x0<x1&&y0<y1,`${model} ${dir} zone must stay inside the photo`);
      const slotWidth=(x1-x0)/cols,slotHeight=(y1-y0)/rows,ratio=horizontal?slotWidth/slotHeight:slotHeight/slotWidth;
      const expected=photoRatio[model]||faceplateRatio[family];
      const tolerance=family==='VDM'?0.03:0.15;
      assert.ok(ratio>expected*(1-tolerance)&&ratio<expected*(1+tolerance),`${model} ${dir} slot ratio ${ratio.toFixed(2)} should match a ${expected}:1 faceplate`);
      }
    });
  }
});

test('0.268: 공개 배포본의 어떤 텍스트 파일에도 AV Portal·포털·포탈 언급이 없다(경쟁업체에도 공개할 계획, 사용자 요청 2026-11-16)',()=>{
  execFileSync(process.execPath,['scripts/package-site.cjs'],{stdio:'ignore'});
  const found=[];
  const walk=dir=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const full=path.join(dir,entry.name);
    if(entry.isDirectory()){walk(full);continue}
    if(!/\.(html|js|mjs|css|json|svg|txt|md|xml|webmanifest)$/i.test(entry.name))continue;
    if(/\.min\./.test(entry.name))continue;
    const text=fs.readFileSync(full,'utf8');
    const m=text.match(/.{0,30}(?:portal|포탈|포털).{0,30}/i);
    if(m)found.push(`${path.relative('dist',full).split(path.sep).join('/')}: ${m[0].replace(/\s+/g,' ')}`);
  }};
  walk('dist');
  assert.deepEqual(found,[],'공개 파일에 AV Portal 관련 문구가 남아 있다');
  // 화면에 보이는 XDM 레이어 비교 표의 출처 칸은 제조사 데이터시트로 적는다.
  const app=read('src/app.js');
  assert.match(app,/'제조사 데이터시트'\],/);
  assert.match(app,/각 제조사 데이터시트\(Analog Way·NovaStar·Colorlight·Magnimage\)/);
});

test('0.269: 공개 배포본에 AV System Builder 연동(주소·버튼·메시지 코드·문구)이 없다(사용자 요청 2026-11-16 "AV System Builder연동도 전부 삭제해줘")',()=>{
  execFileSync(process.execPath,['scripts/package-site.cjs'],{stdio:'ignore'});
  const found=[];
  const walk=dir=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const full=path.join(dir,entry.name);
    if(entry.isDirectory()){walk(full);continue}
    if(!/\.(html|js|mjs|css|json|svg|txt|md|xml|webmanifest)$/i.test(entry.name))continue;
    const text=fs.readFileSync(full,'utf8');
    const m=text.match(/.{0,30}(?:av[ _-]*builder|av[ _-]*system[ _-]*builder|av 빌더|av빌더|seoul-visual-tech|rt-avb|avbSession).{0,30}/i);
    if(m)found.push(`${path.relative('dist',full).split(path.sep).join('/')}: ${m[0].replace(/\s+/g,' ')}`);
  }};
  walk('dist');
  assert.deepEqual(found,[],'공개 파일에 AV Builder 연동 흔적이 남아 있다');
  // 화면에 두 버튼이 다시 생기지 않는다(03 신호 입력·06 내보내기)
  const app=read('src/app.js');
  assert.doesNotMatch(app,/data-action="av-builder|data-action==='av-builder|addEventListener\('message'/);
});

test('static package ships only configurator files and redirects legacy portal URLs',()=>{
  // 0.24: 이전 빌드에서 삭제·이름이 바뀐 파일이 dist에 남아 옛 제품 상세가 계속 열리지 않도록, 매번 dist를 비우고 다시 만든다.
  fs.mkdirSync('dist',{recursive:true});
  fs.writeFileSync('dist/hd-104u-stale-build-leftover.json','{}');
  execFileSync(process.execPath,['scripts/package-site.cjs'],{stdio:'ignore'});
  assert.equal(fs.existsSync('dist/hd-104u-stale-build-leftover.json'),false,'package-site.cjs must clear dist before rebuilding, not leave stale files from a previous build');
  const files=[];
  const walk=dir=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const full=path.join(dir,entry.name);entry.isDirectory()?walk(full):files.push(path.relative('dist',full).split(path.sep).join('/'))}};
  walk('dist');
  // 2026-09-28: 제조사 문서 PDF는 제품 데이터 documents[].file에 등록된 것만 output/design/assets/docs/에서 공개한다.
  // 0.95: 전체 카탈로그는 공용 파일 output/design/assets/docs/rtcom-catalog-2026.pdf로만 공개하고(사용자 결정 "전체 카탈로그 공개해도 돼"), docs/ 원본 경로는 배포하지 않는다.
  assert.ok(files.includes('output/design/assets/docs/rtcom-catalog-2026.pdf'),'shared full catalogue is published under the docs folder');
  // 0.97: 제품 상세는 제품별 발췌본을 쓰고, 46쪽 공용 파일은 제품 목록의 전체 카탈로그 버튼용으로만 남는다.
  const registeredDocs=new Set(['output/design/assets/docs/rtcom-catalog-2026.pdf',...fs.readdirSync('data/products').filter(name=>name.endsWith('.json')&&name!=='index.json').flatMap(name=>(JSON.parse(read(`data/products/${name}`)).documents||[]).map(doc=>doc.file).filter(Boolean)).map(name=>`output/design/assets/docs/${name}`)]);
  for(const file of files.filter(file=>file.endsWith('.pdf')))assert.ok(registeredDocs.has(file),`unregistered PDF must not be published: ${file}`);
  for(const file of registeredDocs)assert.ok(files.includes(file),`dist is missing registered document ${file}`);
  assert.equal(files.includes('docs/RTcom_catalogue_2026_46p.pdf'),false,'full catalogue PDF must not be published');
  assert.equal(files.some(file=>file.startsWith('output/design/assets/library/')),false);
  for(const file of ['index.html','.nojekyll','src/ai-search.js','data/ai-context.json',...runtimeScripts,'src/styles.css','fonts/PretendardVariable.woff2','fonts/OFL.txt'])assert.ok(files.includes(file),`dist is missing ${file}`);
  const html=read('dist/index.html');
  for(const [,ref] of html.matchAll(/(?:src|href)="((?:src|output)\/[^"]+)"/g))assert.ok(files.includes(ref),`dist/index.html references missing ${ref}`);
  for(const [,ref] of read('src/app.js').matchAll(/'(output\/design\/assets\/frames\/[^']+)'/g))assert.ok(files.includes(ref),`dist is missing ${ref}`);
  assert.ok(files.some(file=>/^output\/design\/assets\/cards\/XDM-[A-Z]+100\.webp$/.test(file)),'dist must ship card faceplates');
  assert.ok(files.includes('output/design/assets/cards/XDM-BLANK.webp'),'dist must ship the blank slot cover');
  for(const [,ref] of read('src/app.js').matchAll(/'(output\/design\/assets\/extenders\/[^']+)'/g))assert.ok(files.includes(ref),`dist is missing ${ref}`);
  for(const [route,base] of [['products','../'],['tools/matrix-configurator','../../']]){
    const stub=read(`dist/${route}/index.html`);
    assert.match(stub,new RegExp(`url=${base.replaceAll('.','\\.')}`));
    assert.match(stub,/location\.replace\(.*location\.hash\)/);
    assert.doesNotMatch(stub,/<script src=/,'legacy URL must not load the app from a nested path');
  }
});

test('public product data (0.19) is valid, brochure-level only and listed in index.json',()=>{
  const {build,EXCLUDED}=require('../scripts/build-product-index.cjs');
  const {index,errors,text}=build();
  assert.deepEqual(errors,[]);
  assert.equal(read('data/products/index.json'),text,'run node scripts/build-product-index.cjs');
  assert.equal(index.schema,'rtcom.products.v1');
  const count=group=>index.products.filter(product=>product.group===group).length;
  assert.deepEqual({series:count('series'),integrated:count('integrated'),distribution:count('distribution'),extender:count('extender'),cable:count('cable')},{series:3,integrated:2,distribution:9,extender:16,cable:4});
  for(const model of EXCLUDED)assert.equal(index.products.some(product=>product.model===model),false,`${model} is excluded like AV Portal`);
  for(const model of ['HD-104U','HD-108U','QMS-44UX','MR-4S'])assert.ok(index.products.some(product=>product.model===model),`missing ${model}`);
  for(const product of index.products)assert.ok(product.cardImage,`${product.id} needs a card image`);
  const html=read('index.html');
  assert.match(html,/<section class="rt-products-view" aria-label="알티컴 제품정보" hidden>/);
  assert.match(html,/<a data-view-tab="products" href="#products">/);
  execFileSync(process.execPath,['scripts/package-site.cjs'],{stdio:'ignore'});
  assert.ok(fs.existsSync('dist/data/products/index.json'));
  for(const product of index.products){
    assert.ok(fs.existsSync(`dist/data/products/${product.id}.json`),`dist is missing ${product.id}.json`);
    assert.ok(fs.existsSync(`dist/output/design/assets/products/${product.cardImage}`),`dist is missing ${product.cardImage}`);
  }
});

test('configurator catalog and persistence contracts remain unchanged',()=>{
  const families=loadCatalog();
  assert.equal(Object.keys(families).length,3);
  assert.equal(Object.values(families).reduce((sum,family)=>sum+family.models.length,0),21);
  assert.equal(Object.values(families).reduce((sum,family)=>sum+family.input.length+family.output.length,0),26);
  assert.match(read('src/app.js'),/const storageKey='rtcom\.configuration\.v1'/);
  assert.match(read('src/core.js'),/const catalogVersion = '2026-09-18-draft\.1'/);
  assert.match(read('src/core.js'),/const schemaVersion = 3/);
});

test('every matrix card has a detail entry in card-specs.js sourced from the catalog',()=>{
  const catalog=loadCatalog();
  const context={globalThis:{}};vm.runInNewContext(read('src/card-specs.js'),context);
  const specs=context.globalThis.RtCardSpecs;
  const ids=Object.values(catalog).flatMap(family=>[...family.input,...family.output].map(card=>card[0]));
  assert.deepEqual(Object.keys(specs).sort(),[...ids].sort(),'card-specs.js must cover exactly the catalog cards');
  for(const id of ids){
    const entry=specs[id];
    if(entry.page)assert.ok(entry.specs.length>0,`${id} has a catalog page but no specs`);
    else if(entry.source)assert.ok(entry.specs.length>0&&!entry.missing,`${id} sourced from a manual must list specs and drop missing`);
    else assert.ok(entry.missing,`${id} without a catalog page or manual source must say which material is missing`);
    assert.doesNotMatch(JSON.stringify(entry),/up to/i,`${id} must use "최대" instead of "up to" (0.39 표기 규칙)`);
  }
  const app=read('src/app.js');
  assert.match(app,/data-card-info="\$\{c\[0\]\}"/,'03 카드 슬롯 must render input/output card info buttons');
  assert.match(app,/class="rt-summary-card" data-card-info=/,'내 구성 card rows must open card details');
  assert.match(app,/class="rt-card-choice-info" data-card-info="\$\{c\[0\]\}"/,'카드 선택창 must offer a 상세 보기 button per card (0.79)');
});

test('product document PDFs (2026-09-28) are validated before publishing',()=>{
  const {validate}=require('../scripts/build-product-index.cjs');
  const product=JSON.parse(read('data/products/hd-13u.json'));
  const ids=new Set(fs.readdirSync('data/products').filter(name=>name.endsWith('.json')&&name!=='index.json').map(name=>name.replace(/\.json$/,'')));
  const withDoc=doc=>({...product,documents:[...product.documents.filter(item=>item.type!==doc.type),doc]});
  const errorsFor=doc=>validate(withDoc(doc),'data/products/hd-13u.json',ids).join('\n');
  assert.match(errorsFor({type:'Manual',title:'x',file:'hd-13u-missing.pdf',note:''}),/문서 파일 없음/);
  assert.match(errorsFor({type:'Manual',title:'x',file:'HD-13U Manual.pdf',note:''}),/documents\.file 형식/);
  assert.match(errorsFor({type:'Manual',title:'x',file:'hd-104u-manual.pdf',note:''}),/documents\.file 형식/);
  assert.match(errorsFor({type:'Diagram',title:'x',file:'hd-13u-diagram.pdf',note:''}),/documents\.file은 Catalog/);
  assert.match(errorsFor({type:'Manual',title:'x',file:'hd-13u-manual.pdf',note:'사용자 제공, 배포 제외'}),/배포 제외·비공개/);
  const twoManuals={...product,documents:[...product.documents.filter(item=>item.type!=='Manual'),{type:'Manual',title:'a',file:'hd-13u-manual-a.pdf',note:''},{type:'Manual',title:'b',file:'hd-13u-manual-b.pdf',note:''}]};
  assert.match(validate(twoManuals,'data/products/hd-13u.json',ids).join('\n'),/label 필요/);
  // 0.95 공용 전체 카탈로그: Catalog에만 쓰고, page는 1~46 정수.
  assert.equal(errorsFor({type:'Catalog',title:'x',file:'rtcom-catalog-2026.pdf',page:34,note:''}),'');
  assert.match(errorsFor({type:'Manual',title:'x',file:'rtcom-catalog-2026.pdf',note:''}),/공용 문서/);
  assert.match(errorsFor({type:'Catalog',title:'x',file:'rtcom-catalog-2026.pdf',page:47,note:''}),/documents\.page/);
  const src=fs.readFileSync('src/products.js','utf8');
  assert.match(src,/target="_blank" rel="noopener"/,'document buttons open in a new tab without window.opener');
  assert.match(src,/download="\$\{esc\(doc\.file\)\}"/,'document buttons offer a direct download');
});

test('local input_doc workflow (2026-09-28) keeps user material out of Git and reports new files',()=>{
  const {spawnSync}=require('node:child_process');
  const os=require('node:os');
  const ignore=read('.gitignore');
  assert.match(ignore,/^input_doc\/\*$/m,'input_doc contents must be git-ignored');
  assert.match(ignore,/^!input_doc\/README\.md$/m,'input_doc/README.md must stay tracked');
  assert.ok(fs.existsSync('input_doc/README.md'));
  const settings=JSON.parse(read('.claude/settings.json'));
  const hook=settings.hooks.SessionStart[0].hooks[0];
  assert.equal(hook.type,'command');
  assert.match(hook.command,/scripts\/input-doc-status\.cjs/);
  for(const rule of ['Bash(git push --force *)','Bash(git reset --hard *)','Bash(git clean *)','Bash(git push origin main)'])assert.ok(settings.permissions.deny.includes(rule),`settings must deny ${rule} (CLAUDE.md Git 정책)`);
  assert.ok(fs.existsSync('.claude/skills/input-doc/SKILL.md'));
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'input-doc-'));
  try{
    const run=()=>spawnSync(process.execPath,['scripts/input-doc-status.cjs'],{env:{...process.env,INPUT_DOC_DIR:dir},encoding:'utf8'});
    let out=run();
    assert.equal(out.status,0);assert.equal(out.stdout,'','no new files → no hook output');
    fs.writeFileSync(path.join(dir,'README.md'),'x');fs.mkdirSync(path.join(dir,'RTCOM'));fs.writeFileSync(path.join(dir,'RTCOM','done.pdf'),'x');
    assert.equal(run().stdout,'','README and already-sorted files are not new');
    fs.writeFileSync(path.join(dir,'HD-13U 매뉴얼.pdf'),'%PDF-1.4');
    out=run();assert.equal(out.status,0);
    const json=JSON.parse(out.stdout);
    assert.equal(json.hookSpecificOutput.hookEventName,'SessionStart');
    assert.match(json.hookSpecificOutput.additionalContext,/HD-13U 매뉴얼\.pdf/);
    assert.doesNotMatch(json.hookSpecificOutput.additionalContext,/done\.pdf/);
    const python=['python3','python'].find(cmd=>spawnSync(cmd,['--version']).status===0);
    if(python){
      const py=(...args)=>spawnSync(python,['scripts/input_doc.py',...args],{env:{...process.env,INPUT_DOC_DIR:dir},encoding:'utf8'});
      const scan=JSON.parse(py('scan').stdout);
      assert.equal(scan.files.length,1);
      assert.deepEqual(scan.files[0].guess.models,['HD-13U']);
      assert.equal(scan.files[0].guess.kind,'Manual');
      const moved=py('file','HD-13U 매뉴얼.pdf','--maker','RTCOM','--kind','Manual','--model','HD-13U','--version','Ver1.2');
      assert.equal(moved.status,0,moved.stderr);
      assert.ok(fs.existsSync(path.join(dir,'RTCOM','manual','RTcom_Manual_HD-13U_Ver1.2.pdf')));
      assert.match(fs.readFileSync(path.join(dir,'INDEX.md'),'utf8'),/HD-13U 매뉴얼\.pdf \| RTCOM\/manual\/RTcom_Manual_HD-13U_Ver1\.2\.pdf/);
      fs.writeFileSync(path.join(dir,'copy.pdf'),'%PDF-1.4');
      assert.equal(py('file','copy.pdf','--maker','RTCOM','--kind','Manual','--model','HD-13U').status,0);
      assert.ok(fs.existsSync(path.join(dir,'_duplicates','copy.pdf')),'same content goes to _duplicates, not a second archive copy');
      assert.notEqual(py('file',path.resolve('README.md'),'--maker','X','--kind','Other','--model','Y').status,0,'files outside input_doc are refused');
      assert.equal(run().stdout,'','after filing, nothing is new');
      // 반영 장부와 STATUS.md(사용자 요청 2026-09-28 "깃에 자료로서 올라간 내용들은 input_doc에서 알 수 있도록 표시")
      const ledger=JSON.parse(fs.readFileSync(path.join(dir,'.ledger.json'),'utf8'));
      assert.equal(ledger.entries.length,1,'filed material is added to the ledger once (duplicates are not)');
      assert.equal(ledger.entries[0].status,'pending');
      assert.match(fs.readFileSync(path.join(dir,'STATUS.md'),'utf8'),/⏳ 검토 전 \| RTCOM\/manual\/RTcom_Manual_HD-13U_Ver1\.2\.pdf/);
      const marked=py('mark','RTCOM/manual/RTcom_Manual_HD-13U_Ver1.2.pdf','--status','reflected','--where','data/products/hd-13u.json','--what','EDID 코드표','--release','0.99.0');
      assert.equal(marked.status,0,marked.stderr);
      assert.match(fs.readFileSync(path.join(dir,'STATUS.md'),'utf8'),/✅ 사이트에 반영 \| RTCOM\/manual\/RTcom_Manual_HD-13U_Ver1\.2\.pdf \| data\/products\/hd-13u\.json — EDID 코드표 \| 0\.99\.0/);
      assert.notEqual(py('mark','RTCOM/manual/RTcom_Manual_HD-13U_Ver1.2.pdf','--status','done').status,0,'unknown status is refused');
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true})}
});

test('input_doc reflection ledger (2026-09-28) is tracked, well-formed and never published',()=>{
  const ledger=JSON.parse(read('docs/evidence/input-doc-ledger.json'));
  assert.equal(ledger.schema,'rtcom.input-doc-ledger.v1');
  const statuses=Object.keys(ledger.statuses);
  const seen=new Set();
  for(const entry of ledger.entries){
    assert.match(entry.sha256,/^[0-9a-f]{16}$/,`${entry.file} needs a sha256 prefix`);
    assert.ok(!seen.has(entry.sha256),`${entry.file} is listed twice`);seen.add(entry.sha256);
    assert.ok(statuses.includes(entry.status),`${entry.file} has unknown status ${entry.status}`);
    assert.match(entry.file,/^[A-Z0-9_]+\/[a-z]+\/[^/]+$/,`${entry.file} must be a path inside input_doc/<제조사>/<종류>/`);
    if(entry.status==='reflected'||entry.status==='published')assert.ok(entry.reflected.length>0,`${entry.file} is ${entry.status} but says nowhere it was used`);
  }
  assert.ok(!fs.existsSync('dist/docs/evidence/input-doc-ledger.json'),'the ledger must not be shipped to Pages');
});

test('0.93: 04 제품 사양 조건 칸에 "모델A·모델B 공통" 표기가 없고 XDM-PSU는 전용 Signal Flow를 그린다',()=>{
  for(const file of fs.readdirSync('data/products').filter(name=>name.endsWith('.json')&&name!=='index.json')){
    const item=JSON.parse(read(`data/products/${file}`));
    for(const spec of item.specifications||[])for(const part of String(spec.condition||'').split(' · '))
      assert.doesNotMatch(part,/^\S+·\S+ 공통$/,`${file} ${spec.name}: 조건 칸의 "${part}" 표기는 지운다(사용자 요청 2026-09-28)`);
  }
  const products=read('src/products.js');
  assert.match(products,/if\(item\.id==='xdm-psu'\)return psuDiagram\(item\);/);
  assert.match(products,/'XDM-PSU · POH'/);assert.match(products,/'XDM-PSU · PHX'/);
});

test('0.97: 제품 상세 카탈로그는 제품별 발췌 PDF를 쓰고, 전체 카탈로그는 목록 버튼용으로 계속 공개한다',()=>{
  // 사용자 결정 2026-09-28 "제품별로 잘라 공개": scripts/tools/split_catalog_by_product.py가 46쪽판에서 해당 쪽만 뽑는다.
  for(const file of fs.readdirSync('data/products').filter(name=>name.endsWith('.json')&&name!=='index.json')){
    const item=JSON.parse(read(`data/products/${file}`));
    for(const doc of (item.documents||[]).filter(doc=>doc.type==='Catalog'&&doc.file)){
      assert.equal(doc.file,`${item.id}-catalog.pdf`,`${item.id} 카탈로그 버튼은 제품별 파일을 쓴다`);
      assert.equal('page' in doc,false,`${item.id} 제품별 파일에는 쪽 번호(page)를 두지 않는다`);
      assert.ok(fs.existsSync(`output/design/assets/docs/${doc.file}`),`${doc.file} must exist`);
    }
  }
  assert.match(read('scripts/package-site.cjs'),/'rtcom-catalog-2026\.pdf',\.\.\.productData/,'전체 카탈로그 공용 파일은 목록 버튼용으로 배포 목록에 남긴다');
});

test('0.112: HD-13U 카탈로그 팝업은 iframe 대신 저장소에 넣은 PDF.js로 그리고, 라이브러리·라이선스를 함께 배포한다',()=>{
  for(const file of ['src/vendor/pdfjs/pdf.min.mjs','src/vendor/pdfjs/pdf.worker.min.mjs','src/vendor/pdfjs/LICENSE'])assert.ok(fs.existsSync(file),`${file} must exist`);
  assert.match(read('src/vendor/pdfjs/LICENSE'),/Apache License/);
  const pkg=read('scripts/package-site.cjs');
  for(const file of ['pdf.min.mjs','pdf.worker.min.mjs','LICENSE'])assert.ok(pkg.includes(`'src/vendor/pdfjs/${file}'`),`package-site must publish ${file}`);
  const products=read('src/products.js');
  assert.match(products,/new Function\('u','return import\(u\)'\)/,'옛 브라우저가 products.js 전체를 못 읽지 않도록 import()를 감싼다');
  assert.doesNotMatch(products,/<iframe src="\$\{href\}"/,'PDF 팝업은 iframe을 쓰지 않는다');
  assert.match(read('scripts/serve.cjs'),/'\.mjs':'text\/javascript/,'로컬 서버가 .mjs를 자바스크립트로 보낸다');
});

test('0.124: 등록된 제품별 카탈로그는 모두 쪽 그림 팝업, 매뉴얼은 모두 PDF.js 팝업이고 긴 매뉴얼은 보이는 쪽만 그린다',()=>{
  let catalogs=0,manuals=0;
  for(const file of fs.readdirSync('data/products').filter(name=>name.endsWith('.json')&&name!=='index.json')){
    for(const doc of JSON.parse(read(`data/products/${file}`)).documents||[]){
      if(!doc.file||doc.page)continue;
      if(doc.type==='Catalog'){
        catalogs++;
        assert.equal(doc.preview,'image',`${file} 카탈로그는 이미지 방식`);
        const stem=doc.file.replace(/\.pdf$/,'');
        assert.deepEqual(doc.previewImages,doc.previewImages.map((_,i)=>`${stem}-p${i+1}.webp`),`${file} 쪽 그림 이름`);
        for(const name of doc.previewImages)assert.ok(fs.existsSync(`output/design/assets/products/${name}`),`${name} must exist`);
      }else if(doc.type==='Manual'){manuals++;assert.equal(doc.preview,'pdfjs',`${file} 매뉴얼은 PDF.js 방식`)}
    }
  }
  assert.ok(catalogs>=29&&manuals>=17,JSON.stringify({catalogs,manuals}));
  const products=read('src/products.js');
  assert.match(products,/new IntersectionObserver\(/,'매뉴얼은 화면에 보이는 쪽만 그린다');
  assert.match(products,/function freeDocPage\(/,'멀리 지나간 쪽 canvas는 비운다');
  assert.match(products,/state\.pdf\?\.destroy\(\)/,'팝업을 닫으면 PDF 문서를 푼다');
});

test('0.126: PC 문서 팝업은 기본 폭이 넓고 좌우 가장자리를 끌어 폭을 바꾸며, 고른 폭은 저장이 막혀도 동작한다',()=>{
  const products=read('src/products.js'),styles=read('src/styles.css');
  assert.match(styles,/\.rt-doc-zoom\{width:min\(1040px,calc\(100vw - 16px\)\)/,'PC 기본 폭 1040px');
  for(const side of ['left','right'])assert.ok(products.includes(`data-doc-resize="${side}"`),`${side} 끌기 막대`);
  assert.match(products,/function bindDocResize\(/);
  assert.match(products,/const readDocWidth=\(\)=>\{try\{/,'저장된 폭 읽기는 try로 감싼다');
  assert.match(products,/const saveDocWidth=w=>\{try\{/,'폭 저장은 try로 감싼다');
  assert.match(products,/new ResizeObserver\(/,'창 크기가 바뀌면 쪽을 다시 맞춘다');
  assert.match(styles,/@media\(max-width:560px\),\(pointer:coarse\)\{[^}]*\{padding:0\}#rtcom-design \.rt-doc-resize/,'휴대폰에서는 끌기 막대를 숨긴다');
});

test('0.121: HD-D102U Rack마운트는 HD-D102U와 서로 관련 제품으로 이어지고, 도면 그림만 공개하며 사용자 도면 PDF는 배포하지 않는다',()=>{
  const rack=JSON.parse(read('data/products/hd-d102u-rack.json')),base=JSON.parse(read('data/products/hd-d102u.json'));
  assert.equal(rack.model,'HD-D102U Rack마운트');
  assert.ok(rack.related.some(link=>link.relation==='WORKS_WITH'&&link.target==='hd-d102u'));
  assert.ok(base.related.some(link=>link.relation==='WORKS_WITH'&&link.target==='hd-d102u-rack'));
  for(const image of rack.images)assert.ok(fs.existsSync(`output/design/assets/products/${image.file}`),`${image.file} must exist`);
  assert.ok(rack.documents.every(doc=>!doc.file),'사용자 제공 도면 PDF는 공개 폴더에 올리지 않는다');
  assert.equal('drawing' in rack,false,'0.123: 실도면(치수 도면)은 넣지 않고 그래픽 이미지만 보여준다(사용자 요청 "실도면은하지말고 그래픽이미지만")');
  assert.ok(rack.images.every(image=>!/drawing|dims/.test(image.file)),'치수선이 있는 도면 그림은 쓰지 않는다');
  // 0.130(사용자 요청 2026-09-29 "윗면 옆면은 전부 삭제해줘 정면만 남겨줘", "XDM-PSU 그래픽컨셉을 계승해줘"): 정면 그림 한 장만 두고, 밝은 회색 금속 몸체로 그린다.
  assert.deepEqual(rack.images.map(image=>image.file),['hd-d102u-rack-front-art.webp']);
  assert.equal(rack.portMap.length,1,'단자 지도는 정면 한 장만');
  assert.equal(JSON.stringify(rack).includes('윗면')||JSON.stringify(rack).includes('옆면'),false,'윗면·옆면 표기는 남기지 않는다');
  for(const name of ['top','side'])assert.equal(fs.existsSync(`output/design/assets/products/hd-d102u-rack-${name}-art.webp`),false,`${name} 그림 파일은 지운다`);
  assert.match(read('scripts/tools/draw_hd_d102u_rack.cjs'),/const L=\{body:'#c5cbd5',ear:'#b1b8c4',rail:'#d0d5de'/,'그림은 밝은 회색 금속 계열이되 분배기 칸(#f7f8fa)보다 어두운 몸체·랙 귀·레일 색을 쓴다(0.135)');
  assert.match(read('scripts/tools/draw_hd_d102u_rack.cjs'),/card:'#f7f8fa'/,'분배기 칸은 밝은 색을 유지한다');
  const order=JSON.parse(read('data/products/index.json')).products.map(product=>product.id);
  assert.equal(order.indexOf('hd-d102u-rack'),order.indexOf('hd-d102u')+1,'목록에서 HD-D102U 바로 뒤에 보인다');
});

test('0.125: 제품정보 목록은 XDM이 맨 앞이고, 매트릭스 시리즈는 XDM · SPX · VDM 순서다',()=>{
  const ids=JSON.parse(read('data/products/index.json')).products.map(product=>product.id);
  assert.deepEqual(ids.slice(0,3),['xdm','spx','vdm']);
});

test('0.127: 01 제품군 미리보기에 프레임 선택 버튼이 있고 파란 버튼의 → 화살표가 버튼 글자색으로 보인다',()=>{
  // 사용자 요청 2026-09-28 "이것도 버튼 위로 배치하고 오른쪽 화살표도 보이게"
  const app=read('src/app.js'),css=read('src/styles.css');
  assert.match(app,/const familyNext=`<button type="button" class="rt-button rt-primary rt-cg-preview-next" data-action="preview-next">/);
  assert.match(app,/rt-cg-chips">\$\{pf\.tags\.map\(t=>`<em>\$\{esc\(t\)\}<\/em>`\)\.join\(''\)\}<\/div>\$\{familyNext\}/,'버튼은 태그 줄 바로 아래에 둔다');
  assert.match(css,/\.rt-button\.rt-primary \.rt-arrow\{color:currentColor/,'화살표는 버튼 글자색을 쓴다(강조색 파랑은 파란 버튼에 묻힘)');
});

test('0.128: 01 제품군에서는 아래 바 다음 버튼을 숨겨 프레임 선택 버튼이 중복되지 않는다',()=>{
  // 사용자 지적 2026-09-29 "버튼이 중복이다"
  const app=read('src/app.js'),css=read('src/styles.css');
  assert.match(app,/next\.hidden=state\.step<=1;/,'01 제품군·02 프레임 선택에서는 아래 바 다음 버튼을 숨긴다(0.135, 사용자 승인 2026-09-29 "02 아래 바 버튼 숨기기")');
  assert.match(css,/\.rt-button\[hidden\]\{display:none!important\}/,'hidden 속성이 display:flex 규칙에 밀리지 않게 한다');
});

test('0.129: 구성기 아래 바의 요약 글(제품군 / 모델 · 카테고리)은 없고, 01 제품군에서는 아래 바를 숨긴다',()=>{
  assert.doesNotMatch(read('index.html'),/class="rt-summary"/);
  const app=read('src/app.js');
  assert.doesNotMatch(app,/카테고리: 매트릭스/);
  assert.match(app,/querySelector\('\.rt-footer'\)\.hidden=state\.step===0/);
  assert.match(read('src/styles.css'),/\.rt-footer\[hidden\]\{display:none\}/);
});

test('0.132: 02 프레임 선택 미리보기 그림 높이는 랙 높이(U)에서 정하고 VDM·SPX·XDM 모든 프레임이 등록되어 있다',()=>{
  // 사용자 요청 2026-09-29 "VDM-8X는 다소 크다 … 적정한 크기 판단해서 이미지 개선해줘", "SPX, XDM도 비슷한 컨셉으로 수정해줘"
  const catalog=loadCatalog(),app=read('src/app.js'),css=read('src/styles.css');
  const table=app.match(/const frameRackU=\{([\s\S]*?)\};/)[1];
  for(const family of Object.values(catalog))for(const model of family.models)assert.match(table,new RegExp(`'${model}':\\d+`),`${model} must have a rack height in frameRackU`);
  assert.match(app,/frameShowHeight=model=>frameRackU\[model\]\?Math\.round\(90\+410\*Math\.log\(frameRackU\[model\]\/2\)\/Math\.log\(20\)\):0/);
  assert.match(app,/rt-cg-preview\$\{fh\?' rt-cg-scaled':''\}/);
  assert.match(css,/\.rt-cg-preview\.rt-cg-scaled img\{height:calc\(var\(--rt-fh\)\*1px\)/);
  // 크기 눈금: 작은 프레임은 작게, 큰 프레임은 크게(2U 90px … 40U 500px)
  const u=n=>Math.round(90+410*Math.log(n/2)/Math.log(20));
  assert.equal(u(2),90);assert.equal(u(40),500);assert.ok(u(3)<u(7)&&u(7)<u(12)&&u(38)<=u(40));
});

test('검토 결과에 내부 근거 문서 링크를 넣지 않는다(0.149)', () => {
  for (const file of ['src/app.js', 'src/workspace.inc.js']) {
    assert.ok(!read(file).includes('docs/evidence/RTCOM_MATRIX_EVIDENCE_AND_GAPS.md'), `${file} must not link the internal evidence ledger`);
  }
});

test('0.157: SPX-R6는 사양서 근거로 등록하고, 로고 없는 평면 그림·사양서 카탈로그 버튼을 쓰며, SPX 매뉴얼 2권을 공개하고 M2472·M24120 깊이는 443.7mm다',()=>{
  // 사용자 결정 2026-09-29: PDF 3개 공개(SPX-R6 사양서·SPX-TX/RX 매뉴얼 Ver.2.0·SPX 공통 매뉴얼 250805), SPX-R6는 "평면 그래픽", 깊이 "443.7mm", 비디오 월 표기는 유지.
  const r6=JSON.parse(read('data/products/spx-r6.json')),txrx=JSON.parse(read('data/products/spx-rx-tx.json')),spx=JSON.parse(read('data/products/spx.json'));
  assert.equal(r6.group,'extender');
  assert.deepEqual(r6.images.filter(image=>image.role!=='Diagram').map(image=>image.file),['spx-r6-front-art.webp','spx-r6-rear-art.webp'],'사양서 사진(다른 회사 로고)은 쓰지 않고 그림만 쓴다');
  // 0.158(사용자 요청 2026-09-29 "앰버텍만 지워서 활용하면 될거 같은데"): 제조사 연결도는 로고만 지운 그림을 원본 다이어그램으로 쓴다.
  assert.deepEqual(r6.images.filter(image=>image.role==='Diagram').map(image=>image.file),['spx-r6-diagram.webp']);
  for(const image of r6.images)assert.ok(fs.existsSync(`output/design/assets/products/${image.file}`));
  assert.ok(!/AmberTech/i.test(JSON.stringify(r6))&&!/AmberTech/i.test(read('scripts/tools/draw_spx_r6_panels.cjs').replace(/\/\/.*$/gm,'')),'로고 글자를 그림·데이터에 넣지 않는다');
  assert.deepEqual(r6.documents.filter(doc=>doc.file).map(doc=>[doc.type,doc.file]),[['Catalog','spx-r6-catalog.pdf']]);
  assert.ok(r6.related.some(link=>link.relation==='WORKS_WITH'&&link.target==='spx-rx-tx'));
  assert.ok(txrx.related.some(link=>link.relation==='WORKS_WITH'&&link.target==='spx-r6'));
  assert.equal(txrx.documents.find(doc=>doc.type==='Manual').file,'spx-rx-tx-manual.pdf');
  assert.equal(spx.documents.find(doc=>doc.type==='Manual').file,'spx-manual.pdf');
  for(const name of ['spx-r6-catalog.pdf','spx-rx-tx-manual.pdf','spx-manual.pdf'])assert.ok(fs.existsSync(`output/design/assets/docs/${name}`),name);
  for(const model of ['SPX-M2472','SPX-M24120'])assert.match(spx.lineup.find(entry=>entry.model===model).summary,/483×443\.7×365mm/);
  assert.ok(!JSON.stringify(spx.lineup).includes('433.7'),'라인업에 종합 카탈로그 2026의 433.7mm 표기를 남기지 않는다');
  assert.ok(spx.features.some(feature=>feature.text.includes('2×2, 3×3, 3×4')),'비디오 월 표기는 그대로 둔다(사용자 결정 "지금 표기 유지")');
  assert.match(read('src/products.js'),/if\(item\.id==='spx-r6'\)return rackExtenderFlow\(item\);/);
  const order=JSON.parse(read('data/products/index.json')).products.map(product=>product.id);
  assert.equal(order.indexOf('spx-r6')+1,order.indexOf('spx-rx-tx'),'전송기 목록에서 SPX-TX / SPX-RX 바로 앞에 보인다');
});

test('0.158: SPX-R6 수신 모듈 장착·SPX-RX IR 기능은 사용자 확인(U2)으로 적고, 잘 쓰지 않는다고 표시한다',()=>{
  // 사용자 확인 2026-09-29 "SPX-RX의 IR 기능과 수신가능한대 잘 안써"
  const r6=JSON.parse(read('data/products/spx-r6.json'));
  // 0.164(사용자 확인 "SPX-R6에 TX, RX선택해서 사용할 수가 있어"): "수신 모듈 장착" 행을 "모듈 TX·RX 선택"으로 바꿨다.
  const pick=r6.specifications.find(spec=>spec.name==='모듈 TX·RX 선택');
  assert.ok(pick);assert.equal(pick.source,'U2');assert.match(pick.value,/TX\(송신\)·RX\(수신\) 선택/);assert.match(pick.condition,/드묾/);
  assert.ok(!r6.specifications.some(spec=>spec.name==='수신 모듈 장착'));
  const ir=r6.specifications.find(spec=>spec.name==='SPX-RX IR 기능');
  assert.ok(ir);assert.equal(ir.source,'U2');assert.match(ir.condition,/잘 쓰지 않음/);
  assert.ok(r6.sources.some(source=>source.code==='U2'));
  assert.doesNotMatch(read('docs/handoff/OPEN_ITEMS.md'),/IR Blaster|모듈 종류:/,'확인 항목은 처리했으므로 지운다');
});

// 0.160 — 여러 세션 동시 병합으로 버전이 겹치거나 건너뛰지 않게 하는 점검(scripts/check-version.cjs, CLAUDE.md "여러 세션이 동시에 작업할 때").
test('버전 표기 네 곳(index.html·README·CHANGELOG·CLAUDE.md)이 서로 맞고 CHANGELOG 제목이 겹치지 않는다',()=>{
  const {checkConsistency}=require('../scripts/check-version.cjs');
  const {problems,versions}=checkConsistency({index:read('index.html'),readme:read('README.md'),changelog:read('CHANGELOG.md'),claude:read('CLAUDE.md')});
  assert.deepEqual(problems,[]);
  assert.ok(versions.index,'index.html 버전을 읽어야 한다');
});

test('버전 점검은 번호 중복·main보다 낮은 번호·건너뛴 번호·문서만 바꾼 PR의 번호 올림을 잡는다',()=>{
  const {checkConsistency,checkAgainst}=require('../scripts/check-version.cjs');
  const files=v=>({index:`CATALOG BASED · ${v}<`,readme:`**현재 버전: ${v}**`,changelog:`## Unreleased\n\n## ${v}.0\n\n## 0.1.0\n`,claude:`은 \`${v}.0\`으로 기록했습니다. 다음 기능 묶음은 \`0.${Number(v.split('.')[1])+1}.0\``});
  assert.deepEqual(checkConsistency(files('0.5')).problems,[]);
  const dup={...files('0.5'),changelog:'## 0.5.0\n\n## 0.5.0\n'};
  assert.match(checkConsistency(dup).problems.join('\n'),/두 번/);
  assert.match(checkConsistency({...files('0.5'),readme:'**현재 버전: 0.4**'}).problems.join('\n'),/README/);
  const code=['src/app.js'],docs=['docs/qa/DEPLOYMENT_0.5.md','CHANGELOG.md'];
  assert.deepEqual(checkAgainst([0,6],[0,5],code),[]);
  assert.deepEqual(checkAgainst([0,5],[0,5],docs),[]);
  assert.match(checkAgainst([0,5],[0,6],code).join(),/main이 0\.6/);
  assert.match(checkAgainst([0,5],[0,5],code).join(),/올리세요/);
  assert.match(checkAgainst([0,8],[0,5],code).join(),/한 단계 넘게/);
  assert.match(checkAgainst([0,6],[0,5],docs).join(),/문서만/);
});

test('0.166: SPX-TX/RX 04 제품 사양의 전송거리는 "4K60 실효 전송거리" 한 행(두 줄)으로 정리한다',()=>{
  // 사용자 요청 2026-09-29 "최대 전송거리부분에 너무 나열되어 있어 이 부분을 아래와 같이 정리해줘"
  const txrx=JSON.parse(read('data/products/spx-rx-tx.json'));
  const rows=txrx.specifications.filter(spec=>spec.group==='Transmission');
  assert.equal(rows.length,1,'전송거리 행은 하나만 둔다');
  assert.equal(rows[0].name,'4K/60 실효 전송 거리'); // 0.184: 해상도 표기 Extron 방식(4K/60)
  assert.equal(rows[0].value,'UTP CAT6 50m (Belden 7814A 케이블 기준)\nS/FTP CAT6A 70m (Belden 10GXE02 케이블 기준)');
  assert.equal(rows[0].source,'U3');
  assert.ok(!JSON.stringify(txrx.specifications).includes('CI6522'),'예전 SF/UTP CI6522 표기는 쓰지 않는다');
  assert.ok(txrx.features.some(feature=>/4K\/60 최대 50m, 1080p 최대 60m/.test(feature.text))&&txrx.features.some(feature=>/Long Reach/.test(feature.text)),'매뉴얼 공식 거리는 05 주요 기능에 남긴다');
  const products=read('src/products.js');
  assert.match(products,/const specValue=value=>\{/,'여러 줄 값은 줄마다 값과 괄호 설명을 나눠 보여 준다');
  assert.match(read('src/styles.css'),/\.rt-pg-spec-table td \.rt-pg-spec-line\{display:block\}/);
});

test('0.171: SPX-R6 모듈 칸 단자는 TX·RX 모듈을 모두 꽂을 수 있게 HDMI IN/OUT · CAT IN/OUT(입출력)으로 적는다',()=>{
  // 사용자 확인 2026-09-29 "입력카드가 출력카드 원하는대로 꽂는 거라서 HDMI IN/OUT 되게 해야해"
  const r6=JSON.parse(read('data/products/spx-r6.json'));
  const rear=r6.portMap.find(map=>map.image==='Rear');
  assert.deepEqual(rear.items.slice(0,2).map(item=>item.label),['HDMI IN/OUT','CAT IN/OUT']);
  for(const group of ['Video','Transmission'])assert.equal(r6.io.find(row=>row.group===group).direction,'BIDIR',`${group} 단자는 입출력`);
  const draw=read('scripts/tools/draw_spx_r6_panels.cjs');
  assert.match(draw,/'HDMI IN\/OUT'/);assert.match(draw,/'CAT IN\/OUT'/);
  assert.doesNotMatch(draw,/'HDMI IN',|'CAT OUT',/,'후면 그림에 한 방향 표기를 남기지 않는다');
});

test('0.180: SPX 04 제품 사양 전송거리는 한 행(1080p 60m / 4K 50m)이고 라인업 요약에 입력·출력 슬롯 수가 있다',()=>{
  // 사용자 요청 2026-09-30 "1080P 60M / 4K 50m 이런식으로", "입출력 슬롯이 몇개씩인지 모든 SPX 시리즈 수정"
  const spx=JSON.parse(read('data/products/spx.json'));
  const rows=spx.specifications.filter(spec=>spec.name==='CATx 카드 전송 거리');
  assert.equal(rows.length,1,'CATx 카드 전송 거리는 한 행만 둔다');
  assert.equal(rows[0].value,'1080p 60m\n4K 50m');
  assert.equal(rows[0].condition,'CAT 6 기준');
  const slots={'SPX-M810':'입력 슬롯 1 · 출력 슬롯 1','SPX-M1620':'입력 슬롯 2 · 출력 슬롯 2','SPX-M3236':'입력 슬롯 4 · 출력 슬롯 3','SPX-M2472':'입력 슬롯 3 · 출력 슬롯 6','SPX-M24120':'입력 슬롯 3 · 출력 슬롯 10'};
  for(const [model,text] of Object.entries(slots)){
    const entry=spx.lineup.find(item=>item.model===model);
    assert.ok(entry.summary.includes(text),`${model} 요약에 "${text}"`);
    assert.match(entry.summary.split(' · ')[0],/^최대 \d+[x×]\d+ I\/O$/,'첫 항목은 "최대 NxM I/O"(타일 부제가 씀)');
  }
});

test('0.180: 03 메인프레임 타일은 슬롯 수 줄을 보여 주고 03 카드 슬롯 화면에 시리즈 제품정보 링크가 있다',()=>{
  // 사용자 요청 2026-09-30 "03 메인 프레임도 수량 8x10~24x72 이부분 수정", "슬롯 구성이 들어가서 해당 제품 상세 정보 들어갈 수 있는 링크 버튼"
  const products=read('src/products.js'),app=read('src/app.js');
  assert.match(products,/const frameSlotText=summary=>/);
  assert.match(products,/rt-pg-frame-slots/);
  assert.ok(!read('data/products/spx.json').includes('8x10~'),'"8x10~" 범위 표기는 쓰지 않는다');
  assert.match(app,/class="rt-button rt-frame-info-link" href="product-\$\{state\.family\.toLowerCase\(\)\}\.html#products\/\$\{state\.family\.toLowerCase\(\)\}" target="_blank" rel="noopener"/);
  for(const id of ['xdm','spx','vdm'])assert.ok(fs.existsSync(`data/products/${id}.json`),`${id} 시리즈 제품정보가 있어야 링크가 열린다`);
});

test('0.183: VDM DVI 1.0 표기 삭제, 프레임 팝업 "슬롯 구성기" 버튼, CTR100 단자 지도 정리',()=>{
  // 사용자 요청 2026-09-30 6·7·8·9번
  assert.ok(!/DVI ?1\.0/.test(read('data/products/vdm.json')+read('src/card-specs.js')),'VDM 데이터에 "DVI 1.0" 표기가 없어야 한다');
  const products=read('src/products.js'),app=read('src/app.js');
  assert.match(products,/data-frame-configure>슬롯 구성기/);
  assert.match(products,/CustomEvent\('rt-configure-family',\{detail:\{family,model\}\}\)/);
  assert.match(app,/const step=target\?2:1;/,'프레임까지 고르면 03 카드 슬롯(step 2)으로 간다');
  for(const id of ['xdm-ctr100','xdm-ctr100-pse']){
    const d=JSON.parse(read(`data/products/${id}.json`));
    const items=Object.fromEntries(d.portMap.items.map(item=>[item.n,item]));
    assert.ok(items[3].x2-items[3].x1>=200,`${id} 3번 괄호는 5핀 단자 전체를 덮는다`);
    assert.ok(items[7].x1>items[3].x2,`${id} 7번 괄호는 3번 괄호와 겹치지 않는다`);
    assert.ok(items[5].desc.length<=50&&items[3].desc.length<=30,`${id} 단자 설명은 짧게`);
    assert.ok(d.features.some(f=>f.text==='TX·RX 겸용 딥 스위치 모드 전환 지원'));
  }
  assert.ok(JSON.parse(read('data/products/xdm-ctr100-pse.json')).features.some(f=>f.text==='PoE 전원 공급(PSE) 지원(신호·전원 동시 공급)'));
  assert.equal(JSON.parse(read('data/products/xdm-ctr100.json')).specifications.find(s=>s.name==='전원').condition,'PSE 연결 시 불필요(PD 모드)');
});

test('0.184: 해상도(Extron 방식)·단위 붙여 쓰기 표기 통일이 사이트 전체에 적용되어 있다',()=>{
  // 사용자 결정 2026-09-30: 단위 붙여 쓰기, 해상도는 Extron 방식(4K/60 @ 4:4:4 · 3840x2160 @ 60Hz · 1080p/60), XDM 케이블 "S/FTP CAT6A 필수"
  const {fix}=require('../scripts/tools/unify_notation.cjs');
  assert.equal(fix('4K60Hz(4:4:4)'),'4K/60 @ 4:4:4');
  assert.equal(fix('True 4K 3840×2160@60Hz(4:4:4)'),'True 4K 3840x2160 @ 60Hz 4:4:4');
  assert.equal(fix('3840x2160p@30 PCM 2CH'),'3840x2160 @ 30Hz PCM 2CH');
  assert.equal(fix('최대 4K 30Hz를 지원'),'최대 4K/30을 지원','받침 있는 숫자 뒤 조사는 "을"');
  assert.equal(fix('1080p 60m / 4K 50m'),'1080p 60m / 4K 50m','전송거리(m)는 주사율로 보지 않는다');
  assert.equal(fix('483×402×310.3mm'),'483×402×310.3mm','크기 표기는 바꾸지 않는다');
  assert.equal(fix('3.4 Gbps/ch, 100-200 VAC'),'3.4Gbps/ch, 100-200VAC');
  // 0.218(사용자 결정 2026-10-14): Touch Screen → 터치스크린, 분배기 오디오 "출력에 믹스" → "출력에 병합"
  assert.equal(fix('7" Touch Screen'),'7" 터치스크린');
  assert.equal(fix('모든 출력(OUT 1~10)에 믹스되어 나간다'),'모든 출력(OUT 1~10)에 병합되어 나간다');
  // 모든 제품 데이터와 카드 사양이 이미 통일안대로라서 한 번 더 돌려도 바뀌는 곳이 없다.
  const out=require('child_process').execFileSync(process.execPath,['scripts/tools/unify_notation.cjs'],{encoding:'utf8'});
  assert.match(out,/바뀔 곳: 0건/,out);
  const ct=JSON.parse(read('data/products/xdm-ct103-cr103.json'));
  assert.ok(ct.specifications.some(s=>s.name==='필수 케이블'&&s.value==='S/FTP CAT6A 필수(UTP 사용 불가)'));
  assert.match(read('src/card-specs.js'),/\['필수 케이블','S\/FTP CAT6A 필수\(UTP 사용 불가\)'\]/);
  assert.match(read('src/products.js'),/const unitGap=unit=>/,'04 제품 사양 표는 값과 단위를 붙여 쓴다');
});

test('0.186: 사양값 확인 8그룹을 사용자 답변대로 정리했다',()=>{
  const vdm=read('data/products/vdm.json');
  assert.doesNotMatch(vdm,/9종|9가지/,'VDM 프레임은 라인업과 같은 10종');
  assert.match(vdm,/128, 180, 256, 288/);
  assert.match(vdm,/HDCP 1\.x·2\.0 지원/);
  assert.match(read('src/core.js'),/SPX 출력 카드는 3종\(HOS10·HOS12·COS12\)/);
  assert.doesNotMatch(read('data/products/hd-d102u.json'),/2\.0b/);
  const qms=read('data/products/qms-88ux.json');
  assert.doesNotMatch(qms,/전용/,'QMS-88UX 출력 9·10번은 멀티뷰·일반 라우팅 겸용');
  assert.match(JSON.parse(qms).videoModes.modes.find(m=>m.name==='QUAD').summary,/출력 9·10번에서/,'신호 흐름 그림이 9·10번을 읽는 문구');
  assert.match(read('data/products/ft103-u-h-fr103-u.json'),/1080p\/60, 최대 Ultra 4K/);
  assert.doesNotMatch(read('data/products/xdm-ft101-fr101.json'),/3핀 Phoenix 오디오 케이블/);
});

test('0.187: HDCP 버전 표기를 자료와 사용자 결정대로 채웠다',()=>{
  const obhd=JSON.parse(read('data/products/obhd-2c.json'));
  assert.equal(obhd.features.filter(f=>/HDCP/.test(f.text)).map(f=>f.text).join(),'HDCP 1.x 지원');
  assert.equal(obhd.specifications.find(s=>s.name==='HDCP').value,'HDCP 1.x 지원');
  const obux=JSON.parse(read('data/products/obux-1c.json'));
  assert.ok(obux.features.some(f=>f.text==='HDCP 1.x, 2.2 지원'));
  assert.ok(!obux.features.some(f=>f.text==='HDCP 지원'));
});

test('0.188: MR-4S는 프레임 사양만 적고 영상 사양은 장착 모듈 기준으로 안내한다',()=>{
  const mr=JSON.parse(read('data/products/mr-4s.json'));
  assert.ok(!mr.features.some(f=>/^(4K\/30|HDCP|EDID) 지원$/.test(f.text)));
  assert.ok(!mr.specifications.some(s=>['비디오 대역폭','최대 해상도'].includes(s.name)));
  assert.ok(mr.features.some(f=>f.text==='영상 사양(해상도·HDCP·EDID)은 장착 모듈 기준'));
});

test('0.190: OBUX-1C만 멀티모드(OM3) 전용이고 나머지 광 제품은 싱글모드·멀티모드를 함께 적는다',()=>{
  const obux=read('data/products/obux-1c.json');
  assert.doesNotMatch(obux,/싱글모드|Single ?Mode/i,'OBUX-1C는 싱글모드를 지원하지 않는다');
  assert.match(obux,/OM3/);
  for(const id of ['obhd-2c','ft101-u-fr101-u','ft103-u-h-fr103-u','xdm-ft101-fr101','mr-4s']){
    const s=read(`data/products/${id}.json`);
    assert.match(s,/싱글모드/,`${id} 싱글모드`);assert.match(s,/멀티모드/,`${id} 멀티모드`);
  }
});

test('0.191: 커넥터는 암수(Female) 표기 없이 QMS-44UX처럼 이름만 쓴다',()=>{
  const files=fs.readdirSync('data/products').filter(f=>f.endsWith('.json')&&f!=='index.json');
  for(const f of files)assert.doesNotMatch(read(`data/products/${f}`),/female|\(female\)|암\(/i,f);
  assert.doesNotMatch(read('src/card-specs.js'),/Female|암\(/,'카드 상세 커넥터');
  const q=JSON.parse(read('data/products/qms-88ux.json'));
  assert.equal(q.io[0].connector,'HDMI');
});

test('0.222: 문서 버튼은 종류별 색 아이콘·보조 줄(쪽수·판·PDF)이 있는 카드형(시안 A)',()=>{
  const p=read('src/products.js'),c=read('src/styles.css');
  assert.match(p,/rt-pg-doc rt-pg-doc-card/);assert.match(p,/function docSub\(doc\)/);assert.match(p,/rt-pg-doc-kind/);
  for(const type of ['Catalog','Manual','ProductSheet'])assert.match(p,new RegExp(`${type}:'<svg`));
  assert.match(c,/\.rt-pg-doc-card\[data-doc="Manual"\]\{--doc-c:var\(--pg-purple-ink\)\}/);
  assert.match(c,/\.rt-pg-doc-card \.rt-pg-doc-save\{/);
  assert.doesNotMatch(p.replace(/\/\/.*$/gm,''),/rt-pg-doc-card[^`]*officialLinks/);
});

test('0.192: 문서 버튼은 "카탈로그 보기 | ↓ 다운로드", 화면 문구는 "다운로드"로 통일',()=>{
  const p=read('src/products.js'),a=read('src/app.js'),c=read('src/styles.css');
  assert.match(p,/\$\{esc\(label\)\} 보기/);assert.match(p,/rt-pg-doc-save-text">다운로드</);assert.match(p,/>새 탭<\/a>/);
  assert.doesNotMatch(p.replace(/\/\/.*$/gm,''),/내려받기/);assert.doesNotMatch(a.replace(/\/\/.*$/gm,''),/내려받/);
  assert.match(c,/max-width:480px\)\{#rtcom-design \.rt-pg-doc-save-text/);
});

test('0.193: 전송기 최대 전송 거리는 제품마다 한 행(값 칸 줄 나눔)',()=>{
  const files=fs.readdirSync('data/products').filter(f=>f.endsWith('.json')&&f!=='index.json');
  for(const f of files){
    const j=JSON.parse(read(`data/products/${f}`));
    assert.ok((j.specifications||[]).filter(s=>/^최대 전송 거리$/.test(s.name)).length<=1,f);
  }
  const ft=JSON.parse(read('data/products/ft101-u-fr101-u.json')).specifications.find(s=>s.name==='최대 전송 거리');
  assert.equal(ft.value,'싱글모드 2km\n멀티모드 500m');
  const r6=JSON.parse(read('data/products/spx-r6.json')).specifications.find(s=>s.name==='최대 전송 거리');
  assert.equal(r6.value,'4K/60 @ 4:4:4 50m\n1080p/60 60m');
});

test('0.197: 터치 화면 눌러서 옮기기(카드 타일 선택 → 같은 방향 슬롯 장착, 팝업 이동 버튼)',()=>{
  // 사용자 요청·선택 2026-09-30 "눌러서 옮기기 권장안으로 해줘"
  const app=read('src/app.js'),css=read('src/styles.css');
  assert.match(app,/const tapMode=\(\)=>PALETTE_DRAG&&!paletteDrag\(\);/,'마우스가 없는 화면에서만 켠다');
  assert.match(app,/data-tap-card="\$\{c\[0\]\}"/,'터치 화면은 타일을 누르면 카드를 고른다');
  assert.match(app,/const moveButton=tapMode\(\)&&installed\?/,'카드 팝업 이동 버튼은 터치 화면·장착 슬롯에서만');
  assert.match(app,/if\(dir!==cardDir\(tapCard\)\)\{announce\(/,'다른 방향 슬롯에는 장착하지 않고 안내만 한다');
  assert.match(app,/RtCore\.moveCard\(state,tapMove,id\)/,'이동은 끌어 옮기기와 같은 RtCore.moveCard를 쓴다');
  assert.match(app,/if\(state\.step!==2\|\|signalView\)\{tapCard=null;tapMove=null\}/,'03 카드 장착 화면을 떠나면 선택을 지운다');
  for(const selector of ['.rt-tap-banner','.rt-tap-tile-on','.rt-rack-slot-tapsrc','rt-tap-input'])assert.ok(css.includes(selector),`${selector} 스타일`);
  assert.match(app,/tapMode\(\)\?\(tapMove\?slotDir\(tapMove\)/,'방향 표시용 루트 클래스를 렌더마다 갱신한다');
});

test('0.198: 공식 홈페이지 링크는 공식 글이 있는 26종만, 4K/30 표기',()=>{
  const files=fs.readdirSync('data/products').filter(f=>f.endsWith('.json')&&f!=='index.json');
  const withLinks=files.filter(f=>JSON.parse(read(`data/products/${f}`)).officialLinks);
  assert.equal(withLinks.length,26);
  for(const id of ['hd-d102u-rack','mr-4s','spx-r6','spx-rx-tx','xdm-ctr100-pse','xdm-psu'])assert.ok(!JSON.parse(read(`data/products/${id}.json`)).officialLinks,id);
  const ft=JSON.parse(read('data/products/ft101-u-fr101-u.json'));
  assert.deepEqual(ft.officialLinks.map(l=>l.label),['FT101-U','FR101-U']);
  const p=read('src/products.js');assert.match(p,/function officialButton/);assert.match(p,/official:officialButton\(item\)/);
  for(const id of ['ct101-u-cr101-u','ct103-u-h-cr103-u','ct104-u-cr104-u','ft101-u-fr101-u'])assert.doesNotMatch(read(`data/products/${id}.json`),/Ultra HD 4K/,id);
});

test('0.200: SPX-R6 03 Signal Flow는 TX 구성·RX 구성 버튼으로 두 연결을 바꿔 본다',()=>{
  const src=read('src/products.js');
  assert.match(src,/function rackExtenderFlow\(item\)/);
  assert.match(src,/data-pm-side="tx" aria-pressed="true">TX 구성\(송신\)/);
  assert.match(src,/data-pm-side="rx" aria-pressed="false">RX 구성\(수신\)/);
  assert.match(src,/data-pm-face="rx" hidden>\$\{rackExtenderDiagram\(item,'rx'\)\}/);
  assert.ok(src.includes("rx?'CAT IN → HDMI OUT':'HDMI IN → CAT OUT'"),'RX 구성 모듈은 CAT IN → HDMI OUT');
  assert.ok(src.includes("const remote=rx?'SPX-TX':'SPX-RX'"),'RX 구성 상대 기기는 SPX-TX');
});

test('0.201: SPX-TX/RX 03 Signal Flow 범례의 실효 전송 거리에 Belden 케이블 조건(7814A·10GXE02)을 남긴다',()=>{
  // 사용자 요청 2026-10-04 "벨덴 케이블 7814a와 10gxe02사용 조건이야 수정해"
  const src=read('src/products.js');
  assert.ok(src.includes("const belden=inner.match(/Belden\\s*[A-Z0-9]+/i);return belden?` (${belden[0]})`:''"),'괄호 속 Belden 모델만 남기고 나머지 괄호 설명은 지운다');
  const value=JSON.parse(read('data/products/spx-rx-tx.json')).specifications.find(spec=>spec.group==='Transmission').value;
  const legend=value.split('\n').map(line=>line.replace(/\s*\(([^)]*)\)/g,(all,inner)=>{const belden=inner.match(/Belden\s*[A-Z0-9]+/i);return belden?` (${belden[0]})`:''}).trim()).join(' · ');
  assert.equal(legend,'UTP CAT6 50m (Belden 7814A) · S/FTP CAT6A 70m (Belden 10GXE02)');
});

test('0.251: FT101-U/FR101-U HDMI 입력은 1개가 맞다는 사용자 확인(2026-10-18)이 출처 문구에 남고 "2 Ports"는 화면 사양에 없다',()=>{
  const ft=JSON.parse(read('data/products/ft101-u-fr101-u.json'));
  const m=ft.sources.find(s=>s.code==='M');
  assert.match(m.scope,/"HDMI 2 Ports"는 오기이고 HDMI 입력은 1개가 맞음\(사용자 확인 2026-10-18/);
  assert.doesNotMatch(m.scope,/오기로 보고 1개 유지/,'추정 문구는 확정 문구로 바뀜');
  const visible=JSON.stringify({specifications:ft.specifications,features:ft.features,io:ft.io,overview:ft.overview});
  assert.doesNotMatch(visible,/HDMI 2 Ports|2 Ports/,'화면에 보이는 사양·기능·단자에는 2 Ports가 없다');
});

test('0.220: FT101-U/FR101-U 정정 매뉴얼 기준 값과 구성기 전송기 전원 문구',()=>{
  const ft=JSON.parse(read('data/products/ft101-u-fr101-u.json'));
  const spec=(name)=>ft.specifications.filter(s=>s.name===name);
  assert.equal(spec('전원')[0].value,'DC +12V 1A 이상');
  assert.deepEqual(spec('규격').map(s=>s.value),['DVI 1.0, HDMI 1.4']);
  assert.deepEqual(spec('무게').map(s=>[s.condition,s.value,s.source]),[['FT101-U','0.65','C']],'0.221 사용자 결정: 무게는 카탈로그 기준');
  assert.equal(ft.io.filter(r=>r.connector==='Mini USB').length,2,'송·수신기 펌웨어 포트');
  assert.equal(ft.io.filter(r=>r.signal==='RS-232'&&r.connector==='피닉스 3핀').length,2);
  assert.doesNotMatch(JSON.stringify(ft.documents),/FT103/,'매뉴얼 설명에서 FT103 사양표 안내 삭제');
  const app=read('src/app.js');
  for(const model of ['CT104-U','CR104-U','FT101-U','FR101-U']){
    const line=app.split('\n').find(l=>l.includes(`'${model}':{model:'${model}'`));
    assert.match(line,/전원: DC 12V 1A 이상/,model);
    assert.doesNotMatch(line,/HDMI 1\.4b/,model);
  }
});

test('0.223: XDM-MR4S를 별도 제품으로 추가하고 XDM 전송기 카드와 잇는다',()=>{
  const mr=JSON.parse(read('data/products/xdm-mr4s.json'));
  assert.equal(mr.group,'extender');
  assert.deepEqual(mr.images.map(image=>[image.role,image.file]),[['Front','xdm-mr4s-front.webp'],['Rear','xdm-mr4s-rear.webp']]);
  for(const image of mr.images)assert.ok(fs.existsSync(`output/design/assets/products/${image.file}`),image.file);
  assert.equal(mr.specifications.find(s=>s.name==='장착 카드').value,'XDM-CTR100(HDBaseT), XDM-FT101·XDM-FR101(광)');
  assert.ok(!mr.specifications.some(s=>/크기|무게|전원 이중화/.test(s.name)),'사용자 결정 "사진으로 확인되는 것만": 크기·무게·이중화는 자료를 받은 뒤 적는다');
  assert.deepEqual(mr.portMap.map(map=>[map.image,map.items.length]),[['Front',5],['Rear',5]]);
  for(const id of ['xdm-ctr100','xdm-ft101-fr101','mr-4s']){
    assert.ok(mr.related.some(link=>link.target===id),id);
    assert.ok(JSON.parse(read(`data/products/${id}.json`)).related.some(link=>link.target==='xdm-mr4s'),`${id} → xdm-mr4s`);
  }
  assert.ok(!JSON.stringify(JSON.parse(read('data/products/mr-4s.json')).specifications).includes('XDM'),'MR-4S 사양에는 XDM 호환 문구를 넣지 않는다');
  assert.equal(JSON.parse(read('data/products/index.json')).products.length,34);
});

test('0.227: XDM-MR4S는 원격 전원 공급 불가, MR-4S는 슬롯 카드로 전송기 전원 공급 가능, MR4S Signal Flow·04 스위치',()=>{
  const xdm=JSON.parse(read('data/products/xdm-mr4s.json')),mr=JSON.parse(read('data/products/mr-4s.json'));
  assert.equal(xdm.specifications.find(s=>s.name==='원격 전원 공급').value,'불가 (MR4S에 꽂은 XDM-CTR100)');
  assert.ok(xdm.features.some(f=>/원격 전원 공급 불가/.test(f.text)));
  assert.equal(mr.specifications.find(s=>s.name==='전송기 전원 공급').value,'가능 (슬롯 카드를 통해 공급)');
  assert.ok(mr.features.some(f=>f.text==='슬롯 카드를 통해 전송기 전원 공급 지원'));
  assert.match(read('src/products.js'),/if\(item\.id==='xdm-mr4s'\)return mr4sDiagram\(item\);/);
  assert.match(read('src/app.js'),/data-mr4s-toggle role="switch"/);
});

test('0.260: 전 제품 사진 확대 팝업(B안)과 원형 돋보기',()=>{
  const src=read('src/products.js'),css=read('src/styles.css');
  // 상세 머리(단일·시리즈)와 Port Map 사진 칸 모두에서 팝업을 연다.
  assert.match(src,/photos:photoZoomButton\(item\)[^]*photos:photoZoomButton\(item\)/);
  assert.match(src,/class="rt-pg-photo-zoom-btn" data-photo-zoom="\$\{esc\(photo\.file\)\}"/);
  assert.match(src,/const PHOTO_LENS=\{mouse:\{size:180,mag:2\.5,lift:0\},touch:\{size:130,mag:2\.5,lift:28\}\};/);
  assert.match(src,/const PHOTO_ZOOMS=\[1,1\.5,2,3\];/);
  assert.match(src,/function openPhotoZoom\(startFile\)/);
  assert.match(src,/rt-flow-zoom rt-photo-zoom/,'팝업 틀은 Signal Flow 크게 보기와 같다');
  assert.match(src,/function zoomPhotos\(item\)[^]*?img\.role!=='Diagram'&&!seen\.has\(img\.file\)/,'연결 다이어그램과 같은 파일은 사진 확대에서 뺀다');
  for(const cls of ['rt-pg-photo-zoom-bar','rt-pg-photo-zoom-btn','rt-photo-tabs','rt-photo-stage','rt-photo-lens','rt-photo-cap','rt-photo-lens-btn'])assert.match(css,new RegExp(`\\.${cls}\\b`),cls);
  assert.match(css,/\.rt-photo-stage\{[^}]*background:var\(--rt-photo\)/,'다크 모드에서도 사진 바탕은 밝게');
  // 34개 제품 모두 확대할 실물·그림 사진(다이어그램 제외)이 있고 파일이 있다.
  const ids=JSON.parse(read('data/products/index.json')).products.map(p=>p.id);
  assert.equal(ids.length,34);
  for(const id of ids){
    const photos=JSON.parse(read(`data/products/${id}.json`)).images.filter(image=>image.role!=='Diagram');
    assert.ok(photos.length>0,id);
    for(const image of photos)assert.ok(fs.existsSync(`output/design/assets/products/${image.file}`),`${id} ${image.file}`);
  }
});

test('0.263: HDS-42MU·HDS-21U 오토 셀렉팅(펌웨어 개선 후 자사 시험)을 딥 스위치와 별도 카드의 3단계 그림과 기능 줄로 보여 준다',()=>{
  for(const [id,inputs] of [['hds-42mu',4],['hds-21u',2]]){
    const p=JSON.parse(read(`data/products/${id}.json`));
    const t=p.sources.find(s=>s.code==='T');
    assert.ok(t&&/2026-10-28/.test(t.scope)&&/펌웨어 개선/.test(t.scope),`${id} 출처 T`);
    assert.ok(/Priority\)은 개선 펌웨어에서도 매뉴얼 Ver\.1\.0과 같게/.test(t.scope)&&/2026-11-16/.test(t.scope),`${id} 0.270 Priority 확인`);
    assert.ok(p.features.some(f=>f.source==='T'&&/^오토 셀렉팅 지원/.test(f.text)),`${id} 05 주요 기능`);
    // 사용자 확인(2026-10-28 "딥스위치와 상관없이 오토셀렉팅이야"): 딥 스위치 카드가 아닌 별도 카드, 2번 OFF 설명은 매뉴얼 문장 그대로.
    assert.equal(p.dipSwitch.autoSelect,undefined);
    assert.equal(p.dipSwitch.rows.find(r=>r.n===2).off.text,'마지막에 신호가 들어온 입력을 출력한다.');
    const as=p.autoSelect;
    assert.equal(as.inputs,inputs);assert.equal(as.when,'딥 스위치 설정과 관계없이 동작');
    assert.deepEqual(as.steps.map(s=>[s.show,s.event||'']),[[1,''],[inputs===4?3:2,'plug'],[1,'unplug']]);
  }
  // HDS-42MU 딥 스위치 3번(사용자 전달 2026-10-28): ON 출력 미러 모드 = OUT1·OUT2 동시 전환, OFF 출력 별도 스위칭 모드 = OUT1만 자동 전환.
  const p42=JSON.parse(read('data/products/hds-42mu.json')),ds42=p42.dipSwitch;
  assert.deepEqual(p42.autoSelect.outputs.modes.map(m=>[m.set,m.name,m.outs]),[['3번 ON','출력 미러 모드',[1,2]],['3번 OFF','출력 별도 스위칭 모드',[1]]]);
  const row3=ds42.rows.find(r=>r.n===3);
  assert.match(row3.on.text,/출력 미러 모드\)\. 오토 셀렉팅도 OUT 1·OUT 2가 함께 바뀐다/);
  assert.match(row3.off.text,/출력 별도 스위칭 모드\)\. 오토 셀렉팅은 OUT 1만 바뀐다/);
  assert.equal(JSON.parse(read('data/products/hds-21u.json')).autoSelect.outputs,undefined);
  const src=read('src/products.js');
  assert.match(src,/function autoSelectGraphic\(inputs,step\)/);
  assert.match(src,/belowCards\+=dipSwitchSection\(item\);\n      belowCards\+=autoSelectSection\(item\);/);
  assert.match(src,/\+\(item\.autoSelect\?\.steps\?\.length\?1:0\)\)\.padStart\(2,'0'\);\n      const spec=/,'AMX 카드 번호는 오토 셀렉팅 카드 다음');
  assert.match(read('src/styles.css'),/\.rt-pg-auto-steps\{display:grid;grid-template-columns:1fr auto 1fr auto 1fr/);
});

test('0.265: Signal Flow 크게 보기를 CAD처럼(끌어서 이동·휠 확대 기준점·두 번 누르면 맞춤·두 손가락 확대)',()=>{
  const src=read('src/products.js'),css=read('src/styles.css');
  assert.match(src,/const FLOW_ZOOM=\{min:1,max:6,step:1\.25\};/);
  assert.match(src,/function bindFlowPan\(dlg\)/);
  assert.match(src,/dlg\.addEventListener\('wheel',e=>\{[^]*?e\.preventDefault\(\);[^]*?Math\.exp\(-dy\*0\.0014\),local\(e\)\);/,'휠은 마우스 위치 기준');
  assert.match(src,/dlg\.addEventListener\('dblclick',e=>\{if\(e\.target\.closest\('\.rt-flow-zoom-body'\)\)flowZoomFit\(dlg\)\}\);/);
  assert.match(src,/try\{b\.setPointerCapture\?\.\(e\.pointerId\)\}catch\{\}/,'포인터 잡기가 실패해도 두 손가락 확대가 이어진다');
  assert.match(src,/data-zoom-fit aria-label="전체 맞춤">맞춤<\/button>/);
  assert.match(src,/<div class="rt-flow-zoom-stage"><div class="rt-flow-zoom-canvas">/);
  assert.match(src,/dialog\.rt-flow-zoom:not\(\.rt-photo-zoom\):not\(\.rt-doc-zoom\)/,'사진 확대 창을 Signal Flow 창으로 잘못 집지 않는다');
  assert.match(css,/\.rt-flow-zoom:not\(\.rt-photo-zoom\):not\(\.rt-doc-zoom\) \.rt-flow-zoom-body\{[^}]*cursor:grab;touch-action:none/);
  assert.match(css,/\.rt-flow-zoom-body\.is-panning\{cursor:grabbing\}/);
});

test('0.267: XDM-MR4S 03 Signal Flow도 크게 보기(CAD식 이동·확대 창)',()=>{
  const src=read('src/products.js');
  const fn=src.slice(src.indexOf('function mr4sDiagram(item){'),src.indexOf('function connectionDiagram(item){'));
  assert.match(fn,/<div class="rt-flow-zoom-bar"><button type="button" class="rt-pg-btn" data-flow-zoom>⤢ 크게 보기<\/button><\/div>/,'XDM-PSU·PSE와 같은 버튼 줄');
  assert.match(fn,/diagramWrap\(`<g class="rt-psu-anim">\$\{body\}<\/g>`/,'그림을 눌러도 열리도록 rt-psu-anim으로 묶는다');
});

test('0.271: HD-108U·HD-104U 제품명은 새 실크 이름이 앞, 카탈로그 모델명이 괄호 안(HD-18U(108U)·HD-14U(104U))이고 옛 주소·검색용 이름은 그대로다',()=>{
  const index=JSON.parse(read('data/products/index.json'));
  for(const [id,name,model,alias] of [['hd-108u','HD-18U(108U)','HD-108U','HD-18U'],['hd-104u','HD-14U(104U)','HD-104U','HD-14U']]){
    const p=JSON.parse(read(`data/products/${id}.json`));
    assert.equal(p.productName,name,`${id} 제품명`);
    assert.equal(p.model,model,`${id} model은 카탈로그 모델명 그대로`);
    assert.deepEqual(p.aliases,[alias],`${id} 옛 주소 이동용 별칭`);
    const n1=p.issues.find(i=>i.code==='N1');
    assert.ok(n1&&n1.title==='실크 표기 변경'&&/바뀌었습니다/.test(n1.detail)&&!/예정/.test(n1.title+n1.detail),`${id} N1은 실크 표기가 이미 바뀐 것으로 적음`);
    const item=index.products.find(x=>x.id===id);
    assert.equal(item.productName,name,`${id} 색인 제품명`);
  }
});

// JPEG 파일의 가로·세로(SOF 표식)를 읽는다. 공유 미리보기 이미지가 1200×630인지 확인하는 데 쓴다.
function jpegSize(file){
  const buffer=fs.readFileSync(file);
  assert.equal(buffer[0],0xff);assert.equal(buffer[1],0xd8,`${file}은 JPEG가 아님`);
  let offset=2;
  while(offset<buffer.length){
    if(buffer[offset]!==0xff){offset++;continue}
    const marker=buffer[offset+1];
    if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))return {height:buffer.readUInt16BE(offset+5),width:buffer.readUInt16BE(offset+7)};
    offset+=2+buffer.readUInt16BE(offset+2);
  }
  throw new Error(`${file}에서 JPEG 크기를 찾지 못함`);
}
const unescapeHtml=text=>text.replace(/&quot;/g,'"').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');

test('0.272: 제품마다 공유 주소 페이지(share/<id>/)가 있고 미리보기용 제품 이름·설명·1200×630 사진을 절대 주소로 담는다',()=>{
  execFileSync(process.execPath,['scripts/package-site.cjs'],{stdio:'ignore'});
  const site='https://seoulav.github.io/rtcom-configurator/';
  const index=JSON.parse(read('data/products/index.json'));
  assert.equal(index.products.length,34);
  for(const item of index.products){
    const html=read(`dist/share/${item.id}/index.html`);
    const meta=key=>{const found=html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`));assert.ok(found,`${item.id} ${key} 없음`);return unescapeHtml(found[1])};
    assert.equal(meta('og:title'),`${item.productName} | RTCOM 제품정보`,`${item.id} 제목에 제품 이름이 들어가야 함`);
    const description=meta('og:description');
    assert.ok(description.length>=10&&!description.includes('**'),`${item.id} 설명은 표시 기호 없는 문장이어야 함`);
    assert.equal(meta('og:url'),`${site}share/${item.id}/`);
    assert.equal(meta('og:image'),`${site}output/design/assets/share/${item.id}.jpg`,`${item.id} 사진은 절대 주소여야 함`);
    assert.equal(meta('og:image:width'),'1200');assert.equal(meta('og:image:height'),'630');
    assert.equal(meta('twitter:card'),'summary_large_image');assert.equal(meta('twitter:image'),meta('og:image'));
    // 미리보기 수집기가 자바스크립트를 실행하지 않아도 이 페이지의 정보를 읽도록, 이동은 자바스크립트로만 한다(meta refresh는 수집기가 따라가 첫 화면 정보를 읽을 수 있다).
    assert.ok(html.includes(`location.replace("../../#products/${item.id}")`),`${item.id} 제품 상세로 이동`);
    assert.ok(!/http-equiv="refresh"/i.test(html),`${item.id}에 meta refresh를 쓰지 않음`);
    const imageFile=`dist/output/design/assets/share/${item.id}.jpg`;
    assert.ok(fs.existsSync(imageFile),`${item.id} 미리보기 이미지가 배포본에 없음`);
    assert.deepEqual(jpegSize(imageFile),{width:1200,height:630},`${item.id} 미리보기 이미지 크기`);
    assert.ok(fs.statSync(imageFile).size<500*1024,`${item.id} 미리보기 이미지가 너무 큼(카카오톡 등은 큰 이미지를 건너뜀)`);
  }
  // 요청한 제품: 링크를 보내면 HD-18U(108U)로 보여야 한다.
  assert.match(read('dist/share/hd-108u/index.html'),/<meta property="og:title" content="HD-18U\(108U\) \| RTCOM 제품정보">/);
});

test('0.272: 첫 화면(index.html)에도 기본 링크 미리보기와 이미지가 있다',()=>{
  execFileSync(process.execPath,['scripts/package-site.cjs'],{stdio:'ignore'});
  const html=read('dist/index.html');
  const site='https://seoulav.github.io/rtcom-configurator/';
  for(const key of ['og:title','og:description','og:image','og:url','twitter:card'])assert.ok(html.includes(`"${key}"`),`첫 화면에 ${key} 없음`);
  assert.ok(html.includes(`content="${site}output/design/assets/share/site.jpg"`));
  assert.deepEqual(jpegSize('dist/output/design/assets/share/site.jpg'),{width:1200,height:630});
});

test('0.272: 제품 상세·시리즈 상세 머리에 "링크 공유" 버튼이 있고 공유 주소(0.273부터 product-<id>.html)를 복사한다',()=>{
  const source=read('src/products.js');
  assert.match(source,/data-share-link="\$\{esc\(item\.id\)\}"/,'링크 공유 버튼');
  assert.equal((source.match(/share:shareButton\(item\)/g)||[]).length,2,'제품 상세와 시리즈 상세 두 곳');
  assert.match(source,/new URL\(`product-\$\{id\}\.html`,document\.baseURI\)/,'공유 주소는 product-<id>.html');
  assert.match(source,/function shareProductLink\(/);
  assert.match(source,/navigator\.share/,'휴대폰은 기기 공유 창을 연다');
});

test('0.273: 제품마다 product-<id>.html(구성기·제품정보 앱 전체 + 그 제품의 미리보기 정보)이 있어 주소창 주소를 붙여도 제품 미리보기가 나온다',()=>{
  execFileSync(process.execPath,['scripts/package-site.cjs'],{stdio:'ignore'});
  const site='https://seoulav.github.io/rtcom-configurator/';
  const index=JSON.parse(read('data/products/index.json'));
  const template=read('dist/index.html');
  const bodyOf=html=>html.slice(html.indexOf('</head>'));
  for(const item of index.products){
    const html=read(`dist/product-${item.id}.html`);
    const meta=key=>{const found=html.match(new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`));assert.ok(found,`${item.id} ${key} 없음`);return unescapeHtml(found[1])};
    assert.equal((html.match(/<title>/g)||[]).length,1,`${item.id} title은 하나`);
    assert.equal((html.match(/property="og:title"/g)||[]).length,1,`${item.id} og:title은 하나(첫 화면 태그가 남으면 안 됨)`);
    assert.equal(html.match(/<title>([^<]*)<\/title>/)[1],`${item.productName} | RTCOM 제품정보`.replace(/&/g,'&amp;'));
    assert.equal(meta('og:title'),`${item.productName} | RTCOM 제품정보`);
    assert.equal(meta('og:url'),`${site}product-${item.id}.html`,`${item.id} og:url은 이 페이지 주소`);
    assert.equal(meta('og:image'),`${site}output/design/assets/share/${item.id}.jpg`);
    assert.ok(meta('og:description').length>=10);
    // 앱은 그대로: 본문(스크립트·화면 뼈대)이 첫 화면과 같고, # 없이 열면 제품 상세가 열리도록 해시를 붙이는 한 줄만 head에 더해진다.
    assert.equal(bodyOf(html),bodyOf(template),`${item.id} 본문이 index.html과 같아야 함`);
    assert.ok(html.includes(`if(!location.hash)history.replaceState(null,"",location.pathname+location.search+"#products/${item.id}")`));
    // 같은 폴더(dist 바로 아래)에 있어야 src/·data/ 같은 상대 경로가 그대로 풀린다.
    assert.ok(fs.existsSync('dist/src/app.js')&&fs.existsSync('dist/src/products.js')&&fs.existsSync(`dist/product-${item.id}.html`));
  }
  // 첫 화면 index.html은 사이트 기본 미리보기를 유지한다.
  assert.match(template,/property="og:title" content="RTCOM Configurator \| 알티컴 제품정보"/);
  // 요청한 제품: 주소창 주소를 붙여도 HD-18U(108U)로 보여야 한다.
  assert.match(read('dist/product-hd-108u.html'),/<meta property="og:title" content="HD-18U\(108U\) \| RTCOM 제품정보">/);
});

test('0.273: 제품 상세를 열면 주소창을 product-<id>.html로 맞추고 다른 화면이면 첫 화면 주소로 되돌리며, index.html 모양이 바뀌면 빌드가 멈춘다',()=>{
  const source=read('src/products.js');
  assert.match(source,/function syncProductAddress\(productId\)/);
  assert.match(source,/history\.replaceState\(window\.history\.state,'',`\$\{wanted\}\$\{location\.search\}\$\{location\.hash\}`\)/,'# 뒤와 기존 기록 상태를 그대로 둔다');
  assert.match(source,/if\(!state\.products\|\|!state\.id\)\{syncProductAddress\(null\);document\.title=homeTitle\}/,'제품 상세가 아니면 첫 화면 주소로');
  assert.match(source,/if\(route\(\)\.id!==state\.id\)return;\n\s*syncProductAddress\(state\.id\)/,'제품 정보를 불러온 뒤(유효한 id일 때만) 제품 주소로');
  assert.match(source,/window\.addEventListener\('popstate',\(\)=>setTimeout\(\(\)=>\{if\(location\.hash!==lastShownHash\)show\(route\(\)\)\},0\)\)/,'파일 이름까지 달라지는 뒤로·앞으로 가기는 popstate로 화면을 맞춘다(hashchange가 오지 않음)');
  const {productPageHtml}=require('../scripts/build-share-pages.cjs');
  assert.throws(()=>productPageHtml('<html><head></head><body></body></html>',{id:'x',productName:'X',description:'설명 설명 설명 설명'}),/head 형식/);
});

test('0.274: Signal Flow가 있는 모든 단일 제품에 크게 보기, 확대 창은 보이는 그림(SPX-R6 TX/RX)을 복사',()=>{
  const src=read('src/products.js');
  assert.match(src,/const withFlowZoom=diagram=>!diagram\|\|diagram\.includes\('data-flow-zoom'\)\|\|!diagram\.includes\('rt-pg-svg-wrap'\)\?diagram:FLOW_ZOOM_BAR\+diagram;/,'이미 버튼이 있는 그림(PSU·PSE·MR4S)은 한 번만');
  assert.match(src,/<span class="rt-pg-idx">03<\/span>Signal Flow<\/h2>\$\{withFlowZoom\(diagram\)\}/);
  assert.match(src,/const svg=\[\.\.\.\(section\?\.querySelectorAll\('\.rt-pg-svg-wrap svg'\)\|\|\[\]\)\]\.find\(shown\);/,'숨긴 쪽(hidden) 그림은 건너뛴다');
  assert.match(src,/const legend=\[\.\.\.\(section\?\.querySelectorAll\('\.rt-pg-legend'\)\|\|\[\]\)\]\.find\(shown\);/);
});

test('0.275: Pages 배포는 만들기(build)와 배포(deploy) 두 작업으로 나눈다(업로드 직후 조회 0개 실패 방지)',()=>{
  const wf=read('.github/workflows/pages.yml');
  assert.match(wf,/\n  build:\n/);
  assert.match(wf,/\n  deploy:\n    needs: build\n/);
  const build=wf.slice(wf.indexOf('\n  build:'),wf.indexOf('\n  deploy:'));
  assert.ok(build.includes('actions/upload-pages-artifact@')&&!build.includes('actions/deploy-pages@'),'업로드는 build 작업에만');
  assert.ok(wf.slice(wf.indexOf('\n  deploy:')).includes('actions/deploy-pages@'),'배포는 deploy 작업에만');
});

test('0.279 제품 링크 주소는 product-<id>.html#products/<id>이고 눌러서 이동·탭 제목이 제품 이름이다', () => {
  const products = read('src/products.js'), app = read('src/app.js'), ai = read('src/ai-search.js'), index = read('index.html');
  // 길게 눌러 복사·새 탭 열기 때도 카카오톡 미리보기에 제품이 나오도록 href가 제품 파일 주소여야 한다(# 뒤만 있는 주소는 수집기에 전달되지 않는다).
  assert.match(products, /class="rt-pg-gridcard" href="product-\$\{item\.id\}\.html#products\/\$\{item\.id\}" data-product-link="\$\{item\.id\}"/);
  assert.match(products, /<a href="product-\$\{link\.target\}\.html#products\/\$\{link\.target\}" data-product-link="\$\{link\.target\}">/);
  assert.match(app, /class="rt-rel-card" href="product-\$\{esc\(item\.id\)\}\.html#products\/\$\{esc\(item\.id\)\}" data-product-link="\$\{esc\(item\.id\)\}"/);
  assert.match(ai, /class="rt-ai-product" href="product-\$\{id\}\.html#products\/\$\{id\}" data-product-link="\$\{id\}"/);
  // 그냥 누르면 같은 화면 안에서 이동(보조키·가운데 버튼·새 탭 대상은 브라우저 기본 동작).
  assert.match(products, /closest\?\.\('a\[data-product-link\]'\)/);
  assert.match(products, /event\.button!==0\|\|event\.metaKey\|\|event\.ctrlKey\|\|event\.shiftKey\|\|event\.altKey/);
  assert.match(products, /location\.hash=`#products\/\$\{link\.dataset\.productLink\}`/);
  // 어디에도 # 뒤만 있는 제품 링크(href="#products/<id>")를 새로 만들지 않는다(시리즈 안내 링크 #products/vdm·xdm 등은 제외).
  for (const [name, source] of [['products', products], ['app', app], ['ai', ai]]) {
    const bare = [...source.matchAll(/href="#products\/(\$\{[^}]*\}|[a-z0-9-]+)"/g)].map(match => match[1]);
    assert.deepEqual(bare.filter(id => id.startsWith('${')), [], `${name}: 제품 링크가 # 주소만 쓰면 카카오톡 미리보기에 제품이 나오지 않음`);
  }
  // 탭 제목: 상세는 "제품명 | RTCOM 제품정보", 그 밖은 첫 화면 제목(index.html의 제목과 같은 값).
  assert.match(products, /const productTitle=name=>`\$\{name\} \| RTCOM 제품정보`/);
  assert.match(products, /document\.title=productTitle\(item\.productName\|\|item\.model\|\|state\.id\)/);
  const homeTitle = products.match(/\?'([^']+)':document\.title;/)[1];
  assert.equal(index.match(/<title>([^<]*)<\/title>/)[1], homeTitle, '첫 화면 제목과 복귀 제목이 같아야 함');
});

test('0.280: HEXA-01은 매뉴얼 Rev.02 값 기준·로고 없는 평면 그림·작성자 정보를 지운 매뉴얼 사본만 공개하고 소개서 PDF는 공개하지 않는다',()=>{
  const p=JSON.parse(read('data/products/hexa-01.json'));
  assert.equal(p.group,'distribution');
  assert.equal(p.model,'HEXA-01');
  const spec=name=>p.specifications.find(row=>row.name===name);
  // 소개서(KV.03)와 값이 다르면 매뉴얼 Rev.02를 따른다(사용자 결정 2026-12-22).
  assert.equal(spec('HDMI 규격').value,'HDMI 1.3');
  assert.equal(spec('데이터 전송 속도').value,'2.25');
  assert.equal(spec('크기(W×D×H)').value,'120×113×38');
  assert.equal(spec('무게').value,'0.46');
  assert.equal(spec('동작 온도').value,'10~40');
  const text=JSON.stringify([p.features,p.specifications,p.io,p.overview]);
  assert.ok(!/6\.75|3D|HDMI 1\.4|3kg|HS-88M/.test(text),'소개서에만 있거나 오기로 보이는 값은 화면 데이터에 쓰지 않는다');
  // 딥 스위치: 빨간 몸체, ON이 위, 1·2·3번.
  assert.equal(p.dipSwitch.count,3);
  assert.equal(p.dipSwitch.label,'딥 스위치','제목에 "전면"이 자동으로 붙으므로 라벨에는 넣지 않는다');
  assert.match(read('src/products.js'),/const hzInValue=\/\\d\{2\}\\s\*Hz\/i\.test\(value\)/,'해상도 문구에 주사율을 두 번 붙이지 않는다');
  assert.equal(p.dipSwitch.color,'red');
  assert.equal(p.dipSwitch.onUp,true);
  assert.deepEqual(p.dipSwitch.rows.map(row=>row.n),[1,2,3]);
  // 단자 지도: 전면 6개·후면 5개, 그림에는 다른 회사 로고(Digital Extender) 글자가 없다.
  assert.deepEqual(p.portMap.map(map=>map.items.length),[6,5]);
  assert.ok(!/Digital Extender/i.test(JSON.stringify(p)),'다른 회사 로고 이름은 화면 데이터에 없다');
  assert.ok(!/Digital Extender/i.test(read('scripts/tools/draw_hexa01_panels.cjs').replace(/^\/\/.*$/gm,'')),'그림 코드에는 로고를 그리지 않는다');
  for(const image of p.images)assert.ok(fs.existsSync(`output/design/assets/products/${image.file}`),image.file);
  // 공개 문서: 매뉴얼 한 개만. 소개서(KV.03)는 공개하지 않는다.
  assert.deepEqual(p.documents.map(doc=>[doc.type,doc.file]),[['Manual','hexa-01-manual.pdf']]);
  assert.ok(!fs.readdirSync('output/design/assets/docs').some(name=>/hexa/i.test(name)&&name!=='hexa-01-manual.pdf'),'소개서 PDF는 공개 폴더에 없다');
  const pdf=fs.readFileSync('output/design/assets/docs/hexa-01-manual.pdf').toString('latin1');
  assert.ok(!/XPuser|CHAMELEON|Microsoft.{0,4}Word|<x:xmpmeta/i.test(pdf),'매뉴얼 사본에는 작성자·제작 프로그램·XMP 정보가 없다');
  assert.ok(fs.existsSync('output/design/assets/share/hexa-01.jpg'),'공유 미리보기 이미지');
});
