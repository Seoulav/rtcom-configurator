#!/usr/bin/env node
// HEXA-01(HDMI Audio Extractor) 앞면·뒷면 평면 그림(0.280, 사용자 결정 2026-12-22 "평면 그래픽으로 새로 그림").
// 사용자 제공 제품 소개서 KV.03(1쪽)의 사진은 후면이 가로 약 556px로 해상도가 낮고, 앞면 왼쪽 위에 다른 회사 로고(Digital Extender)가
// 인쇄되어 있어 그대로 쓰지 않는다. 소개서 사진에 보이는 앞면·뒷면 배치와 글자만 옮겨 검은 몸체 평면 그림으로 다시 그리고 로고는 넣지 않는다.
// 앞면: 펌웨어 단자(Mini USB) · 상태 LED 4개(POWER·VIDEO·HDCP·EDID) · 오디오 표시 LED 4개(BITSTREAM·MULTI CH·2CH·DOWN MIX)
//       · 딥 스위치 3개(A·B·C) · SAVE 버튼 · 전원 스위치(ON/OFF).
// 뒷면: HDMI IN · HDMI OUT · DC IN(+12V·GND, 3핀 피닉스) · SPDIF OUT(RCA) · ANALOG OUT(L+·L-·G·R+·R-, 5핀 피닉스).
// 좌표 단위: 폭 240 × 높이 78(제품 크기 119×111×38mm의 앞뒤 면 가로:세로 약 3.1:1, 발 포함). 렌더링은 긴 변 2000px(2000×650)이며
// 제품 데이터 portMap 좌표 = 단위 × 2000/240.
// 실행: NODE_PATH=$(npm root -g) node scripts/tools/draw_hexa01_panels.cjs  → output/design/assets/products/hexa-01-{front,rear}-art.webp (python PIL 필요)
const path=require('path');
const P=require('./draw_vdm_frames.cjs');
const {C,f,rect,text,hdmi,usb,render}=P;
const W=240,H=78,BODY_H=72;
const RED='#d6425a',RED_D='#8a2336',LED='#4ade50';
const label=(x,y,s,size,anchor='middle')=>text(x,y,s,size,C.ink,`text-anchor="${anchor}" font-weight="800"`);
const shell=()=>rect(0.5,0.5,W-1,BODY_H-0.5,C.body,C.edge,0.7,2.4)+rect(14,BODY_H,20,H-BODY_H-0.5,'#15171b',null,0,2)+rect(W-34,BODY_H,20,H-BODY_H-0.5,'#15171b',null,0,2);
// n핀 피닉스 단자(초록 몸체 + 핀 구멍).
const phoenix=(x,y,w,h,n)=>{let s=rect(x,y,w,h,C.green,C.greenD,0.5,1.2);const pw=w/n;for(let i=0;i<n;i++)s+=rect(x+i*pw+pw*0.2,y+h*0.26,pw*0.6,h*0.5,'#0f3d1c',null,0,0.6);return s};
const led=(cx,cy)=>`<circle cx="${f(cx)}" cy="${f(cy)}" r="1.7" fill="${LED}" stroke="#1c7a36" stroke-width="0.4"/>`;

// ---------- 앞면 ----------
const FRONT={
  fw:{cx:43,y:45,w:15.6,h:8.5,labelY:63},
  ledRows:[36.5,42.6,48.7,54.8],
  ledLeft:{dot:90.5,textEnd:87.2,names:['POWER','VIDEO','HDCP','EDID']},
  ledRight:{dot:107.5,textStart:111,names:['BITSTREAM','MULTI CH','2CH','DOWN MIX']},
  dip:{x:152.6,y:40.4,w:17,h:17.5,labelY:64.2,cx:[157.3,161.8,166.3]},
  save:{cx:183.4,cy:49.6,r:2.7,labelY:58.4},
  power:{x:197.5,y:13,w:28.5,h:40.5}
};
function front(){
  let s=shell();
  // 펌웨어(Mini USB)
  s+=usb(FRONT.fw.cx-FRONT.fw.w/2,FRONT.fw.y,FRONT.fw.w,FRONT.fw.h)+label(FRONT.fw.cx,FRONT.fw.labelY,'FIRMWARE',4.6);
  // 상태 LED 4개와 오디오 표시 LED 4개
  FRONT.ledRows.forEach((y,i)=>{
    s+=label(FRONT.ledLeft.textEnd,y+1.5,FRONT.ledLeft.names[i],4.4,'end')+led(FRONT.ledLeft.dot,y);
    s+=led(FRONT.ledRight.dot,y)+label(FRONT.ledRight.textStart,y+1.5,FRONT.ledRight.names[i],4.4,'start');
  });
  // 딥 스위치 3개(A·B·C): 빨간 몸체, 위쪽 ON, 아래쪽 번호 1·2·3
  const d=FRONT.dip;
  s+=rect(d.x,d.y,d.w,d.h,RED,RED_D,0.5,0.9)+text(d.x+2.2,d.y+3.6,'ON',2.5,'#fff','font-weight="800"');
  d.cx.forEach((cx,i)=>{s+=rect(cx-1.7,d.y+5.2,3.4,9,'#f7b3bf',RED_D,0.3,0.6)+rect(cx-1.2,d.y+5.9,2.4,4.2,'#fff',null,0,0.5)+text(cx,d.y+d.h-0.9,String(i+1),2.5,'#fff','text-anchor="middle" font-weight="800"')});
  ['A','B','C'].forEach((ch,i)=>{s+=label(d.cx[i],d.labelY,ch,4.6)});
  // SAVE 버튼
  s+=`<circle cx="${FRONT.save.cx}" cy="${FRONT.save.cy}" r="${FRONT.save.r}" fill="#0b0c0f" stroke="#3a4150" stroke-width="0.6"/>`+label(FRONT.save.cx,FRONT.save.labelY,'SAVE',4.2);
  // 전원 스위치(ON·OFF 로커)
  const p=FRONT.power;
  s+=rect(p.x,p.y,p.w,p.h,'#0b0c0f','#3a4150',0.7,2.2)+rect(p.x+3,p.y+3,p.w-6,p.h-6,'#15171b','#2a2e36',0.5,1.6);
  s+=label(p.x+p.w/2,p.y+13.6,'ON',5.2)+label(p.x+p.w/2,p.y+30,'OFF',5.2)+rect(p.x+4,p.y+p.h-10,p.w-8,3.2,'#05060a',null,0,0.8);
  return s;
}

// ---------- 뒷면 ----------
const REAR={
  hdmiIn:{cx:93.9,labelY:8.6,y:11.5,w:30,h:11.5},
  hdmiOut:{cx:93.9,labelY:40.8,y:43.5,w:30,h:11.5},
  dc:{x:26.1,y:43,w:22.2,h:15.7,labelCx:37,labelY:37,pinLabels:[[30,'+12V'],[44.4,'GND']],pinLabelY:64.2},
  spdif:{cx:148.7,cy:44.4,r:7.4,labelY:30.5},
  analog:{x:168.3,y:42.5,w:33.9,h:16.2,labelCx:185.2,labelY:36.5,names:['L+','L-','G','R+','R-'],pinLabelY:64.2}
};
function rear(){
  let s=shell();
  // HDMI IN · HDMI OUT
  for(const [key,name] of [['hdmiIn','HDMI IN'],['hdmiOut','HDMI OUT']]){const r=REAR[key];s+=label(r.cx,r.labelY,name,4.4)+hdmi(r.cx-r.w/2,r.y,r.w,r.h)}
  // DC IN(+12V · GND)
  const dc=REAR.dc;
  s+=label(dc.labelCx,dc.labelY,'DC IN',4.4)+phoenix(dc.x,dc.y,dc.w,dc.h,3);
  for(const [x,name] of dc.pinLabels)s+=label(x,dc.pinLabelY,name,4.2);
  // SPDIF OUT(RCA)
  const sp=REAR.spdif;
  s+=label(sp.cx,sp.labelY,'SPDIF OUT',4.2)+`<circle cx="${sp.cx}" cy="${sp.cy}" r="${sp.r}" fill="#e8b800" stroke="#8a6d00" stroke-width="0.7"/><circle cx="${sp.cx}" cy="${sp.cy}" r="${f(sp.r*0.56)}" fill="${C.port}"/><circle cx="${sp.cx}" cy="${sp.cy}" r="${f(sp.r*0.2)}" fill="${C.metal}"/>`;
  // ANALOG OUT(5핀)
  const an=REAR.analog,pw=an.w/5;
  s+=label(an.labelCx,an.labelY,'ANALOG OUT',4.2)+phoenix(an.x,an.y,an.w,an.h,5);
  an.names.forEach((name,i)=>{s+=label(an.x+(i+0.5)*pw,an.pinLabelY,name,3.8)});
  return s;
}
module.exports={W,H,FRONT,REAR};
if(require.main===module){
  process.chdir(path.resolve(__dirname,'../..'));
  render([{name:'../products/hexa-01-front-art',size:[W,H],body:front},{name:'../products/hexa-01-rear-art',size:[W,H],body:rear}]).then(()=>{
    const k=2000/W,px=v=>Math.round(v*k);
    const r=(a,b)=>[px(a),px(b)];
    console.log('portMap 좌표(px, 폭 2000 × 높이 650):',JSON.stringify({
      front:{fw:r(FRONT.fw.cx-12,FRONT.fw.cx+12),ledL:r(60,FRONT.ledLeft.dot+2.6),ledR:r(FRONT.ledRight.dot-2.6,FRONT.ledRight.textStart+27),dip:r(FRONT.dip.x,FRONT.dip.x+FRONT.dip.w),save:r(FRONT.save.cx-6,FRONT.save.cx+6),power:r(FRONT.power.x,FRONT.power.x+FRONT.power.w)},
      rear:{hdmiIn:r(REAR.hdmiIn.cx-REAR.hdmiIn.w/2,REAR.hdmiIn.cx+REAR.hdmiIn.w/2),hdmiOut:r(REAR.hdmiOut.cx-REAR.hdmiOut.w/2,REAR.hdmiOut.cx+REAR.hdmiOut.w/2),spdif:r(REAR.spdif.cx-REAR.spdif.r,REAR.spdif.cx+REAR.spdif.r),analog:r(REAR.analog.x,REAR.analog.x+REAR.analog.w),dc:r(REAR.dc.x,REAR.dc.x+REAR.dc.w)}
    }));
  });
}
