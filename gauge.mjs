import { LIMIT } from './geometry.mjs';

const SIZE = 360, C = SIZE / 2, TRACK = 101;
const TAU = 2 * Math.PI;
const palettes = {
  dark: {
    face: ['#2b3525', '#232c1f', '#1c231a'], rim: '#536046', ring: '#43503c',
    outerRing: '#55644b', tick: '#56624b', mediumTick: '#718562', majorTick: '#92a780',
    axis: '#758268', accent: '#c5f76a', label: '#b1bf9f', target: '#c6e89e', halo: '#7a946255',
    idle: '#5b6b4c',
  },
  light: {
    face: ['#fafdf5', '#eaf2df', '#dce8d1'], rim: '#92a484', ring: '#b3c4a4',
    outerRing: '#92aa7e', tick: '#9aac8c', mediumTick: '#7a916a', majorTick: '#547247',
    axis: '#6b845c', accent: '#447526', label: '#3e5734', target: '#41662b', halo: '#68865480',
    idle: '#758e64',
  },
};

export function createGauge(canvas) {
  const ctx = canvas.getContext('2d');
  let state = { x:0, y:0, active:false };
  const base = document.createElement('canvas');
  let baseSize = 0, basePalette = null, bubbleColors;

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
  function target(g, palette) {
    const gradient = g.createRadialGradient(C-30,C-48,3,C,C,146);
    gradient.addColorStop(0,palette.face[0]); gradient.addColorStop(.67,palette.face[1]); gradient.addColorStop(1,palette.face[2]);
    circle(g,C,C,147,gradient,1,true);
    circle(g,C,C,149,palette.rim,1);
    circle(g,C,C,137,palette.ring,.7);
    for(let i=0;i<120;i++) {
      const a=i*TAU/120, axis=i%30===0, major=i%10===0, medium=i%5===0;
      const r=axis?130:major?133:medium?137:140;
      const color = axis ? palette.accent : major ? palette.majorTick : medium ? palette.mediumTick : palette.tick;
      line(g,C+Math.sin(a)*r,C-Math.cos(a)*r,C+Math.sin(a)*145,C-Math.cos(a)*145,color,axis?2:major?1.5:1);
    }
    [TRACK,TRACK/2,TRACK/4].forEach((r,i)=>circle(g,C,C,r,i===0?palette.outerRing:palette.ring,.8));
    line(g,C-128,C,C+128,C,palette.axis,.86);
    line(g,C,C-128,C,C+128,palette.axis,.86);
    for(let tick=-10;tick<=10;tick++){
      if (!tick) continue;
      const p=tick*TRACK/LIMIT, length=tick%5===0?4:2.2;
      line(g,C+p,C-length,C+p,C+length,palette.axis,.7);
      line(g,C-length,C+p,C+length,C+p,palette.axis,.7);
    }
    label(g,'Y+',C,16,palette.label,11); label(g,'Y−',C,344,palette.label,11);
    label(g,'X−',14,C,palette.label,11); label(g,'X+',346,C,palette.label,11);
    circle(g,C,C,18,palette.target,1.35);
    circle(g,C,C,21,palette.halo,.8);
  }
  function bubble(x,y,active,palette){
    if (!active) {
      circle(ctx,x,y,13,palette.idle,1.25);
      circle(ctx,x,y,8,palette.idle,.8);
      line(ctx,x-3,y,x+3,y,palette.label); line(ctx,x,y-3,x,y+3,palette.label);
      return;
    }
    ctx.save();ctx.shadowColor=bubbleColors.shadow;ctx.shadowBlur=10;
    const glow=ctx.createRadialGradient(x-5,y-7,1,x,y,15);
    glow.addColorStop(0,bubbleColors.highlight); glow.addColorStop(.28,bubbleColors.midtone);
    glow.addColorStop(.73,bubbleColors.body); glow.addColorStop(1,bubbleColors.edge);
    circle(ctx,x,y,14,glow,1,true);ctx.restore();
    circle(ctx,x,y,14,bubbleColors.rim,1.35);
    ctx.beginPath();ctx.arc(x,y,10.5,3.55,4.85);ctx.strokeStyle=bubbleColors.glint;ctx.lineWidth=1.6;ctx.stroke();
  }
  function paint() {
    const rect=canvas.getBoundingClientRect();
    const px=Math.round(rect.width*Math.min(window.devicePixelRatio||1,3));
    if(!px) return;
    if(canvas.width!==px||canvas.height!==px){canvas.width=canvas.height=px;}
    const palette = document.documentElement.dataset.theme === 'light' ? palettes.light : palettes.dark;
    if (basePalette !== palette) {
      const style = getComputedStyle(canvas);
      bubbleColors = {};
      for (const part of ['highlight','midtone','body','edge','rim','glint','shadow']) {
        bubbleColors[part] = style.getPropertyValue('--bubble-' + part).trim();
      }
    }
    if(baseSize!==px || basePalette!==palette){
      base.width=base.height=px;
      const g=base.getContext('2d');g.setTransform(px/SIZE,0,0,px/SIZE,0,0);
      target(g,palette);
      baseSize=px;
      basePalette=palette;
    }
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,px,px);ctx.drawImage(base,0,0);
    ctx.setTransform(px/SIZE,0,0,px/SIZE,0,0);
    bubble(C+state.x,C-state.y,state.active,palette);
  }
  function update(reading){
    let x=0,y=0;
    if(reading){
      const magnitude=Math.hypot(reading.plotX,reading.plotY);
      const scale=TRACK/Math.max(magnitude,LIMIT);
      x=reading.plotX*scale;y=reading.plotY*scale;
    }
    state={x,y,active:Boolean(reading)};
    paint();
  }
  function position(event){
    const bounds=canvas.getBoundingClientRect();
    const x=((event.clientX-bounds.left)/bounds.width*SIZE-C)*LIMIT/TRACK;
    const y=(C-(event.clientY-bounds.top)/bounds.height*SIZE)*LIMIT/TRACK;
    const factor=Math.max(1,Math.hypot(x,y)/LIMIT);
    return {x:x/factor,y:y/factor};
  }
  if('ResizeObserver' in window) new ResizeObserver(paint).observe(canvas);
  else window.addEventListener('resize',paint);
  return {update,position,redraw:paint};
}
