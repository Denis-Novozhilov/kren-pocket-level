import { fromOrientation, fromMotion, planeReading, longEdge, edgeReading, demoPoint, toScreen, LIMIT, LEVEL_TOLERANCE, clamp } from './geometry.mjs';
import { createGauge } from './gauge.mjs';
import { createVials } from './vials.mjs';
import { setupLanguagePicker, setupTheme, setupScreenWakeLock, observeForeground } from './preferences.mjs';
import { strings, angleFormat, localizePage, setTextKey } from './i18n.mjs';

const $ = id => document.getElementById(id);
const languageOptions = $('language-options');
let languageChoice = setupLanguagePicker(languageOptions, value => {
  languageChoice = value;
  refreshLanguage();
});
localizePage(languageChoice);
const canvas = $('dial'), gauge = createGauge(canvas);
setupTheme($('theme'), gauge.redraw);
const setWakeLockForeground = setupScreenWakeLock($('keep-awake'), $('wake-status'));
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
let readingFrame = null;
let foreground = false;
let installPrompt=null, sourceBeforeDemo='idle';
const orientationAPI=window.DeviceOrientationEvent;
const motionAPI=window.DeviceMotionEvent;
const needsGesture=typeof orientationAPI?.requestPermission==='function';
const canUseMotion=!!motionAPI && typeof motionAPI.requestPermission!=='function';
const canListen=!!orientationAPI||canUseMotion||('ondeviceorientation' in window);
const format=value=>angleFormat.format(Math.abs(value)<.05?0:Math.abs(value));
const signed=value=>(Math.abs(value)<.05?'':value<0?'−':'+')+format(value);
const staleReasons={
  idle:'reasonIdle', paused:'reasonPaused', waiting:'reasonWaiting', requesting:'reasonRequesting',
  empty:'reasonEmpty', denied:'reasonDenied', missing:'reasonMissing', insecure:'reasonInsecure'
};
const statusLabels={
  idle:'statusIdle',paused:'statusPaused',waiting:'statusWaiting',requesting:'statusRequesting',empty:'statusEmpty',
  missing:'statusMissing',insecure:'statusNoAccess',denied:'statusNoAccess',live:'statusLive',demo:'statusDemo'
};
const placementKeys = { plane:'placePlane', edge:'placeEdge', dual:'placeDual' };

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
  const frame=screenFrame(), val=reading(frame), plane=mode!=='edge';
  const good=!!val && Math.abs(val.tilt)<=LEVEL_TOLERANCE;
  $('angle').textContent=val?(plane?format(val.tilt):signed(val.tilt)):'—';
  $('axis-x').textContent=!val?'—':plane?signed(val.x)+'°':format(Math.abs(val.tilt))+'°';
  $('axis-y').textContent=!val?'—':plane?signed(val.y)+'°':format(90-Math.abs(val.tilt))+'°';
  const resultKey=lastFeedback||(val?(good?'level':(plane?'tilted':'edgeTilted')):staleReasons[status]);
  const result=strings[resultKey];
  if($('result-state').textContent!==result)$('result-state').textContent=result;
  $('result-state').classList.toggle('good',good||!!lastFeedback);
  canvas.hidden = mode !== 'plane';
  vials.update(mode, frame.portrait, val);
  if (!canvas.hidden) gauge.update(val);
}
// Sensor events can arrive between paints. Draw their latest sample in the next frame.
function scheduleReading() {
  if (!foreground || document.hidden || readingFrame !== null) return;
  readingFrame = requestAnimationFrame(() => {
    readingFrame = null;
    renderReading();
  });
}
function cancelScheduledReading() {
  if (readingFrame !== null) {
    cancelAnimationFrame(readingFrame);
    readingFrame = null;
  }
}
function sync(){
  const isDemo=status==='demo', measuring=isDemo||status==='live', plane=mode!=='edge';
  modeButtons.forEach(b=>b.setAttribute('aria-pressed',String(mode===b.dataset.mode)));
  $('mode-title').textContent=strings[mode];
  const demoHint=mode==='dual'?'demoDualHint':'demoHint';
  $('placement').textContent=strings[isDemo?demoHint:placementKeys[mode]];
  $('sensor-state').dataset.kind=status;
  $('sensor-state').lastElementChild.textContent=strings[statusLabels[status]];
  $('angle-label').textContent=plane?strings.angle:strings.edgeAngle;
  $('x-label').firstElementChild.hidden=!plane;
  $('y-label').firstElementChild.hidden=!plane;
  $('x-name').textContent=plane?strings.across:strings.horizontal;
  $('y-name').textContent=plane?strings.along:strings.vertical;
  const paused=status==='paused', busy=status==='waiting'||status==='requesting';
  const needsHelp=['missing','empty','denied','insecure'].includes(status);
  $('primary').lastElementChild.textContent=(measuring||paused)?strings.setZero:busy?strings.connecting:needsHelp?strings.sensorHelp:strings.enableSensor;
  $('primary-icon').setAttribute('href',(measuring||paused)?'#target-icon':needsHelp?'#help-icon':'#sensor-icon');
  $('primary').disabled=busy||paused;
  $('reset').hidden=!measuring||reference()[zeroKey()]===null;
  $('demo').hidden=isDemo;
  $('exit-demo').hidden=!isDemo;
  face.classList.toggle('interactive',isDemo);
  if(isDemo){
    face.tabIndex=0;
    face.setAttribute('role','group');
    face.setAttribute('aria-label',strings.demoControls);
  }else{
    face.removeAttribute('tabindex');
    face.removeAttribute('role');
    face.removeAttribute('aria-label');
  }
  cancelScheduledReading();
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
  saveReference();feedback('zeroSet');sync();
}
function accept(point){
  if(!point||!foreground||document.hidden||status==='demo')return;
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
  cancelScheduledReading();
  receivedOrientation=false;
  raw=null;
  window.removeEventListener('deviceorientation',onOrientation);
  window.removeEventListener('deviceorientationabsolute',onOrientation);
  window.removeEventListener('devicemotion',onMotion);
}
function connect(){
  detach();
  if(!window.isSecureContext){status='insecure';sync();return;}
  if(!canListen){status='missing';sync();return;}
  if(needsGesture&&!permissionGranted){status='idle';sync();return;}
  // A native permission dialog can resolve while this page is in the background.
  if(!foreground||document.hidden){status='paused';if(!document.hidden)sync();return;}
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
  ++requestId;detach();feedback('');demoZero=zero();status='demo';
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
$('reset').addEventListener('click',()=>{reference()[zeroKey()]=null;saveReference();feedback('zeroReset');sync();});
$('demo').addEventListener('click',startDemo);$('exit-demo').addEventListener('click',exitDemo);

const dialog=$('info');
function showDialog(section,titleKey){
  for(const id of ['guide','install-guide','sensor-guide','language-options'])$(id).hidden=id!==section;
  setTextKey($('dialog-title'),titleKey);
  if(!dialog.open)dialog.showModal();
}
$('help').addEventListener('click',()=>showDialog('guide','guideTitle'));
$('language').addEventListener('click',()=>{
  showDialog('language-options','changeLanguage');
  languageOptions.querySelector('[aria-pressed="true"]').focus();
});
$('close').addEventListener('click',()=>dialog.close());
dialog.addEventListener('click',e=>{if(e.target===dialog){
  const r=dialog.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
}});
$('guide-demo').addEventListener('click',()=>{dialog.close();startDemo();face.focus({preventScroll:true});});
$('retry').addEventListener('click',()=>{dialog.close();enable();});
$('primary').addEventListener('click',()=>{
  if(status==='live'||status==='demo')calibrate();
  else if(['empty','denied','missing','insecure'].includes(status))showDialog('sensor-guide','sensorTitle');
  else enable();
});

function setForeground(active) {
  foreground = active;
  setWakeLockForeground?.(active);
  if (!active) {
    detach();
    feedback('');
    if (status === 'live' || status === 'waiting' || status === 'empty') status = 'paused';
    if (!document.hidden) sync();
    return;
  }
  if (status === 'demo' || status === 'denied' || status === 'requesting') sync();
  else connect();
}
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
  if(!installPrompt){showDialog('install-guide','install');return;}
  const prompt=installPrompt;installPrompt=null;
  try{await prompt.prompt();await prompt.userChoice;}catch{showDialog('install-guide','install');}
});
function updateConnection(){$('offline-state').textContent=navigator.onLine?'':strings.offline;}
window.addEventListener('online',updateConnection);window.addEventListener('offline',updateConnection);updateConnection();
function refreshLanguage() {
  localizePage(languageChoice);
  sync();
  updateConnection();
}
window.addEventListener('languagechange',refreshLanguage);
if('serviceWorker' in navigator && window.isSecureContext){
  navigator.serviceWorker.register('./sw.js').catch(()=>{/* Online measurement is still available. */});
}
observeForeground(setForeground);
