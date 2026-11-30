import { fromOrientation, fromMotion, planeReading, longEdge, edgeReading, demoPoint, toScreen, LIMIT, clamp } from './geometry.mjs';
import { createGauge } from './gauge.mjs';
import { createVials } from './vials.mjs';
import { setupTheme, setupScreenWakeLock } from './preferences.mjs';

const $ = id => document.getElementById(id);
const canvas = $('dial'), gauge = createGauge(canvas);
setupTheme($('theme'), gauge.redraw);
setupScreenWakeLock($('keep-awake'), $('wake-status'));
const face = $('gauge-face'), vials = createVials($('vials'));
const portraitViewport = matchMedia('(orientation: portrait)');
const modeButtons = [...document.querySelectorAll('[data-mode]')];
const storageKey = 'kren-level-dev-reference-v1';
const zero = () => ({ plane:null, edge:null });
function loadZero() {
  const result=zero();
  try {
    const saved=JSON.parse(localStorage.getItem(storageKey));
    const p=saved?.plane;
    if(p && [p.x,p.y,p.z].every(Number.isFinite) && Math.abs(Math.hypot(p.x,p.y,p.z)-1)<.001) result.plane=p;
    if(Number.isFinite(saved?.edge) && Math.abs(saved.edge)<=90) result.edge=saved.edge;
  } catch { /* Storage is optional in private browsing. */ }
  return result;
}
const realZero=loadZero();
let demoZero=zero(), demoRaw=demoPoint(3.4,1.6), dragAxis=null;
let mode='plane', status='idle', raw=null, permissionGranted=false;
let receivedOrientation=false, readTimer=0, requestId=0, lastFeedback='', feedbackTimer=0;
const READING_INTERVAL_MS = 100;
let readingTimer = null, lastReadingAt = -Infinity;
let installPrompt=null, sourceBeforeDemo='idle';
const orientationAPI=window.DeviceOrientationEvent;
const motionAPI=window.DeviceMotionEvent;
const needsGesture=typeof orientationAPI?.requestPermission==='function';
const canUseMotion=!!motionAPI && typeof motionAPI.requestPermission!=='function';
const canListen=!!orientationAPI||canUseMotion||('ondeviceorientation' in window);
const number=new Intl.NumberFormat('ru-RU',{minimumFractionDigits:1,maximumFractionDigits:1,useGrouping:false});
const format=value=>number.format(Math.abs(value)<.05?0:Math.abs(value));
const signed=value=>(Math.abs(value)<.05?'':value<0?'−':'+')+format(value);
const staleReasons={
  idle:'Ожидание показаний', waiting:'Слегка наклоните телефон', requesting:'Разрешите доступ в браузере',
  empty:'Нет данных от датчика', denied:'Доступ к датчику закрыт', missing:'Откройте на смартфоне', insecure:'Для датчика нужен HTTPS'
};
const statusLabels={
  idle:'Ожидание',waiting:'Подключение',requesting:'Разрешение',empty:'Нет данных',
  missing:'Нет датчика',insecure:'Нет доступа',denied:'Нет доступа',live:'Датчик активен',demo:'Демо'
};

function screenFrame() {
  const info = window.screen.orientation;
  const deviceAngle = Number.isFinite(info?.angle) ? info.angle : Number(window.orientation) || 0;
  const screenPortrait = info?.type ? info.type.startsWith('portrait') : portraitViewport.matches;
  const naturalPortrait = Math.abs(deviceAngle % 180) === 90 ? !screenPortrait : screenPortrait;
  // In a desktop demo the window can rotate independently of the physical display.
  const portrait = status === 'live' ? screenPortrait : portraitViewport.matches;
  const angle = screenPortrait === portrait ? deviceAngle : (portrait === naturalPortrait ? 0 : 90);
  return { angle, portrait, naturalPortrait };
}
function reference(){return status==='demo'?demoZero:realZero;}
function zeroKey(){return mode==='edge'?'edge':'plane';}
function currentPoint(){return status==='demo'?demoRaw:(status==='live'?raw:null);}
function reading(frame){
  const point=currentPoint();
  if(!point)return null;
  if(mode==='edge')return edgeReading(point,reference().edge,frame.angle,frame.naturalPortrait);
  return planeReading(point,reference().plane,frame.angle);
}
function renderReading(){
  clearTimeout(readingTimer);
  readingTimer = null;
  lastReadingAt = performance.now();
  const frame=screenFrame(), val=reading(frame), plane=mode!=='edge';
  const good=!!val && Math.abs(val.tilt)<=.5;
  $('angle').textContent=val?(plane?format(val.tilt):signed(val.tilt)):'—';
  $('axis-x').textContent=!val?'—':plane?signed(val.x)+'°':format(Math.abs(val.tilt))+'°';
  $('axis-y').textContent=!val?'—':plane?signed(val.y)+'°':format(90-Math.abs(val.tilt))+'°';
  const result=lastFeedback||(val?(good?'Ровно':(plane?'Есть наклон':'Отклонение от горизонтали')):staleReasons[status]);
  if($('result-state').textContent!==result)$('result-state').textContent=result;
  $('result-state').classList.toggle('good',good||!!lastFeedback);
  canvas.hidden = mode !== 'plane';
  vials.update(mode, frame.portrait, val);
  if (!canvas.hidden) gauge.update(val);
}
// Render the latest sample at the deadline, even if the sensor has since gone quiet.
function scheduleReading() {
  if (document.hidden || readingTimer !== null) return;
  const remaining = READING_INTERVAL_MS - (performance.now() - lastReadingAt);
  if (remaining <= 0) renderReading();
  else readingTimer = setTimeout(renderReading, Math.ceil(remaining));
}
function sync(){
  const isDemo=status==='demo', measuring=isDemo||status==='live', plane=mode!=='edge';
  modeButtons.forEach(b=>b.setAttribute('aria-pressed',String(mode===b.dataset.mode)));
  const placement={
    plane:'Положите телефон на поверхность экраном вверх.',
    edge:'Приложите длинную грань телефона к полке или раме.',
    dual:'Положите телефон экраном вверх и следите за обеими колбами.',
  };
  const demoHint=mode==='dual'?'Демо. Передвигайте каждый пузырёк отдельно.':'Демо. Перемещайте пузырёк пальцем или стрелками.';
  $('placement').textContent=isDemo?demoHint:placement[mode];
  $('sensor-state').dataset.kind=status;
  $('sensor-state').lastElementChild.textContent=statusLabels[status];
  $('angle-label').textContent=plane?'Угол наклона':'Наклон ребра';
  $('x-label').innerHTML=plane?'<b>X</b> Поперёк':'Горизонт';
  $('y-label').innerHTML=plane?'<b>Y</b> Вдоль':'Вертикаль';
  const busy=status==='waiting'||status==='requesting';
  const needsHelp=['missing','empty','denied','insecure'].includes(status);
  $('primary').lastElementChild.textContent=measuring?'Задать ноль':busy?'Подключение…':needsHelp?'Как включить датчик':'Включить датчик';
  $('primary-icon').setAttribute('href',measuring?'#target-icon':needsHelp?'#help-icon':'#sensor-icon');
  $('primary').disabled=busy;
  $('reset').hidden=!measuring||reference()[zeroKey()]===null;
  $('demo').hidden=!needsHelp;
  $('exit-demo').hidden=!isDemo;
  face.classList.toggle('interactive',isDemo);
  if(isDemo){
    face.tabIndex=0;
    face.setAttribute('role','group');
    face.setAttribute('aria-label','Демо уровня. Меняйте наклон стрелками, касанием или перетаскиванием.');
  }else{
    face.removeAttribute('tabindex');
    face.removeAttribute('role');
    face.removeAttribute('aria-label');
  }
  renderReading();
}
function feedback(text){
  clearTimeout(feedbackTimer);lastFeedback=text;
  if(text)feedbackTimer=setTimeout(()=>{lastFeedback='';scheduleReading();},1700);
}
function saveReference(){
  if(status==='live'){
    try{localStorage.setItem(storageKey,JSON.stringify(realZero));}catch{/* Measurement still works. */}
  }
}
function calibrate(){
  const point=currentPoint(), {naturalPortrait}=screenFrame();
  if(!point)return;
  reference()[zeroKey()]=mode==='edge'?longEdge(point,naturalPortrait):{...point};
  saveReference();feedback('Ноль задан');sync();
}
function accept(point){
  if(!point||document.hidden||status==='demo')return;
  raw=point;
  if(status!=='live'){clearTimeout(readTimer);status='live';sync();}else scheduleReading();
}
function onOrientation(e){
  const point=fromOrientation(e.beta,e.gamma);
  if(point){receivedOrientation=true;accept(point);}
}
function onMotion(e){if(!receivedOrientation)accept(fromMotion(e.accelerationIncludingGravity));}
function detach(){
  clearTimeout(readTimer);
  window.removeEventListener('deviceorientation',onOrientation);
  window.removeEventListener('deviceorientationabsolute',onOrientation);
  window.removeEventListener('devicemotion',onMotion);
}
function connect(){
  detach();raw=null;receivedOrientation=false;
  if(!window.isSecureContext){status='insecure';sync();return;}
  if(!canListen){status='missing';sync();return;}
  if(needsGesture&&!permissionGranted){status='idle';sync();return;}
  status='waiting';sync();
  window.addEventListener('deviceorientation',onOrientation);
  window.addEventListener('deviceorientationabsolute',onOrientation);
  if(canUseMotion)window.addEventListener('devicemotion',onMotion);
  readTimer=setTimeout(()=>{if(status==='waiting'){status='empty';sync();}},3200);
  // Keep the listeners after the timeout: some phones send their first event only on movement.
}
async function enable(){
  if(!window.isSecureContext||!canListen){connect();return;}
  if(needsGesture&&!permissionGranted){
    const id=++requestId;status='requesting';sync();
    try{
      // Safari requires the permission call to run directly inside this tap.
      const allowed=await orientationAPI.requestPermission();
      if(id!==requestId)return;
      if(allowed!=='granted'){status='denied';sync();return;}
      permissionGranted=true;
    }catch{if(id===requestId){status='denied';sync();}return;}
  }
  connect();
}
function startDemo(){
  if(status==='demo')return;
  sourceBeforeDemo=status;
  ++requestId;detach();feedback('');raw=null;demoZero=zero();status='demo';
  demoRaw=toScreen(demoPoint(3.4,1.6),-screenFrame().angle);sync();
}
function exitDemo(){
  feedback('');status='idle';
  if(sourceBeforeDemo==='denied'&&!permissionGranted){status='denied';sync();}else connect();
}
// Keep the virtual gravity vector in the same device coordinates as a real sample.
function changeDemo(x, y) {
  const { angle } = screenFrame();
  const old = planeReading(demoRaw, null, angle);
  demoRaw = toScreen(demoPoint(clamp(x ?? old.x, -LIMIT, LIMIT), clamp(y ?? old.y, -LIMIT, LIMIT)), -angle);
  feedback('');
  scheduleReading();
}
function applyDemoPosition(event) {
  const point=mode==='plane'?gauge.position(event):vials.position(event,dragAxis);
  if (!point) return;
  dragAxis=point.axis;
  changeDemo(point.x,point.y);
}
face.addEventListener('pointerdown',event=>{
  if(status!=='demo'||!event.isPrimary)return;
  dragAxis=null;
  face.setPointerCapture(event.pointerId);
  applyDemoPosition(event);
});
face.addEventListener('pointermove',event=>{
  if(status==='demo'&&event.isPrimary&&face.hasPointerCapture(event.pointerId))applyDemoPosition(event);
});
face.addEventListener('lostpointercapture',()=>{dragAxis=null;});
face.addEventListener('keydown',event=>{
  const offsets={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,1],ArrowDown:[0,-1]};
  const step=offsets[event.key];
  if(status!=='demo'||!step)return;
  event.preventDefault();
  const {angle,portrait}=screenFrame();
  const old=planeReading(demoRaw,null,angle);
  const amount=event.shiftKey?1:.1;
  const dx=mode==='edge'&&portrait?0:step[0];
  const dy=mode==='edge'&&!portrait?0:step[1];
  changeDemo(old.x+dx*amount,old.y+dy*amount);
});
for(const b of modeButtons)b.addEventListener('click',()=>{mode=b.dataset.mode;feedback('');sync();});
$('reset').addEventListener('click',()=>{reference()[zeroKey()]=null;saveReference();feedback('Ноль сброшен');sync();});
$('demo').addEventListener('click',startDemo);$('exit-demo').addEventListener('click',exitDemo);

const dialog=$('info');
function showDialog(section,title){
  for(const id of ['guide','install-guide','sensor-guide'])$(id).hidden=id!==section;
  $('dialog-title').textContent=title;
  if(!dialog.open)dialog.showModal();
}
$('help').addEventListener('click',()=>showDialog('guide','Как пользоваться'));
$('close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target===dialog){
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
}});
$('guide-demo').addEventListener('click',()=>{dialog.close();startDemo();face.focus({preventScroll:true});});
$('retry').addEventListener('click',()=>{dialog.close();enable();});
$('primary').addEventListener('click',()=>{
  if(status==='live'||status==='demo')calibrate();
  else if(['empty','denied','missing','insecure'].includes(status))showDialog('sensor-guide','Доступ к датчику');
  else enable();
});

function resume(){if(status!=='demo' && status!=='denied' && status!=='requesting')connect();}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){
    clearTimeout(readingTimer);
    readingTimer = null;
    if(status!=='demo'){detach();raw=null;}
  } else if(status==='demo') scheduleReading();
  else resume();
});
window.addEventListener('pageshow',e=>{if(e.persisted)resume();});
window.addEventListener('orientationchange',scheduleReading);
window.screen.orientation?.addEventListener('change',scheduleReading);
window.addEventListener('resize',scheduleReading);
portraitViewport.addEventListener?.('change',scheduleReading);

const standalone=matchMedia('(display-mode: standalone)');
function updateInstall(){$('install').hidden=standalone.matches||navigator.standalone===true;}
standalone.addEventListener?.('change',updateInstall);updateInstall();
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installPrompt=e;});
window.addEventListener('appinstalled',()=>{installPrompt=null;$('install').hidden=true;});
$('install').addEventListener('click',async()=>{
  if(!installPrompt){showDialog('install-guide','Добавить на главный экран');return;}
  const prompt=installPrompt;installPrompt=null;
  try{await prompt.prompt();await prompt.userChoice;}catch{showDialog('install-guide','Добавить на главный экран');}
});
function updateConnection(){$('offline-state').textContent=navigator.onLine?'':'Без интернета';}
window.addEventListener('online',updateConnection);window.addEventListener('offline',updateConnection);updateConnection();
if('serviceWorker' in navigator && window.isSecureContext){
  navigator.serviceWorker.register('./sw.js').catch(()=>{/* Online measurement is still available. */});
}
connect();
