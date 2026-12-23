import * as T from 'three'
import {language,setLanguage} from './locale.js'
import {init} from './viewer3d.js'
import {createWalker,EYE} from './walk.js'

const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
const stage=$('main'),status=$('output'),guide=$('.guide')
const state=window.exploreState={ready:false,mode:'ghost',lighting:'day',position:[],floorY:null,frames:0}
let lang=language(),spawns=[]
const tr=(fr,en,ar)=>({fr,en,ar}),t=o=>o[lang]||o.fr
const copy={
 title:tr('Visite immersive','Fullscreen Walkthrough','جولة حرة بملء الشاشة'),
 loading:tr('Chargement de la villa…','Loading the villa…','جارٍ تحميل الفيلا…'),
 failed:tr('La visite est indisponible. Rechargez la page.','Walkthrough unavailable. Please reload the page.','تعذّر تحميل الجولة. يرجى إعادة تحميل الصفحة.'),
 back:tr('Retour au Dossier','Back to dossier','العودة إلى الملف'),
 ghost:tr('Mode fantôme','Ghost','وضع الشبح'),
 walk:tr('Vue première personne','First person','منظور الشخص الأول'),
 day:tr('Heure dorée','Golden hour','الساعة الذهبية'),
 night:tr('Heure bleue','Blue hour','الساعة الزرقاء'),
 places:tr('Points de départ','Starting points','نقاط الانطلاق'),
 guide:tr('Commandes','Controls','التحكّم'),
 expand:tr('Plein écran','Full screen','ملء الشاشة'),
 exit:tr('Quitter le plein écran','Exit full screen','مغادرة ملء الشاشة'),
 travel:tr('ZQSD ou WASD pour se déplacer. En mode fantôme, E pour monter, Q pour descendre et Maj pour accélérer.','Move with WASD. In Ghost mode, use E to rise, Q to descend and Shift to accelerate.','تحرّك بمفاتيح WASD. في وضع الشبح، اضغط E للصعود وQ للنزول وShift للتسريع.'),
 view:tr('Glissez pour regarder autour de vous ou utilisez les flèches. Z et C pour le roulis en vol. Échap libère la souris.','Drag to look around or use the arrow keys. Roll with Z and C in flight. Press Esc to release the pointer.','اسحب لتغيير اتجاه النظر أو استخدم الأسهم. استخدم Z وC لإمالة الكاميرا أثناء الطيران. اضغط Esc لتحرير المؤشر.'),
 touch:tr('Sur écran tactile, dirigez-vous avec le disque gauche et regardez avec le disque droit.','On touchscreens, use the left stick to move and the right stick to look around.','على شاشة اللمس، استخدم القرص الأيسر للحركة والقرص الأيمن للنظر حولك.'),
 bob:tr('Oscillation du pas','Walking head bob','تمايل الرأس أثناء المشي'),
 lock:tr('Capturer la souris','Lock pointer','تثبيت المؤشر'),
 up:tr('Monter','Rise','صعود'),down:tr('Descendre','Descend','نزول'),
 move:tr('Déplacement','Move','الحركة'),turn:tr('Regard','Look','النظر')
}
function localize(){
 setLanguage(lang)
 document.title=t(copy.title)+' · Villa Dentelle Oblique'
 $('.back').href='/?lang='+lang
 all('[data-lang]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.lang===lang))
 all('[data-copy]').forEach(el=>el.textContent=t(copy[el.dataset.copy]))
 $('#expand').dataset.label=document.fullscreenElement?'exit':'expand'
 all('[data-label]').forEach(el=>{
  el.title=t(copy[el.dataset.label])
  el.setAttribute('aria-label',el.title)
 })
 if(state.error||!state.ready)status.textContent=t(state.error?copy.failed:copy.loading)
 all('[data-spawn]').forEach((button,i)=>button.querySelector('span').textContent=t(spawns[i].title))
}
function fail(error){
 state.ready=false
 state.error=String(error)
 status.hidden=false
 localize()
 window.villaPreloader?.fail()
}
all('[data-lang]').forEach(b=>b.onclick=()=>{lang=b.dataset.lang;localize()})
const expand=$('#expand')
expand.hidden=!document.fullscreenEnabled
expand.onclick=async()=>{
 try{
  if(document.fullscreenElement)await document.exitFullscreen()
  else await document.documentElement.requestFullscreen()
 }catch{expand.hidden=true}
}
document.addEventListener('fullscreenchange',localize)
document.addEventListener('pointerdown',e=>{if(!guide.contains(e.target))guide.open=false})
localize()
 window.villaPreloader?.prepare()

async function data(url){
 const response=await fetch(url)
 if(!response.ok)throw Error(url+' '+response.status)
 return response.json()
}
try{
 const project=await data('/api/project')
 const {web3d}=project.web3d?.blueprint_revision==='R07' ? project : await data('/data/project_data.json?revision=R07')
 const collisionUrl=new URL(web3d.walk_collision_url||'/assets/web3d/walk_collision.json',location.href)
 if(web3d.blueprint_revision)collisionUrl.searchParams.set('revision',web3d.blueprint_revision)
 const collision=await data(collisionUrl)
 spawns=collision.spawns
 state.collision={walkable:collision.walkable.length/9,solid:collision.solid.length/9}
 const player=createWalker(collision)
 await init(web3d,stage,state,t,fail,cinema=>navigation(cinema,player,Boolean(web3d.blueprint_revision)||web3d.quality==='blueprint'))
}catch(error){fail(error)}

function navigation({canvas,camera,reduced},player,blueprint=false){
 const held=new Set(),moveStick=new T.Vector2(),lookStick=new T.Vector2()
 const velocity=new T.Vector3(),target=new T.Vector3(),motion=new T.Vector3()
 const {feet}=player
 let yaw=0,pitch=0,roll=0,footPhase=0,eyeY=0,drag=null
 const bob=$('#bob'),lock=$('#lock')
 canvas.dataset.label='title'
 canvas.tabIndex=0
 camera.rotation.order='YXZ'
 const query=new URL(location.href).searchParams
 const locate=id=>spawns.find(s=>s.id===id)
 function clear(){
  held.clear()
  drag=null
  velocity.setScalar(0)
  moveStick.setScalar(0)
  lookStick.setScalar(0)
  all('.stick i').forEach(knob=>knob.style.transform='')
 }
 function orient(){
  camera.rotation.set(pitch,yaw,roll)
 }
 function record(){
  Object.assign(state,{position:camera.position.toArray(),floorY:state.mode==='walk'?feet.y:null,yaw,pitch,roll})
 }
 function selectSpawn(id){
  state.spawn=id
  all('[data-spawn]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.spawn===id))
 }
 function teleport(spawn){
  clear()
  const [x,y,z]=spawn.position
  if(!player.place(x,y,z))throw Error('Unwalkable spawn '+spawn.id)
  eyeY=feet.y+EYE
  camera.position.copy(feet).y=eyeY
  // Look across the void toward the stair axis at (0, -2) from the mezzanine.
  yaw=blueprint?(spawn.yaw??Math.atan2(x,z)):spawn.id==='mezzanine'?Math.atan2(x,z+2):spawn.id==='pool'?0:(spawn.yaw??0)
  pitch=blueprint?(spawn.pitch??(spawn.id==='mezzanine'?-.19:0)):spawn.id==='mezzanine'?-.19:spawn.id==='stair'?.22:spawn.id==='roof'?-.3:0
  roll=footPhase=0
  selectSpawn(spawn.id)
  orient()
  record()
 }
 function mode(value){
  clear()
  if(value==='walk'&&state.mode!=='walk'){
   const {x,y,z}=camera.position
   if(!player.place(x,y-EYE,z)){
    const distance=s=>camera.position.distanceToSquared(new T.Vector3(...s.position))
    teleport([...spawns].sort((a,b)=>distance(a)-distance(b))[0])
   }
   camera.position.copy(feet).y=eyeY=feet.y+EYE
   roll=0
   orient()
  }
  state.mode=value
  $('.lift').hidden=value==='walk'
  all('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mode===value))
  record()
 }
 for(const [i,spawn] of spawns.entries()){
  const button=document.createElement('button')
  button.dataset.spawn=spawn.id
  button.innerHTML='<bdi dir="ltr">0'+(i+1)+'</bdi><span></span>'
  button.onclick=()=>teleport(spawn)
  $('.spawns').append(button)
 }
 $('.spawns').hidden=$('.touch').hidden=false
 all('[data-mode]').forEach(b=>b.onclick=()=>mode(b.dataset.mode))
 all('[data-mode],[data-lighting],#lock').forEach(b=>b.disabled=false)
 localize()
 teleport(locate(query.get('spawn'))||locate('pool'))
 mode(query.get('mode')==='walk'?'walk':'ghost')
 if(query.get('lighting')==='night')$('[data-lighting=night]').click()

 function look(dx,dy){
  yaw-=dx
  pitch=T.MathUtils.clamp(pitch-dy,-1.53,1.53)
  orient()
 }
 canvas.addEventListener('pointerdown',e=>{
  if(document.pointerLockElement||!e.isPrimary||e.button!==0)return
  canvas.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,y:e.clientY}
 })
 canvas.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id||document.pointerLockElement)return
  look((e.clientX-drag.x)*.004,(e.clientY-drag.y)*.004)
  drag.x=e.clientX
  drag.y=e.clientY
 })
 canvas.addEventListener('lostpointercapture',()=>drag=null)
 document.addEventListener('mousemove',e=>{
  if(document.pointerLockElement===canvas)look(e.movementX*.0021,e.movementY*.0021)
 })
 lock.hidden=!canvas.requestPointerLock||matchMedia('(pointer:coarse)').matches
 lock.onclick=async()=>{
  guide.open=false
  try{await canvas.requestPointerLock()}catch{lock.hidden=true}
 }
 document.addEventListener('pointerlockerror',()=>lock.hidden=true)
 document.addEventListener('pointerlockchange',clear)
 function release(){
  clear()
  if(document.pointerLockElement===canvas)document.exitPointerLock()
 }
 window.addEventListener('blur',release)
 window.addEventListener('pagehide',release)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)release()})
 const keys=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ShiftLeft','ShiftRight','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyZ','KeyC']
 window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){guide.open=false;release()}
  if(e.ctrlKey||e.metaKey||e.altKey||!keys.includes(e.code))return
  e.preventDefault()
  held.add(e.code)
 })
 window.addEventListener('keyup',e=>held.delete(e.code))
 for(const b of all('[data-key]')){
  b.onpointerdown=e=>{b.setPointerCapture(e.pointerId);held.add(b.dataset.key)}
  b.onlostpointercapture=()=>held.delete(b.dataset.key)
 }
 function stick(el,axis){
  let pointer
  el.onpointerdown=e=>{
   if(pointer!=null)return
   el.setPointerCapture(pointer=e.pointerId)
   el.onpointermove(e)
  }
  el.onpointermove=e=>{
   if(e.pointerId!==pointer)return
   const r=el.getBoundingClientRect(),radius=r.width*.31
   axis.set(e.clientX-r.left-r.width/2,e.clientY-r.top-r.height/2).divideScalar(radius).clampLength(0,1)
   el.firstElementChild.style.transform='translate('+axis.x*radius+'px,'+axis.y*radius+'px)'
  }
  el.onlostpointercapture=()=>{
   pointer=null
   axis.setScalar(0)
   el.firstElementChild.style.transform=''
  }
 }
 stick($('#move'),moveStick)
 stick($('#turn'),lookStick)
 function resize(){
  camera.fov=camera.aspect<1?79:64
  camera.updateProjectionMatrix()
 }
 const key=name=>Number(held.has(name))
 function update(dt){
  const walk=state.mode==='walk'
  if(!walk)roll+=dt*(key('KeyZ')-key('KeyC'))
  look(dt*(key('ArrowRight')-key('ArrowLeft')+lookStick.x*1.85),dt*(key('ArrowDown')-key('ArrowUp')+lookStick.y*1.35))
  const boost=key('ShiftLeft')||key('ShiftRight')
  target.set(key('KeyD')-key('KeyA')+moveStick.x,0,key('KeyS')-key('KeyW')+moveStick.y)
  if(walk)target.applyAxisAngle(camera.up,yaw)
  else{
   target.applyQuaternion(camera.quaternion)
   target.y+=key('KeyE')-key('KeyQ')
  }
  target.clampLength(0,1).multiplyScalar(walk?2.2:boost?12:4.35)
  velocity.lerp(target,1-Math.exp(-(walk?19:7.6)*dt))
  if(velocity.lengthSq()<1e-6)velocity.setScalar(0)
  motion.copy(velocity).multiplyScalar(dt)
  if(motion.lengthSq()>1e-7&&state.spawn)selectSpawn(null)
  if(walk){
   const x=feet.x,z=feet.z
   player.move(motion.x,motion.z,dt)
   footPhase+=Math.hypot(feet.x-x,feet.z-z)*5.1
   eyeY=T.MathUtils.damp(eyeY,feet.y+EYE,21,dt)
   camera.position.copy(feet).y=eyeY+(bob.checked&&!reduced.matches?.024*Math.sin(footPhase)*velocity.length()/2.2:0)
  }else camera.position.add(motion)
  record()
 }
 return {resize,update}
}
