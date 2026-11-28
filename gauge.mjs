import { LIMIT, clamp } from './geometry.mjs';

const SIZE = 360, C = SIZE / 2, TRACK = 101, TUBE = 110;
const TAU = 2 * Math.PI;
const fg = '#b1bf9f', dim = '#56624b', lime = '#c5f76a';

export function createGauge(canvas) {
  const ctx = canvas.getContext('2d');
  let state = { mode:'plane', x:0, y:0, active:false };
  let current = { x:0, y:0 }, frame = 0, lastTime = 0;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const base = document.createElement('canvas');
  let baseMode = '', baseSize = 0;

  function line(g, x1, y1, x2, y2, color, width = 1) {
    g.beginPath(); g.moveTo(x1,y1); g.lineTo(x2,y2); g.strokeStyle=color; g.lineWidth=width; g.stroke();
  }
  function circle(g, x, y, r, color, width = 1, fill = false) {
    g.beginPath(); g.arc(x,y,r,0,TAU);
    if (fill) { g.fillStyle=color; g.fill(); } else { g.strokeStyle=color; g.lineWidth=width; g.stroke(); }
  }
  function label(g, str, x, y, color, sz=10) {
    g.fillStyle=color; g.font='500 '+sz+'px ui-monospace, monospace'; g.textAlign='center'; g.textBaseline='middle'; g.fillText(str,x,y);
  }
  function target(g) {
    const gradient = g.createRadialGradient(C-30,C-48,3,C,C,146);
    gradient.addColorStop(0,'#2b3525'); gradient.addColorStop(.67,'#232c1f'); gradient.addColorStop(1,'#1c231a');
    circle(g,C,C,147,gradient,1,true);
    circle(g,C,C,149,'#536046',1);
    circle(g,C,C,137,'#43503a',.7);
    for(let i=0;i<120;i++) {
      const a=i*TAU/120, axis=i%30===0, major=i%10===0, medium=i%5===0;
      const r=axis?130:major?133:medium?137:140;
      line(g,C+Math.sin(a)*r,C-Math.cos(a)*r,C+Math.sin(a)*145,C-Math.cos(a)*145,axis?lime:major?'#92a780':medium?'#718562':dim,axis?2:major?1.5:1);
    }
    [TRACK,TRACK/2,TRACK/4].forEach((r,i)=>circle(g,C,C,r,i===0?'#55644b':'#43503c',.8));
    line(g,C-128,C,C+128,C,'#758268',.86);
    line(g,C,C-128,C,C+128,'#758268',.86);
    for(let tick=-10;tick<=10;tick++){
      if (!tick) continue;
      const p=tick*TRACK/LIMIT, length=tick%5===0?4:2.2;
      line(g,C+p,C-length,C+p,C+length,'#728366',.7);
      line(g,C-length,C+p,C+length,C+p,'#728366',.7);
    }
    label(g,'Y+',C,16,fg,11); label(g,'Y−',C,344,fg,11);
    label(g,'X−',14,C,fg,11); label(g,'X+',346,C,fg,11);
    circle(g,C,C,18,'#c6e89e',1.35);
    circle(g,C,C,21,'#7a946255',.8);
  }
  function edge(g) {
    const x=35,y=141,w=290,h=78;
    const tint=g.createLinearGradient(0,y,0,y+h);
    tint.addColorStop(0,'#36422e'); tint.addColorStop(.5,'#222d20'); tint.addColorStop(1,'#2d3827');
    g.beginPath();g.roundRect(x,y,w,h,h/2);g.fillStyle=tint;g.fill();g.lineWidth=1.7;g.strokeStyle='#697b59';g.stroke();
    line(g,C-128,C,C+128,C,'#6c795f',.9);
    for(let i=-10;i<=10;i++){
      const px=C+i*TUBE/LIMIT, tall=i%5===0?11:5;
      line(g,px,y+1,px,y+tall,'#849775',1);
      line(g,px,y+h-1,px,y+h-tall,'#65785a',1);
    }
    [C-19,C+19].forEach(px=>line(g,px,y+13,px,y+h-13,'#c6e89e',1.8));
    label(g,'−10°',C-TUBE,240,fg,12); label(g,'0°',C,240,fg,12); label(g,'+10°',C+TUBE,240,fg,12);
  }
  function bubble(x,y,active){
    if (!active) {
      circle(ctx,x,y,13,'#5b6b4c',1.25);
      circle(ctx,x,y,8,'#526447',.8);
      line(ctx,x-3,y,x+3,y,'#a0b58b'); line(ctx,x,y-3,x,y+3,'#a0b58b');
      return;
    }
    ctx.save();ctx.shadowColor='#adff5f70';ctx.shadowBlur=10;
    const glow=ctx.createRadialGradient(x-5,y-7,1,x,y,15);
    glow.addColorStop(0,'#f4ffd4');glow.addColorStop(.28,'#dbff94');glow.addColorStop(.73,'#b2eb62');glow.addColorStop(1,'#7aae41');
    circle(ctx,x,y,14,glow,1,true);ctx.restore();
    circle(ctx,x,y,14,'#e4ffb9',1);
    ctx.beginPath();ctx.arc(x,y,10.5,3.55,4.85);ctx.strokeStyle='#f4ffcf';ctx.lineWidth=1.6;ctx.stroke();
  }
  function paint(time) {
    frame=0;
    const rect=canvas.getBoundingClientRect();
    const px=Math.round(rect.width*Math.min(window.devicePixelRatio||1,3));
    if(!px) return;
    if(canvas.width!==px||canvas.height!==px){canvas.width=canvas.height=px;}
    if(baseMode!==state.mode||baseSize!==px){
      base.width=base.height=px;
      const g=base.getContext('2d');g.setTransform(px/SIZE,0,0,px/SIZE,0,0);
      if(state.mode==='plane') target(g); else edge(g);
      baseMode=state.mode;baseSize=px;
    }
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,px,px);ctx.drawImage(base,0,0);
    ctx.setTransform(px/SIZE,0,0,px/SIZE,0,0);
    const blend=reduceMotion.matches||!state.active?1:1-Math.exp(-Math.min(80,time-lastTime||16)/45);
    lastTime=time;
    current.x+=(state.x-current.x)*blend; current.y+=(state.y-current.y)*blend;
    bubble(C+current.x,C-current.y,state.active);
    if(Math.max(Math.abs(current.x-state.x),Math.abs(current.y-state.y))>.06) frame=requestAnimationFrame(paint);
  }
  function enqueue(){ if(!frame) frame=requestAnimationFrame(paint); }
  function update(mode, reading){
    let x=0,y=0;
    if(reading && mode==='plane'){
      const magnitude=Math.hypot(reading.plotX,reading.plotY);
      const scale=TRACK/Math.max(magnitude,LIMIT);
      x=reading.plotX*scale;y=reading.plotY*scale;
    }else if(reading){x=TUBE*clamp(reading.plotX/LIMIT,-1,1);}
    if(mode!==state.mode || Boolean(reading)!==state.active) current={x,y};
    state={mode,x,y,active:Boolean(reading)};enqueue();
  }
  function position(event,mode){
    const bounds=canvas.getBoundingClientRect();
    const x=((event.clientX-bounds.left)/bounds.width*SIZE-C)*LIMIT/(mode==='plane'?TRACK:TUBE);
    const y=(C-(event.clientY-bounds.top)/bounds.height*SIZE)*LIMIT/TRACK;
    if(mode==='edge') return {x:clamp(x,-LIMIT,LIMIT),y:0};
    const factor=Math.max(1,Math.hypot(x,y)/LIMIT);
    return {x:x/factor,y:y/factor};
  }
  if('ResizeObserver' in window) new ResizeObserver(enqueue).observe(canvas);
  window.addEventListener('resize',enqueue);
  return {update,position};
}
