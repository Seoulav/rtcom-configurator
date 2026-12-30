
  (()=>{
    const root=document.getElementById('rtcom-design');
    const main=root.querySelector('.rt-main');
    // Touch browsers do not always keep :active during a press. Keep the same visual state until release or scrolling.
    let pressedCard=null,startPoint=null;
    const clearPressedCard=()=>{pressedCard?.classList.remove('rt-bounce-pressed');pressedCard=null;startPoint=null};
    root.addEventListener('touchstart',event=>{
      clearPressedCard();
      if(event.touches.length!==1)return;
      const choice=event.target.closest?.('.rt-card-choice');
      const card=choice?(choice.closest('.rt-card-choice-item')||choice):event.target.closest?.('.rt-pg-gridcard,.rt-cg-row[data-family],.rt-cg-row[data-model],.rt-palette-tile,.rt-rel-card');
      if(!card||card.classList.contains('rt-card-info-chip-dragging'))return;
      pressedCard=card;startPoint=[event.touches[0].clientX,event.touches[0].clientY];card.classList.add('rt-bounce-pressed');
    },{passive:true});
    root.addEventListener('touchmove',event=>{if(startPoint&&event.touches.length===1&&Math.hypot(event.touches[0].clientX-startPoint[0],event.touches[0].clientY-startPoint[1])>8)clearPressedCard()},{passive:true});
    window.addEventListener('touchend',clearPressedCard,{passive:true});
    window.addEventListener('touchcancel',clearPressedCard,{passive:true});
    const nav=root.querySelector('.rt-nav');
    const assets=Object.fromEntries([...root.querySelector('template').content.querySelectorAll('img')].map(x=>[x.dataset.family,x.src]));
    const families=RtCatalog;
    const labels=['제품군','프레임 선택','카드 슬롯','전송기','구성 검토','내보내기'];
    const currentSlots=()=>RtCore.slotsFor(state);
    let state=RtCore.initial();
    let threeViewer=null, threePending=null, threeOpening=false, threeScript=null;
    window.addEventListener('hashchange',()=>{if(location.hash.startsWith('#products')){threePending?.close();threeViewer?.close()}});
    function loadThreeViewer(){
      if(!threeScript)threeScript=new Promise((resolve,reject)=>{
        const script=document.createElement('script');
        script.src='src/xdm-3d.js';
        script.onload=()=>globalThis.Rt3D?resolve(Rt3D):reject(new Error('3D 보기 파일을 열지 못했습니다.'));
        script.onerror=()=>reject(new Error('3D 보기 파일을 열지 못했습니다.'));
        document.head.append(script);
      });
      return threeScript;
    }
    const threeFrames=['XDM-12','XDM-20','XDM-36','XDM-72'];
    const frameButton=model=>`<button type="button" class="rt-model-link" data-open-3d="${esc(model)}" aria-label="${esc(model)} 3D로 보기">3D로 보기</button>`;
    root.addEventListener('click',event=>{
      const button=event.target.closest('[data-open-3d]');
      if(button)openThreeViewer(button);
    });
    async function openThreeViewer(button){
      if(threeViewer||threeOpening)return;
      const model=button.getAttribute('data-open-3d'),step=state.step;
      const editable=step===2&&threeFrames.includes(model);
      const valid=()=>state.step===step&&!location.hash.startsWith('#products')&&
        model===(state.model||families[state.family]?.models[0]);
      threeOpening=true;
      button.disabled=true;
      try{
        const viewer=await loadThreeViewer();
        if(!valid())return;
        const opened=await viewer.open({model,frameFamily:editable?null:state.family,
          expectedSlots:step===2?currentSlots():null,
          placements:step===2?state.placements:{},initialSlot:state.slot,
          onSlot:id=>{state.slot=id},
          describe:id=>card(id)?.[1]||'블랭크 커버',
          install:(slot,id)=>{
            if(id==='BLANK'){
              state.placements[slot]=id;delete state.links[slot];state.slot=slot;syncPorts();changed();
            }else if(id)placeFromPalette(slot,id);
            else removeSlotCard(slot);
          },
          onMount:handle=>{if(!valid())handle.close();else threePending=handle},
          onClose:()=>{
            threePending=null;threeViewer=null;
            const trigger=main.querySelector('[data-open-3d]');
            if(trigger&&!location.hash.startsWith('#products')){trigger.disabled=false;trigger.focus({preventScroll:true})}
          }});
        threePending=null;
        if(opened.closed||!valid()){opened.close();return}
        threeViewer=opened;opened.valid=valid;opened.editable=editable;
        if(editable)await opened.sync(state.placements);
      }catch(error){window.alert(error.message+' 기존 2D 화면을 사용해 주세요.')}
      finally{threeOpening=false;const current=main.querySelector('[data-open-3d]');if(current)current.disabled=false}
    }
    let modalSlot=null;
    // 0.55→0.70: 카드 팝업의 카드별 수량(사용자 요청 "카드 선택 시 해당 카드마다 수량 기입해서 순차적으로 들어가게").
    // {카드 id: 수량}. 팝업을 열 때마다 비운다. "순서대로 장착"은 목록 순서(카드별 수량만큼)로 선택한 슬롯부터 같은 방향 빈 슬롯에 채운다.
    let modalQtys={};
    // 0.117(사용자 요청 2026-09-28 "연동되는 전송기들을 … 카드 선택시로 … 특정 컨버터를 선택할 수 있게끔"): 카드 팝업에서 카드마다 고른 연동 전송기(''=연결 안 함). 팝업을 열 때마다 비운다.
    let modalExt={},modalExtQty={};
    const qtySum=()=>Object.values(modalQtys).reduce((sum,n)=>sum+n,0);
    // 02 프레임 미리보기의 정면/후면 세그먼트(2-2). 상태 저장·실행 취소 대상이 아닌 순수 화면 토글이다.
    let previewSide='front';
    // 04 전송기 미리보기가 지금 보여주는 슬롯 id(2-2). previewSide와 같은 성격의 순수 화면 상태 — state에 없고 저장·실행 취소 대상이 아니다.
    // 가족·모델이 바뀌면 previewSide와 함께 null로 되돌리고, linksViewV4가 렌더링 때마다 현재 remote/hdmiExtend 목록에 없으면 첫 슬롯으로 다시 잡는다.
    let linkPreviewSlot=null;
    // 0.184 눌러서 옮기기(사용자 결정 2026-09-30 "눌러서 옮기기 권장안으로 해줘"): 터치 화면(마우스 없음)에서는 끌어 놓기가 안 되므로
    // 아래 카드 타일을 눌러 고른 뒤(tapCard) 같은 방향 슬롯을 누르면 장착하고, 장착한 카드의 팝업에서 "이동"을 누르면(tapMove) 옮길 슬롯을 눌러 이동한다.
    // previewSide처럼 순수 화면 상태라 저장·실행 취소 대상이 아니다. 마우스 화면은 그대로 끌어 놓기를 쓴다.
    let tapCard=null,tapMove=null;
    // 0.173(사용자 결정 2026-09-29 "추천A대로 진행해줘"): 03 카드 슬롯 안의 두 화면(① 카드 장착 / ② 신호 입력) 중 지금 보이는 쪽. previewSide와 같은 순수 화면 상태라 저장·실행 취소 대상이 아니다.
    let signalView=false;
    let changedSlot=null;
    // XDM 연동 전송기 정보(RTCom 종합 카탈로그 p.10~12). 키는 저장 파일·BOM에 쓰이는 전송기 이름과 같다.
    const extenderInfo={
      'XDM-CTR100 · TX':{model:'XDM-CTR100',role:'HDBaseT 3.0 송수신기 · 딥 스위치 TX 설정',image:'output/design/assets/extenders/xdm-ctr100.webp',specs:['4K/60 @ 4:4:4 · 최대 100m (S/FTP CAT6A 필수)','HDMI 입력·출력 각 1 · RS-232+ · 오디오 출력','전원: XDM-PSU로 공급 · CTR100 개별 전원 불필요 (매트릭스 카드 구성에서는 PSE 사용 불가)'],pair:'XDM-CIS100',page:10,recommended:true},
      'XDM-CTR100 · RX':{model:'XDM-CTR100',role:'HDBaseT 3.0 송수신기 · 딥 스위치 RX 설정',image:'output/design/assets/extenders/xdm-ctr100.webp',specs:['4K/60 @ 4:4:4 · 최대 100m (S/FTP CAT6A 필수)','HDMI 입력·출력 각 1 · RS-232+ · 오디오 출력','전원: XDM-PSU로 공급 · CTR100 개별 전원 불필요 (매트릭스 카드 구성에서는 PSE 사용 불가)'],pair:'XDM-COS100',page:10,recommended:true},
      'XDM-CT103':{model:'XDM-CT103',role:'HDBaseT 3.0 1 Gang 벽부형 송신기',image:'output/design/assets/extenders/xdm-ct103.webp',specs:['4K/60 @ 4:4:4 · 최대 100m (S/FTP CAT6A 필수)','HDMI 1 · 오디오 입력 1','XDM 슬롯 POE로 별도 전원 없이 사용'],pair:'XDM-CIS100',page:11},
      'XDM-CR103':{model:'XDM-CR103',role:'HDBaseT 3.0 1 Gang 벽부형 수신기',image:'output/design/assets/extenders/xdm-cr103.webp',specs:['4K/60 @ 4:4:4 · 최대 100m (S/FTP CAT6A 필수)','HDMI 1 · 오디오 1','XDM 슬롯 POE로 별도 전원 없이 사용'],pair:'XDM-COS100',page:11},
      'XDM-FT101':{model:'XDM-FT101',role:'4K 광 송신기',image:'output/design/assets/extenders/xdm-ft101.webp',specs:['4K/60 @ 4:4:4 · HDMI 2.0','싱글모드 2km · 멀티모드 300m (LC 1)','오디오 병합 · RS-232+'],pair:'XDM-FIS100',page:12,recommended:true},
      [RtCore.psePair]:{model:'CTR100 PSE + CTR100',role:'HDMI 연장 한 쌍 (HDBaseT 3.0)',images:['output/design/assets/extenders/xdm-ctr100-pse.webp','output/design/assets/extenders/xdm-ctr100.webp'],specs:['4K/60 @ 4:4:4 · 최대 100m (S/FTP CAT6A 필수)','전원: PSE 쪽에만 연결 · CTR100은 전원 불필요','두 제품 모두 딥 스위치로 TX/RX 설정'],page:10},
      'SPX-RX':{model:'SPX-RX',role:'CATx 수신기 (HDMI 2.0 · CEC)',specs:['4K/60 @ 4:4:4 · 18Gbps · HDCP 2.2','CATx 4K/60 최대 50m · 1080p 최대 60m','전원: 메인프레임이 CAT으로 공급(POC)'],recommended:true},
      // VDM 연동 전송기(사용자 확인 2026-09-26, 사양·사진: 알티컴 홈페이지 VDM EXTENDER 게시판)
      'CT104-U':{model:'CT104-U',role:'HDBaseT 4K 송신기 (HDMI + RS-232)',image:'output/design/assets/extenders/vdm-ct104-u.webp',specs:['4K/30 · 1080p/60 최대 100m (CAT5e/6)','HDMI 1.4 · RS-232 · HDCP','전원: DC 12V 1A 이상'],pair:'CIS4-U',recommended:true},
      'CR104-U':{model:'CR104-U',role:'HDBaseT 4K 수신기 (HDMI + RS-232)',image:'output/design/assets/extenders/vdm-cr104-u.webp',specs:['4K/30 · 1080p/60 최대 100m (CAT5e/6)','HDMI 1.4 · RS-232 · HDCP','전원: DC 12V 1A 이상'],pair:'COS4-U',recommended:true},
      'FT101-U':{model:'FT101-U',role:'HDMI 광 송신기 (오디오 · RS-232)',image:'output/design/assets/extenders/vdm-ft101-u.webp',specs:['4K/30 · 싱글모드 2km · 멀티모드 500m','HDMI 1.4 · 3.5mm 오디오 입력 · RS-232','전원: DC 12V 1A 이상'],pair:'FIS4-U',recommended:true},
      'FR101-U':{model:'FR101-U',role:'HDMI 광 수신기 (RS-232)',image:'output/design/assets/extenders/vdm-fr101-u.webp',specs:['4K/30 · 싱글모드 2km · 멀티모드 500m','HDMI 1.4 · 오디오 출력 · RS-232','전원: DC 12V 1A 이상'],pair:'FOS4-U',recommended:true},
      'XDM-FR101':{model:'XDM-FR101',role:'4K 광 수신기',image:'output/design/assets/extenders/xdm-fr101.webp',specs:['4K/60 @ 4:4:4 · HDMI 2.0','싱글모드 2km · 멀티모드 300m (LC 1)','오디오 추출 · RS-232+'],pair:'XDM-FOS100',page:12,recommended:true}
    };
    const vdmExtenderLineup=[
      {model:'CT104-U',role:'HDBaseT 4K 송신기',image:'output/design/assets/extenders/vdm-ct104-u.webp',pair:'CIS4-U',note:'CAT5e/6 최대 100m · DC 12V'},
      {model:'CR104-U',role:'HDBaseT 4K 수신기',image:'output/design/assets/extenders/vdm-cr104-u.webp',pair:'COS4-U',note:'CAT5e/6 최대 100m · DC 12V'},
      {model:'FT101-U',role:'HDMI 광 송신기',image:'output/design/assets/extenders/vdm-ft101-u.webp',pair:'FIS4-U',note:'싱글모드 2km · 멀티모드 500m · DC 12V'},
      {model:'FR101-U',role:'HDMI 광 수신기',image:'output/design/assets/extenders/vdm-fr101-u.webp',pair:'FOS4-U',note:'싱글모드 2km · 멀티모드 500m · DC 12V'}
    ];
    const extenderLineup=[
      {model:'XDM-CTR100',role:'HDBaseT 3.0 송수신기 (딥 스위치 TX/RX)',image:'output/design/assets/extenders/xdm-ctr100.webp',pair:'XDM-CIS100 · XDM-COS100',note:'딥 스위치로 TX/RX를 설정합니다. TX는 CIS100, RX는 COS100과 연동하며 이때는 XDM-PSU로 전원을 공급해 CTR100에 전원 어댑터가 필요 없습니다. PSE와 한 쌍이어도 전원 불필요',page:10},
      {model:'XDM-CTR100 PSE',role:'POE 전원 공급형 송수신기 (딥 스위치 TX/RX)',image:'output/design/assets/extenders/xdm-ctr100-pse.webp',pair:'XDM-CTR100 (HDMI 카드 연장 · 1:1 연장)',note:'CTR100과 한 쌍으로 쓰면 PSE 쪽에만 전원을 연결하고 CTR100은 전원이 필요 없습니다. HDMI 입력·출력 카드 연장에 사용하며, HDBaseT 카드(CIS100·COS100) 구성에는 사용할 수 없습니다.',page:10},
      {model:'XDM-PSU',role:'16채널 모듈형 전원 장치 (19인치 2U)',image:'output/design/assets/products/xdm-psu-front.webp',pair:'XDM-CIS100 · XDM-COS100 + XDM-CTR100',note:'CIS100·COS100에 연결한 CTR100에 전원을 공급합니다. CIS용 XDM-POH(TX 1대당 1개)와 COS용 XDM-PHX(COS100 출력 1포트당 1개) 모듈을 16칸에 꽂습니다.',source:'제조사 도면·구성도'},
      {model:'XDM-CT103',role:'1 Gang 벽부형 송신기',image:'output/design/assets/extenders/xdm-ct103.webp',pair:'XDM-CIS100',note:'XDM 슬롯 POE로 전원 공급',page:11},
      {model:'XDM-CR103',role:'1 Gang 벽부형 수신기',image:'output/design/assets/extenders/xdm-cr103.webp',pair:'XDM-COS100',note:'XDM 슬롯 POE로 전원 공급',page:11},
      {model:'XDM-FT101',role:'4K 광 송신기',image:'output/design/assets/extenders/xdm-ft101.webp',pair:'XDM-FIS100',note:'싱글모드 2km · 멀티모드 300m',page:12},
      {model:'XDM-FR101',role:'4K 광 수신기',image:'output/design/assets/extenders/xdm-fr101.webp',pair:'XDM-FOS100',note:'싱글모드 2km · 멀티모드 300m',page:12}
    ];
    const blankPlate='output/design/assets/cards/XDM-BLANK.webp';
    // SPX 카드·블랭크는 카탈로그 스캔에서 자른 임시 자산이다(고해상도 후면 사진을 받으면 교체).
    const blankPlates={XDM:blankPlate,SPX:'output/design/assets/cards/SPX-BLANK.webp',VDM:'output/design/assets/cards/VDM-BLANK.webp'};
    const photoCardFamilies=new Set(['XDM','SPX','VDM']);
    // 카드 판넬 가로:세로 비율(슬롯 모양). XDM 9.7, SPX 13.8, VDM 5.7
    const slotRatios={XDM:9.7,SPX:13.8,VDM:5.7};
    // VDM 후면 배치(매뉴얼 도면): 8X는 가로 보드 좌우, 16X~64X는 세로 보드 '입력 4 | 출력 4'를 단으로 쌓고, 80X 이상은 입력 위·출력 아래. 256X는 128X와 같은 랙 2대가 나란히 선다.
    // 열 수는 매뉴얼 후면 도면의 한 줄 보드 수다: 80X·128X는 11열(남는 칸은 제어 보드·빈칸), 180X는 15열, 256X는 랙 2대 × 11열.
    const vdmRacks={'VDM-8X':['h',1],'VDM-16X':['vs',4],'VDM-32X':['vs',4],'VDM-48X':['vs',4],'VDM-64X':['vs',4],'VDM-80X':['vt',11],'VDM-128X':['vt',11],'VDM-180X':['vt',15],'VDM-256X':['vt',11]};
    const frameFronts={'XDM-12':'output/design/assets/frames/xdm-12-front-art.webp','XDM-20':'output/design/assets/frames/xdm-20-front-art.webp','XDM-36':'output/design/assets/frames/xdm-36-front-art.webp','XDM-72':'output/design/assets/frames/xdm-72-front-art.webp','XDM-144':'output/design/assets/frames/xdm-144-front-art.webp','XDM-216':'output/design/assets/frames/xdm-216-front-art.webp','VDM-16X':'output/design/assets/frames/vdm-16x-front-art.webp','SPX-M810':'output/design/assets/frames/spx-m810-front-art.webp','SPX-M1620':'output/design/assets/frames/spx-m1620-front-art.webp','SPX-M3236':'output/design/assets/frames/spx-m3236-front-art.webp','SPX-M2472':'output/design/assets/frames/spx-m2472-front-art.webp','SPX-M24120':'output/design/assets/frames/spx-m24120-front-art.webp','VDM-48X':'output/design/assets/frames/vdm-48x-front-art.webp',
      // 0.135(사용자 요청 2026-09-29 "프레임 실물 이미지는 사용하지 말자 전부 그래픽이미지로 변경해줘"): 프레임 정면은 모두 평면 그림이다.
      // VDM(scripts/tools/draw_vdm_frames.cjs)은 매뉴얼 전면 선 도면(KV07 PDF pp.12–20)·VDM-16X 사진 배치, XDM·SPX(scripts/tools/draw_xdm_spx_front_frames.cjs)는 카탈로그 mm 크기와 예전 사진의 배치를 따른다.
      'VDM-8X':'output/design/assets/frames/vdm-8x-front-art.webp','VDM-32X':'output/design/assets/frames/vdm-32x-front-art.webp','VDM-64X':'output/design/assets/frames/vdm-64x-front-art.webp','VDM-80X':'output/design/assets/frames/vdm-80x-front-art.webp','VDM-128X':'output/design/assets/frames/vdm-128x-front-art.webp','VDM-180X':'output/design/assets/frames/vdm-180x-front-art.webp','VDM-256X':'output/design/assets/frames/vdm-256x-front-art.webp'};
    const frontDrawings=new Set(Object.keys(frameFronts));
    // 국문 매뉴얼(KV08) 후면 사진과 사진 속 입력·출력 카드 영역(사진 픽셀 좌표: 왼쪽, 위, 오른쪽, 아래). 카드 고정 나사 간격으로 측정했다.
    // 업체의 빈 프레임 후면 사진을 받으면 src와 좌표만 바꾼다.
    // 0.113: XDM·SPX 후면도 매뉴얼 사진 배치를 따라 그린 평면 그림(scripts/tools/draw_xdm_spx_rear_frames.cjs)을 쓴다. 좌표는 원래 사진 좌표를 그림 배율대로 늘린 값이다.
    const SPX_MANUAL='SPX 국문 사용자 매뉴얼(250805)',VDM_MANUAL='VDM 국문 매뉴얼 KV07';
    const rearPhotos={
      'XDM-12':{src:'output/design/assets/frames/xdm-12-rear-art.webp',page:8,kind:'그림',size:[2000,757],input:[27,109,998,404],output:[1019,109,1983,404]},
      'XDM-20':{src:'output/design/assets/frames/xdm-20-rear-art.webp',page:9,kind:'그림',size:[2000,1821],input:[46,152,537,1112],output:[1040,152,1562,1112]},
      'XDM-36':{src:'output/design/assets/frames/xdm-36-rear-art.webp',page:9,kind:'그림',size:[2000,1854],input:[40,150,947,1115],output:[947,150,1854,1115]},
      'XDM-72':{src:'output/design/assets/frames/xdm-72-rear-art.webp',page:10,kind:'그림',size:[1242,2000],input:[16,143,1155,752],output:[16,882,1155,1503]},
      'XDM-144':{src:'output/design/assets/frames/xdm-144-rear-art.webp',page:11,kind:'그림',size:[707,2000],input:[15,85,649,757],output:[15,955,649,1633]},
      // XDM-216은 후면 사진이 없어 XDM-144 후면에 슬롯 줄(18칸)을 하나씩 더한 그림으로 표시한다(scripts/tools/draw_xdm_spx_rear_frames.cjs).
      'XDM-216':{src:'output/design/assets/frames/xdm-216-rear-art.webp',manual:'XDM-144 후면 기준',kind:'그림',size:[530,2000],input:[12,64,487,820],output:[12,968,487,1725]},
      'VDM-16X':{src:'output/design/assets/frames/vdm-16x-rear-art.webp',page:7,manual:VDM_MANUAL,kind:'그림',size:[2000,1412],input:[9,184,735,1219],output:[1265,184,1991,1219]},
      // VDM 국문 매뉴얼 KV07 2.2 Router Frame Specifications의 후면 선 도면(PDF 쪽)을 따라 그린 평면 그림(scripts/tools/draw_vdm_frames.cjs).
      // 0.120부터 슬롯 칸 비율을 VDM 카드 사진 비율(5.7:1)과 똑같이 그렸다(칸 너비는 도면 배치, 높이 = 너비 × 5.7). 좌표는 스크립트를 실행하면 출력된다.
      // 입력·출력 영역이 여러 곳이면 배열로 두고 슬롯을 순서대로 똑같이 나눈다(256X: 왼쪽 랙 1–32, 오른쪽 랙 33–64).
      'VDM-8X':{src:'output/design/assets/frames/vdm-8x-rear-art.webp',page:12,manual:VDM_MANUAL,kind:'그림',size:[2000,612],input:[9,25,998,370],output:[1033,25,1991,370]},
      'VDM-32X':{src:'output/design/assets/frames/vdm-32x-rear-art.webp',page:14,manual:VDM_MANUAL,kind:'그림',size:[1653,2000],input:[29,128,596,1743],output:[1058,128,1625,1743]},
      'VDM-48X':{src:'output/design/assets/frames/vdm-48x-rear-art.webp',page:15,manual:VDM_MANUAL,kind:'그림',size:[1043,2000],input:[19,136,384,1699],output:[659,136,1024,1699]},
      'VDM-64X':{src:'output/design/assets/frames/vdm-64x-rear-art.webp',page:16,manual:VDM_MANUAL,kind:'그림',size:[825,2000],input:[15,167,269,1616],output:[556,167,811,1616]},
      'VDM-80X':{src:'output/design/assets/frames/vdm-80x-rear-art.webp',page:17,manual:VDM_MANUAL,kind:'그림',size:[734,2000],input:[18,61,719,787],output:[18,1087,719,1813]},
      'VDM-128X':{src:'output/design/assets/frames/vdm-128x-rear-art.webp',page:18,manual:VDM_MANUAL,kind:'그림',size:[535,2000],input:[3,68,508,853],output:[3,1031,508,1816]},
      'VDM-180X':{src:'output/design/assets/frames/vdm-180x-rear-art.webp',page:19,manual:VDM_MANUAL,kind:'그림',size:[521,2000],input:[9,235,485,777],output:[9,1137,485,1679]},
      'VDM-256X':{src:'output/design/assets/frames/vdm-256x-rear-art.webp',page:20,manual:VDM_MANUAL,kind:'그림',size:[1015,2000],input:[[13,82,490,825],[505,82,981,825]],output:[[13,1036,490,1778],[505,1036,981,1778]]},
      // SPX 국문 사용자 매뉴얼(250805) 후면 사진. M810·M1620·M3236은 가로 카드(입력 위·출력 아래), M2472·M24120은 세로 카드(입력 왼쪽·출력 오른쪽).
      'SPX-M810':{src:'output/design/assets/frames/spx-m810-rear-art.webp',page:7,manual:SPX_MANUAL,kind:'그림',size:[2000,400],input:[331,62,1672,161],output:[331,161,1672,260]},
      'SPX-M1620':{src:'output/design/assets/frames/spx-m1620-rear-art.webp',page:8,manual:SPX_MANUAL,kind:'그림',size:[2000,804],input:[202,223,1794,431],output:[202,431,1794,638]},
      'SPX-M3236':{src:'output/design/assets/frames/spx-m3236-rear-art.webp',page:6,manual:SPX_MANUAL,kind:'그림',size:[2000,1360],input:[219,28,1642,416],output:[219,900,1642,1193]},
      'SPX-M2472':{src:'output/design/assets/frames/spx-m2472-rear-art.webp',page:9,manual:SPX_MANUAL,kind:'그림',size:[2000,1658],input:[13,173,273,1398],output:[1039,173,1550,1398]},
      'SPX-M24120':{src:'output/design/assets/frames/spx-m24120-rear-art.webp',page:9,manual:SPX_MANUAL,kind:'그림',size:[2000,1669],input:[9,174,270,1403],output:[1037,174,1900,1403]}
    };
    const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    function card(id){return [...families[state.family].input,...families[state.family].output].find(c=>c[0]===id)}
    function slotCard(id){return card(state.placements[id])}
    function syncPorts(){state.portAssignments=RtCore.syncPorts(state)}
    function totals(){let input=0,output=0;for(const s of currentSlots()){const c=slotCard(s.id);if(c){if(s.dir==='input')input+=c[2];else output+=c[2]}}return {input,output,ext:Object.values(state.links).reduce((sum,l)=>sum+(l.device?l.count:0),0)}}
    function cardAsset(id){return photoCardFamilies.has(state.family)&&id?`output/design/assets/cards/${id}.webp`:assets[state.family]}
    const cardTips={
      'XDM-HI100':'HDMI 소스 4채널을 입력하는 기본 카드입니다.','XDM-HIS100':'HDMI 입력을 스케일링해야 하는 구성에 검토합니다.','XDM-DPI100':'DisplayPort 소스 4채널 입력용입니다.','XDM-CIS100':'HDBaseT 3.0 기반 원격 신호 4채널 입력용입니다.','XDM-FIS100':'광 전송 기반의 원거리 신호 4채널 입력용입니다.','XDM-SIS100':'12G-SDI 방송 신호 4채널 입력용입니다.',
      'XDM-HOS100':'HDMI 4채널 출력 또는 4분할·2분할 등 원하는 레이어(멀티뷰) 화면 구성에 활용할 수 있습니다. 레이어를 쓰면 일부 출력 포트를 쓸 수 없습니다. 출력 동기(싱크)가 맞지 않아 LED 화면에는 WOS100을 씁니다.','XDM-DPOS100':'DisplayPort 디스플레이 4채널 출력용입니다.','XDM-COS100':'HDBaseT 3.0 기반 원격 출력 4채널용입니다.','XDM-FOS100':'광 전송 기반의 원거리 출력 4채널용입니다.','XDM-SOS100':'12G-SDI 방송 신호 4채널 출력용입니다.','XDM-WOS100':'출력 1개에 4K/60 소스 4개를 레이어로 겹쳐 비디오 프로세서처럼 화면 연출에 활용할 수 있습니다. 레이어를 쓰면 카드 4포트가 모두 같은 화면을 냅니다. 출력 동기(싱크)가 맞아 여러 장으로 LED S-BOX에 나눠 보낼 수 있습니다.'
    };
    function cardTip(id){return cardTips[id]||'카드 용도와 설치 조건을 검토한 뒤 선택하세요.'}
    globalThis.RtCardTips=cardTips; // 0.143: 제품정보 04 카드 라인업 상세 팝업(src/products.js)이 같은 카드 설명을 읽는다.
    // 0.205(사용자 요청 2026-10-12 "제품정보 XDM-WOS100 팝업에도 동일하게 해주고 버튼이 살짝 눈에 띄게", "02 신호구성에 WOS카드와 HOS카드 버튼눌러서 팝업이 뜨는것도 좋겠다"):
    // WOS100(레이어 구성도·비교표)과 HOS100(멀티뷰 레이아웃) 기능 팝업을 여는 버튼을 한 곳에서 만든다. 구성기 카드 상세·카드 선택 팁·02 프레임 선택과
    // 제품정보(src/products.js) 04 카드 상세·02 신호 구성 그림이 같은 버튼·같은 팝업을 쓴다. 누르면 아래 [data-card-feature] 처리기가 연다.
    const cardFeatures={
      'XDM-WOS100':{key:'layer-compare',tag:'4레이어',name:'레이어',hint:'출력 1개에 4K/60 소스 4개를 겹치는 레이어 구성도와 비디오 프로세서 레이어 수 비교표',label:'레이어 구성도 · 비교표 보기'},
      'XDM-HOS100':{key:'hos-multiview',tag:'멀티뷰',name:'멀티뷰',hint:'4분할·2분할 등 레이어 구성과 구성별로 쓸 수 없게 되는 출력 포트',label:'멀티뷰 레이아웃 보기'},
      // 0.245(사용자 요청 2026-10-17 "VDM QOS4S-U 카드를 통해서 분할화면 연출이 가능한데 그 부분도 커맨드 제어와 화면 예시가 있으면 좋겠어"): VDM 쿼드뷰 카드 레이아웃 8종 팝업
      'QOS4S-U':{key:'vdm-quadview',tag:'쿼드뷰',name:'쿼드뷰',hint:'입력 4개를 한 화면에 합치는 레이아웃 8종(L01~L08)과 설정 커맨드',label:'쿼드뷰 레이아웃 보기'}
    };
    const featureIcon='<svg class="rt-feature-ico" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.8 14.5 5 8 8.2 1.5 5z" fill="currentColor"/><path d="M2.3 8.2 8 11l5.7-2.8M2.3 11 8 13.8l5.7-2.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    function featureButton(id,extraClass=''){const f=cardFeatures[id];return f?`<button type="button" class="rt-button rt-feature-open${extraClass?' '+extraClass:''}" data-card-feature="${f.key}">${featureIcon}<span>${f.label}</span><b aria-hidden="true">→</b></button>`:''}
    function featureCta(id){const f=cardFeatures[id];return f?`<div class="rt-feature-cta"><div><span class="rt-feature-tag">${f.tag}</span><p>${f.hint}</p></div>${featureButton(id)}</div>`:''}
    globalThis.RtCardFeature={cards:Object.fromEntries(Object.entries(cardFeatures).map(([id,f])=>[id,{key:f.key,tag:f.tag,name:f.name,label:f.label}])),cta:featureCta};
    function cardBadge(id){return id==='XDM-WOS100'?'<em>4레이어</em>':id==='XDM-HOS100'?'<em>쿼드뷰</em>':''}
    function choices(s,c){return RtCore.choices(c[0])}
    // 카드 팝업에서 고른 전송기 → 없으면 이 슬롯에 이미 연결된 전송기(같은 카드일 때) → 없으면 카드 기본 연동(RtCore.defaultLink). ''는 연결 안 함.
    // 0.118(사용자 요청 2026-09-28 "전송기 부분도 수량을 선택할 수 있게 해 줘. 그리고 그게 물량 산출서가 나올 수도 있도록"): 카드 1장당 연결할 전송기 수량(1~카드 채널 수).
    // 이 값이 links[슬롯].count가 되고, syncPorts → portAssignments → RtCore.bom을 거쳐 물량 산출서(BOM)에 그대로 들어간다.
    function extQty(cardId,slotId){const c=card(cardId),max=c?c[2]:1;if(Object.prototype.hasOwnProperty.call(modalExtQty,cardId))return Math.min(max,Math.max(1,modalExtQty[cardId]));if(state.placements[slotId]===cardId&&state.links[slotId]?.count)return Math.min(max,state.links[slotId].count);return max}
    function extChoice(cardId,slotId){if(Object.prototype.hasOwnProperty.call(modalExt,cardId))return modalExt[cardId];if(state.placements[slotId]===cardId&&state.links[slotId])return state.links[slotId].device||'';return RtCore.defaultLink(cardId,1)?.device||''}
    function linkFor(slotId,cardId,device,qty){if(!device||!RtCore.choices(cardId).includes(device))return null;const old=state.links[slotId],c=card(cardId),max=c?c[2]:0,count=Math.min(max,Math.max(1,qty||max));return {device,count,distance:old?.device===device?old.distance||'30':old?.distance||'30'}}
    function persist(){saveLocal()}
    function heading(k,title,desc){return `<div class="rt-eyebrow">${k}</div><h2>${title}</h2><p class="rt-description">${desc}</p>`}
    // 01 제품군(2-2, Analog Way 구조): 왼쪽 선택 목록 | 오른쪽 고정 미리보기. 사양 줄은 catalog.js에 있는 검증된 값만 쓴다(대역폭·해상도 등 미확인 수치는 만들지 않는다).
    function familyView(){
      const ids=Object.keys(families);
      const current=families[state.family]?state.family:ids[0];
      const rows=ids.map(id=>{
        const f=families[id];
        return `<button type="button" class="rt-cg-row" data-family="${id}" aria-pressed="${state.family===id}"><span class="rt-cg-row-head"><strong>${id}<small>${esc(f.name)}</small></strong><span class="rt-cg-dot" aria-hidden="true"></span></span><ul class="rt-cg-row-specs"><li>${esc(f.copy)}</li><li>메인프레임 ${f.models.length}종</li><li>${f.tags.map(esc).join(' · ')}</li></ul></button>`;
      }).join('');
      const pf=families[current];
      // 0.127 01 제품군 미리보기에 "프레임 선택" 버튼(사용자 요청 2026-09-28 "이것도 버튼 위로 배치하고 오른쪽 화살표도 보이게", 02 프레임 선택과 같은 방식):
      // 태그 줄 아래에 두어 맨 아래 바까지 내려가지 않고 바로 02로 넘어간다. 아래 바의 다음 버튼과 같은 동작(preview-next)이다.
      const familyNext=`<button type="button" class="rt-button rt-primary rt-cg-preview-next" data-action="preview-next"><span>프레임 선택</span><span class="rt-arrow" aria-hidden="true">→</span></button>`;
      const preview=`<div class="rt-cg-preview"><img src="${assets[current]}" alt="${current} 제품군 참고 이미지"><div class="rt-cg-preview-cap"><strong>${current} Series</strong><span>${esc(pf.copy)}</span></div><div class="rt-cg-chips">${pf.tags.map(t=>`<em>${esc(t)}</em>`).join('')}</div>${familyNext}</div>`;
      return heading('01 / 제품군','연결의 시작, 제품군을 선택하세요.','제품군마다 카드와 전송기 선택 항목이 달라집니다.')+`<div class="rt-cg-split"><div class="rt-cg-list" role="list">${rows}</div>${preview}</div>`;
    }
    function slotPlanFor(model){return RtCore.slotPlan(state.family,model)}
    function documentedSlotCount(model){return slotPlanFor(model)?.[0]||0}
    // SPX는 M810·M1620·M3236이 가로 카드를 위(입력)·아래(출력)로 쌓고, M2472·M24120은 세로 카드를 왼쪽(입력)·오른쪽(출력)에 둔다(매뉴얼 pp.7–9).
    const spxVertical=new Set(['SPX-M2472','SPX-M24120']);
    function rackLayout(model){if(!slotPlanFor(model)||model==='XDM-12')return 'h';if(state.family==='SPX')return spxVertical.has(model)?'vs':'hs';if(state.family==='VDM')return vdmRacks[model]?.[0]||'h';return ['XDM-72','XDM-144','XDM-216'].includes(model)?'vt':'vs'}
    function rackColumns(model,layout){if(state.family==='VDM'&&vdmRacks[model])return vdmRacks[model][1];return layout==='vt'?18:layout==='vs'?(slotPlanFor(model)?.[0]||1):1}
    const maxPorts=dir=>Math.max(...families[state.family][dir].map(item=>item[2]));
    // 02 프레임(2-2, Analog Way 구조): 왼쪽 목록 | 오른쪽 고정 미리보기(정면|후면 세그먼트). 랙 U 값은 PRODUCT_GLASS_REDESIGN_SPEC.md 2-3과 같다.
    const chassisRackU={'XDM-12':'4U','XDM-20':'9U','XDM-36':'9U','XDM-72':'16U','XDM-144':'29U','XDM-216':'40U'};
    // 0.132 02 프레임 선택 미리보기 크기(사용자 요청 2026-09-29 "VDM-8X는 다소 크다 이거보다는 작게해주고 나머지 VDM프레임 크기는 다소 작아서 너가 적정한 크기 판단해서 이미지 개선해줘", "SPX, XDM도 비슷한 컨셉으로 수정해줘"):
    // 예전에는 그림 높이 상한(210·300·400px)만 있어 가장 작은 VDM-8X(3U)가 패널 폭을 꽉 채워 가장 크게 보이고, 큰 프레임(VDM-80X~180X, XDM-144·216)은 가늘고 작게 보였다.
    // 이제 랙 높이(U, 제품 데이터 lineup의 rackUnits)에 따라 그림 높이를 로그 눈금으로 정한다: 2U → 90px … 40U → 500px. 큰 프레임일수록 크게 보이되 작은 프레임도 알아볼 수 있게 눌렀다.
    // 휴대폰(820px 이하)은 CSS에서 0.45배로 줄인다. 아래에 없는 모델은 예전 상한을 그대로 쓴다.
    const frameRackU={'XDM-12':4,'XDM-20':9,'XDM-36':9,'XDM-72':16,'XDM-144':29,'XDM-216':40,
      'SPX-M810':2,'SPX-M1620':4,'SPX-M3236':7,'SPX-M2472':8,'SPX-M24120':8,
      'VDM-8X':3,'VDM-16X':7,'VDM-32X':12,'VDM-48X':19,'VDM-64X':24,'VDM-80X':27,'VDM-128X':37,'VDM-180X':38,'VDM-256X':39,'VDM-288X':38};
    const frameShowHeight=model=>frameRackU[model]?Math.round(90+410*Math.log(frameRackU[model]/2)/Math.log(20)):0;
    // 0.70 "함께 보면 좋은 제품"(사용자 요청 "MATRIX 선택 시 연관 제품 목록이 보이게", 쇼핑몰 상품 상세 아래 추천 줄 참고):
    // 제품정보 데이터(data/products/<제품군>.json의 related)를 한 번 읽어 와서, 02 프레임 선택 아래에 시리즈 상세와 연동 전송기를 사진 카드 한 줄로 보여 준다.
    // 데이터를 읽지 못하면 이 줄만 빠지고 구성기는 그대로 동작한다. 화면 상태일 뿐 저장·실행 취소 대상이 아니다.
    const relatedCache={};
    function loadRelated(family){
      if(relatedCache[family])return;
      relatedCache[family]={loading:true,items:[]};
      const id=family.toLowerCase(),get=url=>fetch(url).then(r=>{if(!r.ok)throw new Error(url);return r.json()});
      Promise.all([get('data/products/index.json'),get(`data/products/${id}.json`)]).then(([index,series])=>{
        const byId=Object.fromEntries(index.products.map(item=>[item.id,item]));
        const seen=new Set(),items=[];
        const push=(target,note)=>{const item=byId[target];if(!item||seen.has(target))return;seen.add(target);items.push({id:target,name:item.productName,image:item.cardImage,note:note||item.korean||''})};
        push(id,`${family} 시리즈 제품정보 · 프레임·카드 사양`);
        for(const link of series.related||[])push(link.target,link.note);
        relatedCache[family]={items};
      }).catch(()=>{relatedCache[family]={items:[]}}).finally(()=>{if(state.step===1&&state.family===family)render()});
    }
    function relatedSection(family){
      const cache=relatedCache[family];
      if(!cache){loadRelated(family);return ''}
      if(!cache.items?.length)return '';
      const cardHtml=item=>`<a class="rt-rel-card" href="product-${esc(item.id)}.html#products/${esc(item.id)}" data-product-link="${esc(item.id)}"><span class="rt-rel-photo">${item.image?`<img src="output/design/assets/products/${esc(item.image)}" alt="${esc(item.name)} 제품 사진" loading="lazy">`:''}</span><strong>${esc(item.name)}</strong><small>${esc(item.note)}</small></a>`;
      return `<section class="rt-rel" aria-labelledby="rt-rel-title"><div class="rt-rel-head"><h3 id="rt-rel-title">함께 보면 좋은 제품</h3><span>${esc(family)} 시리즈와 연동 전송기 · 누르면 제품정보로 이동</span></div><div class="rt-rel-row">${cache.items.map(cardHtml).join('')}</div></section>`;
    }
    function chassisViewV2(){
      const f=families[state.family];
      // 0.203(사용자 요청 2026-10-12 "비디오 프로세서 레이어 비교는 vp제품 군 프레임선택 하는항목한쪽에 이 페이지를 볼 수 있게해줘"): EDID 팁 옆에 WOS100 레이어 구성도·비디오 프로세서 레이어 비교 팝업을 여는 카드를 둔다. 화면 상태일 뿐 저장·실행 취소 대상이 아니다.
      const layerNote='<div class="rt-xdm-feature-note rt-layer-note"><span>XDM-WOS100 · 레이어</span><strong>비디오 프로세서와 레이어 수를 비교해 보세요.</strong><p>WOS100 출력 1개에 4K/60 소스 4개를 비디오 프로세서처럼 겹치는 구성도와, Aquilon·NovaStar·Colorlight 프로세서의 2K/4K 레이어 수를 한 표로 봅니다.</p>'+featureButton('XDM-WOS100')+'</div>';
      const xdmFeature=state.family==='XDM'?'<div class="rt-xdm-feature-row"><div class="rt-xdm-feature-note"><span>EDID · LED 활용 팁</span><strong>커스텀 해상도도 설계할 수 있습니다.</strong><p>개선 펌웨어 기준으로 비표준 입력을 원본 패스스루(LED) 또는 4K 업스케일(모니터) 경로로 나눠 검토합니다. 출고용 EDID 주입 조건은 제조사 확인이 필요합니다.</p></div>'+layerNote+'</div>':'';
      const row=(m,i)=>{
        const plan=slotPlanFor(m),selected=state.model===m;
        const maxChannels=state.family!=='SPX'?`${plan?.[0]*4}×${plan?.[1]*4}`:String(f.modelNotes[i]||'').split('·')[0].trim().replace(/\s*×\s*/,'×');
        const specs=plan?[`입력·출력 슬롯 ${plan[0]} / ${plan[1]}`,`최대 ${maxChannels} 채널`]:['슬롯 구성 제조사 확인 필요'];
        const rackU=chassisRackU[m];
        return `<button type="button" class="rt-cg-row" data-model="${m}" aria-pressed="${selected}"><span class="rt-cg-row-head"><strong>${m}<small>${rackU?rackU+' · ':''}${esc(f.modelNotes[i]||'')}</small></strong><span class="rt-cg-dot" aria-hidden="true"></span></span><ul class="rt-cg-row-specs">${specs.map(s=>`<li>${s}</li>`).join('')}</ul></button>`;
      };
      const previewModel=state.model||f.models[0];
      const front=frameFronts[previewModel],rearInfo=rearPhotos[previewModel];
      // 0.116(사용자 요청 2026-09-28 "프레임을 선택할 때 제품 정면과 후면이 동시에 나오게 해 주고 XDM 144처럼 굉장히 큰 제품 같은 경우는 그때만 정면 후면 형태로"):
      // 정면·후면을 함께 보여 준다. 후면 이미지 세로/가로 비율로 배치를 고른다 — 1.1 이하는 위아래(stack), 2.0 이하는 좌우(row),
      // 그보다 긴 대형 프레임(XDM-144·216, VDM-80X·128X·180X)만 예전처럼 정면/후면 버튼으로 한 장씩 본다(toggle).
      const aspect=rearInfo?rearInfo.size[1]/rearInfo.size[0]:0;
      const duo=front&&rearInfo?(aspect>1.1?'row':'stack'):''; // 0.137(사용자 요청 2026-09-29 "프레임 뒷면 없는 제품 VDM-80, 128,180"): 대형 프레임도 정면/후면 버튼 없이 좌우로 함께 보여 준다.
      const side=previewSide==='rear'&&rearInfo?'rear':'front';
      const img=side==='rear'?rearInfo.src:front;
      const kindOf=which=>(which==='front'?frontDrawings.has(previewModel):rearInfo?.kind==='그림')?'그림':'사진';
      const plan=slotPlanFor(previewModel);
      // 0.114(사용자 요청 2026-09-28 "프레임 선택후 다음 이동 버튼을 여기에 넣어줘"): 미리보기 캡션 아래에도 다음 단계 버튼을 둔다. 아래 바의 다음 버튼과 같은 동작이며, 프레임을 고르기 전에는 누를 수 없다.
      const nextHere=`<button type="button" class="rt-button rt-primary rt-cg-preview-next" data-action="preview-next" ${state.model?'':'disabled'}>다음 · 카드 슬롯 구성 <span aria-hidden="true">→</span></button>`;
      const seg=`<span class="rt-cg-seg" role="group" aria-label="사진 방향"><button type="button" class="${side==='front'?'rt-cg-seg-on':''}" data-cg-side="front">정면</button><button type="button" class="${side==='rear'?'rt-cg-seg-on':''}" data-cg-side="rear">후면</button></span>`;
      const duoView=duo?`<div class="rt-cg-duo rt-cg-duo-${duo}"><figure><img src="${front}" data-cg-img="front" alt="${esc(previewModel)} 전면 ${kindOf('front')}"><figcaption>정면</figcaption></figure><figure><img src="${rearInfo.src}" data-cg-img="rear" alt="${esc(previewModel)} 후면 ${kindOf('rear')}"><figcaption>후면</figcaption></figure></div>`:'';
      const fh=frameShowHeight(previewModel);
      const preview=`<div class="rt-cg-preview${fh?' rt-cg-scaled':''}"${fh?` style="--rt-fh:${fh}"`:''}><div class="rt-frame-view-action">${frameButton(previewModel)}</div>${duo?duoView:`${rearInfo?seg:''}${img?`<img src="${img}" data-cg-img="${side}" alt="${esc(previewModel)} ${side==='rear'?'후면':'전면'} ${kindOf(side)}">`:'<div class="rt-cg-preview-placeholder">사진 준비 중</div>'}`}<div class="rt-cg-preview-cap"><strong>${esc(previewModel)}</strong><span>${plan?`입력 ${plan[0]} / 출력 ${plan[1]} 슬롯`:'슬롯 구성 제조사 확인 필요'}</span></div>${nextHere}</div>`;
      return heading('02 / 프레임 선택','구성의 중심이 될 프레임을 선택하세요.',`${state.family} 제품군 · 메인프레임 ${f.models.length}종`)+`<div class="rt-cg-split"><div class="rt-cg-list" role="list">${f.models.map(row).join('')}</div>${preview}</div>${relatedSection(state.family)}${xdmFeature}`;
    }
    function cardChoiceModal(){
      if(!modalSlot)return '';
      const slot=currentSlots().find(item=>item.id===modalSlot);
      if(!slot)return '';
      const installed=state.placements[slot.id];
      const tips=slot.dir==='output'&&state.family==='XDM'?'<div class="rt-output-tips"><div class="rt-pro-tip rt-quad-tip"><span>최대 4분할</span><div><strong>XDM-HOS100 · 멀티뷰(4분할·2분할)</strong><p>일반 HDMI 4채널 출력 또는 원하는 레이어 구성에 활용합니다. 레이어 2개면 짝 포트(1번 분할 시 2번, 3번 분할 시 4번), 4개면 2~4번 포트를 쓸 수 없습니다. 출력 동기(싱크)가 맞지 않아 LED 화면에는 WOS100을 씁니다.</p>'+featureButton('XDM-HOS100','rt-feature-open-tip')+'</div></div><div class="rt-pro-tip"><span>활용 TIP</span><div><strong>XDM-WOS100 · 4레이어</strong><p>출력 1개에 4K/60 소스 4개를 레이어로 겹쳐 비디오 프로세서처럼 화면을 연출할 수 있습니다. 레이어를 1개만 써도 카드 4포트가 모두 같은 화면을 내므로 2~4번 포트를 따로 쓸 수 없습니다. 출력 동기(싱크)가 맞아 2~3장으로 LED S-BOX 1·2에 나눠 보낼 때도 동기가 맞습니다.</p>'+featureButton('XDM-WOS100','rt-feature-open-tip')+'</div></div></div>':'';
      // 0.245 VDM 출력 카드 선택 팝업: QOS4S-U 쿼드뷰 안내와 레이아웃 팝업 버튼(XDM의 HOS100 TIP과 같은 방식).
      const vdmTips=slot.dir==='output'&&state.family==='VDM'?'<div class="rt-output-tips"><div class="rt-pro-tip rt-quad-tip"><span>쿼드뷰</span><div><strong>VDM-QOS4S-U · 입력 4개를 한 화면에</strong><p>매트릭스 입력 4개를 4분할·좌우 2분할·1+3 분할 등 8가지 레이아웃으로 합쳐 HDMI 2포트로 냅니다(최대 3840x2160 @ 30Hz).</p>'+featureButton('QOS4S-U','rt-feature-open-tip')+'</div></div></div>':'';
      const dirWord=slot.dir==='input'?'입력':'출력';
      // 0.94 수량 UI가 사라지는 버그 수정(사용자 지적 "입력카드 다시 조정하려고 누르면 수량이 안보이고 장착됨이 보임", "출력카드는 수량선택이 안되는 버그"):
      // 같은 방향 슬롯이 이미 다 채워지면 fillTargets가 채울 수 있는 칸(qtyMax)을 1로 돌려주는데, 그 값 하나로 "카드별 수량" UI 노출 여부까지 정했다.
      // 그래서 프레임을 다 채운 뒤 슬롯을 다시 열면(=늘 qtyMax 1) 입력·출력 가리지 않고 수량 UI가 통째로 사라졌다. 노출 여부는 이 슬롯 방향의 전체 슬롯 수(sameDirTotal)로 판단하고,
      // qtyMax는 그대로 두어(다른 슬롯에 이미 있는 카드를 덮어쓰지 않음) 실제 채울 수 있는 칸 수를 제한하는 데만 쓴다.
      const others=currentSlots().filter(item=>item.dir===slot.dir&&item.id!==slot.id);
      const sameDirTotal=others.length+1;
      const qtyMax=RtCore.addTargets(state,slot.id,999).length;
      const choiceButton=c=>`<button type="button" class="rt-card-choice" data-card="${c[0]}" aria-pressed="${installed===c[0]}"><span class="rt-card-choice-plate"><img src="${cardAsset(c[0])}" alt="${c[0]} 카드 후면 판넬"></span><span class="rt-card-choice-copy"><strong>${c[0]}${cardBadge(c[0])}</strong><small>${esc(c[1])} · ${c[2]}채널</small><span>${esc(cardTip(c[0]))}</span></span><span class="rt-card-choice-state" aria-hidden="true">${installed===c[0]?'장착됨':'선택'}</span></button>`;
      // 0.70 카드별 수량: 카드 버튼 아래에 −/+ 수량 칸을 둔다(버튼 안에 버튼을 넣지 않도록 형제로 둔다). 합계는 채울 수 있는 칸 수(qtyMax)를 넘지 않는다.
      // 0.137(사용자 요청 2026-09-29 "입출력 선택 후 다시 들어갈때 기존 선택된 카드 수량이 보일 수 있게"): 스테퍼는 빈 슬롯에 새로 채울 수량이라 다시 열면 0이다. 이 방향 슬롯에 이미 장착된 같은 카드 장수를 "현재 N장 장착"으로 함께 보여 준다.
      // 0.175(사용자 결정 2026-09-29 안 A "현재 N장 장착 대신 수량 칸에 N"): 따로 띄우던 "현재 N장 장착" 글을 없애고, 수량 칸이 장착된 장수에서 시작한다. − 는 그보다 줄이지 못하고(빼기는 슬롯의 ×·Del), 더한 만큼만 RtCore.addTargets로 빈 슬롯에 채운다.
      const haveQty=id=>others.filter(item=>state.placements[item.id]===id).length+(installed===id?1:0);
      const cardQty=c=>{const n=modalQtys[c[0]]||0,full=qtySum()>=qtyMax,have=haveQty(c[0]);return sameDirTotal>1?`<div class="rt-card-choice-qty"><span>${esc(c[0])} 수량</span><div class="rt-card-qty-stepper"><button type="button" data-card-qty-step="-1" data-qty-card="${c[0]}" aria-label="${c[0]} 수량 줄이기" ${n<=0?'disabled':''}>−</button><output data-qty-out="${c[0]}" data-have-qty="${have}" aria-live="polite" ${have?`title="현재 ${have}장 장착 · 줄이려면 슬롯에서 빼 주세요"`:''}>${have+n}</output><button type="button" data-card-qty-step="1" data-qty-card="${c[0]}" aria-label="${c[0]} 수량 늘리기" ${full?'disabled':''}>+</button></div></div>`:''};
      // 0.79 상세 보기(사용자 요청 2026-09-28 "카드 선택창에도 상세보기 추가해"): 장착 버튼과 형제로 두어 누르면 카드 사양 창(openCardInfo)이 선택창 위에 뜬다.
      // 0.117 연동 전송기: 전송기와 짝을 이루는 카드(CIS·COS·FIS·FOS·HDMI 카드·SPX-COS12·VDM CAT/광 카드)는 카드 아래에서 전송기를 함께 고른다.
      // 고른 전송기는 카드를 장착할 때(선택·장착 버튼) 슬롯에 연결되고, 04 전송기에서 채널 수·거리를 다시 조정할 수 있다.
      const extQtyBox=(c,cur)=>{const n=extQty(c[0],slot.id),unit=cur===RtCore.psePair?'쌍':'대',off=!cur;return `<div class="rt-card-choice-ext-qty" data-ext-qty-box="${c[0]}"${off?' data-off="true"':''}><span>전송기 수량 <small>카드 1장당 · 최대 ${c[2]}${unit}</small></span><div class="rt-card-qty-stepper"><button type="button" data-ext-qty-step="-1" data-ext-qty-card="${c[0]}" aria-label="${c[0]} 전송기 수량 줄이기" ${off||n<=1?'disabled':''}>−</button><output data-ext-qty-out="${c[0]}" aria-live="polite">${off?0:n}</output><button type="button" data-ext-qty-step="1" data-ext-qty-card="${c[0]}" aria-label="${c[0]} 전송기 수량 늘리기" ${off||n>=c[2]?'disabled':''}>+</button></div></div>`};
      const extRow=c=>{const opts=RtCore.choices(c[0]);if(!opts.length)return '';const cur=extChoice(c[0],slot.id),def=RtCore.defaultLink(c[0],1)?.device||'';
        const chip=(dev,label,img,sub)=>`<button type="button" class="rt-ext-chip" data-ext-card="${c[0]}" data-ext-device="${esc(dev)}" aria-pressed="${cur===dev}">${img?`<img src="${img}" alt="" loading="lazy">`:'<i aria-hidden="true">—</i>'}<span><strong>${esc(label)}${dev===def?'<em>기본</em>':''}</strong>${sub?`<small>${esc(sub)}</small>`:''}</span></button>`;
        return `<div class="rt-card-choice-ext" role="group" aria-label="${c[0]} 연동 전송기"><span class="rt-card-choice-ext-title">연동 전송기 <small>장착할 때 함께 연결</small></span><div class="rt-card-choice-ext-row">${opts.map(o=>{const info=extenderInfo[o]||{};return chip(o,info.model||o,info.image||info.images?.[0],info.role||'')}).join('')}${chip('','연결 안 함','','카드 포트를 장비와 직접 연결')}</div>${extQtyBox(c,cur)}</div>`};
      const choice=c=>`<div class="rt-card-choice-item">${choiceButton(c)}${extRow(c)}<div class="rt-card-choice-foot"><button type="button" class="rt-card-choice-info" data-card-info="${c[0]}" aria-label="${c[0]} 카드 상세 보기">상세 보기</button>${cardQty(c)}</div></div>`;
      const list=families[state.family][slot.dir];
      // 2-4: 팝업 맨 위에 블랭크 커버(커넥터 없음 · 0포트)를 두고, 그 아래 구분 제목 뒤에 실제 카드 목록이 온다.
      const blankChoice=`<button type="button" class="rt-card-choice rt-card-choice-blank" data-card="BLANK" aria-pressed="${installed==='BLANK'}"><span class="rt-card-choice-copy"><strong>블랭크 커버</strong><small>커넥터 없음 · 빈 슬롯 마감</small><span>카드를 더 넣지 않을 슬롯을 막아 구성을 완성합니다.</span></span><span class="rt-card-choice-state rt-card-choice-zero" aria-hidden="true">0포트</span></button>`;
      // 0.55 수량: 선택한 슬롯부터 같은 방향 빈 슬롯까지 몇 칸을 한 번에 채울지 고른다(최대 = 채울 수 있는 칸 수).
      const qtyBar=sameDirTotal>1?`<div class="rt-card-qty" data-qty-max="${qtyMax}"><span class="rt-card-qty-label">카드별 수량</span><small>${qtyMax?`수량은 지금 장착된 장수에서 시작합니다. 늘리고 ‘장착’을 누르면 늘린 만큼 ${installed?'':`${esc(slot.label)}부터 `}빈 ${dirWord} 슬롯에 목록 순서대로 들어갑니다 · 빈 칸 ${qtyMax}개`:`빈 ${dirWord} 슬롯이 없습니다. 카드를 바꾸려면 카드를 누르고, 빼려면 슬롯 비우기를 누르세요.`}</small></div>`:'';
      // 0.106(사용자 요청 "순서 대로 장착과 닫기 버튼을 장착으로 통합해줘"): 수량을 채우는 버튼이 곧 팝업을 닫으므로(fill-qty가 modalSlot을 비움) 따로 "닫기"를 두지 않는다. 수량 버튼이 없을 때만(같은 방향 슬롯이 하나뿐) "닫기"를 남긴다.
      const fillQtyButton=sameDirTotal>1?`<button type="button" class="rt-button rt-primary" data-action="fill-qty" ${qtySum()?'':'disabled'}><span data-qty-total>장착${qtySum()?` · +${qtySum()}장`:''}</span></button>`:'';
      const closeButton=fillQtyButton?'':'<button type="button" class="rt-button" data-modal-close>닫기</button>';
      const moveButton=tapMode()&&installed?`<button type="button" class="rt-button" data-tap-move="${slot.id}" title="이 카드를 같은 방향의 다른 슬롯으로 옮깁니다">이동</button>`:'';
      const sep=`<p class="rt-card-choice-sep">${slot.dir==='input'?'입력':'출력'} 카드 ${list.length}종 · ${list[0]?.[2]||4}채널</p>`;
      return `<dialog class="rt-card-modal" aria-labelledby="rt-card-modal-title"><div class="rt-card-modal-head"><div><span class="rt-eyebrow">${slot.dir==='input'?'입력':'출력'} 카드 · ${esc(state.model)}</span><h3 id="rt-card-modal-title">${esc(slot.label)} 카드 선택</h3></div><button type="button" class="rt-card-modal-close" data-modal-close aria-label="카드 선택 닫기">×</button></div>${tips}${vdmTips}${qtyBar}<div class="rt-card-choice-list">${blankChoice}${sep}${list.map(choice).join('')}</div><div class="rt-card-modal-foot"><button type="button" class="rt-button rt-quiet" data-action="remove" ${installed?'':'disabled'} title="키보드 Delete 키로도 비울 수 있습니다">슬롯 비우기 <kbd class="rt-kbd">Del</kbd></button>${moveButton}${fillQtyButton}${closeButton}</div></dialog>`;
    }
    // 카드 상세 정보(사용자 요청 2026-09-28 "입력 출력카드 버튼을 만들어 해당 카드 상세정보가 나와야해"): 03 카드 슬롯 아래 입력·출력 카드 버튼과
    // 내 구성의 카드 행을 누르면 card-specs.js(카탈로그 46쪽판 근거) 사양을 대화상자로 보여준다. 화면 상태가 아니라서 실행 취소·자동 저장 대상이 아니다.
    const cardSpecs=globalThis.RtCardSpecs||{};
    // 0.167 신호 배지(사용자 선택 2026-09-29 시안 A "이거 좋다 한번 해보자"): 색은 작은 배지 하나에만 쓰고, 카드 트레이·후면 장착 슬롯·범례·내 구성에 같은 배지를 반복한다.
    // 카탈로그 신호 표기 첫 단어로 나눈다. 색은 styles.css의 [data-sig].
    const signalShort=text=>String(text||'').split(' · ')[0];
    const signalKind=text=>{const t=signalShort(text);return /HDMI/.test(t)?'hdmi':/DisplayPort/.test(t)?'dp':/CATx/.test(t)?'catx':/HDBaseT/.test(t)?'hdbt':/광/.test(t)?'fiber':/SDI/.test(t)?'sdi':'etc'};
    const signalAbbr={hdmi:'HDMI',dp:'DP',hdbt:'HDBT',catx:'CATx',fiber:'FIBER',sdi:'SDI',etc:'ETC'};
    const sigBadge=(text,cls='',label)=>{const k=signalKind(text);return `<i class="rt-sig-badge${cls?` ${cls}`:''}" data-sig="${k}" aria-hidden="true">${esc(label||signalAbbr[k])}</i>`};
    // 0.170(사용자 요청 2026-09-29 "XDM-HI100과 HIS100 구별점을 줘야할 거 같아"): 후면 슬롯 태그는 색으로 신호를, 글자로 모델(HI100·HIS100, HOS4-U·HOS4S-UW 등)을 알려 준다.
    const slotModel=id=>String(id).replace(/^(XDM|SPX)-/,'');
    // 0.219 시안 C(사용자 선택 2026-10-14 "C만 진행"): 장착 슬롯 태그에 매트릭스 채널 범위(CH 5–8)를 붙인다.
    // 번호는 ② 신호 입력 표와 같은 규칙: (슬롯 번호 − 1) × 그 방향 카드의 최대 포트 수 + 1부터 카드 포트 수만큼. 빈 슬롯은 꽂을 카드에 따라 포트 수가 달라 표시하지 않는다.
    const slotShort=slot=>slot.id.replace(/^in-/,'IN ').replace(/^out-/,'OUT ').toUpperCase();
    const chRange=(slot,c)=>{const n=Number(slot.id.split('-')[1]),first=(n-1)*Math.max(...families[state.family][slot.dir].map(item=>item[2]))+1;return c[2]>1?`CH ${first}–${first+c[2]-1}`:`CH ${first}`};
    const slotTag=(slot,c,hidden)=>`<span class="rt-rack-slot-no rt-rack-slot-no-${slot.dir} rt-slot-tag"${hidden?' aria-hidden="true"':''}><span class="rt-slot-tag-n">${slotShort(slot)}</span>${sigBadge(c[1],'rt-slot-tag-s',slotModel(c[0]))}<span class="rt-slot-tag-ch">${chRange(slot,c)}</span></span>`;
    // 후면 아래 범례: 지금 제품군에 있는 신호만, 카탈로그 표기(예: 12G-SDI, 3G/HD-SDI) 그대로.
    function signalLegend(){const f=families[state.family],seen=new Map();for(const c of [...f.input,...f.output]){const k=signalKind(c[1]);if(!seen.has(k))seen.set(k,c[1])}return `<div class="rt-sig-legend" aria-label="신호 종류">${[...seen].map(([,text])=>`<span>${sigBadge(text)}${esc(signalShort(text))}</span>`).join('')}</div>`}
    // 내 구성 행의 장착 위치: 같은 방향 슬롯 번호를 이어진 구간으로 줄인다(IN 1–4·7).
    function slotRanges(ids){const nums=ids.map(id=>Number(id.split('-')[1])).filter(Number.isFinite).sort((a,b)=>a-b),parts=[];for(let i=0;i<nums.length;){let j=i;while(j+1<nums.length&&nums[j+1]===nums[j]+1)j++;parts.push(j>i?`${nums[i]}–${nums[j]}`:String(nums[i]));i=j+1}return parts.join('·')}
    // 0.162 카드 끌어 놓기 샘플(직원 제안, 사용자 승인 2026-09-29 "위 범위로 진행"): 아래 카드 정보 버튼을 후면 슬롯으로 끌어 놓으면 장착한다.
    // 누르면 지금처럼 상세 정보가 열린다. 마우스(정밀 포인터)에서만 켜고, 휴대폰·태블릿은 기존 팝업 방식만 쓴다.
    // 되돌리기: PALETTE_DRAG를 false로 바꾸면 버튼·안내 문구·끌어 놓기 처리가 모두 이 기능을 넣기 전과 같아진다.
    const PALETTE_DRAG=true;
    const paletteDrag=()=>PALETTE_DRAG&&!!globalThis.matchMedia?.('(hover: hover) and (pointer: fine)').matches;
    const tapMode=()=>PALETTE_DRAG&&!paletteDrag();
    const cardDir=id=>families[state.family].input.some(c=>c[0]===id)?'input':'output';
    const dirWord=dir=>dir==='input'?'입력':'출력';
    function cardInfoBar(){
      const f=families[state.family],drag=paletteDrag(),tap=tapMode();
      // 0.163(사용자 요청 2026-09-29 "하단에 이걸 배치해서 드래그하는 형태로"): 끌어 놓기가 켜지면 버튼을 내 구성 카드 행처럼 판넬 사진 타일로 보여 주고, 장착 수량을 표시한다.
      const installed=id=>Object.values(state.placements).filter(value=>value===id).length;
      const tile=(c,dir)=>{const n=installed(c[0]);return `<button type="button" class="rt-card-info-chip rt-palette-tile" data-card-info="${c[0]}" draggable="true" data-palette-card="${c[0]}" data-palette-dir="${dir}" title="누르면 상세 정보 · 후면 ${dir==='input'?'입력':'출력'} 슬롯으로 끌어 놓으면 장착"><img draggable="false" src="${cardAsset(c[0])}" alt=""><span><strong>${sigBadge(c[1])}${c[0]}</strong><small>${esc(c[1])}</small></span>${n?`<b aria-label="장착 ${n}장">× ${n}</b>`:''}</button>`};
      // 0.184 터치 화면: 같은 판넬 사진 타일인데, 누르면 상세 정보 대신 "장착할 카드"로 고른다(다시 누르면 해제). 상세 정보는 아래 안내 줄의 "정보"에서 본다.
      const tapTile=(c,dir)=>{const n=installed(c[0]),on=tapCard===c[0];return `<button type="button" class="rt-card-info-chip rt-palette-tile rt-tap-tile${on?' rt-tap-tile-on':''}" data-tap-card="${c[0]}" data-palette-dir="${dir}" aria-pressed="${on}" title="누른 뒤 후면 ${dirWord(dir)} 슬롯을 누르면 장착"><img draggable="false" src="${cardAsset(c[0])}" alt=""><span><strong>${sigBadge(c[1])}${c[0]}</strong><small>${esc(c[1])}</small></span>${n?`<b aria-label="장착 ${n}장">× ${n}</b>`:''}</button>`};
      const chip=c=>`<button type="button" class="rt-card-info-chip" data-card-info="${c[0]}"><strong>${sigBadge(c[1])}${c[0]}</strong><small>${esc(c[1])}</small></button>`;
      const group=dir=>`<div class="rt-card-info-group rt-card-info-group-${dir}"><span>${dir==='input'?'입력':'출력'} 카드</span><div>${f[dir].map(c=>drag?tile(c,dir):tap?tapTile(c,dir):chip(c)).join('')}</div></div>`;
      return `<section class="rt-card-info-bar${drag||tap?' rt-card-palette':''}" aria-label="카드 상세 정보"><div class="rt-card-info-head"><strong>카드 정보</strong><small>${drag?'버튼을 누르면 상세 정보, 후면 슬롯으로 끌어 놓으면 카드가 장착됩니다(입력 카드는 입력 슬롯, 출력 카드는 출력 슬롯)':tap?'카드를 누른 뒤 후면의 같은 방향 슬롯을 누르면 장착됩니다(입력 카드는 입력 슬롯, 출력 카드는 출력 슬롯)':'버튼을 누르면 카드별 포트·해상도·규격을 볼 수 있습니다'}</small></div>${group('input')}${group('output')}</section>`;
    }
    // 0.184 눌러서 옮기기 안내 줄: 화면 아래에 붙어 따라다니며(sticky) 지금 고른 카드·이동 중인 카드와 할 일을 알려 준다.
    function tapBanner(){
      if(!tapMode()||(!tapCard&&!tapMove))return '';
      if(tapMove){const id=state.placements[tapMove],label=id==='BLANK'?'블랭크 커버':id;return `<div class="rt-tap-banner" role="status"><span><b>${esc(label)}</b> 이동 중 · 옮길 ${dirWord(slotDir(tapMove))} 슬롯을 누르세요</span><button type="button" class="rt-button" data-tap-cancel>취소</button></div>`}
      return `<div class="rt-tap-banner" role="status"><span><b>${esc(tapCard)}</b> 선택됨 · ${dirWord(cardDir(tapCard))} 슬롯을 누르면 장착</span><button type="button" class="rt-button rt-quiet" data-tap-info>정보</button><button type="button" class="rt-button" data-tap-cancel>끝내기</button></div>`;
    }
    function openCardInfo(id){
      const c=card(id);if(!c)return;
      const info=cardSpecs[id]||{},dir=families[state.family].input.some(item=>item[0]===id)?'입력':'출력';
      const links=RtCore.choices(id);
      const rows=[['구분',`${state.family} ${dir} 카드`],['신호',c[1]],['채널',`${c[2]}채널`],...(info.specs||[]),...(links.length?[['연동 전송기',links.join(', ')]]:[])];
      const dialog=document.createElement('dialog');
      dialog.className='rt-card-info-modal';
      dialog.setAttribute('aria-labelledby','rt-card-info-title');
      dialog.innerHTML=`<div class="rt-card-modal-head"><div><span class="rt-eyebrow">${dir} 카드 · ${esc(state.family)}</span><h3 id="rt-card-info-title">${esc(id)}</h3>${info.title?`<p class="rt-card-info-sub">${esc(info.title)}</p>`:''}</div><button type="button" class="rt-card-modal-close" data-card-info-close aria-label="카드 상세 정보 닫기">×</button></div><div class="rt-card-info-body"><div class="rt-card-info-plate"><img src="${cardAsset(id)}" alt="${esc(id)} 카드 후면 판넬"></div>${cardTips[id]?`<p class="rt-card-info-tip">${esc(cardTips[id])}</p>`:''}<table class="rt-card-info-table"><tbody>${rows.map(([k,v])=>`<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}</tbody></table>${info.note?`<p class="rt-card-info-note">${esc(info.note)}</p>`:''}${featureCta(id)}${info.missing?`<p class="rt-card-info-missing">상세 사양 준비 중 · ${esc(info.missing)}</p>`:''}<p class="rt-card-info-src">${[info.page?`알티컴 종합 카탈로그 2026 (국문) ${info.page}쪽`:'',info.source?esc(info.source):''].filter(Boolean).join(' · ')||'제조사 자료 확인 중'}</p></div><div class="rt-card-modal-foot"><button type="button" class="rt-button" data-card-info-close>닫기</button></div>`;
      const opener=document.activeElement;
      const finish=()=>{if(dialog.open)dialog.close();dialog.remove();opener?.focus?.({preventScroll:true})};
      dialog.addEventListener('click',event=>{if(event.target===dialog||event.target.closest('[data-card-info-close]'))finish()});
      dialog.addEventListener('cancel',event=>{event.preventDefault();finish()});
      root.appendChild(dialog);
      if(typeof dialog.showModal==='function'){dialog.showModal();dialog.querySelector('.rt-card-modal-close').focus()}else dialog.setAttribute('open','');
    }
    // 0.203 XDM-WOS100 레이어 구성도 + 비디오 프로세서 레이어 비교 팝업(02 프레임 선택 XDM). 카드 상세 팝업(openCardInfo)과 같은 dialog 방식.
    // 0.204(사용자 지적 2026-10-12 03 카드 슬롯의 WOS100 카드 상세 팝업을 보며 "안보여"): 같은 팝업을 WOS100 카드 상세 팝업과 출력 카드 선택 팝업의 활용 TIP에서도 연다. 카드 상세 dialog 위에 겹쳐 열리는 두 번째 dialog다.
    // 표의 값은 각 제조사 데이터시트와 사용자가 제공한 Aquilon RS4 데이터시트(AQL-RS4-EN-20260401)에서 옮겼다. 제조사마다 "레이어" 정의가 달라 비고를 함께 적는다.
    // WOS100의 4레이어는 구성기 카드 설명(cardTips)과 같은 값이다. 0.207부터 "출력 1개에 4K/60 소스 4개"는 서울영상테크 확인(2026-10-12)이며,
    // 0.210: 레이어를 쓰면(1개라도) WOS100 카드 4포트가 모두 같은 화면을 낸다(알티컴 확인, 사용자 전달 2026-10-13). HOS100의 짝 포트 규칙과 다르다.
    const layerCompareRows=[
      ['Analog Way','Aquilon RS4','24','16','12','24','믹싱 레이어 최대 · 분할 레이어 사용 시 24 / 48','RS4 데이터시트'],
      ['Analog Way','Aquilon RS2','16','12','8','16','믹싱 레이어 최대 · 분할 레이어 사용 시 16 / 32','제조사 데이터시트'],
      ['Analog Way','Aquilon RS1','16','8','4','8','믹싱 레이어 최대 · 분할 레이어 사용 시 8 / 16','제조사 데이터시트'],
      ['Analog Way','Zenith 200','14 + 2K 2','6','4 믹싱 / 8 분할','—','4K 레이어만 명시 · PGM 4K/60 ×4','제조사 데이터시트'],
      ['Analog Way','Zenith 100','11 + 2K 2','4','3 믹싱 / 6 분할','—','4K 레이어만 명시 · PGM 4K/60 ×3','제조사 데이터시트'],
      ['Analog Way','Pulse 4K · Eikos 4K','8 + 2K 2','2','2 믹싱 / 4 분할','—','라이브 배경 + 4K 레이어 + 4K 정지영상 전경 1','제조사 데이터시트'],
      ['NovaStar','H5','40 ch','12 ch','4 / 출력 카드','16 / 출력 카드','출력 카드 1매당 2K 16 · DL 8 · 4K 4 · 섀시 상한 48','제조사 데이터시트'],
      ['NovaStar','H2','16 ch','8 ch','4 / 출력 카드','16 / 출력 카드','출력 카드 1매당 2K 16 · DL 8 · 4K 4 · 섀시 상한 32','제조사 데이터시트'],
      ['Colorlight','X100 Pro-7U','8','8','64 (2K/4K 구분 없음)','','사양서가 레이어를 해상도로 나누지 않음 · 최대 로드 52 MP','제조사 데이터시트'],
      ['Colorlight','X100 Pro-4U · 2U','4 · 2','4','32 (2K/4K 구분 없음)','','최대 로드 26 MP','제조사 데이터시트'],
      ['Magnimage','LED-780H','—','—','—','4 / 출력','입력이 2K급(DVI·HDMI 1.3·DP 1.2·3G-SDI) · 비스플라이싱 모드','제조사 데이터시트'],
      ['RTCOM','XDM-WOS100','매트릭스 입력','4 / 카드','4 / 출력 1개','—','출력 1개에 4K/60 소스 4개를 레이어로 합성 · 커맨드 설정 · 레이어를 쓰면 카드 4포트가 같은 화면','카탈로그 9쪽 · 서울영상테크 확인']
    ];
    // 0.207(사용자 요청 2026-10-12 "wos 출력1개에 4K60 소스.4개를 VP처럼 레이어링 할 수 있게 변경해그리고 선도 꼬여 있어"):
    // 2×2 비디오 월 그림(출력 4선이 서로 교차)을 "출력 1개(OUT 1)에 4K/60 소스 4개를 레이어로 합성하는 비디오 프로세서 방식" 그림으로 바꾼다.
    // 소스 → 입력 카드 → 매트릭스 → WOS100 레이어 1~4 → 합성 → OUT 1 → 디스플레이 1대. 신호선(rt-layer-route)은 모두 수평선이라 서로 교차하지 않는다(e2e 확인).
    // 0.214(사용자 요청 2026-10-13 "출력 디스플레이를 4K 네 판으로 표시하고 레이어 4개를 연출한 화면으로 해줘. 그러면 WOS 카드를 네 장을 쓰는 거겠지",
    // "이렇게 하면은 HOS 카드랑 크게 차이점이 없어"): 디스플레이 1대 그림은 HOS100 멀티뷰와 구별되지 않으므로, 매트릭스가 소스 1~4를 WOS100 카드 4장에 모두 보내고
    // 카드마다 OUT 1이 4K 디스플레이 한 대(2×2 비디오 월의 한 조각)를 맡는 그림으로 바꾼다. 레이어 2·3은 화면 경계에 걸쳐, 카드 사이 출력 동기(0.211)가 왜 필요한지 보인다.
    // 신호선은 여전히 모두 수평선(세로 그림은 수직선)이라 교차하지 않고, 카드 n의 선 끝에 "화면 n"을 적어 비디오 월의 화면 번호와 짝을 맞춘다.
    // 색은 QMS 06 화면 구성 모드(src/products.js LAYOUT_COLORS)의 입력 1~4번 색이다. 레이어를 쓰면(1개라도) 2~4번 포트에 1번과 같은 화면이 나와 따로 쓸 수 없으므로(0.210 알티컴 확인) 회색 점선 상자로 표시한다.
    const LAYER_SOURCES=[['PC 1','#2f7cf6'],['PC 2','#f08c1a'],['카메라','#1fb45a'],['미디어 서버','#9b51e0']];
    // 0.214 레이어 1~4 창 [x, y, 폭, 높이](가로 그림 좌표). 1번은 비디오 월 전체 배경, 2·3번은 화면 경계에 걸침, 4번은 화면 2 안.
    const LAYER_WINDOWS=[[660,118,300,170],[676,132,150,96],[776,180,146,78],[890,128,60,36]];
    const WALL_PANELS=[[660,118],[813,118],[660,205],[813,205]]; // 4K 디스플레이 1~4(2×2) 왼쪽 위 모서리
    // PC는 가로 그림(왼쪽 → 오른쪽), 휴대폰 폭(640px 이하)은 세로 그림(위 → 아래)을 CSS로 골라 보여 준다. 두 그림이 한 문서에 함께 있으므로
    // 그라데이션·그림자·화살촉 id는 그림마다 접두어(p)를 달리한다(숨긴 쪽 정의를 참조하면 색이 그려지지 않는다).
    // 화살촉은 SVG 마커 안의 currentColor가 선 색을 따르지 않아 검게 나오므로 색마다 마커를 만들고, 굵은 선에서도 커지지 않게 userSpaceOnUse로 크기를 고정한다.
    const layerTxt=(x,y,t,a='')=>`<text x="${x}" y="${y}" ${a}>${t}</text>`;
    // 0.209 XDM 커맨드 가이드(알티컴 1013판, 사용자 결정 2026-10-13 "공개 진행") 링크. 이 팝업은 제품정보 화면 밖(구성기)에서도 열리므로
    // 제품정보의 PDF.js 팝업 대신 해당 쪽을 새 탭으로 연다. page는 가이드에 인쇄된 쪽 번호이고 PDF 쪽은 1 크다.
    const CMD_GUIDE='output/design/assets/docs/xdm-command-guide.pdf';
    const cmdGuideLinks=(page,what)=>`<p class="rt-cmd-guide"><span>XDM 커맨드 가이드</span><a href="${CMD_GUIDE}#page=${page+1}" target="_blank" rel="noopener" data-cmd-guide="${page}">${what} 보기 <small>${page}쪽</small></a><a href="${CMD_GUIDE}" download="xdm-command-guide.pdf">↓ 다운로드</a></p>`;
    const layerMk=(p,col)=>p+'a'+col.slice(1);
    function layerDefs(p){
      const arrows=[...LAYER_SOURCES.map(c=>c[1]),'#2aa3dc','#e39a2f'].map(col=>`<marker id="${layerMk(p,col)}" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="9" markerHeight="9" orient="auto"><path d="M0 0L10 5L0 10z" fill="${col}"/></marker>`).join('');
      const grads=LAYER_SOURCES.map(([,col],i)=>`<linearGradient id="${p}g${i+1}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${col}"/><stop offset="1" stop-color="${col}" stop-opacity=".7"/></linearGradient>`).join('');
      return `<defs>${arrows}${grads}<filter id="${p}sh" x="-10%" y="-10%" width="130%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="2" flood-color="#000" flood-opacity=".45"/></filter></defs>`;
    }
    const layerRoute=(p,d,col,arrow=true,w=2)=>`<path class="rt-layer-route" d="${d}" stroke="${col}" stroke-width="${w}" fill="none"${arrow?` marker-end="url(#${layerMk(p,col)})"`:''}/>`;
    // 디스플레이 화면(가로 그림 좌표): 4K 디스플레이 4대를 2×2로 붙인 비디오 월(7680x4320) 하나에 레이어 1~4를 겹친다.
    // 레이어 2·3은 화면 경계에 걸쳐 놓아, 카드 4장이 각자 맡은 화면 조각을 같은 박자(출력 동기)로 내야 이어진 그림이 된다는 점을 보인다.
    // 패널 사이 이음매(베젤)와 화면 번호는 레이어 위에 그린다. 세로 그림은 같은 내용을 transform으로 옮겨 쓴다.
    function layerScreen(p){
      const t=layerTxt;
      const wins=LAYER_WINDOWS.map(([x,y,w,h],i)=>`<rect class="rt-layer-win" data-layer="${i+1}" x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${p}g${i+1})"${i?` stroke="#fff" stroke-width="1.5" filter="url(#${p}sh)"`:''}/><path d="M${x} ${y+h}V${y+h*0.8}Q${x+w*0.3} ${y+h*0.62} ${x+w*0.55} ${y+h*0.78}T${x+w} ${y+h*0.72}V${y+h}Z" fill="#fff" fill-opacity=".16"/>`).join('');
      const seams='<rect x="809" y="118" width="4" height="170" fill="#1f2532"/><rect x="660" y="201" width="300" height="4" fill="#1f2532"/>';
      const badges=WALL_PANELS.map(([x,y],i)=>`<rect class="rt-wall-panel" data-screen="${i+1}" x="${x+3}" y="${y+3}" width="44" height="14" rx="3" fill="#0b0d12" fill-opacity=".78"/>`+t(x+25,y+13.5,`화면 ${i+1}`,'fill="#fff" font-weight="700" font-size="9" text-anchor="middle"')).join('');
      return wins+t(668,281,'레이어 1 · 배경 (PC 1)','fill="#fff" font-weight="700" font-size="11"')+t(686,150,'레이어 2 · PC 2','fill="#fff" font-weight="700" font-size="11"')
        +t(819,247,'레이어 3 · 카메라','fill="#fff" font-weight="700" font-size="11"')+t(920,146,'레이어 4','fill="#fff" font-weight="700" font-size="10" text-anchor="middle"')+t(920,160,'미디어 서버','fill="#fff" font-size="8.5" text-anchor="middle"')
        +seams+badges;
    }
    const layerOrder=(x0,y,step,w)=>[4,3,2,1].map((n,i)=>`<rect x="${x0+i*step}" y="${y}" width="${w}" height="20" rx="3" fill="${LAYER_SOURCES[n-1][1]}"/>`+layerTxt(x0+i*step+w/2,y+14,`레이어 ${n}`,'fill="#fff" font-weight="700" font-size="9.5" text-anchor="middle"')).join('');
    // WOS100 카드 1장(상자 안): 이름, 레이어 1~4 칩, OUT 1 단자. 가로 그림은 cx 왼쪽 끝 기준, 세로 그림은 가운데 기준이다.
    const wosChips=(x,y,size)=>LAYER_SOURCES.map(([,col],i)=>`<rect x="${x+i*(size+3)}" y="${y}" width="${size}" height="${size-2}" rx="2" fill="${col}"/>`+layerTxt(x+i*(size+3)+size/2,y+size-4.5,i+1,`fill="#fff" font-weight="700" font-size="${size<12?7.5:8.5}" text-anchor="middle"`)).join('');
    const LAYER_ARIA='aria-label="4K/60 소스 4개가 XDM 매트릭스를 거쳐 WOS100 카드 4장에 모두 들어가고, 카드마다 레이어 1~4를 합성해 OUT 1로 4K 디스플레이 4대(2×2 비디오 월)의 화면 한 조각씩을 내는 구성도. 카드 4장의 출력 동기가 맞아 화면 경계에 걸친 레이어가 이어져 보인다" font-family="Pretendard Variable, Pretendard, system-ui, sans-serif" font-size="12"';
    function layerCompareSvg(){
      const p='rt-lw-',t=layerTxt,R=[132,186,240,294],route=(...a)=>layerRoute(p,...a);
      const rows=LAYER_SOURCES.map(([name,col],i)=>{const y=R[i],n=i+1;return `<rect x="20" y="${y-17}" width="136" height="34" rx="5" fill="${col}"/>`
        +t(30,y+4,esc(name),'fill="#fff" font-weight="700" font-size="12"')+t(148,y+4,'4K/60','fill="#fff" font-size="10" text-anchor="end"')
        +route(`M156 ${y} H238`,col)
        +`<rect x="240" y="${y-14}" width="70" height="28" rx="3" fill="#0f2238" stroke="${col}" stroke-width="1.5"/>`+t(275,y+4,`입력 ${n}`,'fill="#fff" font-size="10.5" text-anchor="middle"')
        +route(`M310 ${y} H328`,col)}).join('');
      // 카드 4장: 매트릭스가 소스 1~4를 카드마다 모두 보내고(레이어 1~4), 카드마다 OUT 1이 화면 한 대를 맡는다.
      const cards=R.map((y,i)=>{const n=i+1;return route(`M362 ${y} H396`,'#2aa3dc',true,3)
        +`<rect class="rt-wos-card" x="398" y="${y-23}" width="190" height="46" rx="4" fill="#22426a" stroke="#2aa3dc" stroke-width="1.5"/>`
        +t(408,y-6,`XDM-WOS100 #${n}`,'fill="#fff" font-weight="700" font-size="10.5"')+wosChips(408,y+2,14)+t(478,y+12,'레이어 합성','fill="#c9d6e8" font-size="9"')
        +`<rect x="540" y="${y-12}" width="42" height="24" rx="3" fill="#0f2238" stroke="#2aa3dc" stroke-width="1.5"/>`+t(561,y+4,'OUT 1','fill="#fff" font-weight="700" font-size="10" text-anchor="middle"')
        +route(`M582 ${y} H648`,'#2aa3dc',true,3)+t(615,y-6,`화면 ${n}`,'fill="#1c86b8" font-weight="700" font-size="9.5" text-anchor="middle"')}).join('');
      return `<svg class="rt-layer-svg-wide rt-pg-dark-svg" viewBox="0 0 980 414" role="img" ${LAYER_ARIA}>`+layerDefs(p)
        +t(490,28,'XDM-WOS100 4장 · 4K 디스플레이 4대(2×2)에 4K/60 소스 4개를 비디오 프로세서처럼 레이어로 합성','text-anchor="middle" font-weight="700" font-size="15" fill="#1f2532"')
        +t(20,104,'입력 소스 · 4K/60 ×4','font-weight="700" font-size="12" fill="#1f2532"')
        +'<rect x="214" y="50" width="380" height="288" rx="8" fill="#17304f"/>'+t(230,73,'XDM 메인프레임','fill="#fff" font-weight="700" font-size="13"')+t(580,73,'XDM-12 … XDM-216','fill="#c9d6e8" font-size="10" text-anchor="end"')
        +'<rect x="228" y="84" width="94" height="242" rx="5" fill="#22426a"/>'+t(275,104,'입력 카드','fill="#fff" font-weight="700" font-size="11" text-anchor="middle"')
        +'<rect x="330" y="112" width="32" height="204" rx="4" fill="#2a4d7a" stroke="#4f79ad"/>'+['매','트','릭','스'].map((c,i)=>t(346,190+i*15,c,'fill="#fff" font-weight="700" font-size="11" text-anchor="middle"')).join('')
        +t(346,104,'분배','fill="#c9d6e8" font-size="10" text-anchor="middle"')
        +t(493,104,'XDM-WOS100 ×4','fill="#fff" font-weight="700" font-size="11" text-anchor="middle"')
        +rows+cards
        // 0.210 레이어를 쓰면(1개라도) 카드의 OUT 2~4에 OUT 1과 같은 화면이 나와 따로 쓸 수 없음(알티컴 확인, 사용자 전달 2026-10-13)
        +t(493,331,'OUT 2~4: OUT 1과 같은 화면 · 사용 불가','fill="#c9d6e8" font-size="9.5" text-anchor="middle"')
        +t(810,98,'4K 디스플레이 4대 · 2×2 비디오 월 (7680x4320)','text-anchor="middle" font-weight="700" font-size="12" fill="#1f2532"')
        +'<rect x="652" y="110" width="316" height="186" rx="6" fill="#1f2532"/><rect x="660" y="118" width="300" height="170" fill="#0b0d12"/>'+layerScreen(p)
        +t(810,314,'카드 4장 출력 동기(싱크) · 화면 경계에 걸친 레이어도 어긋나지 않음','text-anchor="middle" fill="#1c4f8a" font-weight="700" font-size="10.5"')
        +t(652,345,'겹침 순서','fill="#56627a" font-weight="700" font-size="10"')+layerOrder(710,331,62,58)+t(710,366,'왼쪽이 맨 앞, 오른쪽이 배경','fill="#56627a" font-size="9.5"')
        +t(20,336,'입력 카드: HIS100 · DPI100 · SIS100','fill="#56627a" font-size="10"')+t(20,350,'CIS100 · FIS100 어느 입력이든','fill="#56627a" font-size="10"')+t(20,364,'WOS100 레이어로 라우팅','fill="#56627a" font-size="10"')
        +'<rect x="330" y="372" width="160" height="32" rx="4" fill="#e39a2f"/>'+t(410,393,'제어 · 커맨드','text-anchor="middle" fill="#1a1200" font-weight="700" font-size="12"')
        +`<path d="M410 372 V342" stroke="#e39a2f" stroke-width="2" fill="none" marker-end="url(#${layerMk(p,'#e39a2f')})"/>`
        +t(500,384,'레이어 겹침 설정은 커맨드 전용(XDM 커맨드 가이드)','fill="#56627a" font-size="10"')+t(500,398,'전면 LCD · RS-232 · LAN(TCP/IP)','fill="#56627a" font-size="10"')
        +'</svg>';
    }
    // 휴대폰 세로 그림: 같은 흐름을 위 → 아래로 그린다. 왼쪽 칸(x 16~86)은 줄 이름, 신호선은 모두 수직선이다.
    function layerCompareTallSvg(){
      const p='rt-lt-',t=layerTxt,C=[132,204,276,348],route=(...a)=>layerRoute(p,...a),k=304/300;
      const cols=LAYER_SOURCES.map(([name,col],i)=>{const x=C[i],n=i+1;return `<rect x="${x-33}" y="84" width="66" height="40" rx="5" fill="${col}"/>`
        +t(x,101,esc(name),'fill="#fff" font-weight="700" font-size="11" text-anchor="middle"')+t(x,116,'4K/60','fill="#fff" font-size="9" text-anchor="middle"')
        +route(`M${x} 124 V166`,col)
        +`<rect x="${x-31}" y="168" width="62" height="26" rx="3" fill="#0f2238" stroke="${col}" stroke-width="1.5"/>`+t(x,185,`입력 ${n}`,'fill="#fff" font-size="10" text-anchor="middle"')
        +route(`M${x} 194 V212`,col)
        +route(`M${x} 234 V252`,'#2aa3dc',true,3)
        +`<rect class="rt-wos-card" x="${x-33}" y="254" width="66" height="54" rx="4" fill="#22426a" stroke="#2aa3dc" stroke-width="1.5"/>`+t(x,267,`WOS100 #${n}`,'fill="#fff" font-weight="700" font-size="9" text-anchor="middle"')
        +wosChips(x-26,272,11)
        +`<rect x="${x-20}" y="287" width="40" height="16" rx="3" fill="#0f2238" stroke="#2aa3dc"/>`+t(x,298.5,'OUT 1','fill="#fff" font-weight="700" font-size="8.5" text-anchor="middle"')
        +route(`M${x} 308 V438`,'#2aa3dc',true,3)+t(x+5,392,`화면 ${n}`,'fill="#1c86b8" font-weight="700" font-size="9"')}).join('');
      return `<svg class="rt-layer-svg-tall rt-pg-dark-svg" viewBox="0 0 420 790" role="img" ${LAYER_ARIA}>`+layerDefs(p)
        +t(210,24,'XDM-WOS100 4장 · 4K 디스플레이 4대(2×2)에','text-anchor="middle" font-weight="700" font-size="14" fill="#1f2532"')+t(210,44,'4K/60 소스 4개를 레이어로 합성','text-anchor="middle" font-weight="700" font-size="14" fill="#1f2532"')
        +t(16,100,'입력 소스','font-weight="700" font-size="11" fill="#1f2532"')+t(16,114,'4K/60 ×4','font-size="10" fill="#56627a"')
        +'<rect x="8" y="140" width="404" height="206" rx="8" fill="#17304f"/>'+t(16,160,'XDM 메인프레임','fill="#fff" font-weight="700" font-size="12"')
        +t(16,185,'입력 카드','fill="#fff" font-weight="700" font-size="10"')+t(16,228,'매트릭스','fill="#c9d6e8" font-size="10"')+t(16,276,'XDM-','fill="#fff" font-weight="700" font-size="10"')+t(16,289,'WOS100','fill="#fff" font-weight="700" font-size="10"')+t(16,302,'×4','fill="#fff" font-weight="700" font-size="10"')
        +'<rect x="96" y="214" width="288" height="20" rx="3" fill="#2a4d7a" stroke="#4f79ad"/>'+t(240,228,'소스 1~4를 카드 4장에 모두 분배','fill="#fff" font-weight="700" font-size="9.5" text-anchor="middle"')
        +cols
        +t(240,330,'카드마다 OUT 2~4: OUT 1과 같은 화면 · 사용 불가','fill="#c9d6e8" font-size="9" text-anchor="middle"')+t(404,341,'XDM-12 … XDM-216','fill="#c9d6e8" font-size="9" text-anchor="end"')
        +t(16,368,'4K 디스플레이 4대','font-weight="700" font-size="11" fill="#1f2532"')+t(16,382,'2×2 (7680x4320)','font-size="10" fill="#56627a"')
        +'<rect x="50" y="440" width="320" height="188" rx="6" fill="#1f2532"/><rect x="58" y="448" width="304" height="172" fill="#0b0d12"/>'
        +`<g transform="translate(${(58-660*k).toFixed(2)} ${(448-118*k).toFixed(2)}) scale(${k.toFixed(4)})">${layerScreen(p)}</g>`
        +t(210,648,'카드 4장 출력 동기(싱크) · 화면 경계에 걸친 레이어도 어긋나지 않음','text-anchor="middle" fill="#1c4f8a" font-weight="700" font-size="10"')
        +t(16,680,'겹침 순서','fill="#56627a" font-weight="700" font-size="10"')+layerOrder(88,666,80,74)+t(88,703,'왼쪽이 맨 앞, 오른쪽이 배경','fill="#56627a" font-size="9.5"')
        +t(16,728,'입력 카드: HIS100 · DPI100 · SIS100 · CIS100 · FIS100','fill="#56627a" font-size="10"')+t(16,742,'어느 입력이든 WOS100 레이어로 라우팅','fill="#56627a" font-size="10"')
        +'<rect x="16" y="752" width="124" height="30" rx="4" fill="#e39a2f"/>'+t(78,772,'제어 · 커맨드','text-anchor="middle" fill="#1a1200" font-weight="700" font-size="11"')
        +t(150,764,'레이어 겹침 설정은 커맨드 전용','fill="#56627a" font-size="10"')+t(150,778,'(XDM 커맨드 가이드) · LCD · RS-232 · LAN','fill="#56627a" font-size="10"')
        +'</svg>';
    }
    // 0.207(사용자 요청 2026-10-12 "HOS100카드와 컨셉과 아날로그웨이 브로셔와 잘 믹싱해봐"): WOS100 팝업에 두 가지를 섞는다.
    // - HOS100 멀티뷰 팝업(0.205·0.206): 안내 상자 + QMS 06과 같은 모니터 그림(RtMonitorLayoutSvg)으로 그린 배치 예시 카드
    // - Analog Way 데이터시트(0.203 요청 때 받은 Aquilon RS4 응용 구성도): 핵심 수치 띠, 흰 테두리 레이어와 "레이어 n · 4K/60" 표기
    // 배치 예시는 레이어(소스) 4개 이하를 출력 1개에 겹치는 대표 모양이다. 칸 순서가 그리는 순서라 뒤 칸이 앞에 겹친다(큰 번호가 앞). 칸의 숫자는 레이어 번호다.
    // 칸은 [번호, x, y, 폭, 높이, 숫자 x, 숫자 y](화면 0~100)이다. 배경 숫자가 창에 가려지면 숫자 위치를 빈 곳으로 옮긴다(자유 배치).
    // 0.210 포트 칩: 레이어를 쓰면(1개라도) WOS100 카드 4포트가 모두 같은 화면을 낸다(알티컴 확인, 사용자 전달 2026-10-13).
    // 그래서 레이어 수와 상관없이 1번 합성 · 2~4번 1번과 같은 화면으로 표시한다(0.209의 HOS100식 짝 포트 규칙은 WOS100에 맞지 않아 뺌).
    const wosLayouts=[
      {name:'자유 배치',desc:'배경 위에 크기가 다른 창 3개를 겹쳐 배치',cells:[[1,0,0,100,100,15,80],[2,4,7,50,50],[3,35,48,41,41],[4,74,6,24,25]]},
      {name:'배경 + PIP 3',desc:'전체 배경 위 세 모서리에 작은 화면',cells:[[1,0,0,100,100],[2,5,8,30,30],[3,65,8,30,30],[4,65,62,30,30]]},
      {name:'PBP + PIP + 로고',desc:'좌우 2분할 가운데 작은 화면, 오른쪽 위 로고',cells:[[1,0,0,50,100],[2,50,0,50,100],[3,32,52,36,40],[4,82,5,14,16]]},
      {name:'쿼드',desc:'소스 4개를 4분할로 나란히',cells:[[1,0,0,50,50],[2,50,0,50,50],[3,0,50,50,50],[4,50,50,50,50]],tiled:true},
      {name:'L자형',desc:'메인 화면 + 오른쪽 2개 + 아래 띠',cells:[[1,0,0,70,75],[2,70,0,30,37.5],[3,70,37.5,30,37.5],[4,0,75,100,25]],tiled:true},
      {name:'배경 + 하단 띠',desc:'전체 배경 아래에 자막·정보 띠',cells:[[1,0,0,100,100],[2,0,78,100,22]]}
    ];
    const wosKeys=[['4','레이어','출력 1개에 겹치는 소스 수'],['4K/60','레이어 소스','레이어마다 4K/60 소스'],['HDMI 2.0','출력 4포트','4K/60 @ 4:4:4'],['커맨드','겹침 설정','RS-232 · LAN(TCP/IP)']];
    function wosLayoutCards(){
      return wosLayouts.map(layout=>{
        const nums=layout.cells.map(c=>c[0]),fig=globalThis.RtMonitorLayoutSvg?.(layout.cells,{cellClass:'rt-wos-cell'})||'';
        const ports=['main','dup','dup','dup'];
        const portWord={main:'합성',dup:'1번 동일'},portLabel={main:'합성 화면 출력',dup:'1번과 같은 화면'};
        const chips=`<ol class="rt-hos-ports rt-wos-ports" aria-label="이 배치에서 출력 포트 1~4 상태">${ports.map((p,i)=>`<li class="rt-hos-port-${p}" aria-label="${i+1}번 포트 ${portLabel[p]}"><b>${i+1}</b><span aria-hidden="true">${portWord[p]}</span></li>`).join('')}</ol>`;
        const order=layout.tiled?'<p class="rt-wos-tiled">나란히 배치 · 겹치지 않음</p>'
          :`<div class="rt-wos-order"><span>앞</span><ol aria-label="겹침 순서, 앞에서 뒤로">${[...nums].reverse().map(n=>`<li style="background:${LAYER_SOURCES[n-1][1]}" aria-label="레이어 ${n}">${n}</li>`).join('')}</ol><span>뒤</span></div>`;
        return `<li class="rt-hos-layout rt-wos-layout"><div class="rt-hos-fig">${fig}</div><div class="rt-hos-meta"><strong>${layout.name}</strong><span class="rt-hos-layers">레이어 ${nums.length}개</span></div><p>${layout.desc}</p>${order}${chips}</li>`;
      }).join('');
    }
    function openLayerCompare(){
      const rows=layerCompareRows.map(r=>'<tr><td class="rt-layer-brand">'+esc(r[0])+'</td><td><strong>'+esc(r[1])+'</strong></td><td class="rt-layer-num">'+esc(r[2])+'</td><td class="rt-layer-num">'+esc(r[3])+'</td>'+(r[5]===''?'<td class="rt-layer-num" colspan="2">'+esc(r[4])+'</td>':'<td class="rt-layer-num">'+esc(r[4])+'</td><td class="rt-layer-num">'+esc(r[5])+'</td>')+'<td>'+esc(r[6])+'</td><td class="rt-layer-src">'+esc(r[7])+'</td></tr>').join('');
      const dialog=document.createElement('dialog');
      dialog.className='rt-card-info-modal rt-layer-modal';
      dialog.setAttribute('aria-labelledby','rt-layer-title');
      dialog.innerHTML='<div class="rt-card-modal-head"><div><span class="rt-eyebrow">XDM 출력 카드 · 레이어</span><h3 id="rt-layer-title">XDM-WOS100 레이어 구성도 · 비디오 프로세서 비교</h3><p class="rt-card-info-sub">HDMI (Wall Overlay) Output Slot · 4포트 · 4K/60 @ 4:4:4</p></div><button type="button" class="rt-card-modal-close" data-layer-close aria-label="레이어 비교 닫기">×</button></div>'
        +'<div class="rt-card-info-body"><p class="rt-card-info-tip">WOS100은 출력 1개에 4K/60 소스 4개를 레이어로 겹쳐, 비디오 프로세서처럼 한 화면을 구성합니다. 매트릭스의 어느 입력 슬롯 소스든 레이어로 보낼 수 있습니다. 아래 구성도는 카드 4장이 4K 디스플레이 4대(2×2)를 한 화면처럼 나눠 맡는 예입니다.</p>'
        +'<ul class="rt-wos-keys" aria-label="XDM-WOS100 핵심 수치">'+wosKeys.map(([big,label,sub])=>'<li><b>'+big+'</b><span>'+label+'</span><small>'+sub+'</small></li>').join('')+'</ul>'
        +'<div class="rt-layer-figure">'+layerCompareSvg()+layerCompareTallSvg()+'</div>'
        +'<div class="rt-hos-warn rt-wos-warn" role="note"><strong>레이어를 쓰면 카드 4포트가 모두 같은 화면을 냅니다</strong><ul><li>레이어를 <b>1개만 써도</b> 2~4번 포트에 1번과 같은 합성 화면이 나와 <b>따로 쓸 수 없습니다.</b> 레이어 모드에서 카드 1장은 합성 화면 1개를 냅니다.</li><li>HOS100(레이어 2개면 짝 포트만 사용 불가)과 다릅니다. 포트를 각각 쓰려면 스위칭 모드로 씁니다.</li></ul></div>'
        +'<h4 class="rt-layer-h">레이어 배치 예시 · 출력 1개</h4><p class="rt-wos-lead">칸의 숫자는 레이어(소스) 번호이고, 큰 번호가 앞에 겹칩니다. 아래 칩은 이 배치를 1번 포트에 냈을 때 1~4번 포트 상태입니다.</p><ul class="rt-hos-grid rt-wos-grid">'+wosLayoutCards()+'</ul>'
        +'<ul class="rt-layer-notes"><li>레이어 겹침 설정은 커맨드 전용입니다(RS-232 · LAN(TCP/IP), XDM 커맨드 가이드 44쪽부터). 커맨드로 레이어마다 입력, 화면 위치·크기(X·Y·W·H), 겹침 순서를 정하고, 레이어마다 같은 카드의 출력 포트 하나를 자원으로 지정합니다(알티컴 회신 2026-10-13).</li><li>WOS100의 다른 쓰임(카탈로그 9쪽): 비디오 월 모드는 HDMI 4포트로 2×2 비디오 월 한 면을 구성하고, 스위칭 모드는 4포트를 각각 출력합니다(심리스 전환).</li></ul>'
        // 0.209 커맨드 가이드 특장점(사용자 선택 2026-10-13 "WOS100 LED 모드·로고"): LED 모드 56~57쪽, 로고 이미지 43쪽
        +'<div class="rt-wos-feats"><div><strong>LED 모드</strong><p class="rt-wos-sync"><b>출력 동기(싱크)가 맞아 LED 화면에 씁니다.</b> WOS100 2~3장으로 LED S-BOX 1·2에 나눠 보낼 때도 카드 사이 동기가 맞습니다. HOS100과의 가장 큰 차이로, HOS100은 레이어를 만들 수 있지만 동기가 맞지 않아 LED에 적용하기 어렵습니다.</p><p>출력 포트마다 LED 픽셀(가로×세로)을 지정해 비표준 해상도 LED 화면을 구동합니다. 예: 2560x1080 + 1920x1080 = 4480x1080 화면을 카드 1장으로 구성(가이드 56~57쪽). 출고 시에는 일반 스위칭 모드이고, LED 모드로 바꾸는 데 약 10초 걸립니다.</p></div><div><strong>로고 이미지 출력</strong><p>입력 대신 로고 이미지(권장 960x540)를 월에 띄웁니다(가이드 43쪽).</p></div></div>'
        +cmdGuideLinks(44,'Wall Overlay 커맨드')
        +'<h4 class="rt-layer-h">비디오 프로세서 레이어 비교 · 2K / 4K 믹싱 레이어 수</h4><div class="rt-layer-scroll"><table class="rt-card-info-table rt-layer-table"><thead><tr><th scope="col">제조사</th><th scope="col">모델</th><th scope="col">4K/60p 입력</th><th scope="col">4K/60p 출력</th><th scope="col">4K 레이어</th><th scope="col">2K/DL 레이어</th><th scope="col">레이어 정의 · 비고</th><th scope="col">근거</th></tr></thead><tbody>'+rows+'</tbody></table></div>'
        +'<ul class="rt-layer-notes"><li>Aquilon의 4K 레이어 하나는 2K(DL) 레이어 둘과 같고, 분할(split) 레이어로 쓰면 다시 2배가 됩니다.</li><li>NovaStar H의 값은 출력 카드 1매 기준이며 전역 합산이 아닙니다. 섀시 상한과 카드당 자원 중 작은 쪽이 실제 한도입니다.</li><li>Colorlight X100 Pro 사양서는 레이어를 해상도로 나누지 않아 4K와 2K 칸을 합쳐 적었습니다.</li></ul>'
        +'<p class="rt-card-info-src">알티컴 종합 카탈로그 2026 (국문) 9쪽 · 출력 1개 4레이어 구성은 서울영상테크 확인(2026-10-12) · 포트 조건(레이어를 쓰면 카드 4포트 같은 화면)은 알티컴 확인(2026-10-13) · 커맨드 구조는 알티컴 회신(2026-10-13)·XDM 커맨드 가이드(1013판) 43~57쪽 · Analog Way Aquilon RS4 Technical Datasheet (AQL-RS4-EN-20260401) · 각 제조사 데이터시트(Analog Way·NovaStar·Colorlight·Magnimage)</p></div>'
        +'<div class="rt-card-modal-foot"><button type="button" class="rt-button" data-layer-close>닫기</button></div>';
      const opener=document.activeElement;
      const finish=()=>{if(dialog.open)dialog.close();dialog.remove();opener?.focus?.({preventScroll:true})};
      dialog.addEventListener('click',event=>{if(event.target===dialog||event.target.closest('[data-layer-close]'))finish()});
      dialog.addEventListener('cancel',event=>{event.preventDefault();finish()});
      root.appendChild(dialog);
      if(typeof dialog.showModal==='function'){dialog.showModal();dialog.querySelector('.rt-card-modal-close').focus()}else dialog.setAttribute('open','');
    }
    // 0.205 XDM-HOS100 멀티뷰 레이아웃 팝업. 레이아웃 그림은 매뉴얼 KV08 32~34쪽(Multiview: Full1~4·Quad·Bottom·Right·PIP·PBP) 예시 그림의 배치를 따른다.
    // 포트 제한은 사용자 확인(2026-10-12 "레이어2개하면 1~2번 중 2번은 사용불가 4개 레이어 사용하면 2~4는 1번 동일화면 출력되서 사실상 사용불가",
    // "1~2번 중 2번은 사용불가, 3번 사용시 4번 사용불가로 보면 되"): 레이어는 카드 출력 포트 자원을 함께 쓴다. 레이어 2개는 1·2번, 3·4번이 짝이다.
    // ports: 1~4번 포트 상태(split 분할 화면 출력·off 사용 불가·dup 1번과 같은 화면). 2레이어 그림은 1·3번을 모두 분할한 경우다.
    // 칸은 [번호, x, y, 폭, 높이](화면 0~100)이고 QMS 06 화면 구성 모드와 같은 모니터 그림(src/products.js monitorLayoutSvg)으로 그린다(0.206 사용자 요청
    // "분할 구성예시를 QMS-88UX 분할예시와 같은 디자인 컨셉으로 진행해줘"). Bottom·Right는 매뉴얼 그림처럼 큰 화면 양옆·위아래가 검은 여백이다.
    // 0.209 커맨드 레이아웃 14종(XDM 커맨드 가이드 1013판 25~28쪽, OQ 커맨드 Lxx). 전면 메뉴 6종(hosLayouts)보다 많고 L00은 사용자 배치다.
    const HOS_CMD_LAYOUTS=[['L00','사용자 배치 · 창마다 위치·크기(X·Y·W·H)와 겹침 순서'],['L01~L04','1~4번 포트 각각 전체 화면'],['L05','쿼드뷰(4분할)'],['L06','위 1 · 아래 3'],['L07','왼쪽 1 · 오른쪽 3'],['L08','1·2번 PIP 고정'],['L09','1·2번 PIP 사용자 배치'],['L10','1·2번 PBP Full'],['L11','1·2번 PBP 16:9'],['L12','1~4번 PIP 고정'],['L13','1~4번 PIP 사용자 배치']];
    const hosLayouts=[
      {name:'Full 1~4',layers:1,desc:'입력 1~4번 중 한 소스를 전체 화면으로',cells:[[1,0,0,100,100]],labels:{1:'1~4'}},
      {name:'Quad',layers:4,desc:'4분할 쿼드뷰',cells:[[1,0,0,50,50],[2,50,0,50,50],[3,0,50,50,50],[4,50,50,50,50]],ports:['split','dup','dup','dup']},
      {name:'Bottom',layers:4,desc:'위 큰 화면 1 + 아래 작은 화면 3',cells:[[1,16.67,0,66.66,66.67],[2,0,66.67,33.33,33.33],[3,33.33,66.67,33.34,33.33],[4,66.67,66.67,33.33,33.33]],letterbox:true,ports:['split','dup','dup','dup']},
      {name:'Right',layers:4,desc:'왼쪽 큰 화면 1 + 오른쪽 작은 화면 3',cells:[[1,0,16.67,66.67,66.66],[2,66.67,0,33.33,33.33],[3,66.67,33.33,33.33,33.34],[4,66.67,66.67,33.33,33.33]],letterbox:true,ports:['split','dup','dup','dup']},
      {name:'PIP',layers:2,desc:'큰 화면 안에 작은 화면 1',cells:[[1,0,0,100,100],[2,72.5,70,27.5,30]],ports:['split','off','split','off'],pairNote:true},
      {name:'PBP',layers:2,desc:'한 화면에 2개를 나란히',cells:[[1,0,0,50,100],[2,50,0,50,100]],ports:['split','off','split','off'],pairNote:true}
    ];
    function hosLayoutSvg(layout){return globalThis.RtMonitorLayoutSvg?.(layout.cells,{labels:layout.labels,letterbox:layout.letterbox,cellClass:'rt-hos-cell'})||''}
    function openHosMultiview(){
      const portWord={split:'분할',off:'불가',dup:'1번 동일'},portLabel={split:'분할 화면 출력',off:'사용 불가',dup:'1번과 같은 화면'};
      const ports=layout=>layout.ports?`<ol class="rt-hos-ports" aria-label="이 레이아웃에서 출력 포트 1~4 상태">${layout.ports.map((p,i)=>`<li class="rt-hos-port-${p}" aria-label="${i+1}번 포트 ${portLabel[p]}"><b>${i+1}</b><span aria-hidden="true">${portWord[p]}</span></li>`).join('')}</ol>${layout.pairNote?'<p class="rt-hos-pair">1·2번, 3·4번이 짝입니다. 3번을 분할하지 않으면 3·4번은 각각 출력합니다.</p>':''}`:'';
      const cards=hosLayouts.map(layout=>`<li class="rt-hos-layout"><div class="rt-hos-fig">${hosLayoutSvg(layout)}</div><div class="rt-hos-meta"><strong>${layout.name}</strong><span class="rt-hos-layers">레이어 ${layout.layers}개</span></div><p>${layout.desc}</p>${ports(layout)}</li>`).join('');
      const dialog=document.createElement('dialog');
      dialog.className='rt-card-info-modal rt-layer-modal rt-hos-modal';
      dialog.setAttribute('aria-labelledby','rt-hos-title');
      dialog.innerHTML='<div class="rt-card-modal-head"><div><span class="rt-eyebrow">XDM 출력 카드 · 멀티뷰</span><h3 id="rt-hos-title">XDM-HOS100 멀티뷰(쿼드뷰) 레이아웃</h3><p class="rt-card-info-sub">HDMI Output Slot · 4포트 · 4K/60 @ 4:4:4 · Quad-Viewer Slot</p></div><button type="button" class="rt-card-modal-close" data-layer-close aria-label="멀티뷰 레이아웃 닫기">×</button></div>'
        +'<div class="rt-card-info-body"><p class="rt-card-info-tip">HOS100은 출력 슬롯마다 4분할·2분할 등 원하는 레이어 구성을 고를 수 있습니다. 칸의 숫자는 매뉴얼 그림의 입력 1~4번입니다.</p>'
        +'<div class="rt-hos-warn" role="note"><strong>레이어는 카드 출력 포트 자원을 함께 씁니다</strong><ul><li><b>레이어 2개</b>(PIP · PBP): 1·2번, 3·4번 포트가 짝입니다. <b>1번을 분할하면 2번, 3번을 분할하면 4번을 사용할 수 없습니다.</b> 카드 1장으로 2분할 화면을 최대 2개(1·3번) 낼 수 있습니다.</li><li><b>레이어 4개</b>(Quad · Bottom · Right): 2~4번 포트에 1번과 같은 화면이 나와 <b>사실상 사용할 수 없습니다.</b> 이때 카드 1장은 분할 화면 1개를 냅니다.</li></ul></div>'
        // 0.211 HOS100과 WOS100의 가장 큰 차이는 출력 동기(싱크)다. WOS100은 2~3장으로 LED S-BOX 1·2에 나눠 보낼 때 카드 사이 동기가 맞는다(알티컴 확인, 사용자 전달 2026-10-13).
        +'<div class="rt-hos-warn rt-hos-sync" role="note"><strong>LED 화면에는 WOS100을 씁니다</strong><ul><li>HOS100은 레이어를 만들 수 있지만 <b>출력 동기(싱크)가 맞지 않아 LED에 적용하기 어렵습니다.</b></li><li>WOS100은 2~3장으로 LED S-BOX 1·2에 나눠 보낼 때도 카드 사이 동기가 맞습니다. 두 카드의 가장 큰 차이입니다.</li></ul></div>'
        +`<ul class="rt-hos-grid">${cards}</ul>`
        +'<h4 class="rt-layer-h">커맨드 레이아웃 14종 · OQ 커맨드</h4><p class="rt-wos-lead">전면 메뉴의 6종 외에 커맨드로 PBP 16:9, 4포트 PIP, 사용자 배치를 쓸 수 있습니다. PIP 모드(1·2번)를 쓰는 동안 3·4번 포트는 스위칭 모드로 따로 쓸 수 있습니다(가이드 27쪽).</p>'
        +'<div class="rt-layer-scroll"><table class="rt-card-info-table rt-hos-cmd"><thead><tr><th scope="col">코드</th><th scope="col">레이아웃</th></tr></thead><tbody>'+HOS_CMD_LAYOUTS.map(([code,name])=>`<tr><th scope="row">${code}</th><td>${name}</td></tr>`).join('')+'</tbody></table></div>'
        +cmdGuideLinks(25,'Quad view 커맨드')
        +'<ul class="rt-layer-notes"><li>설정 순서: 전면 메뉴 Multiview에서 Timing → Layer → Output 슬롯을 고른 뒤 Enter를 누릅니다. Timing에서 OFF를 고르면 매트릭스 모드로 돌아가 4포트를 각각 출력합니다.</li><li>그 밖의 레이아웃은 커맨드(User config mode)로 만듭니다. 레이어마다 입력, 화면 위치·크기(X·Y·W·H), 겹침 순서를 정하고, 레이어마다 같은 카드의 출력 포트 하나를 자원으로 씁니다(알티컴 회신 2026-10-13). 그래서 레이어를 쓰면 그 포트는 따로 출력하지 못합니다.</li><li>출력 Genlock은 전면 메뉴 Genlock에서 타이밍과 출력 포트를 고르면 약 10초 뒤 적용됩니다(매뉴얼 34쪽). Genlock을 켜면 Multiview와 Scaler Out 출력 해상도 변경이 제한됩니다.</li></ul>'
        +'<p class="rt-card-info-src">알티컴 종합 카탈로그 2026 (국문) 8쪽 · XDM 국문 사용자 매뉴얼 KV08 32~35쪽 · 포트 사용 제한은 서울영상테크 확인(2026-10-12) · 커맨드 구조는 알티컴 회신(2026-10-13) · 커맨드 레이아웃은 XDM 커맨드 가이드(1013판) 25~31쪽</p></div>'
        +'<div class="rt-card-modal-foot"><button type="button" class="rt-button" data-layer-close>닫기</button></div>';
      const opener=document.activeElement;
      const finish=()=>{if(dialog.open)dialog.close();dialog.remove();opener?.focus?.({preventScroll:true})};
      dialog.addEventListener('click',event=>{if(event.target===dialog||event.target.closest('[data-layer-close]'))finish()});
      dialog.addEventListener('cancel',event=>{event.preventDefault();finish()});
      root.appendChild(dialog);
      if(typeof dialog.showModal==='function'){dialog.showModal();dialog.querySelector('.rt-card-modal-close').focus()}else dialog.setAttribute('open','');
    }
    // 0.245 VDM-QOS4S-U 쿼드뷰 레이아웃 팝업. 레이아웃 8종 도해는 매뉴얼 KV07 63쪽 설정 화면(Format C1~C4), 커맨드는 82·83쪽 OQ 커맨드를 따른다(src/quad-view.js).
    // 제품정보 VDM 시리즈 페이지의 "07 쿼드뷰 시뮬레이터"에서는 입력·타이밍을 정해 커맨드를 바로 만든다. 이 팝업은 모양 비교용이라 같은 도해 카드만 보여 준다.
    function openQuadView(){
      const QV=globalThis.RtQuadView;
      if(!QV)return;
      const dialog=document.createElement('dialog');
      dialog.className='rt-card-info-modal rt-layer-modal rt-hos-modal rt-qv-modal';
      dialog.setAttribute('aria-labelledby','rt-qv-title');
      dialog.innerHTML='<div class="rt-card-modal-head"><div><span class="rt-eyebrow">VDM 출력 카드 · 쿼드뷰</span><h3 id="rt-qv-title">VDM-QOS4S-U 쿼드뷰 레이아웃</h3><p class="rt-card-info-sub">HDMI Output Board for 4K Quad Viewer · HDMI 2포트 · 최대 3840x2160 @ 30Hz</p></div><button type="button" class="rt-card-modal-close" data-layer-close aria-label="쿼드뷰 레이아웃 팝업 닫기">×</button></div>'
        +'<div class="rt-card-info-body"><p class="rt-card-info-tip">QOS4S-U는 VDM 매트릭스 입력 중 4개를 한 화면에 합쳐 내보내는 쿼드뷰 출력 카드입니다. 칸의 C1~C4는 이 카드에 넣는 입력 4개이고, 레이아웃에 따라 한 개를 전체 화면으로 쓰거나 2분할·4분할로 나눕니다.</p>'
        +`<ul class="rt-hos-grid rt-qv-grid">${QV.layoutCardsHtml()}</ul>`
        +'<h4 class="rt-layer-h">설정 순서와 커맨드</h4>'
        +'<ul class="rt-layer-notes"><li>전면 터치스크린에서는 I/O Config → Multiview에서 쿼드뷰 출력 번호, Timing, 화면 레이아웃(Format)을 고르고 Enter를 누릅니다(매뉴얼 63쪽).</li><li>커맨드는 <code>OQ</code>로 보냅니다. 타이밍은 <code>*255OQO01T00!</code>(T00 Auto ~ T24), 레이아웃은 <code>*255OQO01L05!</code>(L01~L04 채널 1~4 단독, L05 쿼드뷰, L06 왼쪽 1·오른쪽 3, L07 좌우, L08 위 1·아래 3)입니다(매뉴얼 82·83쪽).</li><li>입력을 고르고 커맨드를 바로 만들려면 제품정보 VDM 페이지의 "07 쿼드뷰 시뮬레이터"를 쓰세요.</li></ul>'
        +`<p class="rt-card-info-src">VDM 국문 사용자 매뉴얼 KV07 43쪽(카드 사양)·63쪽(Multiview 설정)·82·83쪽(OQ 커맨드) · ${esc(QV.FIELD_NOTE)}</p></div>`
        +'<div class="rt-card-modal-foot"><a class="rt-button rt-primary" href="#products/vdm" data-qv-go>제품정보에서 커맨드 만들기</a><button type="button" class="rt-button" data-layer-close>닫기</button></div>';
      const opener=document.activeElement;
      const finish=()=>{if(dialog.open)dialog.close();dialog.remove();opener?.focus?.({preventScroll:true})};
      dialog.addEventListener('click',event=>{
        if(event.target===dialog||event.target.closest('[data-layer-close]')){finish();return}
        if(event.target.closest('[data-qv-go]')){
          // 이미 VDM 시리즈 페이지에 있으면 주소는 그대로 두고 시뮬레이터 카드로 내려간다.
          const here=document.getElementById('rt-quad-sim');
          const visible=!!(here&&here.getClientRects().length);
          if(visible){event.preventDefault();root.querySelectorAll('dialog[open]').forEach(d=>{d.close();d.remove()});here.scrollIntoView({block:'start'});return}
          finish();
        }
      });
      dialog.addEventListener('cancel',event=>{event.preventDefault();finish()});
      root.appendChild(dialog);
      if(typeof dialog.showModal==='function'){dialog.showModal();dialog.querySelector('.rt-card-modal-close').focus()}else dialog.setAttribute('open','');
    }
    // 기능 팝업 버튼([data-card-feature]): 구성기 버튼과 제품정보 02 신호 구성 그림의 WOS100·HOS100 칸(SVG, role=button)이 함께 쓴다.
    const featureOpeners={'layer-compare':openLayerCompare,'hos-multiview':openHosMultiview,'vdm-quadview':openQuadView};
    root.addEventListener('click',event=>{const el=event.target.closest?.('[data-card-feature]');if(!el||!root.contains(el))return;event.preventDefault();featureOpeners[el.dataset.cardFeature]?.()});
    root.addEventListener('keydown',event=>{if(event.key!=='Enter'&&event.key!==' ')return;const el=event.target.closest?.('[data-card-feature]');if(!el||el.tagName==='BUTTON')return;event.preventDefault();featureOpeners[el.dataset.cardFeature]?.()});
    function configurationSummary(){
      const slotList=currentSlots(),t=totals(),completion=RtCore.completionFor(state),rows=dir=>{
        const counts={};for(const slot of slotList.filter(item=>item.dir===dir)){const c=slotCard(slot.id);if(c)counts[c[0]]=(counts[c[0]]||0)+1}
        const entries=Object.entries(counts);
        // 0.167(시안 A): 판넬 사진 없이 "신호 배지 · 모델명 · 장착 위치(IN 1·2) · ×N" 한 줄. 사용자 요청 "그냥 모델명(HDMI) X 수량만"·"수량이 좀 더 눈에 띄게".
        return entries.length?`<ul>${entries.map(([id,qty])=>{const c=card(id),at=slotList.filter(slot=>slot.dir===dir&&slotCard(slot.id)?.[0]===id).map(slot=>slot.id),where=`${dir==='input'?'IN':'OUT'} ${slotRanges(at)}`;return `<li><button type="button" class="rt-summary-card" data-card-info="${id}" aria-label="${id} ${qty}장(${where}), 카드 상세 정보 보기">${sigBadge(c[1])}<strong>${id}</strong><small>${where}</small><b>× ${qty}</b></button></li>`}).join('')}</ul>`:'<p class="rt-summary-empty">아직 장착한 카드가 없습니다.</p>';
      };
      const capacity=dir=>slotList.filter(item=>item.dir===dir).length*maxPorts(dir),meter=(label,value,max)=>`<div class="rt-summary-meter"><span>${label}<b>${value} / ${max}채널</b></span><i style="--rt-fill:${max?Math.min(100,Math.round(value/max*100)):0}%"></i></div>`;
      const cards=completion.cards;
      // 슬롯 완성도(2-3): N / 전체, 미완성/완성 배지. 0.219 시안 C: 막대를 슬롯마다 한 칸(입력 → 출력 순)으로 나누고 카드 칸은 신호 색, 블랭크 회색, 빈칸 흰색.
      const segs=slotList.map(slot=>{if(state.placements[slot.id]==='BLANK')return '<i class="rt-seg-blank"></i>';const c=slotCard(slot.id);return c?`<i data-sig="${signalKind(c[1])}"></i>`:'<i class="rt-seg-empty"></i>'}).join('');
      const segbar=`<div class="rt-completion"><div class="rt-completion-head"><span>슬롯 완성도 ${completion.cards+completion.blanks} / ${completion.total}</span><span class="rt-completion-badge ${completion.empty?'rt-completion-badge-no':'rt-completion-badge-ok'}">${completion.empty?'미완성':'완성'}</span></div><div class="rt-completion-bar rt-completion-slots" role="img" aria-label="슬롯 ${completion.total}칸 · 카드 ${completion.cards} · 블랭크 ${completion.blanks} · 빈칸 ${completion.empty}">${segs}</div><div class="rt-completion-legend"><span><i class="rt-completion-dot-card"></i>카드 ${completion.cards}(신호 색)</span><span><i class="rt-completion-dot-blank"></i>블랭크 ${completion.blanks}</span><span><i class="rt-completion-dot-empty"></i>빈칸 ${completion.empty}</span></div></div>`;
      // 0.219 시안 C: 카드와 함께 연결한 전송기(카드 팝업·04 전송기에서 고른 값)를 슬롯마다 한 줄로 모은다. 수량 0인 연결은 뺀다.
      const linkRows=slotList.filter(slot=>state.links[slot.id]?.device&&state.links[slot.id].count>0&&slotCard(slot.id)).map(slot=>{const c=slotCard(slot.id),l=state.links[slot.id];return `<li class="rt-summary-link" data-sig="${signalKind(c[1])}"><span class="rt-summary-link-from">${esc(slotModel(c[0]))}<small>${slotShort(slot)}</small></span><span class="rt-summary-link-arrow" aria-hidden="true">→</span><strong>${esc(l.device)}</strong><b>× ${l.count}</b></li>`}).join('');
      const linkBlock=linkRows?`<h4>연동 전송기</h4><ul class="rt-summary-links">${linkRows}</ul>`:'';
      const blankRow=completion.blanks?`<h4>마감재</h4><div class="rt-summary-total"><span>블랭크 커버 (${esc(state.family)})</span><b>× ${completion.blanks}</b></div>`:'';
      // 0.153(사용자 요청 2026-09-29 "모든 제품 프레임에 내 구성 … 몇 U인지 표기를해줘"): 슬롯 수 뒤에 랙 높이(frameRackU)를 붙인다.
      return `<aside class="rt-config-summary" aria-label="구성 요약"><span class="rt-eyebrow">내 구성</span><h3>${esc(state.model)}</h3><p>${state.family} · 입력 ${slotList.filter(item=>item.dir==='input').length} / 출력 ${slotList.filter(item=>item.dir==='output').length} 슬롯${frameRackU[state.model]?` · ${frameRackU[state.model]}U`:''}</p>${meter('입력',t.input,capacity('input'))}${meter('출력',t.output,capacity('output'))}${segbar}<h4>입력 카드</h4>${rows('input')}<h4>출력 카드</h4>${rows('output')}${blankRow}${linkBlock}<div class="rt-summary-total"><span>장착 카드</span><b>${cards}장</b></div><p class="rt-summary-note">${state.family==='SPX'?'다음 단계에서 CATx 출력 카드(COS12)에 연결할 SPX-RX를 확인합니다.':'다음 단계에서 HDBaseT·광 카드에 연결할 전송기를 고릅니다.'}</p></aside>`;
    }
    // 0.172 opts.figureOnly: 06 구성 보고서(인쇄·미리보기)에 넣을 후면 그림만 돌려준다. 이때 슬롯은 누를 수 없는 표시용 칸(span)이다.
    function cardsViewV4(opts={}){
      const slotList=currentSlots(),model=state.model,layout=rackLayout(model),plan=slotPlanFor(model),count=plan?.[0]||0;
      const inputSlots=slotList.filter(item=>item.dir==='input'),outputSlots=slotList.filter(item=>item.dir==='output');
      const inputCards=inputSlots.filter(item=>slotCard(item.id)).length,outputCards=outputSlots.filter(item=>slotCard(item.id)).length;
      const columns=rackColumns(model,layout);
      const shortLabel=slot=>slot.id.replace(/^in-/,'IN ').replace(/^out-/,'OUT ').toUpperCase();
      const changed=opts.figureOnly?null:changedSlot;if(!opts.figureOnly)changedSlot=null;
      // 0.170(사용자 선택 2026-09-29 2안 "이걸로 가자"): 장착 슬롯은 번호표를 숨기지 않고 번호와 신호를 한 태그(IN 1 | HDMI)로 보여 준다. 0.167의 따로 떨어진 신호 배지가 번호표 자리를 가리던 문제(사용자 지적 "IN/OUT과 신호카드가 인덱스가 겹치는데")를 푼다.
      // 슬롯 상태(2-3, 사용자 결정 2026-09-27): 빈칸=흰색(+는 호버·포커스에만), 카드=실제 사진, 블랭크=blankPlates(사용자가 고른 슬롯에만), 선택 중=파란 테두리.
      const slotButton=slot=>{
        const rawValue=state.placements[slot.id],isBlank=rawValue==='BLANK',c=isBlank?null:slotCard(slot.id),selecting=modalSlot===slot.id;
        const stateClass=(c?'rt-rack-slot-filled':isBlank?'rt-rack-slot-blank':'rt-rack-slot-empty')+(!opts.figureOnly&&tapMove===slot.id?' rt-rack-slot-tapsrc':'');
        if(opts.figureOnly)return `<span class="rt-rack-slot ${stateClass}">${c?`${slotTag(slot,c)}<img class="rt-faceplate" src="${cardAsset(c[0])}" alt="">`:isBlank?`<img class="rt-faceplate rt-blank-plate" src="${blankPlates[state.family]}" alt="">`:''}</span>`;
        const label=c?`${c[0]} 장착됨 · ${chRange(slot,c)} · 눌러서 변경`:isBlank?'블랭크 커버 · 눌러서 변경':'비어 있음 · 눌러서 카드 선택';
        return `<button type="button" class="rt-rack-slot ${stateClass} ${selecting?'rt-rack-slot-selecting':''} ${changed===slot.id?'rt-rack-slot-changed':''}" data-slot="${slot.id}"${rawValue?' draggable="true"':''} aria-label="${esc(slot.label)}, ${label}" title="${esc(slot.label)}${c?` · ${c[0]} · ${chRange(slot,c)}`:isBlank?' · 블랭크 커버':''}">${c?slotTag(slot,c,true):`<span class="rt-rack-slot-no rt-rack-slot-no-${slot.dir}" aria-hidden="true">${shortLabel(slot)}</span>`}${rawValue?`<span class="rt-rack-slot-x" role="button" tabindex="-1" data-slot-clear="${slot.id}" aria-label="${esc(slot.label)} ${c?c[0]:'블랭크 커버'} 빼기" title="카드 빼기">×</span>`:''}${c?`<img draggable="false" class="rt-faceplate" src="${cardAsset(c[0])}" alt="">`:isBlank?`<img draggable="false" class="rt-faceplate rt-blank-plate" src="${blankPlates[state.family]}" alt="">`:'<span class="rt-rack-slot-add" aria-hidden="true">+</span>'}</button>`;
      };
      const bank=(dir,items)=>`<section class="rt-rack-bank rt-rack-bank-${dir}" aria-label="${dir==='input'?'입력':'출력'} 카드 슬롯"><div class="rt-rack-bank-title"><strong>${dir==='input'?'입력':'출력'}</strong><span>${items.filter(item=>slotCard(item.id)).length} / ${items.length}</span></div><div class="rt-rack-grid">${items.map(slotButton).join('')}</div></section>`;
      const photo=rearPhotos[model];
      const zoneRect=(dir,[x0,y0,x1,y1],items)=>{const [w,h]=photo.size,own=state.family==='SPX'&&layout==='vs',cols=own?items.length:columns,rows=Math.ceil(items.length/cols);return `<section class="rt-rack-zone rt-rack-zone-${dir}" aria-label="${dir==='input'?'입력':'출력'} 카드 슬롯" style="left:${(x0/w*100).toFixed(3)}%;top:${(y0/h*100).toFixed(3)}%;width:${((x1-x0)/w*100).toFixed(3)}%;height:${((y1-y0)/h*100).toFixed(3)}%;--rt-rack-zone-rows:${rows}${own?`;--rt-rack-columns:${cols}`:''}"><div class="rt-rack-grid">${items.map(slotButton).join('')}</div></section>`};
      const zone=(dir,items)=>{const rects=Array.isArray(photo[dir][0])?photo[dir]:[photo[dir]],size=Math.ceil(items.length/rects.length);return rects.map((rect,index)=>zoneRect(dir,rect,items.slice(index*size,(index+1)*size))).join('')};
      const photoRack=photo?`<figure class="rt-rack-photo rt-rack-${layout} rt-rack-family-${state.family}" style="--rt-rack-columns:${columns};--rt-slot-ratio:${slotRatios[state.family]||9.7};--rt-photo-ratio:${(photo.size[0]/photo.size[1]).toFixed(4)}"><img class="rt-rack-photo-image" src="${photo.src}" alt="${esc(model)} 후면 ${photo.kind==='그림'?'그림':'사진'}"><div class="rt-rack-photo-zones">${zone('input',inputSlots)}${zone('output',outputSlots)}</div><figcaption>후면 ${photo.kind||'사진'} · ${photo.manual||'XDM 국문 매뉴얼'}${photo.page?` p.${photo.page}`:''} · 선택한 카드만 표시</figcaption></figure>`:'';
      if(opts.figureOnly)return photoRack;
      const layoutText=!plan?'슬롯 구성 검토용 논리 도식':state.family==='SPX'?`${layout==='vs'?'왼쪽':'상단'} 입력 ${plan[0]}슬롯(카드당 8포트) / ${layout==='vs'?'오른쪽':'하단'} 출력 ${plan[1]}슬롯(카드당 10~12포트)`:`${layout==='vt'?'상단':'왼쪽'} 입력 ${plan[0]}슬롯 / ${layout==='vt'?'하단':'오른쪽'} 출력 ${plan[1]}슬롯 · 카드당 4채널`;
      const completion=RtCore.completionFor(state);
      // 완성 배너(제목 위)·범례·채우기 줄(2-3, 사용자 결정 2026-09-27).
      const doneBanner=completion.total&&!completion.empty?`<div class="rt-slot-done-banner">✓ ${completion.total}개 슬롯을 모두 채웠습니다 · 구성 완성</div>`:'';
      const legend=`<div class="rt-slot-legend"><span><i class="rt-slot-legend-dot rt-slot-legend-empty"></i>빈 슬롯</span><span><i class="rt-slot-legend-dot rt-slot-legend-installed"></i>장착한 카드</span><span><i class="rt-slot-legend-dot rt-slot-legend-blank"></i>블랭크 커버</span><span><i class="rt-slot-legend-dot rt-slot-legend-selecting"></i>선택 중</span></div>${signalLegend()}`;
      const fillBar=completion.empty?`<div class="rt-slot-fillbar"><span>비어 있는 슬롯 <b>${completion.empty}개</b> — 카드를 더 넣지 않을 슬롯은 블랭크 커버로 막아 구성을 완성하세요.</span><button type="button" class="rt-button rt-primary" data-action="fill-blanks">남은 ${completion.empty}칸 블랭크로 채우기</button></div>`:'';
      return doneBanner+heading('03 / 카드 슬롯','후면의 빈 슬롯을 눌러 카드를 장착하세요.',`${esc(model)} · ${layoutText}`)+(Object.values(state.placements).some(value=>value!=='BLANK')?cardsSubTabs():'')+`<div class="rt-config-stage"><section class="rt-rack-canvas"><div class="rt-rack-toolbar"><div><span class="rt-eyebrow">후면</span><h3>${esc(model)}</h3></div><div class="rt-rack-toolbar-side"><div class="rt-frame-count"><span><b>${inputCards}</b> / ${inputSlots.length} 입력</span><span><b>${outputCards}</b> / ${outputSlots.length} 출력</span></div>${frameButton(model)}<a class="rt-button rt-frame-info-link" href="product-${state.family.toLowerCase()}.html#products/${state.family.toLowerCase()}" target="_blank" rel="noopener" title="새 탭에서 ${esc(state.family)} 시리즈 제품정보를 엽니다(구성은 그대로 저장됩니다)">${esc(state.family)} 제품정보 <span aria-hidden="true">↗</span></a></div></div><div class="rt-rack-scroll">${photoRack||`<div class="rt-rack rt-rack-${layout}" style="--rt-rack-columns:${columns};--rt-rack-rows:${Math.max(1,Math.ceil(inputSlots.length/columns))*2};--rt-bank-slots:${columns};--rt-slot-ratio:${slotRatios[state.family]||9.7}"><span class="rt-rack-ear" aria-hidden="true"></span><div class="rt-rack-body">${bank('input',inputSlots)}${bank('output',outputSlots)}<div class="rt-rack-psu" aria-hidden="true"><strong>RTCOM</strong><span>${esc(model)}</span><i></i><small>제어</small><i></i><small>전원</small></div></div><span class="rt-rack-ear" aria-hidden="true"></span></div>`}</div>${photo||layout!=='h'?'<p class="rt-rack-scroll-hint">좌우로 밀어서 후면 전체를 볼 수 있습니다.</p>':''}${count?'':'<p class="rt-stage-warning">이 프레임은 제조사 후면 도면과 카드 허용표를 확보하기 전까지 논리 도식으로 표시합니다. 물리 설치 위치로 사용하지 마세요.</p>'}${count&&!photo?`<p class="rt-rack-note">${state.family==='VDM'?'VDM 매뉴얼에는 이 프레임의 선 도면만 있어, 슬롯 수는 매뉴얼 기준으로 하고 배치는 도면을 단순화한 그림으로 표시합니다.':'이 프레임은 매뉴얼에 후면 사진이 없어 슬롯 배치를 그림으로 표시합니다.'}</p>`:''}${legend}${cardInfoBar()}${fillBar}</section>${configurationSummary()}</div>${cardChoiceModal()}${tapBanner()}`;
    }
    // 0.173 03 카드 슬롯 ② 신호 입력(사용자 결정 2026-09-29 "추천A대로 진행해줘", 사용자 제공 표 형식: 입력슬롯·슬롯내·신호명 / 신호명·출력슬롯·슬롯내).
    // 카드를 다 꽂은 뒤 포트마다 실제 신호명(PC·CAM1 …)을 적는다. 값은 portAssignments["슬롯:포트"].assignedDevice(JSON schema 3에 원래 있던 빈 칸)에 넣으므로
    // 저장 형식·LocalStorage 키는 그대로이고, 카드를 다른 슬롯으로 옮기면(RtCore.moveSlot) 신호명도 따라간다. 슬롯 이름은 "신호 #슬롯 번호"(예: HDMI #1, HDBT #1).
    const signalTag=(slot,c)=>`${signalAbbr[signalKind(c[1])]} #${slot.id.split('-')[1]}`;
    function signalCounts(){const values=Object.values(state.portAssignments||{});return {named:values.filter(v=>String(v.assignedDevice||'').trim()).length,total:values.length}}
    function cardsSubTabs(){return `<div class="rt-cards-sub" role="tablist" aria-label="03 카드 슬롯 화면">${[['slots','① 카드 장착'],['signals','② 신호 입력']].map(([id,label])=>{const on=(id==='signals')===signalView;return `<button type="button" role="tab" data-cards-sub="${id}" aria-selected="${on}"${on?' class="on"':''}>${label}</button>`}).join('')}</div>`}
    function signalsView(){
      const slotList=currentSlots(),ports=state.portAssignments||{};
      const side=dir=>{
        const slots=slotList.filter(slot=>slot.dir===dir&&slotCard(slot.id)),cap=maxPorts(dir),io=dir==='input'?'IN':'OUT';
        if(!slots.length)return `<section class="rt-signal-side rt-signal-side-${dir}"><h3>${dir==='input'?'INPUT':'OUTPUT'}</h3><p class="rt-summary-empty">장착한 ${dir==='input'?'입력':'출력'} 카드가 없습니다.</p></section>`;
        const rows=slots.map(slot=>{const c=slotCard(slot.id),n=Number(slot.id.split('-')[1]),tag=signalTag(slot,c),first=(n-1)*cap+1;
          return Array.from({length:c[2]},(_,i)=>{const p=i+1,key=`${slot.id}:${p}`,value=ports[key]?.assignedDevice||'';
            return `<tr${i===0?' class="rt-signal-first"':''}>${i===0?`<th scope="rowgroup" rowspan="${c[2]}" class="rt-signal-slot" data-sig="${signalKind(c[1])}"><span class="rt-signal-range">${io} ${first}~${first+c[2]-1}</span><strong>${esc(tag)}</strong><small>${io} ${n} · <span class="rt-nowrap">${esc(c[0])}</span></small></th>`:''}<td class="rt-signal-port">${p}</td><td class="rt-signal-name"><input class="rt-signal-input" type="text" maxlength="40" autocomplete="off" data-signal-port="${key}" value="${esc(value)}" placeholder="${dir==='input'?'예: PC':'예: 프로젝터 1'}" aria-label="${dir==='input'?'입력':'출력'} ${esc(tag)} ${p}번 신호명"></td></tr>`}).join('')}).join('');
        return `<section class="rt-signal-side rt-signal-side-${dir}"><h3>${dir==='input'?'INPUT':'OUTPUT'}</h3><div class="rt-table-wrap"><table class="rt-signal-table"><thead><tr><th scope="col">${dir==='input'?'입력':'출력'}슬롯</th><th scope="col">슬롯 내</th><th scope="col">신호명</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
      };
      const {named,total}=signalCounts();
      return heading('03 / 카드 슬롯 · 신호 입력','포트마다 실제 신호 이름을 적으세요.',`${esc(state.model)} · 신호명은 선택 사항이며, 비워 두어도 다음 단계로 넘어갈 수 있습니다. Enter를 누르면 다음 칸으로 이동합니다.`)+cardsSubTabs()+`<div class="rt-signal-count" data-signal-count>신호명 입력 <b>${named}</b> / ${total} 포트</div><div class="rt-signal-grid">${side('input')}${side('output')}</div>`;
    }
    // 0.226 XDM-MR4S 랙 장착 스위치(사용자 결정 2026-10-16): 켜면 CTR100·FT101·FR101을 MR4S 카드로 세고(4장당 1대), MR4S의 CTR100은 원격 전원 공급이 안 되므로 XDM-PSU 안내를 숨긴다.
    function mr4sNotice(){
      if(state.family!=='XDM')return '';
      const {units}=RtCore.mr4sUnits(state),frames=Math.ceil(units/4),on=!!state.mr4s;
      if(!units&&!on)return '';
      const text=on?(units?`XDM 전송기 ${units}대를 XDM-MR4S ${frames}대(프레임 1대에 카드 4장)에 장착해 BOM에 넣었습니다. MR4S에 꽂은 XDM-CTR100은 원격 전원 공급이 되지 않으므로 XDM-PSU 대신 프레임 전원(POWER 1·2)을 씁니다.`:'연결한 XDM-CTR100·FT101·FR101이 없어 XDM-MR4S를 넣지 않았습니다.'):`켜면 연결한 XDM-CTR100·FT101·FR101 ${units}대를 1U 프레임 XDM-MR4S ${frames}대에 카드로 장착하고 BOM에 넣습니다.`;
      return `<div class="rt-mr4s-notice"><button type="button" class="rt-mr4s-switch" data-mr4s-toggle role="switch" aria-checked="${on}"><span class="rt-mr4s-track" aria-hidden="true"><span></span></span><span>XDM-MR4S 랙 장착 <b>${on?'켜짐':'꺼짐'}</b></span></button><p>${text} <a href="#products/xdm-mr4s" target="_blank" rel="noopener">XDM-MR4S 제품정보</a></p></div>`;
    }
    function powerNotice(){
      if(state.mr4s)return '';
      const count=Object.values(state.links).filter(link=>link.device?.startsWith('XDM-CTR100 · ')).reduce((sum,link)=>sum+link.count,0);
      // 0.72 XDM-PSU(사용자 결정 2026-09-28): CIS100·COS100에 연결한 CTR100은 XDM-PSU가 전원을 공급한다(POH는 Tx 1대당, PHX는 0.210부터 COS100 출력(Rx) 1대당).
      const power=count?RtCore.bom(state).filter(row=>row.category==='전원 장비'):[],qty=model=>power.find(row=>row.model.startsWith(model))?.quantity||0;
      return count?`<div class="rt-power-notice"><span>전원 공급</span><div><strong>XDM-CTR100 ${count}대 · XDM-PSU로 전원 공급(개별 어댑터 불필요)</strong><p>XDM-PSU ${qty('XDM-PSU')}대 · XDM-POH ${qty('XDM-POH')}개(CIS100 → POH → CTR100 TX, TX 1대당 1개) · XDM-PHX ${qty('XDM-PHX')}개(PSU → 2핀 전원선 → COS100 → CAT → CTR100 RX, COS100 출력 1포트당 1개)를 BOM에 자동 추가했습니다. 매트릭스 카드 구성에서는 XDM-CTR100 PSE를 사용할 수 없습니다.</p></div></div>`:'';
    }
    // 04 전송기(2-2, Analog Way 구조 — 시안 configurator-aw-style.html?step=4): 왼쪽 목록(카드별 묶음 제목+선택 행) | 오른쪽 고정 미리보기(세그먼트로 고른 슬롯의 연결 흐름).
    // 01/02와 같은 rt-cg-split/rt-cg-list/rt-cg-row/rt-cg-preview/rt-cg-dot/rt-cg-seg 틀을 그대로 쓰고, 이 화면에만 있는 모양(묶음 제목+채널 선택, 흐름 그림, 접이식 라인업)만 새로 더한다.
    function linksViewV4(){
      const remote=currentSlots().filter(slot=>['CAT','FIBER'].includes(slotCard(slot.id)?.[3]));
      const hdmiExtend=currentSlots().filter(slot=>{const c=slotCard(slot.id);return c&&c[3]==='HDMI'&&choices(slot,c).includes(RtCore.psePair)});
      const allSlots=[...remote,...hdmiExtend];
      // linkPreviewSlot은 previewSide와 같은 순수 화면 상태다. 가족·모델 변경 때 null로 되돌아가고(클릭 디스패처),
      // 카드 제거 등으로 지금 미리보고 있던 슬롯이 목록에서 사라지면 렌더링 시점에 첫 슬롯으로 다시 잡는다.
      if(allSlots.length&&!allSlots.some(s=>s.id===linkPreviewSlot))linkPreviewSlot=allSlots[0].id;
      const shortLabel=slot=>slot.id.replace(/^in-/,'IN ').replace(/^out-/,'OUT ').toUpperCase();
      const dirWord=slot=>slot.dir==='input'?'입력':'출력';
      const row=(slot,option,link)=>{
        const info=extenderInfo[option],selected=link.device===option;
        return `<button type="button" class="rt-cg-row" data-link-device="${esc(option)}" data-owner="${slot.id}" aria-pressed="${selected}" title="${esc([info?.role,...(info?.specs||[]).slice(0,2)].filter(Boolean).join(' · '))}"><span class="rt-cg-row-head"><strong>${esc(info?.model||option)}${info?.recommended?'<em>기본 연동</em>':''}<small>${esc(info?.role||'호환 전송 장비')}</small></strong><span class="rt-cg-dot" aria-hidden="true"></span></span>${info?`<ul class="rt-cg-row-specs">${info.specs.slice(0,2).map(s=>`<li>${esc(s)}</li>`).join('')}</ul>`:''}</button>`;
      };
      // 0.177(사용자 결정 2026-09-29 "둘 다 진행", 시안 docs/qa/link-step-0.175/mock-compact-list-pc.png): 카드마다 큰 상자 2개를 한 줄 선택 막대로 줄였다.
      // 상자에 쓰던 역할·케이블 설명은 화면에서 숨기고(오른쪽 미리보기·전원 안내에 같은 내용이 있음) 마우스를 올리면 보이는 title로 남긴다.
      const none=(slot,link)=>`<button type="button" class="rt-cg-row" data-link-device="" data-owner="${slot.id}" aria-pressed="${!link.device}" title="이 카드의 포트를 다른 장비와 직접 연결"><span class="rt-cg-row-head"><strong>연결하지 않음</strong><span class="rt-cg-dot" aria-hidden="true"></span></span><ul class="rt-cg-row-specs"><li>이 카드의 포트를 다른 장비와 직접 연결</li></ul></button>`;
      const countSelect=slot=>{const c=slotCard(slot.id),link=state.links[slot.id]||{device:'',count:0,distance:'30'};return `<select data-link="count" data-owner="${slot.id}" ${link.device?'':'disabled'}>${Array.from({length:c[2]+1},(_,i)=>`<option value="${i}" ${link.count===i?'selected':''}>${i} / ${c[2]}채널</option>`).join('')}</select>`};
      const group=slot=>{
        const c=slotCard(slot.id),opts=choices(slot,c),link=state.links[slot.id]||{device:'',count:0,distance:'30'};
        const rows=opts.length?`${opts.map(option=>row(slot,option,link)).join('')}${none(slot,link)}`:'<div class="rt-notice">이 카드와 전송 장비의 직접 호환 관계는 아직 확인되지 않았습니다.</div>';
        return `<div class="rt-cg-link-group" data-owner-group="${slot.id}"><div class="rt-cg-link-group-head"><button type="button" class="rt-cg-link-group-title" data-link-preview="${slot.id}" aria-pressed="${slot.id===linkPreviewSlot}"><strong>${shortLabel(slot)} · ${esc(c[0])} · ${dirWord(slot)} ${c[2]}채널</strong></button><label class="rt-link-count">연결 채널${countSelect(slot)}</label></div><div class="rt-cg-link-group-rows" role="list">${rows}</div></div>`;
      };
      const lineupCard=item=>`<article class="rt-ext-lineup-card"><span class="rt-ext-option-image"><img src="${item.image}" alt="${esc(item.model)} 제품 사진" loading="lazy"></span><strong>${esc(item.model)}</strong><small>${esc(item.role)}</small><span class="rt-ext-pair">연동 · ${esc(item.pair)}</span><p>${esc(item.note)}</p><em>${item.page?`카탈로그 p.${item.page}`:item.source||'알티컴 홈페이지'}</em></article>`;
      const lineupSection=(family,title,text,items)=>`<section class="rt-ext-lineup" aria-labelledby="rt-ext-lineup-title"><div class="rt-ext-lineup-head"><div><span class="rt-eyebrow">${family} 전송기 라인업</span><h3 id="rt-ext-lineup-title">${title}</h3></div><p>${text}</p></div><div class="rt-ext-lineup-grid">${items.map(lineupCard).join('')}</div></section>`;
      const lineup=state.family==='XDM'?lineupSection('XDM','XDM 연동 전송기','HDBaseT 카드(CIS100·COS100)와 광 카드(FIS100·FOS100)에 연결하는 전송기입니다. 근거: RTCom 종합 카탈로그 p.10~12',extenderLineup):state.family==='VDM'?lineupSection('VDM','VDM 연동 전송기','HDBaseT 카드(CIS4-U·COS4-U)와 광 카드(FIS4-U·FOS4-U)에 연결하는 전송기입니다. 근거: 사용자 확인, 알티컴 홈페이지 VDM EXTENDER',vdmExtenderLineup):'';
      // 전송기 라인업(2-2 "판 아래 접이식 영역"): 처음부터 펼쳐 둔다 — e2e가 스크롤해서 사진 로딩을 확인하므로 클릭 없이 보여야 한다.
      const lineupWrap=lineup?`<details open class="rt-ext-lineup-details"><summary>연동 전송기 라인업 펼치기/접기</summary>${lineup}</details>`:'';
      // SPX는 HDBaseT가 아니라 CATx(SPX-COS12 ↔ SPX-RX)로 전송한다(사용자 확인 2026-09-27 "SPX는 HDBaseT 전송이 아니야"). 안내 문구의 카드 이름을 제품군에 맞춘다.
      const remoteName=state.family==='SPX'?'CATx 카드':'HDBaseT·광 카드';
      const empty=`<div class="rt-empty rt-link-empty"><strong>현재 구성에는 ${remoteName}가 없습니다.</strong><p>${state.family==='SPX'?'SPX-COS12(CATx 출력) 카드를 장착하면 SPX-RX가 자동으로 연결되고 여기서 채널 수를 바꿀 수 있습니다.':state.family==='VDM'?'CIS4-U·COS4-U(HDBaseT) 또는 FIS4-U·FOS4-U(광) 카드를 장착하면 CT104-U·CR104-U·FT101-U·FR101-U가 자동으로 연결되고 여기서 채널 수를 바꿀 수 있습니다.':'XDM-CIS100·COS100(HDBaseT) 또는 XDM-FIS100·FOS100(광) 카드를 장착하면 CTR100·FT101·FR101이 자동으로 연결되고 여기서 바꿀 수 있습니다.'}</p><button type="button" class="rt-button" data-jump="2">카드 슬롯으로 돌아가기</button></div>`;
      // 왼쪽 목록: 원격(CAT·광) 카드 묶음 → (있으면) HDMI 카드 연장 묶음(우산 아래). "현재 구성에는 HDBaseT·광 카드가 없습니다" 안내는
      // remote가 없을 때만 뜨고(명세 5번), HDMI 연장 슬롯만 있으면 그 묶음은 그대로 함께 보여준다(옛 화면도 두 안내가 함께 있을 수 있었다).
      const hdmiGroup=hdmiExtend.length?`<div class="rt-cg-link-umbrella"><div class="rt-cg-link-umbrella-head"><span class="rt-eyebrow">HDMI 연장 · 선택</span><h4>HDMI 카드 연장(선택)</h4><p>HDMI 입력·출력 포트를 멀리 연결해야 하면 CTR100 PSE와 CTR100을 한 쌍으로 씁니다. 전원은 PSE 쪽에만 연결하고, 두 제품 모두 딥 스위치로 TX/RX를 설정합니다.</p></div>${hdmiExtend.map(group).join('')}</div>`:'';
      const listBody=`${remote.length?remote.map(group).join(''):empty}${hdmiGroup}`;
      // 오른쪽 미리보기: 세그먼트(01/02의 rt-cg-seg와 같은 틀, 슬롯이 여러 개일 수 있어 줄바꿈만 허용) + 연결 흐름 + 채널 수.
      const segLabel=slot=>`${shortLabel(slot)}${hdmiExtend.includes(slot)?' (HDMI)':''}`;
      const seg=allSlots.length?`<span class="rt-cg-seg rt-cg-seg-link" role="group" aria-label="미리보기 카드 선택">${allSlots.map(slot=>`<button type="button" class="${slot.id===linkPreviewSlot?'rt-cg-seg-on':''}" data-link-preview="${slot.id}">${segLabel(slot)}</button>`).join('')}</span>`:'';
      // 흐름: 입력은 소스→전송기→케이블·거리→카드, 출력은 그 반대(명세 2-2). 전송기를 고르지 않았으면 케이블·전송기 구간 없이 소스/디스플레이↔카드만 보여준다.
      const flowFor=slot=>{
        const c=slotCard(slot.id),link=state.links[slot.id]||{device:'',count:0,distance:'30'},info=link.device?extenderInfo[link.device]:null;
        const cardNode=`<div class="rt-link-flow-node rt-link-flow-card"><img src="${cardAsset(c[0])}" alt="${esc(c[0])}"><strong>${esc(c[0])}</strong><small>${shortLabel(slot)} · ${link.count}채널</small></div>`;
        const endpointNode=`<div class="rt-link-flow-node rt-link-flow-endpoint"><span class="rt-link-flow-icon" aria-hidden="true">${slot.dir==='input'?'▶':'🖥'}</span><strong>${slot.dir==='input'?'소스 장비':'디스플레이'}</strong></div>`;
        const arrow='<span class="rt-link-flow-arrow" aria-hidden="true">→</span>';
        if(!info)return `<div class="rt-link-flow">${slot.dir==='input'?endpointNode+arrow+cardNode:cardNode+arrow+endpointNode}</div>`;
        const imgs=(info.images||(info.image?[info.image]:[])).filter(Boolean);
        const extNode=`<div class="rt-link-flow-node rt-link-flow-ext">${imgs.length?`<span class="rt-link-flow-ext-imgs">${imgs.map(src=>`<img src="${src}" alt="">`).join('')}</span>`:''}<strong>${esc(info.model)}</strong><small>${esc(info.role)}</small></div>`;
        // 케이블·거리 표기는 extenderInfo[device].specs에 이미 있는 문장에서 그대로 뽑는다(새 숫자를 만들지 않는다).
        const cableLabel=(info.specs||[]).find(s=>/\d+\s*(?:cm|mm|km|m)\b/.test(s))||info.specs?.[0]||'';
        // 0.175(사용자 지적 2026-09-29 "이 부분 개선이 필요해보여"): 긴 문장을 좁은 케이블 점선 위에 올리면 전송기 사진과 겹쳐 잘렸다.
        // 점선 위에는 첫 거리 값("최대 100m", 광은 "최대 2km")만 두고, 문장 전체는 흐름 아래 한 줄(rt-link-flow-spec)로 옮긴다.
        const dist=cableLabel.match(/[\d.]+\s*(?:km|m)\b/)?.[0]||'';
        const cableNode=`<div class="rt-link-flow-cable"><small>${dist?`최대 ${esc(dist)}`:'케이블'}</small></div>`;
        const flow=slot.dir==='input'?[endpointNode,arrow,extNode,cableNode,cardNode]:[cardNode,cableNode,extNode,arrow,endpointNode];
        return `<div class="rt-link-flow${imgs.length>1?' rt-link-flow-pair':''}">${flow.join('')}</div>${cableLabel?`<p class="rt-link-flow-spec"><span aria-hidden="true">케이블</span>${esc(cableLabel)}</p>`:''}`;
      };
      const previewBody=()=>{
        const slot=allSlots.find(s=>s.id===linkPreviewSlot);
        if(!slot)return '<div class="rt-cg-preview-placeholder">카드를 장착하면 연결 흐름이 여기에 표시됩니다.</div>';
        const c=slotCard(slot.id),link=state.links[slot.id]||{device:'',count:0,distance:'30'};
        return `${seg}${flowFor(slot)}<div class="rt-link-preview-meta"><strong>채널 ${link.count} / ${c[2]} 연결</strong><span>${shortLabel(slot)} · ${esc(c[0])}</span></div>`;
      };
      // powerNotice()는 링크 전체를 합산한 안내라 슬롯마다 다시 보여주면 그대로 반복돼 어색하다(명세는 "흐름 아래"를 우선 시도하라고 하지만,
      // 채널 수는 미리보기 안에 이미 있고 전원 안내는 카드마다 똑같아 판 전체 아래 한 번만 두는 쪽을 선택했다 — 구현 문서에 남긴 편차).
      // rt-link-preview: 01/02의 오른쪽 미리보기는 사진 한 장이라 820px 이하 max-height:260px 안에 들어가지만,
      // 04의 연결 흐름(세그먼트+노드 여러 개)은 그보다 쉽게 커져서 넘친다 — 이 표시가 있을 때만 높이 제한을 풀어준다(styles.css).
      return heading('04 / 전송기','카드에 연결할 전송 장비를 확인하세요.',remote.length?`${remoteName} ${remote.length}장에 기본 전송기를 연결했습니다. 필요하면 ${state.family==='XDM'?'벽부형이나 ':''}채널 수를 바꾸세요.`:`${remoteName}를 장착하면 연동 전송기가 자동으로 연결됩니다.`)+`<div class="rt-cg-split"><div class="rt-cg-list" role="list">${listBody}</div><div class="rt-cg-preview rt-link-preview">${previewBody()}</div></div>${mr4sNotice()}${powerNotice()}${lineupWrap}`;
    }
    function bom(){return RtCore.bom(state).map(row=>[row.category,row.model,row.quantity])}
    function table(){return `<div class="rt-table-wrap"><table><thead><tr><th>구분</th><th>모델</th><th>수량</th></tr></thead><tbody>${bom().map(r=>`<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table></div>`}
    function reviewViewV2(){const t=totals(),slotList=currentSlots(),inputCards=slotList.filter(slot=>slot.dir==='input'&&slotCard(slot.id)).length,outputCards=slotList.filter(slot=>slot.dir==='output'&&slotCard(slot.id)).length;return heading('05 / 구성 검토','장착한 카드 구성을 확인하세요.','프레임, 입력 카드, 출력 카드와 전송 장비 수량을 검토합니다.')+`<div class="rt-review-head"><div class="rt-review-stat">선택 프레임<strong>${state.model}</strong></div><div class="rt-review-stat">장착 카드<strong>${inputCards} IN / ${outputCards} OUT</strong></div><div class="rt-review-stat">구성 채널<strong>${t.input} IN / ${t.output} OUT</strong></div></div><h3 class="rt-review-title">장비 목록</h3>${table()}${validationView()}<div class="rt-notice">${state.family==='XDM'&&slotList[0].id==='in-1'?`${state.model}은 입력 카드 ${slotList.filter(slot=>slot.dir==='input').length}장과 출력 카드 ${slotList.filter(slot=>slot.dir==='output').length}장, 카드당 4채널을 기준으로 검토합니다.`:'현재 모델은 슬롯 구조 확인이 더 필요합니다.'}</div>`}
    // 0.172 06 내보내기 개편(사용자 요청 2026-09-29 "06 내보내기가 잘 안된다", 시안 승인 "pdf좋아", "사이트에서 사용하는 애플호환폰트로 인쇄되게해줘").
    // 구성 보고서(PDF)는 화면 미리보기와 인쇄물(#print-report)이 같은 reportHtml()을 쓴다. 글꼴은 사이트와 같은 Pretendard Variable이다.
    // 표지 칸(프로젝트명 등)은 구성 파일(JSON schema 3)에 넣지 않고 이 브라우저에만 따로 보관한다(rtcom.report.v1).
    const reportKey='rtcom.report.v1',reportFields=[['project','프로젝트명','예: ○○아트센터 회의실 AV 구축'],['client','고객사','예: ○○문화재단'],['author','작성자','이름 또는 부서'],['contact','연락처','전화 또는 메일']];
    function reportMeta(){try{const value=JSON.parse(localStorage.getItem(reportKey)||'{}');return value&&typeof value==='object'?value:{}}catch{return {}}}
    function saveReportMeta(meta){try{localStorage.setItem(reportKey,JSON.stringify(meta))}catch{}}
    const pad=n=>String(n).padStart(2,'0');
    function today(sep='-'){const d=new Date();return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join(sep)}
    function appVersion(){return /(\d+\.\d+)/.exec(root.querySelector('.rt-meta')?.textContent||'')?.[1]||''}
    // 인쇄 창을 열 수 없는 앱 안 브라우저(카카오톡·네이버·인스타그램·페이스북·라인 등).
    const inAppBrowser=/KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|; wv\)/i.test(navigator.userAgent);
    function reportHtml(){
      const meta=reportMeta(),slotList=currentSlots(),completion=RtCore.completionFor(state),result=RtCore.validate(state);
      const channels=dir=>slotList.filter(s=>s.dir===dir&&slotCard(s.id)).reduce((sum,s)=>sum+Number(slotCard(s.id)[2]||0),0);
      const cardsOf=dir=>slotList.filter(s=>s.dir===dir&&slotCard(s.id)).length;
      const linked=Object.values(state.links).reduce((sum,l)=>sum+(l?.device?Number(l.count)||0:0),0);
      const docNo=`RTCOM-${state.model||state.family}-${today('')}`;
      const metaCell=(label,value,blank)=>`<div class="${value?'':'rt-rp-blank'}"><span>${label}</span><b>${value?esc(value):blank||'&nbsp;'}</b></div>`;
      const kpi=(label,value,unit)=>`<div><span>${label}</span><b>${value}<small>${unit}</small></b></div>`;
      const rows=RtCore.csvRows(state).slice(1).filter(r=>r.length&&r[0]!=='안내');
      const groups=[...new Set(rows.map(r=>r[0]))];
      const badgeFor=model=>{const c=card(model);return c?sigBadge(c[1]):''};
      const bomTable=`<div class="rt-rp-scroll"><table class="rt-rp-table"><thead><tr><th>모델</th><th>비고</th><th>장착 위치</th><th class="rt-rp-n">수량</th></tr></thead><tbody>${groups.map(g=>`<tr class="rt-rp-group"><td colspan="4">${esc(g)}</td></tr>`+rows.filter(r=>r[0]===g).map(r=>`<tr><td><span class="rt-rp-model">${badgeFor(r[1])}${esc(r[1])}</span></td><td class="rt-rp-muted">${esc(r[2])}</td><td class="rt-rp-muted">${esc(r[4])}</td><td class="rt-rp-n">${r[3]}</td></tr>`).join('')).join('')||'<tr><td colspan="4">선택한 장비가 없습니다.</td></tr>'}</tbody></table></div>`;
      const slotRows=slotList.map(s=>{
        const value=state.placements[s.id],c=slotCard(s.id),l=state.links[s.id];
        if(value==='BLANK')return `<tr><td>${esc(s.label)}</td><td class="rt-rp-muted">블랭크 커버</td><td></td><td class="rt-rp-n">-</td><td></td><td class="rt-rp-n">-</td></tr>`;
        if(!c)return `<tr><td>${esc(s.label)}</td><td class="rt-rp-muted">비어 있음</td><td></td><td class="rt-rp-n">-</td><td></td><td class="rt-rp-n">-</td></tr>`;
        const pair=l?.device===RtCore.psePair;
        return `<tr><td>${esc(s.label)}</td><td>${esc(c[0])}</td><td>${sigBadge(c[1])}</td><td class="rt-rp-n">${c[2]}</td><td${l?.device?'':' class="rt-rp-muted"'}>${l?.device?esc(pair?'CTR100 PSE + CTR100':l.device):'직접 연결'}</td><td class="rt-rp-n">${l?.device?`${l.count}${pair?'쌍':'대'}`:'-'}</td></tr>`;
      }).join('');
      const order={ERROR:0,WARNING:1,UNVERIFIED:2,VALID:3},names={ERROR:'오류',WARNING:'확인 필요',UNVERIFIED:'미확정',VALID:'충족'};
      const checks=[...result.issues].sort((a,b)=>order[a.level]-order[b.level]).map(i=>`<li><span class="rt-rp-lv" data-level="${i.level}">${names[i.level]}</span><span>${esc(i.message)}</span></li>`).join('');
      const figure=state.model?cardsViewV4({figureOnly:true}):'';
      const version=appVersion();
      return `<header class="rt-rp-head"><div class="rt-rp-brand"><span class="rt-rp-mark" aria-hidden="true">▦</span><div><b>RT<span>COM</span> Configurator</b><small>XDM · SPX · VDM CARD SLOT DESIGN</small></div></div><div class="rt-rp-draft">검토용 초안<small>구매·설치 승인 자료 아님</small></div></header>
<h1 class="rt-rp-title">매트릭스 구성 보고서</h1><p class="rt-rp-sub">${esc(state.family)} 시리즈 · ${state.model?`${esc(state.model)} 메인프레임${frameRackU[state.model]?` · ${frameRackU[state.model]}U`:''}`:'프레임 미선택'}</p>
<div class="rt-rp-meta">${metaCell('프로젝트명',meta.project)}${metaCell('고객사',meta.client)}${metaCell('작성일',today())}${metaCell('작성자',meta.author)}${metaCell('연락처',meta.contact)}${metaCell('문서 번호',docNo)}</div>
<div class="rt-rp-kpi">${kpi('입력 채널',channels('input'),` ch · 카드 ${cardsOf('input')}장`)}${kpi('출력 채널',channels('output'),` ch · 카드 ${cardsOf('output')}장`)}${kpi('전송기 연결',linked,' ch')}${kpi('슬롯 구성',`${completion.cards+completion.blanks}/${completion.total}`,completion.total&&!completion.empty?' 완료':' 채움')}</div>
${figure?`<h2 class="rt-rp-h"><i>1</i>후면 슬롯 배치</h2><div class="rt-rp-figure">${figure}</div><p class="rt-rp-caption">그림은 슬롯 위치를 설명하는 평면도이며 실제 외관과 다를 수 있습니다.</p>`:''}
<h2 class="rt-rp-h"><i>${figure?2:1}</i>장비 목록</h2>${bomTable}
<section class="rt-rp-page2"><h2 class="rt-rp-h"><i>${figure?3:2}</i>슬롯별 카드 · 전송기 연결</h2><div class="rt-rp-scroll"><table class="rt-rp-table"><thead><tr><th>슬롯</th><th>카드</th><th>신호</th><th class="rt-rp-n">채널</th><th>연동 전송기</th><th class="rt-rp-n">연결</th></tr></thead><tbody>${slotRows||'<tr><td colspan="6">프레임을 선택하지 않았습니다.</td></tr>'}</tbody></table></div>
<h2 class="rt-rp-h"><i>${figure?4:3}</i>검토 결과 · 확인 사항</h2><ul class="rt-rp-checks">${checks}</ul>
<h2 class="rt-rp-h"><i>${figure?5:4}</i>참고</h2><p class="rt-rp-muted rt-rp-note">이 보고서는 RTCOM Configurator에서 만든 검토용 초안이며, 구매·설치를 승인하는 자료가 아닙니다. 설치 전에 제조사 매뉴얼과 현장 조건(케이블 종류·거리·전원)을 함께 확인해 주세요. 같은 구성은 "구성 파일 저장"으로 저장해 두면 다시 불러와 수정할 수 있습니다.</p>
<h2 class="rt-rp-h"><i>${figure?6:5}</i>확인</h2><div class="rt-rp-sign"><div>작성</div><div>검토</div><div>승인</div></div></section>
<footer class="rt-rp-foot"><span>RTCOM Configurator${version?` ${version}`:''} · 카탈로그 ${esc(RtCore.catalogVersion)} · ${today()} 작성</span><span>${esc(docNo)}</span></footer>`;
    }
    function csvPreview(){const rows=RtCore.csvRows(state);return `<div class="rt-rp-csv"><table class="rt-rp-table"><thead><tr>${rows[0].map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.slice(1).map(r=>r.length?`<tr${r[0]==='안내'?' class="rt-rp-group"':''}>${r.map(v=>`<td>${esc(v)}</td>`).join('')}</tr>`:'').join('')}</tbody></table></div>`}
    function exportView(){
      const format=state.format==='CSV'?'CSV':'PDF',meta=reportMeta();
      const options=[['PDF','구성 보고서','A4 · 후면 그림·장비 목록·슬롯 연결 · 인쇄 창에서 PDF로 저장'],['CSV','장비 목록','엑셀에서 열기 · 모델별 수량과 장착 위치']].map(([id,title,n])=>`<button type="button" class="rt-format" data-format="${id}" aria-pressed="${format===id}"><div><strong>${title} <em>${id}</em></strong><span>${n}</span></div><span class="rt-radio" aria-hidden="true">${format===id?'✓':''}</span></button>`).join('');
      const fields=format==='PDF'?`<fieldset class="rt-report-fields"><legend>보고서 표지 <span>선택 입력 · 이 브라우저에만 저장</span></legend>${reportFields.map(([key,label,hint])=>`<label>${label}<input type="text" maxlength="60" data-report-field="${key}" value="${esc(meta[key]||'')}" placeholder="${hint}"></label>`).join('')}</fieldset>`:'';
      const warn=format==='PDF'&&inAppBrowser?'<p class="rt-export-warn">지금 보고 계신 앱 안 브라우저에서는 인쇄 창이 열리지 않을 수 있습니다. 화면 오른쪽 위 메뉴에서 "다른 브라우저로 열기"를 누르거나 PC에서 여세요.</p>':'';
      const action=`<button type="button" class="rt-button rt-primary rt-export-action" data-tool="export">${format==='PDF'?'구성 보고서 인쇄 / PDF 저장':'장비 목록 CSV 다운로드'}</button>`;
      const save=`<div class="rt-export-save"><strong>작업 저장</strong><p>구성 파일(JSON)은 지금 구성을 저장해 두었다가 "구성 파일 불러오기"로 다시 열어 이어서 작업하는 파일입니다. 고객에게 보내는 자료가 아닙니다.</p><button type="button" class="rt-button" data-tool="backup">구성 파일 저장 (JSON)</button></div>`;
      const preview=format==='PDF'?`<div class="rt-paper rt-report-paper"><div class="rt-report">${reportHtml()}</div></div>`:`<div class="rt-paper">${csvPreview()}</div>`;
      return heading('06 / 내보내기','구성을 저장하고 공유하세요.','고객에게 보낼 구성 보고서(PDF)나 견적용 장비 목록(CSV)을 만듭니다.')+`<div class="rt-export"><div class="rt-export-options">${options}${fields}${action}${warn}<p class="rt-board-note">내보낸 자료는 미검증 검토용 초안입니다.${format==='PDF'?'<br>인쇄 창의 대상에서 "PDF로 저장"을 고르면 파일로 저장됩니다.':''}</p>${save}</div><div class="rt-export-preview"><div class="rt-preview-label"><span>미리보기</span><span class="rt-pill">${format==='PDF'?'A4 보고서':'CSV · 엑셀'}</span></div>${preview}</div></div>`;
    }
    // 단계 탭(밑줄형, 2-1): 완료 단계는 ✓ + rt-step-done, 현재 단계는 rt-step-current(파란 원·넓은 칸). data-jump 동작·aria-current는 그대로 둔다.
    const shortLabels=['제품군','프레임','카드','전송기','검토','출력'];
    function render(){
      nav.innerHTML=labels.map((label,i)=>`<button type="button" class="rt-step ${i<state.step?'rt-step-done':''} ${i===state.step?'rt-step-current':''}" data-jump="${i}" aria-label="${i+1}단계 ${label}" ${i===state.step?'aria-current="step"':''} ${i>state.maxStep?'disabled':''}><i aria-hidden="true">${i<state.step?'✓':String(i+1).padStart(2,'0')}</i><span class="rt-full-label">${label}</span><span class="rt-short-label" aria-hidden="true">${shortLabels[i]}</span></button>`).join('');
      if(state.step!==2){modalSlot=null;signalView=false}
      if(state.step!==2||signalView){tapCard=null;tapMove=null}
      if(tapCard&&!card(tapCard))tapCard=null;
      if(tapMove&&!Object.prototype.hasOwnProperty.call(state.placements,tapMove))tapMove=null;
      if(signalView&&!Object.values(state.placements).some(value=>value!=='BLANK'))signalView=false;
      if(threeViewer&&!threeViewer.valid())threeViewer.close();
      main.innerHTML=state.step===2&&signalView?signalsView():[familyView,chassisViewV2,cardsViewV4,linksViewV4,reviewViewV2,exportView][state.step]();
      if(threeViewer?.editable)threeViewer.sync(state.placements).catch(error=>{threeViewer?.close();window.alert(error.message)});
      openCardModal();
      const tapDir=tapMode()?(tapMove?slotDir(tapMove):tapCard?cardDir(tapCard):null):null;
      root.classList.toggle('rt-tap-input',tapDir==='input');root.classList.toggle('rt-tap-output',tapDir==='output');
      // 0.129 아래 바의 제품군·모델·카테고리 요약 글을 없앤다(사용자 요청 2026-09-29 "이거 삭제해줘"). 01 제품군은 버튼도 없어 바 전체를 숨긴다.
      root.querySelector('.rt-footer').hidden=state.step===0;
      const next=root.querySelector('[data-action=next]');
      next.disabled=state.step===1&&!state.model;
      // 0.128 01 제품군에서는 미리보기의 "프레임 선택" 버튼 하나만 둔다(사용자 지적 2026-09-29 "버튼이 중복이다").
      // 0.135 02 프레임 선택도 같은 방식으로 미리보기의 "다음 · 카드 슬롯 구성" 버튼 하나만 둔다(사용자 승인 2026-09-29 "02 아래 바 버튼 숨기기"). 아래 바 다음 버튼은 03부터 나온다.
      next.hidden=state.step<=1;
      const nextLabels=['프레임 선택','카드 슬롯 구성','전송기 연결','구성 검토','출력 미리보기','처음으로'];
      // 03 카드 슬롯(2-3): 완성이면 "선택 완료 · 전송기 연결", 빈칸이 남으면 "빈칸 N개 남음 · 그래도 다음". 이동은 막지 않는다.
      let nextLabel=nextLabels[state.step];
      if(state.step===2&&state.model)nextLabel=cardsNextLabel();
      next.querySelector('span').textContent=nextLabel;
      root.querySelector('[data-action=back]').hidden=state.step===0;
      updateToolbar();syncNavHistory();
    }
    // 0.173 03 아래 "다음" 글자: ① 카드 장착에서는 카드가 있으면 ② 신호 입력으로, ② 신호 입력에서는 04 전송기로 간다. 이동은 막지 않는다.
    function cardsNextLabel(){
      if(signalView){const {named,total}=signalCounts();return named<total?`이름 없는 포트 ${total-named}개 · 그래도 다음`:'신호 입력 완료 · 전송기 연결'}
      const completion=RtCore.completionFor(state),hasCards=Object.values(state.placements).some(value=>value!=='BLANK');
      return completion.empty?`빈칸 ${completion.empty}개 남음 · 그래도 다음`:hasCards?'선택 완료 · 신호 입력':'선택 완료 · 전송기 연결';
    }
    function changed(){recordHistory();const active=document.activeElement;let focusSelector='';if(active&&root.contains(active)){if(active.dataset.link)focusSelector=`select[data-owner="${active.dataset.owner}"][data-link="${active.dataset.link}"]`;else if(active.dataset.linkDevice!==undefined)focusSelector=`button[data-owner="${active.dataset.owner}"][data-link-device="${active.dataset.linkDevice}"]`;else for(const key of ['family','model','slot','card','format','jump'])if(active.dataset[key]!==undefined){focusSelector=`button[data-${key}="${active.dataset[key]}"]`;break}}render();if(focusSelector)root.querySelector(focusSelector)?.focus({preventScroll:true});persist()}
    let focusSlotAfterRender=null;
    function focusSlot(id){if(id)root.querySelector(`button[data-slot="${id}"]`)?.focus({preventScroll:true})}
    // 0.55 슬롯 끌어 옮기기(마우스): 장착한 슬롯을 같은 방향(입력↔입력, 출력↔출력) 슬롯에 놓으면 옮기거나 맞바꾼다.
    // 휴대폰은 끌기 대신 카드 팝업의 "다른 슬롯으로 이동"을 쓴다.
    let dragFrom=null;
    // 0.162 아래 카드 정보 버튼에서 끌어 온 카드({card, dir}). 슬롯끼리 옮기기(dragFrom)와 따로 둔다.
    let dragPalette=null;
    const slotDir=id=>id?.startsWith('in-')?'input':id?.startsWith('out-')?'output':null;
    const clearDrop=()=>{root.querySelectorAll('.rt-rack-slot-drop,.rt-rack-slot-dragging,.rt-card-info-chip-dragging').forEach(el=>el.classList.remove('rt-rack-slot-drop','rt-rack-slot-dragging','rt-card-info-chip-dragging'));root.classList.remove('rt-palette-drag-input','rt-palette-drag-output')};
    function placeFromPalette(slotId,cardId){
      const c=card(cardId);
      if(!c||!currentSlots().some(item=>item.id===slotId)||state.placements[slotId]===cardId)return;
      const was=state.placements[slotId];
      // 연동 전송기는 카드 팝업에서 카드를 하나만 눌렀을 때와 같은 기본값으로 연결한다(04 전송기 단계에서 바꿀 수 있다).
      const link=linkFor(slotId,cardId,RtCore.defaultLink(cardId,1)?.device||'',c[2]);
      state.placements[slotId]=cardId;
      if(link)state.links[slotId]=link;else delete state.links[slotId];
      state.slot=slotId;changedSlot=slotId;syncPorts();changed();
      announce(`${slotId.replace(/^in-/,'입력 슬롯 ').replace(/^out-/,'출력 슬롯 ')}에 ${cardId}를 ${was?`${was==='BLANK'?'블랭크 커버':was} 대신 `:''}장착했습니다. 실행 취소로 되돌릴 수 있습니다.`);
    }
    root.addEventListener('dragstart',event=>{
      const chip=PALETTE_DRAG&&event.target.closest?.('button[data-palette-card][draggable="true"]');
      if(chip){dragPalette={card:chip.dataset.paletteCard,dir:chip.dataset.paletteDir};event.dataTransfer.effectAllowed='copy';event.dataTransfer.setData('text/plain',dragPalette.card);const plate=chip.querySelector('img');if(plate?.complete&&plate.naturalWidth&&event.dataTransfer.setDragImage)event.dataTransfer.setDragImage(plate,Math.min(40,plate.width/2),plate.height/2);chip.classList.add('rt-card-info-chip-dragging');root.classList.add(`rt-palette-drag-${dragPalette.dir}`);return}
    });
    root.addEventListener('dragover',event=>{
      if(!dragPalette)return;
      const b=event.target.closest?.('button[data-slot]');if(!b||slotDir(b.dataset.slot)!==dragPalette.dir)return;
      event.preventDefault();event.dataTransfer.dropEffect='copy';root.querySelectorAll('.rt-rack-slot-drop').forEach(el=>el!==b&&el.classList.remove('rt-rack-slot-drop'));b.classList.add('rt-rack-slot-drop');
    });
    root.addEventListener('drop',event=>{
      if(!dragPalette)return;
      const b=event.target.closest?.('button[data-slot]'),from=dragPalette;dragPalette=null;clearDrop();
      if(!b||slotDir(b.dataset.slot)!==from.dir)return;
      event.preventDefault();event.stopImmediatePropagation();placeFromPalette(b.dataset.slot,from.card);
    });
    root.addEventListener('dragstart',event=>{const b=event.target.closest?.('button[data-slot][draggable="true"]');if(!b)return;dragFrom=b.dataset.slot;event.dataTransfer.effectAllowed='move';event.dataTransfer.setData('text/plain',dragFrom);b.classList.add('rt-rack-slot-dragging')});
    root.addEventListener('dragover',event=>{const b=event.target.closest?.('button[data-slot]');if(!b||!dragFrom||b.dataset.slot===dragFrom||slotDir(b.dataset.slot)!==slotDir(dragFrom))return;event.preventDefault();event.dataTransfer.dropEffect='move';root.querySelectorAll('.rt-rack-slot-drop').forEach(el=>el!==b&&el.classList.remove('rt-rack-slot-drop'));b.classList.add('rt-rack-slot-drop')});
    root.addEventListener('dragleave',event=>{const b=event.target.closest?.('button[data-slot]');if(b&&!b.contains(event.relatedTarget))b.classList.remove('rt-rack-slot-drop')});
    root.addEventListener('drop',event=>{const b=event.target.closest?.('button[data-slot]');const from=dragFrom;dragFrom=null;clearDrop();if(!b||!from)return;event.preventDefault();const moved=RtCore.moveCard(state,from,b.dataset.slot);if(!moved)return;state=moved;changedSlot=b.dataset.slot;changed();announce(`${b.dataset.slot.replace(/^in-/,'입력 슬롯 ').replace(/^out-/,'출력 슬롯 ')}(으)로 옮겼습니다.`)});
    root.addEventListener('dragend',()=>{dragFrom=null;dragPalette=null;clearDrop()});
    // 0.55 Delete 키로 카드 빼기(사용자 요청 "프레임 뒤에서 카드를 선택하고 del키를 누르면 삭제"): 슬롯에 초점이 있거나
    // 그 슬롯의 카드 팝업이 열려 있을 때 Delete(맥은 Backspace)를 누르면 슬롯을 비운다. 실행 취소로 되돌릴 수 있다.
    root.addEventListener('keydown',event=>{
      if(event.key!=='Delete'&&event.key!=='Backspace')return;
      if(event.target.closest?.('input,select,textarea,[contenteditable="true"]'))return;
      const slotButton=event.target.closest?.('button[data-slot]');
      const id=slotButton?slotButton.dataset.slot:event.target.closest?.('.rt-card-modal')?modalSlot:null;
      if(!id||state.step!==2||!Object.prototype.hasOwnProperty.call(state.placements,id))return;
      event.preventDefault();
      removeSlotCard(id);
    });
    // 0.145(사용자 요청 2026-09-29 "선택된 카드 위에 카드를 삭제하는 x 버튼이 생겼으면 좋겠어, 단 마우스를 올렸을 때에 한하여"): 장착된 슬롯에 마우스를 올리면 나타나는 ×를 누르면 Delete 키와 같이 카드를 뺀다.
    // ×는 슬롯 버튼 안의 span이라 슬롯 클릭(카드 선택 팝업 열기)보다 먼저 잡아(capture) 팝업이 열리지 않게 한다.
    function removeSlotCard(id){
      const was=state.placements[id];
      if(modalSlot)closeCardModal(id);
      delete state.placements[id];delete state.links[id];
      state.slot=id;changedSlot=id;focusSlotAfterRender=id;syncPorts();changed();
      announce(`${id.replace(/^in-/,'입력 슬롯 ').replace(/^out-/,'출력 슬롯 ')}에서 ${was==='BLANK'?'블랭크 커버':was}를 뺐습니다. 실행 취소로 되돌릴 수 있습니다.`);
    }
    root.addEventListener('click',event=>{
      const clear=event.target.closest?.('[data-slot-clear]');
      if(!clear)return;
      event.preventDefault();event.stopImmediatePropagation();
      const id=clear.dataset.slotClear;
      if(state.step===2&&Object.prototype.hasOwnProperty.call(state.placements,id))removeSlotCard(id);
    },true);
    // 0.184 눌러서 옮기기(터치 화면): 카드 타일 선택, 같은 방향 슬롯에 장착, 카드 팝업의 "이동", 안내 줄의 정보·취소. 슬롯 누름은 카드를 고른 동안
    // 팝업을 열지 않고 장착·이동으로 쓴다(다른 방향 슬롯은 안내만 하고 아무것도 바꾸지 않는다). 마우스 화면에서는 이 처리가 꺼져 있다.
    root.addEventListener('click',event=>{
      if(!tapMode()||state.step!==2)return;
      const t=event.target;if(!t.closest)return;
      const stop=()=>{event.preventDefault();event.stopImmediatePropagation()};
      const pick=t.closest('button[data-tap-card]');
      if(pick){stop();tapMove=null;tapCard=tapCard===pick.dataset.tapCard?null:pick.dataset.tapCard;if(tapCard)announce(`${tapCard}를 골랐습니다. 후면의 ${dirWord(cardDir(tapCard))} 슬롯을 누르면 장착합니다.`);render();return}
      if(t.closest('[data-tap-cancel]')){stop();tapCard=null;tapMove=null;render();return}
      if(t.closest('[data-tap-info]')){stop();if(tapCard)openCardInfo(tapCard);return}
      const mv=t.closest('[data-tap-move]');
      if(mv){stop();const id=mv.dataset.tapMove;if(modalSlot)closeCardModal(id);tapCard=null;tapMove=id;render();announce(`${dirWord(slotDir(id))} 슬롯을 눌러 옮기세요.`);return}
      const slotBtn=t.closest('button[data-slot]');
      if(!slotBtn||(!tapCard&&!tapMove))return;
      stop();
      const id=slotBtn.dataset.slot,dir=slotDir(id);
      if(tapCard){
        if(dir!==cardDir(tapCard)){announce(`${tapCard}는 ${dirWord(cardDir(tapCard))} 카드라 ${dirWord(dir)} 슬롯에는 장착할 수 없습니다.`);return}
        placeFromPalette(id,tapCard);return;
      }
      if(id===tapMove){tapMove=null;render();return}
      if(dir!==slotDir(tapMove)){announce(`${dirWord(slotDir(tapMove))} 슬롯으로만 옮길 수 있습니다.`);return}
      const moved=RtCore.moveCard(state,tapMove,id);tapMove=null;
      if(!moved){render();return}
      state=moved;changedSlot=id;changed();announce(`${id.replace(/^in-/,'입력 슬롯 ').replace(/^out-/,'출력 슬롯 ')}(으)로 옮겼습니다. 실행 취소로 되돌릴 수 있습니다.`);
    },true);
    function openCardModal(){
      const dialog=main.querySelector('.rt-card-modal');
      if(!dialog){if(focusSlotAfterRender){const id=focusSlotAfterRender;focusSlotAfterRender=null;requestAnimationFrame(()=>focusSlot(id))}return}
      dialog.addEventListener('cancel',event=>{event.preventDefault();closeCardModal()});
      dialog.addEventListener('click',event=>{if(event.target===dialog)closeCardModal()});
      if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
      requestAnimationFrame(()=>(dialog.querySelector('.rt-card-choice[aria-pressed="true"]')||dialog.querySelector('.rt-card-choice'))?.focus());
    }
    function closeCardModal(id=modalSlot){
      modalSlot=null;
      const dialog=main.querySelector('.rt-card-modal');
      if(dialog){if(dialog.open&&typeof dialog.close==='function')dialog.close();dialog.remove()}
      focusSlot(id);
    }
    // 휴대폰 뒤로가기: 단계를 옮길 때마다 브라우저 방문 기록을 남겨(주소는 그대로) 뒤로가기가 사이트 밖이 아닌 이전 단계로 가게 한다.
    // 카드 선택 창은 기록을 남기지 않는다. 최신 모바일 브라우저는 뒤로가기로 열린 창(dialog)을 먼저 닫는다.
    let navStep=null,restoringNav=false;
    function syncNavHistory(){
      if(navStep===null)window.history.replaceState({rtStep:state.step},'',location.href);
      else if(!restoringNav&&state.step!==navStep)window.history.pushState({rtStep:state.step},'',location.href);
      navStep=state.step;
    }
    // 로고(RTCOM Configurator)를 누르면 확인 후 첫 화면(제품군 선택)으로 간다. 구성은 지우지 않는다.
    document.querySelector('.rt-brand-lockup')?.addEventListener('click',async event=>{
      event.preventDefault();
      if(state.step===0){window.scrollTo({top:0,behavior:'smooth'});return}
      if(!await rtConfirm({title:'처음 화면으로 갈까요?',message:'지금까지 구성한 내용은 그대로 저장되어 있어 다시 이어서 할 수 있습니다.',ok:'이동'}))return;
      modalSlot=null;state.step=0;changed();window.scrollTo({top:0,behavior:'smooth'});
    });
    window.addEventListener('popstate',event=>{
      const step=event.state?.rtStep;
      if(!Number.isInteger(step)||step===state.step||step>state.maxStep)return;
      if(modalSlot)closeCardModal(modalSlot);
      restoringNav=true;state.step=step;changed();restoringNav=false;
    });
    // 제품정보(0.19) 시리즈 상세의 "구성기에서 구성하기": 해당 제품군을 고르고 프레임 선택 단계로 간다.
    // 0.183: detail이 {family, model}이면(제품정보 03 메인프레임 팝업의 "슬롯 구성기") 그 프레임까지 고르고 03 카드 슬롯 단계로 간다. 글자면 예전처럼 프레임 선택 단계까지만 간다.
    root.addEventListener('rt-configure-family',async event=>{
      const detail=event.detail,family=typeof detail==='string'?detail:detail?.family,model=typeof detail==='object'?detail?.model:null;
      if(!families[family])return;
      const target=model&&(families[family].models||[]).includes(model)?model:null;
      if((state.family!==family||(target&&state.model!==target))&&!await confirmReset())return;
      if(state.family!==family){state.family=family;state.model=null;state.placements={};state.portAssignments={};state.links={};state.slot='in-a'}
      if(target&&state.model!==target){state.model=target;state.placements={};state.portAssignments={};state.links={};state.slot=currentSlots()[0].id}
      modalSlot=null;previewSide='front';linkPreviewSlot=null;
      const step=target?2:1;state.maxStep=Math.max(state.maxStep,step);state.step=step;changed();window.scrollTo({top:0});
    });
    root.addEventListener('click',event=>{
      const button=event.target.closest('button');
      if(!button||!root.contains(button)||button.disabled)return;
      if(button.dataset.requirementAdd){
        const direction=button.dataset.requirementAdd,key=direction==='input'?'inputs':'outputs';
        state.requirements[key].push({id:`req-${direction}-${Date.now()}`,direction,signalType:'HDMI',quantity:1,resolution:'',frameRate:'',distance:null,txRequired:false,rxRequired:false});
        changed();return;
      }
      if(button.dataset.requirementRemove){
        for(const key of ['inputs','outputs'])state.requirements[key]=state.requirements[key].filter(item=>item.id!==button.dataset.requirementRemove);
        changed();
      }
    });
    root.addEventListener('click',async event=>{const b=event.target.closest('button');if(!b||!root.contains(b)||b.disabled)return;
      if(b.dataset.cardInfo){openCardInfo(b.dataset.cardInfo);return}
      if(b.dataset.cardsSub){signalView=b.dataset.cardsSub==='signals';render();root.querySelector('.rt-cards-sub [aria-selected="true"]')?.focus({preventScroll:true});return}
      // 02 프레임 미리보기 정면/후면 토글: 화면 상태만 바꾸는 순수 토글이라 실행 취소·자동 저장 대상이 아니다.
      // 0.55 수량 버튼: 팝업을 다시 그리지 않고 숫자와 버튼 상태만 바꾼다(실행 취소·자동 저장 대상 아님).
      const syncExtQty=id=>{const box=root.querySelector(`.rt-card-modal [data-ext-qty-box="${id}"]`);if(!box)return;const c=card(id),dev=extChoice(id,modalSlot),n=extQty(id,modalSlot),off=!dev,unit=dev===RtCore.psePair?'쌍':'대';box.toggleAttribute('data-off',off);box.querySelector('output').textContent=off?0:n;box.querySelector('[data-ext-qty-step="-1"]').disabled=off||n<=1;box.querySelector('[data-ext-qty-step="1"]').disabled=off||n>=c[2];box.querySelector('small').textContent=`카드 1장당 · 최대 ${c[2]}${unit}`};
      if(b.dataset.extCard){modalExt[b.dataset.extCard]=b.dataset.extDevice;root.querySelectorAll(`.rt-card-modal [data-ext-card="${b.dataset.extCard}"]`).forEach(chip=>chip.setAttribute('aria-pressed',String(chip.dataset.extDevice===b.dataset.extDevice)));syncExtQty(b.dataset.extCard);return}
      if(b.dataset.extQtyStep){const id=b.dataset.extQtyCard,c=card(id);modalExtQty[id]=Math.min(c[2],Math.max(1,extQty(id,modalSlot)+Number(b.dataset.extQtyStep)));syncExtQty(id);return}
      if(b.dataset.cardQtyStep){const bar=root.querySelector('.rt-card-qty'),max=Number(bar?.dataset.qtyMax)||1,id=b.dataset.qtyCard,others=qtySum()-(modalQtys[id]||0);modalQtys[id]=Math.min(max-others,Math.max(0,(modalQtys[id]||0)+Number(b.dataset.cardQtyStep)));if(!modalQtys[id])delete modalQtys[id];const total=qtySum();root.querySelectorAll('[data-qty-out]').forEach(out=>{const n=modalQtys[out.dataset.qtyOut]||0;out.textContent=(Number(out.dataset.haveQty)||0)+n;const box=out.parentElement;box.querySelector('[data-card-qty-step="-1"]').disabled=n<=0;box.querySelector('[data-card-qty-step="1"]').disabled=total>=max});root.querySelectorAll('[data-qty-total]').forEach(el=>{el.textContent=`장착${total?` · +${total}장`:''}`});root.querySelectorAll('[data-action="fill-qty"]').forEach(el=>{el.disabled=!total});return}
      // 0.70 순서대로 장착: 목록 순서로 카드별 수량만큼 이어 붙인 순서를, 선택한 슬롯부터 같은 방향 빈 슬롯에 차례로 넣는다.
      if(b.dataset.action==='fill-qty'){const order=[...root.querySelectorAll('.rt-card-modal [data-qty-out]')].map(out=>out.dataset.qtyOut),seq=order.flatMap(id=>Array(modalQtys[id]||0).fill(id));if(!seq.length)return;const reopen=modalSlot;modalSlot=null;modalQtys={};focusSlotAfterRender=reopen;changedSlot=state.slot;const devices=Object.fromEntries([...new Set(seq)].map(id=>[id,extChoice(id,state.slot)])),qtys=Object.fromEntries([...new Set(seq)].map(id=>[id,extQty(id,state.slot)]));modalExt={};modalExtQty={};const targets=RtCore.addTargets(state,state.slot,seq.length);targets.forEach((id,i)=>{const value=seq[i],selectedCard=card(value);state.placements[id]=value;const link=selectedCard?linkFor(id,value,devices[value],qtys[value]):null;if(link)state.links[id]=link;else delete state.links[id]});syncPorts();changed();announce(`${[...new Set(seq)].map(id=>`${id} ${seq.filter(x=>x===id).length}장`).join(', ')}을 순서대로 넣었습니다.`);return}
      if(b.dataset.cgSide){previewSide=b.dataset.cgSide;render();return}
      // 04 전송기 오른쪽 미리보기 세그먼트(왼쪽 묶음 제목 버튼도 같은 속성을 쓴다): previewSide와 같은 순수 화면 토글이다.
      if(b.dataset.linkPreview){linkPreviewSlot=b.dataset.linkPreview;render();return}
      if(b.dataset.family){if(state.family!==b.dataset.family){if(!await confirmReset())return;state.family=b.dataset.family;state.mr4s=false;state.model=null;state.placements={};state.portAssignments={};state.links={};state.maxStep=0;state.slot='in-a'}previewSide='front';linkPreviewSlot=null;changed();return}if(b.dataset.model){if(state.model!==b.dataset.model){if(!confirmReset())return;state.model=b.dataset.model;state.placements={};state.portAssignments={};state.links={};state.maxStep=1;state.slot=currentSlots()[0].id}previewSide='front';linkPreviewSlot=null;changed();return}if(b.dataset.slot){state.slot=b.dataset.slot;modalSlot=b.dataset.slot;modalQtys={};modalExt={};modalExtQty={};changed();return}if(b.dataset.modalClose!==undefined){closeCardModal();return}if(b.dataset.mr4sToggle!==undefined){if(state.family!=='XDM')return;state.mr4s=!state.mr4s;changed();root.querySelector('[data-mr4s-toggle]')?.focus({preventScroll:true});announce(`XDM-MR4S 랙 장착을 ${state.mr4s?'켰습니다':'껐습니다'}.`);return}if(b.dataset.linkDevice!==undefined){const id=b.dataset.owner,old=state.links[id]||{device:'',count:0,distance:'30'},slot=currentSlots().find(item=>item.id===id),c=slot&&slotCard(slot.id);if(!c||(b.dataset.linkDevice&&!choices(slot,c).includes(b.dataset.linkDevice)))return;linkPreviewSlot=id;if(old.device===b.dataset.linkDevice){render();return}old.device=b.dataset.linkDevice;old.count=old.device?(old.count||c[2]):0;state.links[id]=old;syncPorts();changed();return}if(b.dataset.card){const reopen=modalSlot;modalSlot=null;if(state.placements[state.slot]===b.dataset.card){const nextDev=extChoice(b.dataset.card,state.slot),nextQty=extQty(b.dataset.card,state.slot),cur=state.links[state.slot];if((cur?.device||'')!==nextDev||(nextDev&&cur?.count!==nextQty)){const link=linkFor(state.slot,b.dataset.card,nextDev,nextQty);if(link)state.links[state.slot]=link;else delete state.links[state.slot];modalExt={};modalExtQty={};focusSlotAfterRender=reopen;syncPorts();changed();announce(`${b.dataset.card} 연동 전송기를 ${link?`${extenderInfo[link.device]?.model||link.device} ${link.count}${link.device===RtCore.psePair?'쌍':'대'}`:'연결 안 함'}으로 바꿨습니다.`);return}closeCardModal(reopen);return}focusSlotAfterRender=reopen;changedSlot=state.slot;const targets=RtCore.fillTargets(state,state.slot,modalQtys[b.dataset.card]||1);modalQtys={};const selectedCard=b.dataset.card==='BLANK'?null:card(b.dataset.card),device=selectedCard?extChoice(b.dataset.card,state.slot):'',qty=selectedCard?extQty(b.dataset.card,state.slot):0;modalExt={};modalExtQty={};for(const id of targets){state.placements[id]=b.dataset.card;const link=selectedCard?linkFor(id,b.dataset.card,device,qty):null;if(link)state.links[id]=link;else delete state.links[id]}syncPorts();changed();if(targets.length>1)announce(`${b.dataset.card==='BLANK'?'블랭크 커버':b.dataset.card} ${targets.length}개를 채웠습니다.`);return}if(b.dataset.format){state.format=b.dataset.format;render();saveLocal();return}if(b.dataset.jump!==undefined){const n=Number(b.dataset.jump);if(n<=state.maxStep){state.step=n;changed()}return}if(b.dataset.action==='remove'){focusSlotAfterRender=modalSlot;changedSlot=state.slot;modalSlot=null;delete state.placements[state.slot];delete state.links[state.slot];syncPorts();changed();return}
      // "남은 N칸 블랭크로 채우기"(2-3): 빈 슬롯만 BLANK로 바꾸고, 이미 넣은 카드는 그대로 둔다. 실행 취소 1단계.
      if(b.dataset.action==='fill-blanks'){const filled=RtCore.fillBlanks(state);state.placements=filled.placements;syncPorts();changed();return}
      if(state.step===2&&b.dataset.action==='back'&&signalView){signalView=false;render();return}
      if(state.step===2&&b.dataset.action==='next'&&!signalView&&Object.values(state.placements).some(value=>value!=='BLANK')){signalView=true;render();root.scrollIntoView?.({block:'start'});return}
      if(b.dataset.action==='back'){state.step=Math.max(0,state.step-1);changed();return}if(b.dataset.action==='next'||b.dataset.action==='preview-next'){state.step=state.step===5?0:state.step+1;state.maxStep=Math.max(state.maxStep,state.step);changed()}});
    root.addEventListener('change',event=>{const select=event.target;if(!select.dataset.link)return;const id=select.dataset.owner;const old=state.links[id]||{device:'',count:0,distance:'30'};if(select.dataset.link==='device'){old.device=select.value;old.count=select.value?Math.max(old.count,1):0}else if(select.dataset.link==='count'){old.count=Number(select.value)}else old.distance=select.value;state.links[id]=old;syncPorts();changed()});
    function updateRequirementField(target){
      const field=target.dataset.requirementField;
      if(!field)return false;
      const item=[...state.requirements.inputs,...state.requirements.outputs].find(value=>value.id===target.dataset.owner);
      if(!item)return false;
      if(field==='quantity')item.quantity=Math.min(999,Math.max(1,Number(target.value)||1));
      else if(field==='distance')item.distance=target.value===''?null:Math.min(2000,Math.max(0,Number(target.value)||0));
      else if(field==='txRequired'||field==='rxRequired')item[field]=target.checked;
      else item[field]=target.value;
      return true;
    }
    function updatePortField(target){
      const field=target.dataset.portField,key=target.dataset.owner;
      if(!field||!state.portAssignments[key])return false;
      if(field==='quantity')state.portAssignments[key].quantity=target.checked?1:0;
      else state.portAssignments[key][field]=target.value;
      return true;
    }
    // 0.172 보고서 표지 칸: 입력할 때마다 이 브라우저에 저장하고 미리보기만 다시 그린다(화면 전체를 다시 그리면 입력 칸의 커서가 사라진다).
    root.addEventListener('input',event=>{const key=event.target.dataset?.reportField;if(!key)return;const meta=reportMeta();meta[key]=event.target.value.slice(0,60);saveReportMeta(meta);const paper=root.querySelector('.rt-report-paper .rt-report');if(paper)paper.innerHTML=reportHtml()});
    root.addEventListener('input',event=>{if(updateRequirementField(event.target)||updatePortField(event.target))persist()});
    // 0.173 ② 신호 입력: 글자를 칠 때마다 저장하고 개수·다음 버튼 글자만 고친다(다시 그리지 않아 커서가 유지됨). 칸을 벗어나면(change) 실행 취소 기록을 남긴다.
    function updateSignalMeta(){const {named,total}=signalCounts(),count=root.querySelector('[data-signal-count]');if(count)count.innerHTML=`신호명 입력 <b>${named}</b> / ${total} 포트`;const label=root.querySelector('[data-action=next] span');if(label&&state.step===2)label.textContent=cardsNextLabel()}
    root.addEventListener('input',event=>{const input=event.target;if(!input.matches?.('.rt-signal-input'))return;const port=state.portAssignments[input.dataset.signalPort];if(!port)return;port.assignedDevice=input.value.slice(0,40);persist();updateSignalMeta()});
    root.addEventListener('change',event=>{const input=event.target;if(!input.matches?.('.rt-signal-input'))return;const port=state.portAssignments[input.dataset.signalPort];if(!port)return;port.assignedDevice=input.value.trim().slice(0,40);input.value=port.assignedDevice;recordHistory();updateToolbar();persist();updateSignalMeta()});
    root.addEventListener('keydown',event=>{const input=event.target;if(event.key!=='Enter'||!input.matches?.('.rt-signal-input'))return;event.preventDefault();const all=[...root.querySelectorAll('.rt-signal-input')],next=all[all.indexOf(input)+(event.shiftKey?-1:1)];if(next){next.focus();next.select()}else input.blur()});
    root.addEventListener('change',event=>{if(updateRequirementField(event.target)||updatePortField(event.target))changed()});
    root.addEventListener('focusout',event=>{if(event.target.matches('input[data-requirement-field],input[data-port-field]'))changed()});
    const storageKey='rtcom.configuration.v1';
    let history=[],historyIndex=-1;
    const status=root.querySelector('#save-status');
    function announce(message){status.textContent=message}
    // 0.55: 브라우저 기본 confirm 창(주소가 제목으로 나오고 모양을 바꿀 수 없음) 대신 사이트 글래스 스타일 확인 창을 쓴다(사용자 요청 "팝업이 이쁘게 나오게해줘").
    // Promise<boolean>을 돌려준다. Esc·바깥 누르기·취소는 false, 확인은 true.
    function rtConfirm({title,message,ok='확인',cancel='취소',tone='info'}){
      return new Promise(resolve=>{
        const dialog=document.createElement('dialog');
        dialog.className=`rt-confirm rt-confirm-${tone}`;
        dialog.setAttribute('aria-labelledby','rt-confirm-title');
        const icon=tone==='warn'?'<path d="M12 8v5M12 16.5v.5" stroke-linecap="round"/><path d="M10.3 3.9 2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0Z"/>':'<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8v.5" stroke-linecap="round"/>';
        dialog.innerHTML=`<div class="rt-confirm-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">${icon}</svg></div><h3 id="rt-confirm-title">${esc(title)}</h3>${String(message||'').split('\n').map(line=>`<p>${esc(line)}</p>`).join('')}<div class="rt-confirm-actions"><button type="button" class="rt-confirm-cancel" value="cancel">${esc(cancel)}</button><button type="button" class="rt-confirm-ok" value="ok">${esc(ok)}</button></div>`;
        let done=false;
        const finish=result=>{if(done)return;done=true;if(dialog.open)dialog.close();dialog.remove();resolve(result)};
        dialog.addEventListener('click',event=>{const b=event.target.closest('button');if(b)finish(b.value==='ok');else if(event.target===dialog)finish(false)});
        dialog.addEventListener('cancel',event=>{event.preventDefault();finish(false)});
        root.appendChild(dialog);
        if(typeof dialog.showModal==='function'){dialog.showModal();dialog.querySelector('.rt-confirm-ok').focus()}
        else{dialog.remove();resolve(window.confirm([title,message].filter(Boolean).join('\n')))}
      });
    }
    function confirmReset(){return Object.keys(state.placements).length?rtConfirm({title:'구성을 바꿀까요?',message:'제품군이나 프레임을 바꾸면 고른 카드와 전송기가 초기화됩니다.\n실행 취소로 되돌릴 수 있습니다.',ok:'변경',tone:'warn'}):Promise.resolve(true)}
    function snapshot(){return JSON.stringify(state)}
    function recordHistory(){
      const value=snapshot();
      if(history[historyIndex]===value)return;
      history=history.slice(0,historyIndex+1);
      history.push(value);
      if(history.length>100)history.shift();
      historyIndex=history.length-1;
    }
    function updateToolbar(){
      root.querySelector('[data-tool="undo"]').disabled=historyIndex<=0;
      root.querySelector('[data-tool="redo"]').disabled=historyIndex>=history.length-1;
    }
    function saveLocal(){
      try{localStorage.setItem(storageKey,JSON.stringify(RtCore.document(state)));announce('이 브라우저에 자동 저장됨 · '+new Date().toLocaleTimeString('ko-KR'))}
      catch{announce('자동 저장을 사용할 수 없습니다. 구성 파일 저장으로 구성을 보관하세요.')}
    }
    function validationView(){
      const result=RtCore.validate(state);
      const names={ERROR:'오류',WARNING:'경고',UNVERIFIED:'미확정',VALID:'충족'};
      return `<section class="rt-validation" aria-label="검토 결과"><h3>검토 결과 <span class="rt-pill">${names[result.status]}</span></h3><p>슬롯 구성과 카드·전송 장비의 확인 상태를 표시합니다.</p><ul>${result.issues.map(i=>`<li data-level="${i.level}"><strong>${names[i.level]}</strong><span>${esc(i.message)}${i.evidence?` <small>근거: ${esc(i.evidence)}</small>`:''}</span></li>`).join('')}</ul></section>`;
    }
    function download(text,type,extension,suffix='draft'){
      const blob=new Blob([text],{type});
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download=`RTCOM-${state.model||state.family}-${suffix==='draft'?`draft-${today('')}`:suffix}.${extension}`;
      document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      announce(`${extension.toUpperCase()} 검토용 초안 다운로드를 요청했습니다.`);
    }
    // 0.172 인쇄물은 06 미리보기와 같은 구성 보고서(reportHtml)다. #print-report는 #rtcom-design 안에 있어 후면 그림의 화면 규칙을 그대로 쓴다.
    function report(){document.getElementById('print-report').innerHTML=`<div class="rt-report">${reportHtml()}</div>`}
    // 인쇄 창을 열기 전에 글꼴(Pretendard)과 후면 그림·카드 사진이 다 받아졌는지 기다린다(최대 3초). 받기 전에 인쇄하면 기본 글꼴·빈 그림으로 찍힌다.
    async function printReport(){
      report();
      const waitImages=Promise.all([...document.querySelectorAll('#print-report img')].map(img=>img.complete?null:new Promise(done=>{img.addEventListener('load',done,{once:true});img.addEventListener('error',done,{once:true})})));
      await Promise.race([Promise.all([document.fonts?.ready,waitImages,document.fonts?.load?.('700 12px "Pretendard Variable"')]),new Promise(done=>setTimeout(done,3000))]);
      window.print();
    }
    window.addEventListener('beforeprint',report);
    root.addEventListener('click',async event=>{
      const button=event.target.closest('[data-tool]');
      if(!button||button.disabled)return;
      const action=button.dataset.tool;
      if(action==='undo'||action==='redo'){
        const next=historyIndex+(action==='undo'?-1:1);
        if(next<0||next>=history.length)return;
        historyIndex=next;state=JSON.parse(history[next]);render();saveLocal();return;
      }
      if(action==='reset'){
        if(!await rtConfirm({title:'새 구성을 시작할까요?',message:'현재 구성은 실행 취소로 되돌릴 수 있습니다.',ok:'새로 시작',tone:'warn'}))return;
        state=RtCore.initial();changed();return;
      }
      if(action==='backup'){download(JSON.stringify(RtCore.document(state),null,2),'application/json;charset=utf-8','json');return}
      if(action==='import'){root.querySelector('#import-file').click();return}
      if(action==='export'){
        if(state.format==='JSON')download(JSON.stringify(RtCore.document(state),null,2),'application/json;charset=utf-8','json');
        else if(state.format==='CSV')download('\uFEFF'+RtCore.csv(state),'text/csv;charset=utf-8','csv');
        else printReport();
      }
    });
    root.querySelector('#import-file').addEventListener('change',async event=>{
      const file=event.target.files[0];event.target.value='';if(!file)return;
      try{
        if(file.size>1024*1024)throw new Error('JSON 파일은 1MB 이하여야 합니다.');
        const candidate=RtCore.parse(await file.text());
        if(Object.keys(state.placements).length&&!await rtConfirm({title:'불러온 구성으로 바꿀까요?',message:'현재 작업이 파일의 구성으로 바뀝니다.\n실행 취소로 되돌릴 수 있습니다.',ok:'바꾸기',tone:'warn'}))return;
        state=candidate;changed();announce(candidate.notice||'JSON 구성을 불러왔습니다. 검토 결과를 현재 기준으로 다시 계산했습니다.');
      }catch(error){announce('불러오기 실패: '+error.message)}
    });
    function initialize(){
      let message='이 브라우저에 자동 저장됩니다. 다른 기기로 옮길 때는 구성 파일 저장·불러오기를 사용하세요.';
      try{
        const saved=localStorage.getItem(storageKey);
        if(saved){state=RtCore.parse(saved);message=state.notice||'이 브라우저에 저장된 구성을 복원했습니다.'}
      }catch(error){message='저장된 구성을 복원하지 못했습니다. '+error.message+' 저장해 둔 구성 파일이 있으면 불러오세요.'}
      recordHistory();render();announce(message);
    }

    initialize();
  })();
