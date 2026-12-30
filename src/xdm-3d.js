// Optional 3D view. Configurator placements remain the only source of truth.
globalThis.Rt3D = (() => {
  const base = 'output/design/assets/3d/';
  let runtimePromise;
  const loadRuntime = () => runtimePromise ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = base + 'runtime.min.js';
    script.onload = () => globalThis.XdmKit ? resolve(XdmKit) : reject(new Error('3D 실행 파일 오류'));
    script.onerror = () => reject(new Error('3D 실행 파일을 받지 못했습니다.'));
    document.head.append(script);
  });
  const loadJson = async file => {
    const response = await fetch(base + file);
    if (!response.ok) throw new Error('3D 슬롯 자료를 받지 못했습니다.');
    return response.json();
  };
  async function open({model, frameFamily, expectedSlots, variant, coverLayout, placements = {}, host, expand, initialSlot, describe, install, onSlot, onClose, onMount, choices = [], onVariant}) {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL 2를 사용할 수 없습니다.');
    if(frameFamily){
      const manifest=await loadJson('models/manifest.json');
      const frame=manifest[frameFamily.toLowerCase()]?.variants.find(v=>v.kind==='frame'&&v.label===model);
      if(!frame)throw new Error('본체 모형을 찾을 수 없습니다.');
      coverLayout=frame.slots;
      variant={...frame,slots:undefined};
    }
    const [kit, spec] = await Promise.all([loadRuntime(), variant?.slots ? loadJson(variant.slots) : variant ? null : loadJson(model==='XDM-36'?'slots.json':'models/slots/'+model.toLowerCase()+'.json')]);
    const {T, OrbitControls, decode, light, legend} = kit;
    if (spec && spec.model !== model) throw new Error('모형과 슬롯 자료의 모델이 다릅니다.');
    const panel = document.createElement(host?'section':'dialog');
    panel.className = 'rt-three-panel';
    panel.setAttribute('aria-label', model + ' 3D 보기');
    panel.innerHTML = '<header><strong></strong><nav><button type="button" data-view="front">앞면</button><button type="button" data-view="back">뒷면</button><button type="button" data-view="reset">처음 위치</button><button type="button" data-three-undo>실행 취소</button><button type="button" data-three-redo>다시 실행</button><button type="button" data-three-close>2D로 돌아가기</button></nav></header><div class="rt-three-stage"></div><p class="rt-three-hint">끌어서 회전 · 휠 또는 두 손가락으로 확대합니다.</p><div class="rt-three-slots" aria-label="3D 슬롯 선택"></div><p class="rt-three-status" role="status">3D 모형을 불러오는 중…</p><progress class="rt-three-progress" max="100" aria-label="3D 모형 다운로드 진행"></progress>';
    panel.querySelector('strong').textContent = model + ' 3D 보기';
    if(!spec){panel.querySelector('[data-three-undo]').remove();panel.querySelector('[data-three-redo]').remove();panel.querySelector('[data-three-close]').textContent=frameFamily?'구성기로 돌아가기':'제품 화면으로 돌아가기'}
    if(choices.length>1){
      const picker=document.createElement('select');picker.className='rt-three-variant';picker.disabled=true;picker.setAttribute('aria-label','3D 모형 선택');
      for(const kind of ['frame','card','unit']){
        const items=choices.filter(choice=>choice.kind===kind);
        if(!items.length)continue;
        const group=document.createElement('optgroup');group.label=kind==='frame'?'본체':kind==='card'?'카드':'기기';
        for(const choice of items){const option=document.createElement('option');option.value=choice.key;option.textContent=choice.label;option.selected=choice.key===variant.key;group.append(option)}
        picker.append(group);
      }
      picker.onchange=()=>onVariant?.(picker.value);
      panel.querySelector('header').append(picker);
    }
    const opener=document.activeElement;
    if(host){
      panel.classList.add('rt-three-inline');
      const large=panel.querySelector('[data-three-close]');
      large.removeAttribute('data-three-close');large.textContent='확대';large.onclick=expand;
      panel.querySelector('strong').hidden=true;
      host.append(panel);
    }else{
      document.getElementById('rtcom-design').append(panel);
      panel.showModal();
      panel.oncancel=e=>{e.preventDefault();close()};
    }
    const stage = panel.querySelector('.rt-three-stage'), status = panel.querySelector('.rt-three-status'), progress=panel.querySelector('.rt-three-progress');
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, .003, 12);
    let fitWidth=.2413,fitHeight=.1996,fitDepth=.20;
    let renderer, controls, touchTimer, outline, selected, ready=false;
    try {
      renderer = new T.WebGLRenderer({antialias:true, alpha:true});
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
      stage.append(renderer.domElement);
      controls = new OrbitControls(camera, renderer.domElement);
      const canvas=renderer.domElement;
      const lock=()=>{
        canvas.style.touchAction='pan-y';
        controls.enabled=true;
      };
      lock();
      canvas.addEventListener('pointerdown',e=>{
        if(e.pointerType==='touch')controls.enabled=canvas.style.touchAction==='none';
        else controls.enabled=true;
      },true);
      canvas.addEventListener('click',e=>{
        if(e.pointerType==='touch'){
          canvas.style.touchAction='none';controls.enabled=true;
          clearTimeout(touchTimer);touchTimer=setTimeout(lock,3500);
        }
      });
      canvas.addEventListener('pointerup',()=>{if(canvas.style.touchAction==='none'){clearTimeout(touchTimer);touchTimer=setTimeout(lock,3500)}});
      panel.querySelector('.rt-three-hint').textContent='끌어서 회전 · 터치 화면에서는 한 번 누른 뒤 조작하세요.';
      controls.target.set(0, 0, -.194); controls.minDistance=.34; controls.maxDistance=4; controls.enablePan=false;
      light(scene);
    } catch (error) { controls?.dispose(); renderer?.dispose(); panel.remove(); onClose?.(); throw error; }
    const cache = new Map(), fitted = new Map(), targets = [];
    let closed=false, pending=0, pose='reset', syncQueue=Promise.resolve(), pickPlane=null, pickMaterial=null;
    const draw=()=>{if(!pending&&!closed)pending=requestAnimationFrame(()=>{pending=0;renderer.render(scene,camera)})};
    controls.addEventListener('change',draw);
    function view(id) {
      pose=id;if(outline)outline.visible=id!=='front';
      const tilt=id==='reset';
      const dist=fitDepth+Math.max(fitWidth/camera.aspect,fitHeight)/Math.tan(Math.PI/12)*(tilt?1.34:1.12);
      const axis=new T.Vector3(tilt?.26:0,tilt?.16:0,id==='front'?1:-1).normalize();
      camera.position.copy(controls.target).addScaledVector(axis,dist); controls.update();
      panel.querySelectorAll('[data-view]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.view===id)));
      draw();
    }
    const resize=()=>{if(closed)return;camera.aspect=Math.max(1,stage.clientWidth)/Math.max(1,stage.clientHeight);camera.updateProjectionMatrix();renderer.setSize(stage.clientWidth,stage.clientHeight,false);view(pose)};
    const observer=new ResizeObserver(resize);observer.observe(stage);
    const modelFile=file=>{
      if(!cache.has(file))cache.set(file,(async()=>{
        const response=await fetch(base+file);
        if(!response.ok)throw new Error('3D 모형 파일을 받지 못했습니다.');
        progress.hidden=false;progress.removeAttribute('value');status.textContent='3D 모형을 불러오는 중…';
        const total=Number(response.headers.get('content-length'))||0;
        if(!response.body||!total)return decode(await response.arrayBuffer());
        const reader=response.body.getReader(),chunks=[];let received=0;
        while(true){const {done,value}=await reader.read();if(done)break;chunks.push(value);received+=value.byteLength;if(!closed){progress.value=Math.min(100,received/total*100);status.textContent=`3D 모형을 불러오는 중… ${Math.min(100,Math.round(received/total*100))}%`}}
        const bytes=new Uint8Array(received);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
        return decode(bytes.buffer);
      })());
      return cache.get(file);
    };
    const disposeMark=mark=>mark?.traverse(node=>{node.geometry?.dispose();if(node.material)for(const m of [].concat(node.material)){m.map?.dispose();m.dispose()}});
    const reduce=matchMedia('(prefers-reduced-motion: reduce)');
    let skipMotion=false;
    const slide=(object,slot,insert)=>new Promise(resolve=>{
      const start=performance.now();
      function frame(now){
        if(closed)return resolve();
        const t=reduce.matches||skipMotion?1:Math.min(1,(now-start)/320),u=t*t*(3-2*t);
        object.position.fromArray(slot.position).addScaledVector(new T.Vector3(...spec.withdraw),insert?1-u:u);draw();
        if(t<1)requestAnimationFrame(frame);else resolve();
      }
      frame(start);
    });
    // Slot coordinates are in metres. Fit across the short axis of each
    // bank only, never across a fixed plate between two banks.
    function coverFor(template,layout,slot){
      const cover=template.clone();
      const axis=slot.rotation[2]?1:0;
      const distances=layout.slots.filter(other=>other!==slot&&other.position[1-axis]===slot.position[1-axis])
        .map(other=>Math.abs(other.position[axis]-slot.position[axis]));
      const pitch=Math.min(...distances);
      const family=layout.model.split('-')[0];
      const width={XDM:.022130024,SPX:.0183,VDM:.0253}[family];
      // VDM/SPX have solid rails between openings. Preserve round screws
      // and the supplied scale instead of stretching plates over the rails.
      const scale=slot.scale||[1,1,1];
      const span=family==='XDM'?pitch:Math.min(pitch,width*scale[0]+.0009);
      cover.scale.x*=span/width;
      // Include the rim around the opening, without crossing adjacent banks.
      const lengthScale={'XDM-12':.213/.20716,'VDM-16X':.2222/.145};
      cover.scale.y*=lengthScale[layout.model]??(family==='XDM'?1:scale[1]*1.012);
      cover.rotation.set(...slot.rotation);
      cover.position.fromArray(slot.position);
      return cover;
    }
    async function apply(placementsNow) {
      if(closed||!spec)return;
      const next=placementsNow;
      skipMotion=spec.slots.filter(s=>fitted.get(s.id)?.id!==(next[s.id]||'BLANK')).length>1;
      for(const slot of spec.slots){
        if(closed)return;
        const id=next[slot.id]||'BLANK', old=fitted.get(slot.id);
        if(old?.id===id)continue;
        if(old){if(old.id!=='BLANK')await slide(old.object,slot,false);if(closed)return;scene.remove(old.object);disposeMark(old.mark);fitted.delete(slot.id)}
        const file=spec.cards[id]?.file;
        if(!file||!slot.allowed.includes(id))throw new Error('슬롯과 카드 모형이 일치하지 않습니다.');
        const template=await modelFile(file);
        if(closed)return;
        if(id==='BLANK'){
          const object=coverFor(template,spec,slot);
          scene.add(object);fitted.set(slot.id,{id,object});continue;
        }
        const object=template.clone();
        const mark=legend(slot,id);if(mark)object.add(mark);
        object.rotation.set(...slot.rotation);scene.add(object);if(ready)await slide(object,slot,true);else object.position.fromArray(slot.position);
        if(closed)return;
        fitted.set(slot.id,{id,object,mark});
      }

      status.textContent='현재 카드 구성을 표시합니다.';progress.hidden=true;draw();
    }
    function sync(placementsNow){
      skipMotion=true;
      currentPlacements=placementsNow;updateControls(placementsNow);
      const snapshot={...placementsNow};
      panel.setAttribute("aria-busy","true");
      const job=syncQueue.catch(()=>{}).then(()=>job===syncQueue?apply(snapshot):undefined);
      syncQueue=job;
      job.then(()=>{if(job===syncQueue)panel.removeAttribute("aria-busy")},()=>{});
      return syncQueue;
    }
    const slots=panel.querySelector('.rt-three-slots');
    function updateControls(current){
      if(!spec)return;
      const count=spec.slots.filter(s=>current[s.id]).length;
      panel.querySelector('strong').textContent=model+' · 장착 '+count+' / '+spec.slots.length;
      for(const button of slots.querySelectorAll('[data-three-slot]')){
        const id=button.dataset.threeSlot;
        button.setAttribute('aria-pressed',String(id===selected.id));
        button.classList.toggle('occupied',!!current[id]);
        button.setAttribute('aria-label',button.dataset.label+' · '+(current[id]||'비어 있음'));
      }
      slots.querySelector('[data-eject]').disabled=!ready||!current[selected.id];
      slots.querySelectorAll('[data-install]').forEach(b=>b.setAttribute('aria-pressed',String(current[selected.id]===b.dataset.install)));
    }
    let currentPlacements=placements;
    function select(slot){
      selected=slot;
      outline.position.fromArray(slot.position);outline.position.z-=.003;outline.rotation.set(...slot.rotation);
      slots.querySelector('h3').textContent=slot.label;
      const choices=slots.querySelector('.rt-three-options');
      choices.replaceChildren();
      for(const id of slot.allowed){
        const b=document.createElement('button');b.type='button';b.dataset.install=id;b.disabled=!ready;
        const label=document.createElement('b');label.textContent=id;
        b.append(label,document.createTextNode(describe(id)));
        b.onclick=()=>{if(ready&&currentPlacements[slot.id]!==id)install(slot.id,id)};
        choices.append(b);
      }
      updateControls(currentPlacements);draw();
    }
    if(spec){
      panel.classList.add('rt-three-config');
      slots.innerHTML='<h2>슬롯 선택</h2>';
      const ray=new T.Raycaster(),plane=pickPlane=new T.PlaneGeometry(spec.pitch||.022,spec.slotHeight||.2067),invisible=pickMaterial=new T.MeshBasicMaterial({visible:false});
      outline=new T.Group();
      const w=plane.parameters.width,h=plane.parameters.height;
      const blue=new T.MeshBasicMaterial({color:0x1684ff,depthTest:false,side:T.DoubleSide});
      for(const sign of [-1,1]){
        for(const vertical of [true,false]){
          const edge=new T.Mesh(new T.PlaneGeometry(vertical?.003:w,vertical?h:.003),blue);
          edge.position.set(vertical?sign*w/2:0,vertical?0:sign*h/2,0);
          edge.renderOrder=999;outline.add(edge);
        }
      }
      scene.add(outline);
      for(const dir of ['input','output']){
        const row=document.createElement('div');slots.append(dir==='input'?'입력 ':'출력 ');
        for(const slot of spec.slots.filter(s=>s.dir===dir)){
          const button=document.createElement('button');button.type='button';button.dataset.threeSlot=slot.id;button.dataset.label=slot.label;button.textContent=slot.id.split('-')[1];
          button.onclick=()=>{view('back');select(slot);onSlot?.(slot.id)};row.append(button);
          const target=new T.Mesh(plane,invisible);target.position.fromArray(slot.position);target.position.z-=.002;target.rotation.set(...slot.rotation);target.userData.slot=slot;scene.add(target);targets.push(target);
        }
        panel.querySelector('.rt-three-slots').append(row);
      }
      slots.insertAdjacentHTML('beforeend','<section><h3></h3><button type="button" data-eject>카드 빼기</button></section><div class="rt-three-options"></div>');
      slots.querySelector('[data-eject]').onclick=()=>{if(ready)install(selected.id,null)};
      select(spec.slots.find(s=>s.id===initialSlot)||spec.slots[0]);
      let down;
      renderer.domElement.onpointerdown=e=>{down=[e.clientX,e.clientY,e.pointerId]};
      renderer.domElement.onpointerup=e=>{
        if(!down||down[2]!==e.pointerId||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
        const rect=stage.getBoundingClientRect();
        ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera);
        const hit=ray.intersectObjects(targets,false)[0];if(hit){const slot=hit.object.userData.slot;select(slot);onSlot?.(slot.id)}
      };
    }
    function close(){
      if(closed)return;closed=true;observer.disconnect();if(pending)cancelAnimationFrame(pending);controls.dispose();
      clearTimeout(touchTimer);disposeMark(outline);
      fitted.forEach(entry=>disposeMark(entry.mark));pickPlane?.dispose();pickMaterial?.dispose();
      cache.forEach(p=>p.then(object=>object.traverse(node=>{node.geometry?.dispose();if(node.material)for(const m of [].concat(node.material)){m.map?.dispose();m.dispose()}})).catch(()=>{}));
      renderer.dispose();renderer.forceContextLoss?.();panel.remove();onClose?.();if(!host&&opener?.isConnected)opener.focus({preventScroll:true});
    }
    if(!host)panel.querySelector('[data-three-close]').onclick=close;
    if(spec){panel.querySelector('[data-three-undo]').onclick=()=>document.querySelector('#rtcom-design [data-tool="undo"]')?.click();
    panel.querySelector('[data-three-redo]').onclick=()=>document.querySelector('#rtcom-design [data-tool="redo"]')?.click()}
    panel.querySelectorAll('[data-view]').forEach(button=>button.onclick=()=>view(button.dataset.view));
    renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();if(!closed){close();window.alert('WebGL 연결이 끊겨 3D 보기를 종료했습니다.')}});
    onMount?.({close});
    if(closed)return {close,sync,get closed(){return closed}};
    try{
      const frame=await modelFile(variant?.glb||spec.frame);
      if(closed)return {close,sync,get closed(){return closed}};
      let bodyOnly=false,unsupported=false;
      // Appearance-only frames have no verified openings.
      if(coverLayout){
        const layout=await loadJson(coverLayout);
        if(closed)return {close,sync,get closed(){return closed}};
        unsupported=layout.slots.some(slot=>placements[slot.id]&&!slot.allowed.includes(placements[slot.id]));
        const matches=!unsupported&&layout.model===model&&layout.slots.length&&(!expectedSlots||
          (layout.slots.length===expectedSlots.length&&layout.slots.every((slot,i)=>
            slot.id===expectedSlots[i].id&&slot.dir===expectedSlots[i].dir)));
        if(matches){
          for(const slot of layout.slots){
            const id=placements[slot.id]||'BLANK';
            const template=await modelFile(layout.cards[id].file);
            if(closed)return {close,sync,get closed(){return closed}};
            if(id==='BLANK')scene.add(coverFor(template,layout,slot));
            else{
              const card=template.clone();
              card.position.fromArray(slot.position);
              card.rotation.set(...slot.rotation);
              if(slot.scale)card.scale.multiply(new T.Vector3(...slot.scale));
              if(model==='VDM-16X')card.scale.y*=.2222/(.145*slot.scale[1]);
              scene.add(card);
            }
          }
        }else bodyOnly=true;
      }
      scene.add(frame);
      {
        const box=new T.Box3().setFromObject(frame),size=box.getSize(new T.Vector3());
        if(!box.isEmpty()){
          controls.target.copy(box.getCenter(new T.Vector3()));
          fitWidth=Math.max(size.x/2,.008);fitHeight=Math.max(size.y/2,.008);fitDepth=Math.max(size.z/2,.008);
          controls.minDistance=Math.max(.01,Math.min(size.x,size.y,size.z)/3);
          controls.maxDistance=Math.max(2,size.length()*10);
          // Keep the thin cover face distinct from its backing at full-frame distance.
          if(coverLayout&&model==='XDM-216')camera.near=.03;
          camera.far=Math.max(12,size.length()*20);camera.updateProjectionMatrix();
        }
      }
      if(variant?.notice){const note=document.createElement('p');note.className='rt-three-notice';note.textContent=variant.notice;stage.after(note)}
      resize();if(spec){await sync(placements);ready=true;slots.querySelectorAll('[data-install]').forEach(b=>b.disabled=false);updateControls(currentPlacements);}else {status.textContent=unsupported?'슬롯 자료와 맞지 않는 카드가 있어 본체만 표시합니다.':bodyOnly&&expectedSlots?'슬롯 배치를 확인할 수 없어 본체만 표시합니다.':'모형을 표시합니다.';progress.hidden=true}
      panel.querySelector('.rt-three-variant')?.removeAttribute('disabled');
      return {close,sync,get closed(){return closed}};
    }catch(error){close();throw error}
  }
  return {open};
})();
