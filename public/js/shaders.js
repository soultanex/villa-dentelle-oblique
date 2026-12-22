import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'

// All colour calculations are in linear radiance. OutputPass alone maps to the display.
const grain = `
 float villaHash(vec2 p){
   vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
   q+=dot(q,q.yzx+33.33);
   return fract((q.x+q.y)*q.z);
 }
 float villaNoise(vec2 p){
   vec2 i=floor(p),f=fract(p);
   f=f*f*(3.-2.*f);
   return mix(mix(villaHash(i),villaHash(i+vec2(1.,0.)),f.x),
              mix(villaHash(i+vec2(0.,1.)),villaHash(i+1.),f.x),f.y);
 }
 float villaTriplanar(vec3 p,vec3 n){
   vec3 weights=n*n; weights*=weights;
   weights/=max(.0001,dot(weights,vec3(1.)));
   return dot(weights,vec3(villaNoise(p.zy),villaNoise(p.xz),villaNoise(p.xy)))-.5;
 }
`
const horizon=`
 vec3 villaHaze(float twilight){
   return mix(vec3(.69,.435,.285),vec3(.109,.086,.149),twilight);
 }
`
function makeTerrain(scene,dusk){
 // Open centre leaves the original surveyed ground, pool and sunken court untouched.
 const landscape=new T.Mesh(new T.PlaneGeometry(600,600).rotateX(-Math.PI/2),
  new T.ShaderMaterial({
   name:'Palmeraie ochre and gravel',uniforms:{dusk},depthWrite:true,
   vertexShader:`varying vec3 estate;
    void main(){
      estate=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(estate,1.);
    }`,
   fragmentShader:`
    varying vec3 estate;
    uniform float dusk;
    ${grain}
    ${horizon}
    void main(){
      if(abs(estate.x)<26.&&abs(estate.z)<20.)discard;
      vec2 p=estate.xz;
      float footprint=length(fwidth(p));
      float sand=villaNoise(p*.105)+.51*villaNoise(p*.48)+.27*villaNoise(p*1.57);
      float chips=(villaNoise(p*18.)-.5)*(1.-smoothstep(.02,.09,footprint));
      float ripple=villaNoise(p*vec2(.21,2.)+sand*.37);
      vec3 clay=mix(vec3(.245,.128,.071),vec3(.535,.35,.19),sand*.56);
      clay*=.87+.2*ripple+.34*chips;
      clay*=mix(vec3(1.),vec3(.088,.12,.206),dusk);
      float distanceToEye=length(cameraPosition-estate);
      float fog=1.-exp(-pow(.009*distanceToEye,2.));
      gl_FragColor=vec4(mix(clay,villaHaze(dusk),fog),1.);
    }`
  }))
 landscape.position.y=-.008
 scene.add(landscape)
 scene.fog=new T.FogExp2(0,.0025)
 const day=new T.Color(.69,.435,.285),night=new T.Color(.109,.086,.149)
 return mix=>scene.fog.color.lerpColors(day,night,mix)
}

const skyVertex = `
 varying vec3 vDirection;
 void main(){
   vDirection=position;
   vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
   gl_Position=clip.xyww;
 }
`
const skyFragment = `
 ${grain}
 ${horizon}
 uniform vec3 sunDirection;
 uniform float dusk;
 varying vec3 vDirection;
 void main(){
   vec3 dir=normalize(vDirection);
   float h=clamp(dir.y,0.,1.);
   float mu=clamp(dot(dir,sunDirection),-1.,1.);
   // Relative optical depth in a curved atmosphere, then wavelength-dependent extinction.
   float air=1./(h+.025*exp(-11.*h));
   vec3 rayleigh=vec3(.051,.119,.288);
   vec3 aerosol=vec3(.045,.041,.037);
   vec3 opticalDepth=rayleigh+aerosol;
   vec3 extinction=exp(-opticalDepth*air);
   float phaseR=.75*(1.+mu*mu);
   float g=.77;
   float phaseM=(1.-g*g)/pow(max(.001,1.+g*g-2.*g*mu),1.5);
   vec3 scattering=(rayleigh*phaseR+aerosol*phaseM)/opticalDepth;
   vec3 scattered=(1.-extinction)*scattering;
   float haze=exp(-9.*h);
   // Keep the bright aerosol peak bounded before ACES, preserving the blue channel.
   vec3 day=scattered/(1.+scattered)*vec3(.18,.32,.57)+vec3(.042,.139,.315);
   day=mix(day,vec3(.84,.50,.286),haze*.88);
   day+=vec3(.35,.155,.036)*pow(max(mu,0.),14.);
   float disc=1.-smoothstep(.0043,.0059,length(dir-sunDirection));
   day+=disc*extinction*vec3(30.,25.,18.);
   vec3 night=mix(vec3(.012,.031,.105),vec3(.26,.154,.228),exp(-10.*h));
   night+=vec3(.029,.054,.112)*exp(-4.*h);
   night+=vec3(.185,.060,.019)*haze*pow(max(0.,mu),3.);
   vec3 airlight=villaHaze(dusk);
   vec3 atmosphere=mix(day,night,dusk);
   // Continuous azimuthal noise gives two soft, seam-free folds of the distant Atlas.
   vec2 arc=dir.xz;
   float elevation=.046+.071*villaNoise(arc*8.)+.024*villaNoise(arc*34.)
     +.012*villaNoise(arc*113.)+.004*villaNoise(arc*335.);
   float foothill=.018+.044*villaNoise(arc*13.)+.011*villaNoise(arc*77.);
   vec3 stone=mix(vec3(.325,.258,.265),vec3(.055,.056,.115),dusk);
   float farRidge=1.-smoothstep(elevation-.004,elevation+.004,dir.y);
   float nearRidge=1.-smoothstep(foothill-.002,foothill+.003,dir.y);
   atmosphere=mix(atmosphere,mix(stone,airlight,.4),farRidge);
   atmosphere=mix(atmosphere,stone,nearRidge*.7);
   gl_FragColor=vec4(mix(airlight,atmosphere,smoothstep(0.,.07,dir.y)),1.);
 }
`

export function makeSky(renderer,scene,sunDirection,quality){
 const dome=new T.Mesh(new T.SphereGeometry(1,48,24),new T.ShaderMaterial({
  name:'Palmeraie atmosphere',side:T.BackSide,depthTest:false,depthWrite:false,
  uniforms:{sunDirection:{value:sunDirection},dusk:{value:0}},
  vertexShader:skyVertex,fragmentShader:skyFragment
 }))
 dome.frustumCulled=false
 dome.renderOrder=-100
 const dusk=dome.material.uniforms.dusk
 const fog=makeTerrain(scene,dusk)
 if(!quality){
  scene.add(dome)
  return value=>{fog(value);dusk.value=value}
 }
 const skyScene=new T.Scene(),pmrem=new T.PMREMGenerator(renderer)
 skyScene.add(dome)
 // Equal face sizes keep all the CubeUV mip levels aligned during the crossfade.
 const endpoints=[0,1].map(value=>{
  dusk.value=value
  return pmrem.fromScene(skyScene,0,.01,10,{size:quality})
 })
 pmrem.dispose()
 scene.add(dome)
 const {width,height}=endpoints[0]
 const mixed=new T.WebGLRenderTarget(width,height,{type:T.HalfFloatType,depthBuffer:false})
 mixed.texture.mapping=T.CubeUVReflectionMapping
 mixed.texture.name='Day–night irradiance and specular PMREM'
 const quad=new FullScreenQuad(new T.ShaderMaterial({
  name:'PMREM blend',depthTest:false,depthWrite:false,
  uniforms:{day:{value:endpoints[0].texture},night:{value:endpoints[1].texture},dusk},
  vertexShader:`varying vec2 vUV;
    void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`varying vec2 vUV;
    uniform sampler2D day,night;
    uniform float dusk;
    void main(){gl_FragColor=mix(texture2D(day,vUV),texture2D(night,vUV),dusk);}`
 }))
 return value=>{
  fog(value)
  dusk.value=value
  if(value===0||value===1){
   scene.environment=endpoints[value].texture
  }else{
   const oldTarget=renderer.getRenderTarget()
   renderer.setRenderTarget(mixed)
   quad.render(renderer)
   renderer.setRenderTarget(oldTarget)
   scene.environment=mixed.texture
  }
 }
}

const mineral = `
 vec3 villaWN=inverseTransformDirection(normal,viewMatrix);
 float villaFootprint=length(fwidth(villaWorld));
 float villaFines=1.-smoothstep(.002,.021,villaFootprint);
 float villaMottle=1.-smoothstep(.03,.17,villaFootprint);
 float villaPores=villaTriplanar(villaWorld*98.,villaWN)*villaFines;
 float villaSand=villaTriplanar(villaWorld*9.7,villaWN)*villaMottle;
 float villaPour=villaTriplanar(villaWorld*vec3(1.7,3.8,1.7),villaWN);
 float villaGrain=villaPores+.52*villaSand+.34*villaPour;
 float villaBase=min(abs(villaWorld.y),abs(villaWorld.y-.6));
 float villaContact=exp(-10.*villaBase)*(1.-abs(villaWN.y));
 diffuseColor.rgb*=1.-.135*villaContact;
 diffuseColor.rgb*=1.+villaGrain*.115;
 roughnessFactor=clamp(roughnessFactor+.105*villaGrain,.08,1.);
 // A screen derivative of the same filtered field gives a sub-millimetre bump.
 vec3 villaDX=dFdx(-vViewPosition),villaDY=dFdy(-vViewPosition);
 vec3 villaU=cross(villaDY,normal),villaV=cross(normal,villaDX);
 float villaDet=dot(villaDX,villaU);
 vec3 villaSlope=(dFdx(villaGrain)*villaU+dFdy(villaGrain)*villaV);
 normal=normalize(normal-.00042*villaSlope*sign(villaDet)/max(abs(villaDet),1.e-8));
`

const waterNormals = `
 vec2 villaXZ=villaWorld.xz;
 float villaPool=step(-5.51,villaXZ.x)*step(villaXZ.x,14.51)
   *step(9.49,villaXZ.y)*step(villaXZ.y,16.51);
 vec3 villaWN=inverseTransformDirection(normal,viewMatrix);
 float villaSurface=villaPool*(1.-smoothstep(.018,.075,abs(villaWorld.y-.55)))
   *smoothstep(.35,.88,abs(villaWN.y));
 // Gerstner slope: the horizontal displacement steepens the crest.
 float villaPhase=dot(villaXZ,vec2(5.1,-3.7))+villaTime*1.86;
 float villaCrest=.038*cos(villaPhase)/(1.-.31*sin(villaPhase));
 vec2 villaWave=vec2(.81,-.59)*villaCrest+vec2(.92,.39)*.047*cos(dot(villaXZ,vec2(10.2,4.3))+villaTime*1.75)
   +vec2(-.41,.91)*.028*cos(dot(villaXZ,vec2(-7.1,15.8))-villaTime*2.21)
   +vec2(.68,-.73)*.016*cos(dot(villaXZ,vec2(23.,-24.8))+villaTime*2.93);
 normal=normalize(normal+mat3(viewMatrix)*vec3(villaWave.x,0.,villaWave.y)*villaSurface);
`
const waterTransport = `
 #if defined(USE_TRANSMISSION)
   float villaCos=clamp(dot(geometryViewDir,geometryNormal),0.,1.);
   float villaF0=pow((material.ior-1.)/(material.ior+1.),2.);
   float villaFresnel=villaF0+(1.-villaF0)*pow(1.-villaCos,5.);
   vec3 villaReflection=vec3(.29,.44,.54)*(1.-.88*villaDusk);
   #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
    villaReflection=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);
   #endif
   vec4 villaProjected=villaReflectionMatrix*vec4(villaWorld,1.);
   vec2 villaUV=villaProjected.xy/max(.001,villaProjected.w)*.5+.5;
   villaUV+=villaWave*.078;
   vec2 villaEdge=min(villaUV,1.-villaUV);
   float villaFade=smoothstep(0.,.028,min(villaEdge.x,villaEdge.y));
   villaReflection=mix(villaReflection,texture2D(villaMirror,villaUV).rgb,villaFade*villaMirrorWeight*.91);
   // Replace the indirect lobe alone, retaining Three's direct sun and refracted image.
   totalSpecular=mix(totalSpecular,reflectedLight.directSpecular+villaFresnel* villaReflection,villaSurface);
   float villaRefractedCos=sqrt(1.-(1.-villaCos*villaCos)/(material.ior*material.ior));
   // Refracted optical path ends at the first wall or floor of the authored basin.
   vec3 villaRay=refract(normalize(villaWorld-cameraPosition),vec3(0.,1.,0.),1./material.ior);
   vec2 villaLimit=mix(vec2(-5.5,9.5),vec2(14.5,16.5),step(vec2(0.),villaRay.xz));
   vec2 villaRun=abs(villaLimit-villaXZ)/max(vec2(.0001),abs(villaRay.xz));
   float villaPath=min(1.8/villaRefractedCos,min(villaRun.x,villaRun.y));
   vec3 villaBeer=exp(-vec3(.76,.186,.078)*villaPath);
   vec3 villaScatter=vec3(.038,.18,.185)*(1.-villaBeer)*(1.-.86*villaDusk);
   totalDiffuse=mix(totalDiffuse,totalDiffuse*villaBeer+villaScatter*(1.-villaFresnel),villaSurface);
 #endif
`
const caustics = `
 vec2 villaP=villaWorld.xz+villaWorld.y*vec2(.28,.37);
 float villaT=villaTime*.78;
 vec2 villaTurbulence=sin(villaP.yx*4.+villaT)+.42*sin(villaP*9.-villaT*1.33);
 vec2 villaCell=villaP*2.32+.14*villaTurbulence;
 vec2 villaNearest=vec2(9.);
 // Animated Voronoi F2 − F1 concentrates light along moving cell boundaries.
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
   vec2 offsetCell=vec2(float(i),float(j));
   vec2 key=floor(villaCell)+offsetCell;
   vec2 seed=.5+.39*sin(vec2(villaHash(key),villaHash(key+8.))*6.283+villaT);
   vec2 diff=offsetCell+seed-fract(villaCell);
   float d=dot(diff,diff);
   villaNearest=vec2(min(villaNearest.x,d),min(villaNearest.y,max(villaNearest.x,d)));
 }
 float villaLine=1.-smoothstep(.006,.098,villaNearest.y-villaNearest.x);
 float villaWet=step(-5.53,villaWorld.x)*step(villaWorld.x,14.53)
   *step(9.47,villaWorld.z)*step(villaWorld.z,16.53)*step(villaWorld.y,.55);
 totalDiffuse*=1.+villaLine*villaWet*mix(.43,.09,villaDusk)
   *(1.-smoothstep(.05,.17,length(fwidth(villaP))));
`

// Fail loudly on unexpected vendored shader versions instead of silently losing an effect.
function patch(source,anchor,replacement){
 if(!source.includes(anchor))throw Error('Missing Three shader anchor '+anchor)
 return source.replace(anchor,replacement)
}
function enhance(material,kind,shared,baked){
 const world=['mineral','water','liner','bronze'].includes(kind)
 const cacheKey=material.customProgramCacheKey()
 material.customProgramCacheKey=()=>[cacheKey,'villa-v2',kind,baked].join(':')
 material.onBeforeCompile=shader=>{
  Object.assign(shader.uniforms,shared)
  let fragment=shader.fragmentShader
  if(world){
   shader.vertexShader='varying vec3 villaWorld;\n'+patch(shader.vertexShader,'#include <project_vertex>',
    `#include <project_vertex>
     villaWorld=(modelMatrix*vec4(transformed,1.)).xyz;`)
   fragment='varying vec3 villaWorld;\n'+fragment
  }
  fragment='uniform float villaTime,villaDusk;\n'+fragment
  if(baked){
   const lightChunk=patch(T.ShaderChunk.lights_fragment_maps,'lightMapTexel.rgb * lightMapIntensity',
    'min(vec3(.82),mix(lightMapTexel.rgb,texture2D(villaNightLight,vLightMapUv).rgb,villaDusk)) * lightMapIntensity')
   fragment='uniform sampler2D villaNightLight;\n'+patch(fragment,'#include <lights_fragment_maps>',lightChunk)
  }
  if(kind==='water')fragment=`uniform sampler2D villaMirror;
   uniform mat4 villaReflectionMatrix;
   uniform float villaMirrorWeight;
  `+fragment
  if(kind==='liner')fragment=grain+fragment
  if(kind==='bronze'){
   fragment=grain+patch(fragment,'#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    vec2 villaBrush=vec2(villaWorld.x+villaWorld.z,villaWorld.y)*vec2(4.,410.);
    float villaFilament=(villaNoise(villaBrush)-.5)*(1.-smoothstep(.3,2.,fwidth(villaBrush.y)));
    roughnessFactor=clamp(roughnessFactor+.15*villaFilament,.20,.53);
    diffuseColor.rgb*=1.+.18*villaFilament;`)
  }
  if(kind==='mineral'||kind==='water'){
   if(kind==='mineral')fragment=grain+fragment
   fragment=patch(fragment,'#include <normal_fragment_maps>',
    '#include <normal_fragment_maps>\n'+(kind==='water'?waterNormals:mineral))
  }
  if(kind==='water'||kind==='liner'){
   fragment=patch(fragment,'#include <transmission_fragment>',
    '#include <transmission_fragment>\n'+(kind==='water'?waterTransport:caustics))
  }
  shader.fragmentShader=fragment
 }
 material.needsUpdate=true
}

export function dressModel(model,day,night,clock,anisotropy,state,mirror){
 const shared={...mirror.uniforms,villaTime:clock,villaDusk:{value:0},villaNightLight:{value:night}}
 const prepared=new Map(),bakes=[],leds=[]
 const counts={mineral:0,water:0,glass:0,liner:0,bronze:0,led:0,other:0}
 state.triangles=0
 model.traverse(mesh=>{
  if(!mesh.isMesh)return
  const geo=mesh.geometry
  state.triangles+=(geo.index||geo.attributes.position).count/3
  let opaque=true
  function dress(original){
   if(!original.isMeshStandardMaterial)return original
   const name=original.name
   const kind=/MAT_ZELLIGE_WATER$/.test(name)?'water':/MAT_ZELLIGE_WATER_LINER$/.test(name)?'liner':
    /MAT_GLASS_LOWE/.test(name)?'glass':/MAT_BRONZE/.test(name)?'bronze':/MAT_BFUP|MAT_TRAVERTINE|MAT_TADELAKT/.test(name)?'mineral':
    /STAIR_RECESSED_WARM_LED/.test(name)?'led':'other'
   const dielectric=kind==='water'||kind==='glass'
   const baked=!!geo.attributes.uv1&&!dielectric&&!original.transparent&&!(original.transmission>0)
   if(dielectric||original.transparent||original.transmission>0)opaque=false
   const id=original.uuid+':'+baked
   if(prepared.has(id))return prepared.get(id)
   let mat=original.clone()
   if((dielectric||kind==='bronze')&&!mat.isMeshPhysicalMaterial){
     mat=new T.MeshPhysicalMaterial()
     T.MeshStandardMaterial.prototype.copy.call(mat,original)
     mat.defines={STANDARD:'',PHYSICAL:''}
   }
   if(kind==='bronze'){
    mat.anisotropy=.59
    mat.anisotropyRotation=Math.PI/2
    mat.metalness=1
   }
   if(dielectric){
    const glass=kind==='glass'
    mat.metalness=0
    mat.transparent=false
    mat.opacity=1
    mat.ior=glass?1.52:1.333
    mat.roughness=glass?.052:.085
    mat.specularIntensity=1
    mat.clearcoat=glass?.19:0
    mat.clearcoatRoughness=.08
    mat.transmission=glass?.981:.94
    mat.thickness=glass?.014:.23
    mat.attenuationDistance=glass?2.8:Infinity
    mat.attenuationColor.set(0xe3fff9)
    mat.color.set(glass?0xfbfffd:0xe3fcff)
    if(!glass)mat.normalScale.multiplyScalar(.33)
   }
   if(kind==='led'){
    mat.emissive.set(0xffb569)
    leds.push(mat)
   }
   if(baked){
    mat.lightMap=day
    // The Cycles atlas already contains much of the cavity response. Full-weight AO
    // multiplies the lightmap, diffuse IBL and specular IBL to zero in enclosed rooms.
    mat.aoMapIntensity=.16
    bakes.push(mat)
   }
   for(const tex of [mat.map,mat.normalMap,mat.roughnessMap,mat.aoMap]){
    if(tex)tex.anisotropy=anisotropy
   }
   enhance(mat,kind,shared,baked)
   counts[kind]++
   prepared.set(id,mat)
   return mat
  }
  mesh.material=Array.isArray(mesh.material)?mesh.material.map(dress):dress(mesh.material)
  mesh.castShadow=opaque
  mesh.receiveShadow=true
  // The SSAO depth/normal prepass sees only opaque architectural geometry.
  if(opaque){mesh.layers.enable(1);mesh.layers.enable(2)}
 })
 state.materials={...counts,baked:bakes.length}
 return dusk=>{
  shared.villaDusk.value=dusk
  for(const mat of bakes)mat.lightMapIntensity=T.MathUtils.lerp(.39,.46,dusk)
  for(const mat of leds)mat.emissiveIntensity=T.MathUtils.lerp(.64,3.3,dusk)
 }
}

// A bounded, front-to-back volume stays three-dimensional from the aerial cameras.
const flameFragment = `
 varying vec3 vLocal;
 uniform float villaTime,heat;
 uniform vec3 hearth;
 ${grain}
 float flameSimplex(vec2 p){
   const float K1=.3660254;
   const float K2=.2113249;
   vec2 cell=floor(p+(p.x+p.y)*K1);
   vec2 a=p-cell+(cell.x+cell.y)*K2;
   vec2 stepDir=a.x>a.y?vec2(1.,0.):vec2(0.,1.);
   vec2 b=a-stepDir+K2,c=a-1.+2.*K2;
   vec3 weight=max(vec3(0.),.5-vec3(dot(a,a),dot(b,b),dot(c,c)));
   weight*=weight;
   vec3 phi=6.2831853*vec3(villaHash(cell),villaHash(cell+stepDir),villaHash(cell+1.));
   vec3 grad=cos(phi)*vec3(a.x,b.x,c.x)+sin(phi)*vec3(a.y,b.y,c.y);
   return .5+33.*dot(weight*weight,grad);
 }
 float density(vec3 p){
   float t=villaTime;
   float h=p.y;
   vec2 drift=vec2(.10*sin(h*6.-t*3.2),.09*sin(h*4.+t*2.4))*h;
   vec2 q=p.xz-drift;
   float rolling=flameSimplex(q*6.+vec2(h*2.-t*1.6,h*5.-t*2.7));
   float curls=flameSimplex(q.yx*13.+vec2(h*7.+t*1.3,-t*4.8+h*14.));
   float r=length(q);
   float base=1.-smoothstep(.22,.61,r);
   float plume=base*(.13+.62*rolling+.23*curls);
   return (1.-smoothstep(plume-.14,plume+.02,h))*base*smoothstep(.0,.07,h);
 }
 void main(){
   vec3 ray=normalize(vLocal-(cameraPosition-hearth));
   vec3 exitPlane=sign(ray)*vec3(.68,.49,.68)+vec3(0.,.49,0.);
   vec3 dist=(exitPlane-vLocal)/(sign(ray)*max(abs(ray),vec3(.00001))+vec3(1.e-7));
   float stride=min(dist.x,min(dist.y,dist.z))/18.;
   vec3 glow=vec3(0.);
   float alpha=0.;
   for(int j=0;j<18;j++){
     vec3 p=vLocal+ray*((float(j)+.5)*stride);
     float fuel=density(p);
     vec3 hue=mix(vec3(2.1,.165,.009),vec3(5.4,2.03,.36),fuel*(1.-p.y));
     float a=(1.-exp(-fuel*stride*6.5))*(1.-alpha);
     glow+=a*hue;
     alpha+=a;
     if(alpha>.992)break;
   }
   gl_FragColor=vec4(glow*heat,alpha*heat);
 }
`
export function makeFire(scene,clock,renderer,compact){
 const anchor=new T.Vector3(-10,.082,12.8)
 const heat={value:0}
 const volume=new T.Mesh(new T.BoxGeometry(1.36,.98,1.36).translate(0,.49,0),
  new T.ShaderMaterial({
   name:'Hearth flame volume',transparent:true,premultipliedAlpha:true,depthWrite:false,
   uniforms:{villaTime:clock,heat,hearth:{value:anchor}},
   vertexShader:`varying vec3 vLocal;
    void main(){vLocal=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:flameFragment
  }))
 volume.position.copy(anchor)
 const seeds=[]
 for(let i=0;i<42;i++)seeds.push((.618034*i)%1,(.41421*i+.2)%1,(.733*i+.3)%1)
 const geo=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(seeds,3))
 geo.boundingSphere=new T.Sphere(new T.Vector3(0,.72,0),1.2)
 const embers=new T.Points(geo,new T.ShaderMaterial({
  name:'Drifting embers',transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  uniforms:{villaTime:clock,heat},
  vertexShader:`uniform float villaTime;
   varying float luminanceFactor;
   void main(){
    float age=fract(position.x+villaTime*(.37+position.z*.39));
    float angle=position.y*6.283+age*2.;
    vec3 p=vec3(cos(angle)*.39*position.z,.11+age*(.55+.86*position.z),sin(angle)*.35*position.z);
    p.x+=sin(age*10.+angle)*.067+.13*age;
    vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mv;
    gl_PointSize=clamp((8.+position.z*16.)/max(.1,-mv.z),1.,6.);
    luminanceFactor=smoothstep(0.,.12,age)*(1.-smoothstep(.36,1.,age));
   }`,
  fragmentShader:`uniform float heat;
   varying float luminanceFactor;
   void main(){
    float spot=1.-smoothstep(.04,.5,length(gl_PointCoord-.5));
    gl_FragColor=vec4(4.8,1.31,.21,heat*spot*luminanceFactor);
   }`
 }))
 embers.position.copy(anchor)
 embers.renderOrder=1
 const bed=new T.Mesh(new T.CircleGeometry(.57,64).rotateX(-Math.PI/2),new T.ShaderMaterial({
  name:'Hearth coals',uniforms:{villaTime:clock,heat},transparent:true,depthWrite:false,
  vertexShader:`varying vec2 coal;
   void main(){coal=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 coal;
   uniform float villaTime,heat;
   ${grain}
   void main(){
    float grain=villaNoise(coal*32.);
    float pulse=.51+.26*sin(villaTime*3.4+grain*11.)+.21*sin(villaTime*5.2+coal.x*13.);
    float fire=heat*smoothstep(.24,.85,grain)*pulse;
    gl_FragColor=vec4(vec3(.08,.009,.002)+fire*vec3(4.4,.87,.052),heat*(1.-smoothstep(.39,.57,length(coal))));
   }`
 }))
 bed.position.copy(anchor).y+=.012
 const light=new T.PointLight(0xff9243,0,5.6,2)
 light.castShadow=true
 light.shadow.mapSize.setScalar(compact?128:256)
 light.shadow.camera.near=.09
 light.shadow.camera.far=light.distance
 light.shadow.bias=-.001
 light.shadow.normalBias=.012
 light.shadow.autoUpdate=false
 light.shadow.needsUpdate=true
 let nextShadow=0
 light.position.copy(anchor).y+=.36
 scene.add(bed,volume,embers,light)
 return dusk=>{
  const t=clock.value
  const flicker=1.+.075*Math.sin(t*11.3)+.048*Math.sin(t*17.2+.8)+.028*Math.sin(t*27.1)
  heat.value=dusk*dusk
  bed.visible=volume.visible=embers.visible=heat.value>.002
  // Refresh only the local cube map and leave the static 4K solar map resident.
  if(heat.value>.002&&t>=nextShadow){
   light.position.set(anchor.x+.065*Math.sin(t*4.8),anchor.y+.37+.045*Math.cos(t*7.1),anchor.z+.049*Math.sin(t*5.2))
   light.shadow.needsUpdate=renderer.shadowMap.needsUpdate=true
   nextShadow=t+(compact?.18:.11)
  }
  light.intensity=heat.value*9.6*flicker
 }
}

export const filmGrade={
 name:'Palmeraie print',
 uniforms:{tDiffuse:{value:null}},
 vertexShader:`
  varying vec2 vUv;
  void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
 `,
 fragmentShader:`
  varying vec2 vUv;
  uniform sampler2D tDiffuse;
  void main(){
    vec4 source=texture2D(tDiffuse,vUv);
    vec3 rgb=max(source.rgb,vec3(0.));
    float luma=dot(rgb,vec3(.2126,.7152,.0722));
    float high=smoothstep(.19,1.25,luma);
    rgb=mix(vec3(luma),rgb,1.036);
    rgb*=mix(vec3(.963,.984,1.022),vec3(1.045,1.012,.975),high);
    vec2 r=vUv*2.-1.;
    rgb*=1.-.126*smoothstep(.27,1.88,dot(r,r));
    gl_FragColor=vec4(max(rgb,vec3(0.)),source.a);
  }
 `
}

// A second camera reflects opaque architecture, the sky and palms across the waterline.
// An oblique near plane clips away the basin. Reuse the capture when the view is still.
export function makePoolMirror(renderer,scene,camera,compact,hdr){
 const mirror=new T.PerspectiveCamera()
 const target=new T.WebGLRenderTarget(compact?512:1024,compact?320:640,
  {type:hdr?T.HalfFloatType:T.UnsignedByteType})
 const pool=new T.Box3(new T.Vector3(-5.53,.48,9.47),new T.Vector3(14.53,.58,16.53))
 const bounds=new T.Frustum(),vp=new T.Matrix4(),prior=new T.Matrix4(),reflection=new T.Matrix4()
 const direction=new T.Vector3(),plane=new T.Plane(),clip=new T.Vector4(),q=new T.Vector4()
 const uniforms={villaMirror:{value:target.texture},villaReflectionMatrix:{value:reflection},villaMirrorWeight:{value:0}}
 let previous=-1
 function update(mix){
  camera.updateMatrixWorld()
  vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
  if(camera.position.y<.585||!bounds.setFromProjectionMatrix(vp).intersectsBox(pool)){
   uniforms.villaMirrorWeight.value=0
   return
  }
  uniforms.villaMirrorWeight.value=1
  if(previous===mix&&prior.equals(vp))return
  previous=mix
  prior.copy(vp)
  mirror.position.copy(camera.position)
  mirror.position.y=1.1-camera.position.y
  camera.getWorldDirection(direction)
  direction.y*=-1
  mirror.up.set(0,1,0).applyQuaternion(camera.quaternion)
  mirror.up.y*=-1
  mirror.lookAt(direction.add(mirror.position))
  mirror.updateMatrixWorld()
  mirror.projectionMatrix.copy(camera.projectionMatrix)
  plane.normal.set(0,1,0)
  plane.constant=-.547
  plane.applyMatrix4(mirror.matrixWorldInverse)
  clip.set(...plane.normal.toArray(),plane.constant)
  q.set(Math.sign(clip.x),Math.sign(clip.y),1,1).applyMatrix4(camera.projectionMatrixInverse)
  clip.multiplyScalar(2/clip.dot(q))
  const elements=mirror.projectionMatrix.elements
  elements[2]=clip.x
  elements[6]=clip.y
  elements[10]=clip.z+1
  elements[14]=clip.w
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert()
  reflection.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse)
  const old=renderer.getRenderTarget()
  // Layer 2 excludes transmissive surfaces, avoiding a recursive pool capture.
  mirror.layers.set(2)
  try{
   renderer.setRenderTarget(target)
   renderer.render(scene,mirror)
  }finally{renderer.setRenderTarget(old)}
 }
 return {uniforms,update}
}

