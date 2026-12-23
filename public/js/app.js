import {language,setLanguage} from './locale.js'
const $ = s=>document.querySelector(s), all=s=>[...document.querySelectorAll(s)]
const main=$('main'), dialog=$('dialog'), endpoint='/api/client-feedback'
let lang=language()

const tr=(fr,en,ar)=>({fr,en,ar}), t=o=>o[lang]||o.fr
const strings=[]
const i=o=>`<span data-i="${strings.push(o)-1}">${t(o)}</span>`
const l=(...a)=>i(tr(...a)), num=n=>String(n).padStart(2,'0')
const error=tr('Connexion impossible. Réessayez.','Connection failed. Try again.','تعذر الاتصال. حاول مجدداً.')
async function json(url,options){
 const r=await fetch(url,options)
 if(!r.ok) throw Error(r.status)
 return r.json()
}
// A long-running server can still hold the pre-correction camera and collision data.
const d=await json('/api/project').then(project=>project.web3d?.blueprint_revision==='R07'
 ? project : json('/data/project_data.json?revision=R07')).catch(()=>{main.textContent=t(error)})
if(d) build(d)
else {
 window.villaPreloader?.fail()
 const retry=document.createElement('button')
 retry.textContent='↻ Réessayer'
 retry.onclick=()=>location.reload()
 main.append(retry)
}
function build({project,kpis:k,chapters,web3d:w,blueprints,modules,comparisons,renders,materials,moodboard,blueprint_download_url,engineering_references:refs}){
 const heading=(n,lead='')=>`<section id="${chapters[n].id}" aria-labelledby="title-${n}"><div class="intro reveal"><h2 id="title-${n}"><small dir="ltr">${num(n)} / 06</small>${i(chapters[n].title)}</h2>${lead?`<p>${lead}</p>`:''}</div>`
 const image=(v,alt,priority=false)=>`<img ${priority?'fetchpriority="high"':'loading="lazy"'} width="${v.width}" height="${v.height}" src="${v.url}" data-alt="${strings.push(alt)-1}" alt="${t(alt)}">`
 const cards=(list,type)=>list.map((v,n)=>`<button class="card reveal" data-testid="${type}-card">
   <span class="visual">${image(v.thumb||v,v.description||v.title)}</span>
   <strong><small dir="ltr">${v.page?v.id:num(v.thumb?renders.indexOf(v)+1:n+1)}</small>${i(v.title)}<b aria-hidden="true">↗</b></strong>
   ${v.specs?.length?`<span class="measure">${i(v.specs[0].label)} <bdi dir="ltr">${v.specs[0].value}</bdi></span>`:''}</button>`).join('')
 const decisions={approved:tr('Approuver le prototype','Approve prototype','اعتماد النموذج'),revision_requested:tr('Demander un ajustement','Request a revision','طلب تعديل')}
 const statuses={approved:tr('Approuvé','Approved','تم الاعتماد'),revision_requested:tr('Révision demandée','Revision requested','طُلب تعديل')}
 const toggle=tr('Manipuler la maquette','Interact with model','تحريك النموذج')
 const release=tr('Reprendre le défilement','Resume scrolling','استئناف التمرير')
 const metric=(name,value)=>`<div><dt>${i(name)}</dt><dd><bdi dir="ltr">${value}</bdi></dd></div>`
 const exploreLink=()=>`<a class="explore-link" href="/explore.html"><svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg>${l('Visite Immersive Plein Écran','Fullscreen Walkthrough','جولة حرة بملء الشاشة')}</a>`
 const head=$('header')
 head.innerHTML=`<a href="#hero" class="mark" aria-label="${project.name}"><svg width="36" height="36" viewBox="0 0 40 40" fill="none" stroke="currentColor" aria-hidden="true"><path d="M2 9H38L20 37ZM5 4H35L20 29ZM10 1L20 21L30 1"/></svg><bdi dir="ltr">V D O</bdi></a>
 <nav id="contents">${chapters.slice(1,7).map(c=>`<a href="#${c.id}">${i(c.title)}</a>`).join('')}</nav>
 <aside dir="ltr">${['fr','ar','en'].map((v,n)=>`<button data-lang="${v}" lang="${v}" aria-label="${['Français','العربية','English'][n]}">${v.toUpperCase()}</button>`).join('')}</aside>
 <button id="menu" aria-expanded="false" aria-controls="contents">☰</button>`
 main.innerHTML=`<section id="hero" aria-labelledby="villa">
 <div class="cover">${image(renders[0].full,renders[0].description,true)}</div>
 <article><small>${i(project.location)} · ${l('Image de concept','Concept image','صورة تصورية')}</small><h1 id="villa"><bdi dir="ltr" lang="fr">Villa Dentelle<br><em>Oblique</em></bdi></h1>
 <div class="actions"><a href="#web3d">${l('Explorer en 3D','Explore in 3D','استكشف المجسّم')}  ↗</a><a href="#genesis">${l('Voir les plans 2D','View 2D plans','عرض المخططات')}  ↓</a>${exploreLink()}</div></article>
 <footer><bdi id="area" dir="ltr"></bdi><bdi dir="ltr">CAD ${k.metric_scale}</bdi><bdi dir="ltr">Web3D ${k.web3d_payload_mb} MB</bdi><bdi dir="ltr">${w.blueprint_revision||""}</bdi></footer></section>
 ${heading(1,l('Faites glisser le curseur pour comparer les plans aux premières images de concept. Pour les cotes, consultez les plans originaux.','Drag the divider to compare the drawings with earlier concept images. Use the original drawings for dimensions.','اسحب الفاصل لمقارنة المخططات بالصور التصورية السابقة. اعتمد المخططات الأصلية عند التحقق من الأبعاد.'))}
 <div class="row">${comparisons.map(c=>`<button data-testid="comparison-pair">${i(c.title)}</button>`).join('')}</div>
 <div id="compare" class="reveal"><img alt=""><img alt=""><div id="line"></div><input data-testid="comparison-range" type="range" min="0" max="100" value="50"></div>
 <div class="labels"></div>
 <div class="subhead"><h3>${l('Cahier de plans','Drawing set','ملف المخططات')}</h3>
 <a class="download" href="${blueprint_download_url}" download>↓ ${l('Télécharger tous les plans','Download all drawings','تنزيل جميع المخططات')} (PDF)</a></div>
 <div class="plates">${cards(blueprints,'blueprint')}</div></section>
 ${heading(2,l('Les colonnes en Y portent le volume oblique. Les panneaux ajourés filtrent la lumière. Sélectionnez une pièce pour consulter sa fiche.','Y-columns support the oblique volume. Openwork panels filter the light. Select a piece to inspect its specifications.','تحمل الأعمدة المتفرّعة الكتلة المائلة وترشّح الألواح المخرّمة الضوء. اختر عنصراً لعرض مواصفاته.'))}
 <dl class="measurements reveal">
 ${metric(tr('Terrain','Plot','الأرض'),k.plot_width_m+' × '+k.plot_depth_m+' m')}
 ${metric(tr('Rotation','Rotation','الدوران'),k.oblique_rotation_deg+'°')}
 ${metric(tr('Porte-à-faux','Cantilever','البروز'),k.cantilever_m+' m')}
 ${metric(tr('Rayon de l’oculus','Oculus radius','نصف قطر الفتحة'),k.oculus_radius_m+' m')}
 ${metric(tr('Colonnes en Y','Y-columns','أعمدة متفرّعة'),k.y_columns)}
 ${metric(tr('Panneaux Voronoï','Voronoi panels','ألواح فورونوي'),k.voronoi_panels)}
 ${metric(tr('Contremarches','Stair risers','قوائم الدرج'),k.stair_risers_by_flight?.join(' + ')||k.stair_risers)}
 ${metric(tr('Panneaux solaires','Solar panels','ألواح شمسية'),k.pv_panels)}
 </dl>
 <div class="grid">${cards(modules,'module')}</div><p class="notes">${i(refs.source_note)} <bdi dir="ltr">${refs.codes.join(' · ')}</bdi></p></section>
 ${heading(3,l('Révision R07 (Proposition de coordination) intégrant les 32 poteaux de la trame S01. Quatre conflits de semelles structurelles (massifs BFUP-Y1 à Y4 sur semelles C-B1, C-B3, C-F3 et C-F5) demeurent ouverts sous réserve d’approbation architecturale et structurelle.','Revision R07 (Coordination Proposal) incorporating all 32 S01 structural columns. Four structural footing conflicts (BFUP-Y1 to Y4 footings overlapping pads C-B1, C-B3, C-F3, and C-F5) remain open pending architectural and structural sign-off.','المراجعة R07 (مقترح تنسيقي) تتضمّن كامل أعمدة الشبكة الإنشائية S01 البالغ عددها 32 عموداً، مع بقاء 4 تعارضات في قواعد الأساسات الإنشائية (تداخل قواعد الأعمدة المتفرّعة BFUP-Y1 إلى Y4 مع القواعد C-B1 وC-B3 وC-F3 وC-F5) بانتظار الاعتماد المعماري والإنشائي.'))}
 <div class="row lighting"><button data-lighting="day" aria-pressed="true">☼ ${l('Jour','Day','نهار')}</button><button data-lighting="night" aria-pressed="false">☾ ${l('Nuit','Night','ليل')}</button>
 <button id="overview" aria-pressed="true">${l('Vue d’ensemble','Overview','نظرة عامة')}</button>${exploreLink()}</div>
 <div id="stage" data-testid="viewer-stage"><output>${l('Chargement de la maquette…','Loading model…','جارٍ تحميل المجسّم…')}</output>
 <div class="stair-views" role="group" aria-labelledby="stair-label" hidden>
 <span id="stair-label">${l('Escalier','Staircase','الدرج')}</span>
 <button data-stair-view="STAIR_BELOW" aria-pressed="false">${l('Depuis le bas','From below','من الأسفل')}</button>
 <button data-stair-view="STAIR_MEZZANINE" aria-pressed="false">${l('Mezzanine','Mezzanine','من الطابق النصفي')}</button>
 </div>
 <button data-testid="viewer-interact"></button></div>
 <div class="readout"><span id="current-view" role="status"></span>
 <details data-testid="telemetry"><summary>${l('Télémétrie','Telemetry','القياسات')}</summary><samp dir="ltr"></samp></details></div>
 <h3>${l('Points de vue','Camera views','زوايا الرؤية')}</h3><div class="cameras">${w.cameras.map((v,n)=>`<button data-camera="${v.id}" aria-pressed="false"><small>${num(n+1)}</small> ${i(v.title)}</button>`).join('')}</div>
 <h3>${l('Détails architecturaux','Architectural details','تفاصيل معمارية')}</h3><div class="row">${w.hotspots.map((v,n)=>`<button data-hotspot="${v.id}" aria-pressed="false">${num(n+1)} · ${i(v.title)}</button>`).join('')}</div>
 <details><summary>${l('Parcours guidé','Guided tour','جولة إرشادية')}</summary><div class="row">${w.tour_hotspots.map(v=>`<button data-tour="${v.id}" aria-pressed="false">${v.order} · ${i(v.title)}</button>`).join('')}</div></details></section>
 ${heading(4,l('Images de concept antérieures. La maquette interactive R07 présente la géométrie de proposition de coordination issue des plans.','Earlier concept images. The interactive R07 model presents the coordination proposal geometry derived from the drawings.','صور تصورية سابقة. يعرض نموذج R07 التفاعلي الأبعاد الهندسية للمقترح التنسيقي المستمد من المخططات.'))}<div class="row"><button data-filter="all">${l('Tout','All','الكل')}</button><button data-filter="exterior">${l('Extérieur','Exterior','الخارج')}</button><button data-filter="interior">${l('Intérieur','Interior','الداخل')}</button></div><div id="photos"></div></section>
 ${heading(5,l('Le travertin de l’Atlas et le tadelakt sable répondent au turquoise du zellige de Fès.','Atlas travertine and sand tadelakt sit alongside turquoise zellige from Fez.','يجاور ترافرتين الأطلس والتادلاكت الرملي زليج فاس الفيروزي.'))}
 <div class="grid palette"><figure class="reveal">${image(moodboard,tr('Planche des matières de la villa','Villa material board','لوحة مواد الفيلا'))}</figure><div>${materials.map(v=>`<div class="chip"><b style="background:${v.hex}"></b><div>${i(v.title)}<p>${i(v.description)}</p>
 <div class="pbr">${v.pbr.roughness_range?l('Rugosité','Roughness','الخشونة'):l('Rugosité de l’eau','Water roughness','خشونة الماء')} <bdi dir="ltr">${v.pbr.roughness_range?.join('–')??v.pbr.water_roughness}</bdi></div></div><code dir="ltr">${v.hex}</code></div>`).join('')}</div></div></section>
 ${heading(6,l('Consignez votre décision sur le prototype ou sur un chapitre. Cet avis n’engage ni validation technique ni paiement.','Record a decision on the prototype or on one chapter. Feedback does not authorize construction or payment.','سجّل قرارك بشأن النموذج أو أحد الفصول. لا يُعدّ هذا الرأي اعتماداً هندسياً أو إذناً بالدفع.'))}
 <div class="grid"><form><label>${l('Nom','Name','الاسم')}<input id="client-name" required maxlength="120" pattern=".*[^ ]+.*" autocomplete="name" dir="auto"></label>
 <label>${l('Chapitre','Chapter','الفصل')}<select id="feedback-chapter">${chapters.map(c=>`<option value="${c.id}" ${c.id==='project'?'selected':''}>${t(c.title)}</option>`).join('')}</select></label>
 <fieldset><legend>${l('Décision','Decision','القرار')}</legend>
 ${Object.entries(decisions).map(([s,v])=>`<label><input type="radio" name="status" required value="${s}"> ${i(v)}</label>`).join('')}</fieldset>
 <label>${l('Note facultative','Optional note','ملاحظة اختيارية')}<textarea id="feedback-comment" maxlength="4000" rows="4" dir="auto"></textarea></label>
 <button data-testid="feedback-submit">${l('Enregistrer','Save feedback','حفظ الملاحظات')} ↗</button><p role="status"></p></form>
 <div><h3>${l('Historique','Review history','السجل')}</h3><div data-testid="feedback-history"></div></div></div>
 <div class="end"><bdi dir="ltr">${project.name}</bdi><a href="#hero">${l('Retour en haut','Back to top','العودة إلى الأعلى')} ↑</a></div></section>`
 const press=(selector,active)=>all(selector).forEach(b=>b.setAttribute('aria-pressed',b===active))
 const menu=$('#menu')
 menu.onclick=()=>menu.setAttribute('aria-expanded',$('nav').classList.toggle('open'))
 $('nav').onclick=()=>{if($('nav').classList.contains('open'))menu.click()}
 head.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('nav').classList.contains('open')){menu.click();menu.focus({preventScroll:true})}
 })
 document.addEventListener('click',e=>{
  if($('nav').classList.contains('open')&&!head.contains(e.target))menu.click()
 })
 const range=$('#compare input')
 range.oninput=()=>$('#compare').style.setProperty('--split',range.value+'%')
 let pair=0
 function compare(n){
  pair=n
  const c=comparisons[n]
  press('[data-testid="comparison-pair"]',all('[data-testid="comparison-pair"]')[n])
  $('.labels').replaceChildren(...[c.before,c.after].map((v,j)=>{
   const img=all('#compare img')[j],label=document.createElement('span')
   if(img.getAttribute('src')!==v.url)img.src=v.url
   label.textContent=img.alt=t(v.label)
   return label
  }))
 }
 all('[data-testid="comparison-pair"]').forEach((b,n)=>b.onclick=()=>compare(n))
 let current,items,zoom=false,start,origin
 const zoomLabel=tr('Agrandir','Zoom in','تكبير'),shrinkLabel=tr('Réduire','Zoom out','تصغير')
 function show(n){
  current=(n+items.length)%items.length
  const v=items[current],wasOpen=dialog.open
  const focusAt=wasOpen?all('dialog button').indexOf(document.activeElement):3
  zoom=false
  dialog.innerHTML=`<div class="toolbar">
    <button aria-label="${t(tr('Précédent','Previous','السابق'))}">←</button>${num(current+1)} / ${num(items.length)}
    <button aria-label="${t(tr('Suivant','Next','التالي'))}">→</button>
    <button class="zoom-btn" aria-label="${t(zoomLabel)}" aria-pressed="false">+</button>
    <button aria-label="${t(tr('Fermer','Close','إغلاق'))}">×</button></div>
  <div class="frame" tabindex="0" dir="ltr"><img alt="${t(v.description||v.title)}" src="${v.full_url||v.url}"></div><h3 id="caption" aria-live="polite">${t(v.title)}</h3>${v.description?`<p>${t(v.description)}</p>`:''}
  ${v.specs?`<dl><dt>${t(tr('Matière','Material','المادة'))}</dt><dd>${t(v.material)}</dd>
  <dt>${t(tr('Quantité','Count','العدد'))}</dt><dd>${v.count}</dd>
  ${v.specs.map(s=>`<dt>${t(s.label)}</dt><dd><bdi dir="ltr">${s.value}</bdi></dd>`).join('')}
  ${v.engineering_codes.length?`<dt>${t(tr('Références','References','المراجع'))}</dt><dd><bdi dir="ltr">${v.engineering_codes.join(' · ')}</bdi></dd>`:''}</dl>`:''}`
  const [prev,next,magnify,close]=all('dialog button')
  prev.onclick=()=>show(current-1)
  next.onclick=()=>show(current+1)
  close.onclick=()=>dialog.close()
  const frame=$('.frame')
  magnify.onclick=$('.frame img').onclick=e=>{
   const r=frame.getBoundingClientRect()
   const x=e.target===magnify ? .5 : (e.clientX-r.left)/r.width
   const y=e.target===magnify ? .5 : (e.clientY-r.top)/r.height
   zoom=frame.classList.toggle('zoom')
   magnify.textContent=zoom?'−':'+'
   magnify.setAttribute('aria-pressed',zoom)
   magnify.setAttribute('aria-label',t(zoom?shrinkLabel:zoomLabel))
   if(zoom){
    frame.scrollLeft=x*frame.scrollWidth-r.width/2
    frame.scrollTop=y*frame.scrollHeight-r.height/2
    frame.focus({preventScroll:true})
   }
  }
  if(!wasOpen)dialog.showModal()
  ;(all('dialog button')[focusAt]||close).focus({preventScroll:true})
  dialog.scrollTop=0
 }
 dialog.onclose=()=>origin?.focus({preventScroll:true})
 dialog.onkeydown=e=>{
  if(!zoom&&['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault()
   show(current+(e.key==='ArrowRight'?1:-1))
  }
 }
 dialog.ontouchstart=e=>start=e.touches.length===1?e.touches[0]:null
 dialog.ontouchend=e=>{
  if(!start||zoom)return
  const dx=start.clientX-e.changedTouches[0].clientX,dy=start.clientY-e.changedTouches[0].clientY
  if(Math.abs(dx)>Math.max(65,Math.abs(dy)*1.5))show(current+Math.sign(dx))
 }
 function bind(type,list){all(`[data-testid="${type}-card"]`).forEach((b,n)=>b.onclick=()=>{origin=b;items=list;show(n)})}
 bind('module',modules)
 bind('blueprint',blueprints)
 const galleryCards=cards(renders,'render')
 $('#photos').innerHTML=galleryCards
 all('[data-filter]').forEach(b=>b.onclick=()=>{
  press('[data-filter]',b)
  const list=renders.filter(v=>b.dataset.filter==='all'||v.category===b.dataset.filter)
  const grid=$('#photos')
  if(!grid._cards)grid._cards=[...grid.children]
  grid.replaceChildren(...list.map(v=>grid._cards[renders.indexOf(v)]))
  bind('render',list)
 })
 $('[data-filter]').click()
 const form=$('form'),history=$('[data-testid="feedback-history"]')
 let entries=[],historyFailed=false,message
 function display(){
  form.querySelector('p').textContent=message?t(message):''
  if(historyFailed){history.textContent=t(error);return}
  history.replaceChildren(...entries.slice().reverse().map(v=>{
   const node=document.createElement('article')
   const name=document.createElement('bdi'),date=document.createElement('time'),note=document.createElement('p')
   name.textContent=v.client_name
   date.dir='ltr'
   date.dateTime=v.timestamp
   date.textContent=new Date(v.timestamp).toLocaleString(lang)
   note.dir='auto'
   note.textContent=v.comment
   node.append(name,' · ',t(statuses[v.status]),' · ',t(chapters.find(c=>c.id===v.chapter).title),date,note)
   return node
  }))
  if(!entries.length)history.textContent=t(tr('Aucun avis enregistré.','No feedback yet.','لا توجد ملاحظات بعد.'))
 }
 let refreshId=0
 async function refresh(){
  const id=++refreshId
  try{
   const list=await json(endpoint)
   if(id!==refreshId)return
   entries=list
   historyFailed=false
  }catch{if(id===refreshId)historyFailed=true}
  display()
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  const button=form.querySelector('button')
  if(button.disabled)return
  const name=$('#client-name').value.trim()
  if(!name){message=tr('Saisissez votre nom.','Enter your name.','أدخل اسمك.');display();$('#client-name').focus({preventScroll:true});return}
  const body=JSON.stringify({client_name:name,chapter:$('#feedback-chapter').value,status:form.elements.status.value,comment:$('#feedback-comment').value})
  button.disabled=true
  message=tr('Enregistrement…','Saving…','جارٍ الحفظ…')
  display()
  try{
   await json(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body})
   message=tr('Avis enregistré.','Feedback saved.','تم حفظ الملاحظات.')
   form.reset()
   await refresh()
  }catch{message=error}finally{button.disabled=false;display()}
 }
 refresh()
 const stage=$('#stage'),interact=$('[data-testid="viewer-interact"]')
 const state=window.showcaseViewer={ready:false,frames:0,lighting:'day',camera:'overview'}
 let enabled=!matchMedia('(pointer:coarse),(max-width:760px)').matches
 function lock(){
  interact.textContent=t(enabled?release:toggle)
  interact.setAttribute('aria-pressed',enabled)
  stage.classList.toggle('locked',!enabled)
  stage.dispatchEvent(new Event('interaction'))
 }
 interact.onclick=()=>{enabled=!enabled;lock()}
 const failure=tr('Maquette indisponible. Vérifiez WebGL et rechargez la page.','Model unavailable. Check WebGL and reload the page.','تعذّر تحميل المجسّم. تحقّق من WebGL وأعد تحميل الصفحة.')
 function modelError(err){
  state.error=String(err)
  state.ready=false
  stage.querySelector('output').hidden=false
  stage.querySelector('output').textContent=t(failure)
  window.villaPreloader?.fail()
 }
 all('[data-lang]').forEach(b=>b.onclick=()=>{
  lang=b.dataset.lang
  setLanguage(lang)
  all('.explore-link').forEach(link=>link.href='/explore.html?lang='+lang)
  localizeAuthor()
  document.title=project.name+' · '+t(project.location)
  $('.skip').textContent=t(tr('Aller au contenu','Skip to content','انتقل إلى المحتوى'))
  for(const root of [head,main,...$('#photos')._cards]){
   root.querySelectorAll('[data-i]').forEach(s=>s.textContent=t(strings[s.dataset.i]))
   root.querySelectorAll('[data-alt]').forEach(s=>s.alt=t(strings[s.dataset.alt]))
  }
  all('option').forEach((o,n)=>o.textContent=t(chapters[n].title))
  $('#area').textContent=k.plot_area_m2.toLocaleString(lang)+' m²'
  menu.setAttribute('aria-label',t(tr('Sommaire','Contents','الفهرس')))
  range.setAttribute('aria-label',t(tr('Du plan au rendu','Drawing to render','من المخطط إلى المشهد')))
  press('[data-lang]',b)
  compare(pair)
  display()
  lock()
  if(state.error)modelError(state.error)
  stage.dispatchEvent(new Event('locale'))
 })
 $(`[data-lang="${lang}"]`).click()
 window.villaPreloader?.prepare($('.cover img'))
 import('./viewer3d.js').then(m=>m.init(w,stage,state,t,modelError)).catch(modelError)
 motion()
}
function motion(){
 const reduced=matchMedia('(prefers-reduced-motion:reduce)')
 const root=document.documentElement,cover=$('.cover img')
 const nav=all('nav a'),sections=all('main section')
 let pending=false,tops=[]
 const layout=()=>{tops=sections.map(s=>s.offsetTop);schedule()}
 function update(){
  pending=false
  const y=scrollY,percent=Math.min(1,Math.max(0,y/Math.max(1,root.scrollHeight-innerHeight)))
  root.style.setProperty('--progress',percent)
  if(cover)cover.style.transform=reduced.matches?'none':`scale(${1+.042*Math.min(1,y/innerHeight)})`
  const current=tops.findLastIndex(v=>v<=y+innerHeight*.35)
  nav.forEach((a,n)=>n+1===current?a.setAttribute('aria-current','location'):a.removeAttribute('aria-current'))
 }
 function schedule(){if(!pending){pending=true;requestAnimationFrame(update)}}
 addEventListener('scroll',schedule,{passive:true})
 addEventListener('resize',layout)
 reduced.addEventListener('change',schedule)
 if('ResizeObserver' in window)new ResizeObserver(layout).observe(main)
 layout()
 if('IntersectionObserver' in window&&!reduced.matches){
  const observer=new IntersectionObserver(entries=>entries.forEach(e=>{
   if(e.isIntersecting){
    e.target.removeAttribute('data-pending')
    observer.unobserve(e.target)
   }
  }),{rootMargin:'120px'})
  all('.reveal').forEach(node=>{
   if(node.getBoundingClientRect().top>innerHeight){
    node.setAttribute('data-pending','')
    observer.observe(node)
   }
  })
  root.classList.add('js')
 }
}

function localizeAuthor(){
 const copy={
  location:tr('Marrakech, Maroc','Marrakech, Morocco','مراكش، المغرب'),
  heading:tr('Conception & Direction Technique','Design & Technical Direction','الإشراف والتصميم الهندسي'),
  title:tr(
   'Directeur en Orchestration de Systèmes IA Multi-Agents, Architecture Spatiale Web3D & Ingénierie des Médias Interactifs',
   'Director of Multi-Agent AI Systems Orchestration, Spatial Web3D Architecture & Interactive Media Engineering',
   'مدير هندسة وتنسيق أنظمة الذكاء الاصطناعي متعدّدة الوكلاء، ومهندس الحوسبة المكانية والعمارة الرقمية ثلاثية الأبعاد'),
  bio:tr(
   "Spécialiste de la supervision algorithmique, de l’ingénierie des systèmes cognitifs (LLM, tokenisation et pipelines multi-agents) et de la scénographie architecturale temps réel. Conception d’écosystèmes numériques sur mesure alliant visualisation 3D photoréaliste, narration interactive, développement logiciel et direction audiovisuelle générative.",
   'Specialist in algorithmic supervision, cognitive systems engineering (LLMs, tokenization, multi-agent pipelines), and real-time architectural scenography—crafting bespoke digital ecosystems uniting photorealistic Web3D, interactive storytelling, software tooling, and generative cinema direction.',
   'متخصص في الإشراف الهندسي على الأنظمة المعرفية وتوجيه النماذج اللغوية متعدّدة الوكلاء، وبناء تجارب العمارة الرقمية والحوسبة المكانية ثلاثية الأبعاد بالزمن الحقيقي. ابتكار منظومات رقمية متكاملة تجمع بين السرد البصري التفاعلي، وهندسة البرمجيات والأدوات المؤتمتة، والإخراج السينمائي الرقمي.'),
  ai:tr('Orchestration IA multi-agents et ingénierie LLM','Multi-Agent AI Orchestration & LLM Engineering','تنسيق أنظمة الذكاء الاصطناعي متعدّدة الوكلاء وهندسة النماذج اللغوية'),
  spatial:tr('Informatique spatiale, WebGL/GLSL et visualisation architecturale temps réel','Spatial Computing, WebGL/GLSL & Real-Time ArchViz','الحوسبة المكانية وWebGL/GLSL والتصوّر المعماري الآني'),
  interactive:tr('Narration interactive au défilement et architecture de moteurs de jeu','Interactive Scrollytelling & Game Engine Architecture','السرد التفاعلي بالتمرير وهندسة محركات الألعاب'),
  systems:tr('Développement full-stack, outils autonomes et analyse appliquée','Full-Stack Systems, Autonomous Tooling & Applied Analytics','الأنظمة البرمجية المتكاملة والأدوات المستقلة والتحليلات التطبيقية'),
  cinema:tr('Direction cinématographique générative et postproduction algorithmique','Generative Cinema Direction & Algorithmic Post-Production','الإخراج السينمائي التوليدي وما بعد الإنتاج الخوارزمي'),
  whatsapp:tr('Écrire sur WhatsApp','Message on WhatsApp','تواصل عبر واتساب'),
  email:tr('Courriel','Email','البريد الإلكتروني'),
  call:tr('Téléphone','Phone','الهاتف'),
  github:tr('Profil GitHub','GitHub profile','حساب GitHub')
 }
 all('[data-credit]').forEach(el=>el.textContent=t(copy[el.dataset.credit]))
 $('[data-testid=author-portrait]').alt=t(tr('Portrait de Soultane Hibou','Portrait of Soultane Hibou','صورة Soultane Hibou'))
}
