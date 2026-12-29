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
  async function open({model, variant, placements = {}, onSlot, onClose, onMount, choices = [], onVariant}) {
    if (!document.createElement('canvas').getContext('webgl2')) throw new Error('WebGL 2를 사용할 수 없습니다.');
    const [kit, spec] = await Promise.all([loadRuntime(), variant?.slots ? loadJson(variant.slots) : model === 'XDM-36' ? loadJson('slots.json') : null]);
    const {T, OrbitControls, decode, light, legend} = kit;
    if (spec && spec.model !== model) throw new Error('모형과 슬롯 자료의 모델이 다릅니다.');
    const panel = document.createElement('section');
    panel.className = 'rt-three-panel';
    panel.setAttribute('aria-label', model + ' 3D 보기');
    panel.innerHTML = '<header><strong></strong><nav><button type="button" data-view="front">앞면</button><button type="button" data-view="back">뒷면</button><button type="button" data-view="reset">처음 위치</button><button type="button" data-three-undo>실행 취소</button><button type="button" data-three-redo>다시 실행</button><button type="button" data-three-close>2D로 돌아가기</button></nav></header><div class="rt-three-stage"></div><p class="rt-three-hint">끌어서 회전 · 휠 또는 두 손가락으로 확대합니다.</p><div class="rt-three-slots" aria-label="3D 슬롯 선택"></div><p class="rt-three-status" role="status">3D 모형을 불러오는 중…</p><progress class="rt-three-progress" max="100" aria-label="3D 모형 다운로드 진행"></progress>';
    panel.querySelector('strong').textContent = model + ' 3D 보기';
    if(!spec){panel.querySelector('[data-three-undo]').remove();panel.querySelector('[data-three-redo]').remove();panel.querySelector('[data-three-close]').textContent='제품 화면으로 돌아가기'}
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
    document.getElementById('rtcom-design').append(panel);
    const stage = panel.querySelector('.rt-three-stage'), status = panel.querySelector('.rt-three-status'), progress=panel.querySelector('.rt-three-progress');
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(30, 1, .003, 12);
    let fitWidth=.2413,fitHeight=.1996,fitDepth=.20;
    let renderer, controls;
    try {
      renderer = new T.WebGLRenderer({antialias:true, alpha:true});
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
      stage.append(renderer.domElement);
      controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(0, 0, -.194); controls.minDistance=.34; controls.maxDistance=4; controls.enablePan=false;
      light(scene);
    } catch (error) { controls?.dispose(); renderer?.dispose(); panel.remove(); onClose?.(); throw error; }
    const cache = new Map(), fitted = new Map(), targets = [];
    let closed=false, pending=0, pose='reset', syncQueue=Promise.resolve(), pickPlane=null, pickMaterial=null;
    const draw=()=>{if(!pending&&!closed)pending=requestAnimationFrame(()=>{pending=0;renderer.render(scene,camera)})};
    controls.addEventListener('change',draw);
    function view(id) {
      pose=id;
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
    const slide=(object,slot,insert)=>new Promise(resolve=>{
      const start=performance.now();
      function frame(now){
        if(closed)return resolve();
        const t=reduce.matches?1:Math.min(1,(now-start)/320),u=t*t*(3-2*t);
        object.position.fromArray(slot.position).addScaledVector(new T.Vector3(...spec.withdraw),insert?1-u:u);draw();
        if(t<1)requestAnimationFrame(frame);else resolve();
      }
      frame(start);
    });
    async function apply(placementsNow) {
      if(closed||!spec)return;
      const next={...placementsNow};
      for(const slot of spec.slots){
        if(closed)return;
        const id=next[slot.id]||null, old=fitted.get(slot.id);
        if(old?.id===id)continue;
        if(old){await slide(old.object,slot,false);if(closed)return;scene.remove(old.object);disposeMark(old.mark);fitted.delete(slot.id)}
        if(id){
          const file=spec.cards[id]?.file;
          if(!file||!slot.allowed.includes(id))throw new Error('슬롯과 카드 모형이 일치하지 않습니다.');
          const object=(await modelFile(file)).clone();
          if(closed)return;
          const mark=legend(slot,id);if(mark)object.add(mark);
          object.rotation.set(...slot.rotation);scene.add(object);await slide(object,slot,true);
          if(closed)return;
          fitted.set(slot.id,{id,object,mark});
        }
      }
      panel.querySelectorAll('[data-three-slot]').forEach(button=>button.setAttribute('aria-label',button.dataset.label+' · '+(next[button.dataset.threeSlot]||'비어 있음')));
      status.textContent='현재 카드 구성을 표시합니다.';progress.hidden=true;draw();
    }
    function sync(placementsNow){
      const snapshot={...placementsNow};
      syncQueue=syncQueue.catch(()=>{}).then(()=>apply(snapshot));
      return syncQueue;
    }
    if(spec){
      const ray=new T.Raycaster(),plane=pickPlane=new T.PlaneGeometry(spec.pitch,spec.slotHeight),invisible=pickMaterial=new T.MeshBasicMaterial({visible:false});
      for(const dir of ['input','output']){
        const row=document.createElement('div');row.append(dir==='input'?'입력 ':'출력 ');
        for(const slot of spec.slots.filter(s=>s.dir===dir)){
          const button=document.createElement('button');button.type='button';button.dataset.threeSlot=slot.id;button.dataset.label=slot.label;button.textContent=slot.id.split('-')[1];
          button.onclick=()=>{view('back');onSlot?.(slot.id)};row.append(button);
          const target=new T.Mesh(plane,invisible);target.position.fromArray(slot.position);target.position.z-=.002;target.rotation.set(...slot.rotation);target.userData.slot=slot;scene.add(target);targets.push(target);
        }
        panel.querySelector('.rt-three-slots').append(row);
      }
      let down;
      renderer.domElement.onpointerdown=e=>{down=[e.clientX,e.clientY,e.pointerId]};
      renderer.domElement.onpointerup=e=>{
        if(!down||down[2]!==e.pointerId||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
        const rect=stage.getBoundingClientRect();
        ray.setFromCamera({x:2*(e.clientX-rect.left)/rect.width-1,y:1-2*(e.clientY-rect.top)/rect.height},camera);
        const hit=ray.intersectObjects(targets,false)[0];if(hit){view('back');onSlot?.(hit.object.userData.slot.id)}
      };
    }
    function close(){
      if(closed)return;closed=true;observer.disconnect();if(pending)cancelAnimationFrame(pending);controls.dispose();
      fitted.forEach(entry=>disposeMark(entry.mark));pickPlane?.dispose();pickMaterial?.dispose();
      cache.forEach(p=>p.then(object=>object.traverse(node=>{node.geometry?.dispose();if(node.material)for(const m of [].concat(node.material)){m.map?.dispose();m.dispose()}})).catch(()=>{}));
      renderer.dispose();renderer.forceContextLoss?.();panel.remove();onClose?.();
    }
    panel.querySelector('[data-three-close]').onclick=close;
    if(spec){panel.querySelector('[data-three-undo]').onclick=()=>document.querySelector('#rtcom-design [data-tool="undo"]')?.click();
    panel.querySelector('[data-three-redo]').onclick=()=>document.querySelector('#rtcom-design [data-tool="redo"]')?.click()}
    panel.querySelectorAll('[data-view]').forEach(button=>button.onclick=()=>view(button.dataset.view));
    renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();close()});
    onMount?.({close});
    if(closed)return {close,sync,get closed(){return closed}};
    try{
      const frame=await modelFile(variant?.glb||spec.frame);
      if(closed)return {close,sync,get closed(){return closed}};
      scene.add(frame);
      if(variant){
        const box=new T.Box3().setFromObject(frame),size=box.getSize(new T.Vector3());
        if(!box.isEmpty()){
          controls.target.copy(box.getCenter(new T.Vector3()));
          fitWidth=Math.max(size.x/2,.008);fitHeight=Math.max(size.y/2,.008);fitDepth=Math.max(size.z/2,.008);
          controls.minDistance=Math.max(.01,Math.min(size.x,size.y,size.z)/3);
          controls.maxDistance=Math.max(2,size.length()*10);
          camera.far=Math.max(12,size.length()*20);camera.updateProjectionMatrix();
        }
      }
      if(variant?.notice){const note=document.createElement('p');note.className='rt-three-notice';note.textContent=variant.notice;stage.after(note)}
      resize();if(spec)await sync(placements);else {status.textContent='모형을 표시합니다.';progress.hidden=true}
      panel.querySelector('.rt-three-variant')?.removeAttribute('disabled');
      return {close,sync,get closed(){return closed}};
    }catch(error){close();throw error}
  }
  return {open};
})();
