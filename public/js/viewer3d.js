import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {DRACOLoader} from 'three/addons/loaders/DRACOLoader.js'
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js'
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js'
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js'
import {SSAOPass} from 'three/addons/postprocessing/SSAOPass.js'
import {UnrealBloomPass} from 'three/addons/postprocessing/UnrealBloomPass.js'
import {SMAAPass} from 'three/addons/postprocessing/SMAAPass.js'
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js'
import {ShaderPass} from 'three/addons/postprocessing/ShaderPass.js'
import {makeSky,dressModel,makeFire,makePoolMirror,filmGrade} from './shaders.js'

class ContactPass extends SSAOPass{
 setSize(width,height){
  super.setSize(Math.ceil(width*.67),Math.ceil(height*.67))
 }
 render(renderer,write,read){
  const mask=this.camera.layers.mask
  this.camera.layers.set(1)
  // Animated sensor shift and FOV invalidate the SSAO unprojection on every flight.
  const u=this.ssaoMaterial.uniforms
  u.cameraProjectionMatrix.value.copy(this.camera.projectionMatrix)
  u.cameraInverseProjectionMatrix.value.copy(this.camera.projectionMatrixInverse)
  try{super.render(renderer,write,read)}finally{this.camera.layers.mask=mask}
 }
}

function makePipeline(renderer,scene,camera,constrained,state){
 const composer=new EffectComposer(renderer,state.effects.hdr?undefined:new T.WebGLRenderTarget(8,8))
 const render=new RenderPass(scene,camera),grade=new ShaderPass(filmGrade)
 const smaa=new SMAAPass(),output=new OutputPass()
 if(!state.effects.hdr){
  // Three r180 defaults these private pass targets to RGBA16F too.
  smaa._edgesRT.texture.type=smaa._weightsRT.texture.type=T.UnsignedByteType
  for(const pass of [render,grade,smaa,output])composer.addPass(pass)
  state.effects.passes=['RenderPass','FilmGrade','SMAAPass','OutputPass']
  return composer
 }
 const ao=new ContactPass(scene,camera,8,8,constrained?10:16)
 ao.kernelRadius=.38
 ao.minDistance=.013/(camera.far-camera.near)
 ao.maxDistance=.72/(camera.far-camera.near)
 // The authored AO is already present. Restrict additional contact shading to 17%.
 const source=ao.ssaoMaterial.fragmentShader
 if(!source.includes('1.0 - occlusion'))throw Error('Unexpected SSAO shader')
 ao.ssaoMaterial.fragmentShader=source.replace('1.0 - occlusion','1.0 - .17 * occlusion')
 const bloom=new UnrealBloomPass(new T.Vector2(64,64),.28,.55,.94)
 for(const pass of [render,ao,bloom,grade,smaa,output])composer.addPass(pass)
 Object.assign(state.effects,{passes:['RenderPass','SSAOPass','UnrealBloomPass','FilmGrade','SMAAPass','OutputPass'],
  aoSamples:ao.ssaoMaterial.defines.KERNEL_SIZE,bloomStrength:bloom.strength,bloomThreshold:bloom.threshold})
 return composer
}

function fitSun(sun,model,resolution){
 sun.castShadow=true
 const shadow=sun.shadow
 shadow.mapSize.set(resolution,resolution)
 shadow.normalBias=.016
 shadow.bias=-.00009
 sun.updateMatrixWorld()
 sun.target.updateMatrixWorld()
 shadow.updateMatrices(sun)
 const box=new T.Box3().setFromObject(model).applyMatrix4(shadow.camera.matrixWorldInverse)
 Object.assign(shadow.camera,{left:box.min.x-.25,right:box.max.x+.25,bottom:box.min.y-.25,
  top:box.max.y+.25,near:Math.max(.1,-box.max.z-2),far:-box.min.z+2})
 shadow.camera.updateProjectionMatrix()
}

// Surveyed blueprint meshes (R04–R07) have shared PBR colours, without UVs or baked illumination.
function prepareBlueprint(model,state){
 const materials=new Map()
 let triangles=0
 model.traverse(mesh=>{
  if(!mesh.isMesh)return
  const source=Array.isArray(mesh.material)?mesh.material:[mesh.material]
  const mapped=source.map(original=>{
   if(materials.has(original))return materials.get(original)
   const name=original.name.toLowerCase(),glass=name==='glass',water=name==='water',foliage=name.includes('leaves')
   const material=new T.MeshPhysicalMaterial({
    name:original.name,color:original.color,side:glass||water||foliage?T.DoubleSide:T.FrontSide,
    roughness:glass?.12:water?.16:name==='white'?.72:name==='stone'?.82:name==='wood'?.57:name==='sand'?.94:.45,
    metalness:['bronze','steel'].includes(name)?.7:name==='pv'?.35:0,
    transparent:glass||water,opacity:glass?.2:water?.72:1,depthWrite:!glass,
    envMapIntensity:glass||water?1.15:.65,clearcoat:glass||water?1:0,clearcoatRoughness:.12
   })
   materials.set(original,material)
   return material
  })
  mesh.material=Array.isArray(mesh.material)?mapped:mapped[0]
  const opaque=mapped.every(m=>!m.transparent)
  mesh.castShadow=opaque
  mesh.receiveShadow=true
  if(opaque){mesh.layers.enable(1);mesh.layers.enable(2)}
  triangles+=(mesh.geometry.index?.count||mesh.geometry.attributes.position.count)/3
 })
 state.triangles=triangles
 state.materials=materials.size
 return ()=>{}
}

async function createCinema(w,stage,state,fail){
 const blueprint=Boolean(w.blueprint_revision)||w.quality==='blueprint'
 const buttons=s=>[...document.querySelectorAll(s)]
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'})
 const hdr=renderer.extensions.has('EXT_color_buffer_float')||renderer.extensions.has('EXT_color_buffer_half_float')
 renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
  const log=[gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)].filter(Boolean).join('\n')
  state.shaderError=log||'WebGL program link failed'
  throw Error(state.shaderError)
 }
 const constrained=matchMedia('(pointer:coarse)').matches||navigator.hardwareConcurrency<=4
 const shadowSize=Math.min(4096,renderer.capabilities.maxTextureSize)
 const pmremSize=constrained?128:256
 state.blueprintRevision=w.blueprint_revision||null
 state.effects={hdr,sky:'Rayleigh/Mie',ridge:'Atlas',terrain:600,reflection:'planar + Schlick',pmremSize:hdr?pmremSize:0,shadow:'PCFSoftShadowMap',shadowSize,
  toneMapping:'ACESFilmic',fire:'GLSL volume + embers',lightmaps:'UV1 linear crossfade'}
 renderer.info.autoReset=false
 renderer.shadowMap.enabled=true
 renderer.shadowMap.type=T.PCFSoftShadowMap
 // Only the light power changes. Reuse the fitted static map through every pass.
 renderer.shadowMap.autoUpdate=false
 renderer.outputColorSpace=T.SRGBColorSpace
 renderer.toneMapping=T.ACESFilmicToneMapping
 renderer.transmissionResolutionScale=constrained?.55:.78
 const canvas=renderer.domElement
 stage.prepend(canvas)
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(45,1,.04,520)
 let lightTween=null
 const sky=new T.HemisphereLight(0xfff8ed,0x95867b,1),sun=new T.DirectionalLight(0xffdfa9,1)
 const rim=new T.DirectionalLight(0xc6ddff,.24)
 // Broad warm pools behind the south glazing, plus reflected light in the stair void.
 const interior=(blueprint?[
  [-7,3,5,9,36],[3,3,4,10,40],[9.2,3.1,4.2,8,30],[14.8,3,3.2,7,28],
  [-4,6.6,0,7,30],[5,6.6,-1,7,30],[-12.8,6.8,3.2,6,26]
 ]:[
  [-10.6,3.4,4.95,0,27],[-.8,3.3,4.8,0,34],[9.7,3.3,4.9,0,28],
  [-.6,3.1,-2.15,5.6,13],[3.1,6.85,2.1,0,23],[-7.15,6.8,1.9,0,22]
 ]).map(([x,y,z,day,night])=>{
  const lamp=new T.PointLight(0xffb66c,day,7.7,2)
  lamp.position.set(x,y,z)
  scene.add(lamp)
  return {lamp,day,night}
 })
 sun.position.set(-45,37,34)
 rim.position.set(17,11,-23)
 scene.add(sky,sun,sun.target,rim)
 const draco=new DRACOLoader().setDecoderPath(w.draco_decoder_path)
 const ktx=new KTX2Loader().setTranscoderPath(w.ktx2_transcoder_path).detectSupport(renderer)
 const loader=new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx)
 const progress=window.villaPreloader
 const download=event=>{
  if(event.lengthComputable&&event.total>0)progress?.report('download',event.loaded/event.total)
 }
 const modelUrl=new URL(w.glb_url,location.href)
 if(blueprint)modelUrl.searchParams.set('revision',w.blueprint_revision)
 const modelPromise=loader.loadAsync(modelUrl.href,download).then(model=>{
  progress?.report('download')
  return model
 })
 const [model,day,night]=await Promise.all([modelPromise,...(blueprint?[]:[ktx.loadAsync(w.lightmaps.day),ktx.loadAsync(w.lightmaps.night)])])
 progress?.report('parse')
 draco.dispose()
 ktx.dispose()
 scene.add(model.scene)
 const anisotropy=Math.min(constrained?4:8,renderer.capabilities.getMaxAnisotropy())
 for(const tex of [day,night].filter(Boolean)){
  tex.channel=1
  tex.flipY=false
  tex.colorSpace=T.LinearSRGBColorSpace
  tex.anisotropy=anisotropy
 }
 const clock={value:0}
 const atmosphere=makeSky(renderer,scene,sun.position.clone().normalize(),hdr?pmremSize:0)
 const mirror=blueprint?{update(){}}:makePoolMirror(renderer,scene,camera,constrained,hdr)
 const surfaces=blueprint?prepareBlueprint(model.scene,state):dressModel(model.scene,day,night,clock,anisotropy,state,mirror)
 const fire=blueprint?()=>{}:makeFire(scene,clock,renderer,constrained)
 if(blueprint)Object.assign(state.effects,{reflection:'PBR environment',fire:'none',lightmaps:'none'})
 scene.traverse(obj=>{
  if(obj.isLight||obj===sun.target||obj.material?.name==='Palmeraie atmosphere'||obj.material?.name==='Palmeraie ochre and gravel')obj.layers.enable(2)
 })
 fitSun(sun,model.scene,shadowSize)
 sun.shadow.autoUpdate=false
 sun.shadow.needsUpdate=true
 renderer.shadowMap.needsUpdate=true
 const composer=makePipeline(renderer,scene,camera,constrained,state)
 const pair=(a,b)=>[new T.Color(a),new T.Color(b)]
 const zenith=pair(0xfff8ed,0x8fabef),key=pair(0xffe1ba,0x789cff)
 let mix=0
 const lerp=T.MathUtils.lerp
 function illuminate(value){
  mix=value
  state.lightingMix=mix
  atmosphere(mix)
  surfaces(mix)
  sky.color.lerpColors(...zenith,mix)
  sun.color.lerpColors(...key,mix)
  sky.intensity=lerp(blueprint?1.15:.71,blueprint?.38:.25,mix)
  sun.intensity=lerp(1.82,.24,mix)
  rim.intensity=lerp(.26,.14,mix)
  scene.environmentIntensity=lerp(blueprint?.95:.68,.88,mix)
  renderer.toneMappingExposure=lerp(.91,1.09,mix)
  for(const {lamp,day,night} of interior){
   lamp.color.set(0xffe0b9).lerp(warmLamp,mix)
   lamp.intensity=lerp(day,night,mix)
  }
 }
 function light(mode){
  state.lighting=mode
  const end=mode==='day'?0:1
  lightTween=mix===end?null:{start:performance.now(),from:mix,end}
  buttons('[data-lighting]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.lighting===mode))
 }
 buttons('[data-lighting]').forEach(b=>b.onclick=()=>{stage.dispatchEvent(new Event('interaction'));light(b.dataset.lighting)})
 const warmLamp=new T.Color(0xffac5a)
 illuminate(0)
 async function start(driver){
  let pixelBudget=constrained?1050000:2200000
  function size(){
   state.width=Math.max(1,stage.clientWidth)
   state.height=Math.max(1,stage.clientHeight)
   const ratio=Math.min(devicePixelRatio,2,Math.sqrt(pixelBudget/(state.width*state.height)))
   renderer.setPixelRatio(ratio)
   renderer.setSize(state.width,state.height,false)
   // Drive the composer in exact drawing-buffer pixels, including fractional DPR.
   composer.setSize(canvas.width,canvas.height)
   state.pixelRatio=ratio
   camera.aspect=state.width/state.height
   driver.resize()
  }
  size()
  new ResizeObserver(size).observe(stage)
  let last=0,count=0,visible=false,raf=0,previous=0,slowSamples=0
  const ease=(now,start,duration)=>{
   const x=reduced.matches?1:T.MathUtils.clamp((now-start)/duration,0,1)
   return x*x*(3-2*x)
  }
  function frame(now){
   raf=0
   if(!visible||document.hidden||state.error)return
   try{
    const dt=previous?Math.min(.1,(now-previous)/1000):0
    previous=now
    renderer.info.reset()
    if(!reduced.matches)clock.value+=dt
    if(lightTween){
     const u=ease(now,lightTween.start,680)
     illuminate(lerp(lightTween.from,lightTween.end,u))
     if(u===1)lightTween=null
    }
    driver.update(dt,now,ease)
    fire(mix)
    mirror.update(mix)
    composer.render(dt)
    state.frames++
    count++
    state.renderedTriangles=renderer.info.render.triangles
    state.calls=renderer.info.render.calls
    driver.afterFrame?.(now)
    if(now-last>1050){
     state.fps=Math.round(10000*count/(now-last))/10
     if(state.frames>6&&state.fps<15)slowSamples++
     else slowSamples=0
     if(slowSamples>=3&&pixelBudget>580000){
      pixelBudget=580000
      state.effects.adaptiveResolution=true
      renderer.transmissionResolutionScale=.5
      size()
     }
     driver.telemetry?.()
     count=0
     last=now
    }
    raf=requestAnimationFrame(frame)
   }catch(err){fail(err)}
  }
  function resume(){
   if(!visible||document.hidden){
    cancelAnimationFrame(raf)
    raf=0
   }else if(!raf){
    last=performance.now()
    previous=0
    count=0
    raf=requestAnimationFrame(frame)
   }
  }
  // Warm the actual scene and postprocessing pipeline even when the stage is below the fold.
  driver.update(0,performance.now(),ease)
  await renderer.compileAsync(scene,camera)
  fire(mix)
  mirror.update(mix)
  composer.render(0)
  stage.querySelector('output').hidden=true
  state.ready=true
  progress?.report('compile')
  document.addEventListener('visibilitychange',resume)
  canvas.addEventListener('webglcontextlost',()=>fail('WebGL context lost'))
  if('IntersectionObserver' in window){
   new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;resume()}).observe(stage)
  }else{visible=true;resume()}
 }
 return {start,canvas,camera,reduced,model,light}
}

export async function init(w,stage,state,t,fail,makeDriver){
 const cinema=await createCinema(w,stage,state,fail)
 const driver=makeDriver?makeDriver(cinema):orbitDriver(cinema,w,stage,state,t)
 await cinema.start(driver)
}

function orbitDriver({canvas,camera,reduced,model,light},w,stage,state,t){
 const buttons=s=>[...document.querySelectorAll(s)]
 const controls=new OrbitControls(camera,canvas)
 controls.enableDamping=!reduced.matches
 controls.maxDistance=145
 controls.minDistance=.25
 let tween=null,dirty=true
 function syncInput(){
  const active=!stage.classList.contains('locked')
  controls.enabled=active&&!tween
  canvas.style.touchAction=active?'none':'pan-y'
 }
 stage.addEventListener('interaction',syncInput)
 syncInput()
 let lens=[.8,0,0],free=false,orbitSeconds=0
 controls.autoRotateSpeed=.12
 function stopOrbit(){controls.autoRotate=false;orbitSeconds=Infinity}
 stage.addEventListener('interaction',stopOrbit)
 canvas.addEventListener('pointerdown',stopOrbit)
 canvas.addEventListener('wheel',stopOrbit,{passive:true})
 function project(){
  // The source lens shift is expressed as a fraction of sensor width.
  camera.fov=T.MathUtils.clamp(T.MathUtils.radToDeg(2*Math.atan(lens[0]/camera.aspect)),16,115)
  const {width,height}=state
  camera.setViewOffset(width,height,lens[1]*width,-lens[2]*width,width,height)
  camera.updateProjectionMatrix()
  dirty=true
 }
 function overview(){
  // Frame the south façade and pool rather than the site's entire bounding sphere.
  const blueprint=Boolean(w.blueprint_revision)||w.quality==='blueprint'
  const target=blueprint?new T.Vector3(0,3.6,0):new T.Vector3(.45,3.75,1.6)
  const tangent=Math.max(.585,camera.aspect*.261)
  const distance=(blueprint?49:37.8)*Math.max(1,.79/camera.aspect)
  return {position:new T.Vector3(-.63,.245,1).normalize().multiplyScalar(distance).add(target),
   target,lens:[tangent,0,0]}
 }
 function resize(){
  if(state.camera==='overview'&&!free&&!tween){
   const pose=overview()
   lens=pose.lens
   camera.position.copy(pose.position)
   controls.target.copy(pose.target)
  }
  project()
 }
 controls.addEventListener('change',()=>dirty=true)
 controls.addEventListener('start',()=>{free=true;stopOrbit()})
 const hotspots=buttons('[data-hotspot]'),overviewBtn=document.getElementById('overview')
 const markers=w.hotspots.map((point,index)=>{
  const el=document.createElement('button')
  el.className='marker'
  el.textContent=String(index+1).padStart(2,'0')
  el.hidden=true
  el.onclick=()=>{stage.querySelector('[data-testid=viewer-interact]').focus({preventScroll:true});hotspots[index].click()}
  stage.append(el)
  return {el,world:new T.Vector3(...point.anchor_gltf_y_up_m),point}
 })
 let selected=null
 const stats=document.querySelector('samp'),readout=document.getElementById('current-view')
 function telemetry(){
  if(!state.fps&&state.fps!==0)return
  const tris=t({fr:'triangles',en:'triangles',ar:'مثلثات'}),calls=t({fr:'appels de dessin',en:'draw calls',ar:'عمليات رسم'})
  stats.textContent=`${state.fps} FPS · ${state.triangles} ${tris} · ${state.calls} ${calls} · ${canvas.width} × ${canvas.height}`
 }
 function localize(){
  canvas.setAttribute('aria-label',t({fr:'Villa en trois dimensions',en:'3D villa',ar:'الفيلا ثلاثية الأبعاد'}))
  for(const {el,point} of markers){
   el.setAttribute('aria-label',t(point.title))
   el.title=t(point.title)
  }
  readout.textContent=selected?t(selected.title):overviewBtn.textContent
  telemetry()
 }
 stage.addEventListener('locale',localize)
 localize()
 const stairControls=stage.querySelector('.stair-views'),stair=w.hotspots.find(p=>p.id==='stair')
 const stairViews=w.stair_views||[]
 function fly(id,point=null){
  stopOrbit()
  const stairView=stairViews.find(c=>c.id===id)
  const p=stairView||w.cameras.find(c=>c.id===id)
  const pose=p?{position:new T.Vector3(...p.position),target:new T.Vector3(...p.target),lens:[p.sensor_width_mm/(2*p.focal_mm),p.shift_x,p.shift_y]}:overview()
  if(stairView&&!(Boolean(w.blueprint_revision)||w.quality==='blueprint')){
   // Keep the entire turn in the wide stage. The last riser sits at z ≈ −4.1 m.
   const above=id==='STAIR_MEZZANINE'
   pose.target.set(above?-.16:.62,above?4.31:2.8,above?-3.67:-2.33)
   pose.lens[0]=Math.max(pose.lens[0],Math.min(1.31,camera.aspect*(above?.455:.565)))
   pose.lens[2]=0
  }
  state.camera=id
  selected=stairView||point||p
  free=false
  if(p)light(point?.mood?.startsWith('night')?'night':p.lighting||'day')
  controls.enableDamping=false
  controls.update()
  tween={start:performance.now(),from:camera.position.clone(),to:pose.position,a:controls.target.clone(),b:pose.target,lens,end:pose.lens}
  syncInput()
  overviewBtn.setAttribute('aria-pressed',!p)
  stairControls.hidden=!stairView
  buttons('[data-stair-view]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.stairView===id))
  buttons('[data-camera]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.camera===id))
  buttons('[data-hotspot],[data-tour]').forEach(b=>b.setAttribute('aria-pressed',!!point&&(b.dataset.hotspot||b.dataset.tour)===point.id))
  localize()
  const rect=stage.getBoundingClientRect()
  if(!window.villaPreloader?.active&&(rect.bottom<innerHeight*.45||rect.top>innerHeight*.65))stage.scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'})
 }
 overviewBtn.onclick=()=>fly('overview')
 buttons('[data-camera]').forEach(b=>b.onclick=()=>fly(b.dataset.camera))
 buttons('[data-stair-view]').forEach(b=>b.onclick=()=>fly(b.dataset.stairView,stair))
 for(const [key,list] of [['hotspot',w.hotspots],['tour',w.tour_hotspots]]){
  buttons(`[data-${key}]`).forEach((b,n)=>b.onclick=()=>{
   const point=list[n]
   const below=point===stair&&stairViews.find(c=>c.id==='STAIR_BELOW')
   fly(below?below.id:point.camera_preset,point)
  })
 }
 const ray=new T.Raycaster(),direction=new T.Vector3()
 let lastCheck=-Infinity
 function projectMarkers(now){
  const occupied=[],check=now-lastCheck>260
  if(check)lastCheck=now
  const {width,height}=state
  for(const {el,world,point} of markers){
   const ndc=world.clone().project(camera)
   const x=(ndc.x+1)*width/2,y=(1-ndc.y)*height/2
   el.hidden=!(ndc.z>=-1&&ndc.z<=1&&x>=24&&x<width-24&&y>=24&&y<height-75)
    ||(!stairControls.hidden&&(y<100||point===stair))
    ||occupied.some(p=>Math.hypot(p.x-x,p.y-y)<48)
   if(el.hidden)continue
   occupied.push({x,y})
   el.style.transform=`translate3d(${x-22}px,${y-22}px,0)`
   if(check){
    direction.subVectors(world,camera.position)
    ray.far=Math.max(.04,direction.length()-.16)
    ray.set(camera.position,direction.normalize())
    el.classList.toggle('occluded',ray.intersectObject(model.scene,true).length>0)
   }
  }
  dirty=!check
 }
 function update(dt,now,ease){
   if(tween){
    const v=tween,u=ease(now,v.start,910)
    camera.position.lerpVectors(v.from,v.to,u)
    controls.target.lerpVectors(v.a,v.b,u)
    lens=v.lens.map((a,n)=>T.MathUtils.lerp(a,v.end[n],u))
    project()
    if(u===1){tween=null;controls.enableDamping=!reduced.matches;syncInput()}
   }
   controls.autoRotate=!reduced.matches&&orbitSeconds<16&&!tween&&!free
   if(controls.autoRotate)orbitSeconds+=dt
   controls.update(dt)
 }
 return {resize,update,afterFrame:now=>{if(dirty)projectMarkers(now)},telemetry}
}
