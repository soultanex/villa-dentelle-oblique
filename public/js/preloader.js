// Runs in the head before the browser can restore a scroll position or hash.
(() => {
 const root = document.documentElement
 if ('scrollRestoration' in history) history.scrollRestoration = 'manual'
 function clearStartHash() {
  if (!location.hash) return
  const url = new URL(location.href)
  url.hash = ''
  history.replaceState(history.state, '', url)
 }
 clearStartHash()
 root.classList.add('is-preloading')
 top()

 const supported = ['fr', 'ar', 'en']
 let saved
 try { saved = localStorage.getItem('vdo.lang') } catch {}
 const requested = new URL(location.href).searchParams.get('lang')
 const lang = supported.includes(requested) ? requested : supported.includes(saved) ? saved : 'fr'
 root.lang = lang
 root.dir = lang === 'ar' ? 'rtl' : 'ltr'
 const labels = {
  fr: ['Préparation du dossier…', 'Chargement de la maquette…', 'Préparation de la lumière…', 'Bienvenue', 'Ouverture du dossier…'],
  ar: ['تهيئة الملف…', 'تحميل المجسّم…', 'تهيئة الإضاءة…', 'مرحباً', 'فتح الملف…'],
  en: ['Preparing the dossier…', 'Loading the model…', 'Preparing the lighting…', 'Welcome', 'Opening the dossier…']
 }[lang]
 const weights = {document: 10, hero: 20, fonts: 10, download: 35, parse: 15, compile: 10}
 const tasks = Object.fromEntries(Object.keys(weights).map(key => [key, 0]))
 let active = true
 let finishing = false
 let overlay, status, percent, track
 const locked = []
 const reduced = matchMedia('(prefers-reduced-motion: reduce)')

 // A plan-view emblem. Draw the shared Voronoi edges just once, then cut
 // the opening out of the oblique slab. The two orbits move independently.
 const emblem = `<svg class="villa-preloader__seal" viewBox="0 0 200 200" fill="none"
  stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
  <defs>
   <linearGradient id="villa-bronze" x1="40" y1="130" x2="160" y2="70" gradientUnits="userSpaceOnUse">
    <stop stop-color="#956439"/><stop offset=".42" stop-color="#eaca99"/>
    <stop offset=".76" stop-color="#B88B58"/><stop offset="1" stop-color="#efd3a8"/>
   </linearGradient>
   <clipPath id="villa-aperture"><path clip-rule="evenodd" d="M40 65h120v70H40Z M80 100a20 20 0 1 0 40 0a20 20 0 1 0-40 0"/></clipPath>
  </defs>
  <g class="villa-preloader__orbit">
   <circle cx="100" cy="100" r="93" stroke-width=".6" opacity=".4"/>
   <circle cx="100" cy="100" r="93" pathLength="100" stroke-dasharray="19 31"/>
   <circle cx="193" cy="100" r="1.8" fill="currentColor"/>
  </g>
  <g class="villa-preloader__orbit villa-preloader__orbit--inner">
   <circle cx="100" cy="100" r="81" stroke-width=".75" pathLength="100" stroke-dasharray="25 4 1 3.333"/>
   <circle cx="19" cy="100" r="1.5" fill="currentColor"/>
  </g>
  <g transform="rotate(-22.5 100 100)" class="villa-preloader__drawing" stroke="url(#villa-bronze)">
   <rect x="40" y="65" width="120" height="70" pathLength="1" stroke-width="1.3"/>
   <g clip-path="url(#villa-aperture)" stroke-width=".9">
    <path pathLength="1" d="M54.5 65L52.5 82.5L58.5 87L61.5 98.5L66.5 100.5L71 119L71.5 119.5L86.5 114.5 M139 65L132.5 85L132.5 85.5L138 102L141 103L147.5 116.5L150 117.5L160 114.5"/>
    <path pathLength="1" d="M89.5 65L83.5 81L84 82.5L71.5 99L88 105.5L86.5 114.5L95.5 124.5 M117 65L118 77L130 85L117 97L124.5 110L123 114L132 124.5L147.5 116.5"/>
    <path pathLength="1" d="M40 99L54.5 102.5L50 117.5L58 124.5L71 119 M132.5 85.5L153.5 84L154.5 96L160 99.5 M91.5 135L95.5 124.5L108 118.5L109 119L123 114 M99 65L105 83.5L118 77 M66.5 65L71 77L83.5 81 M146.5 65L156.5 80L160 79.5"/>
    <path pathLength="1" d="M40 83.5L52.5 82.5 M58.5 87L71 77 M84 82.5L90 86 M54.5 102.5L61.5 98.5 M66.5 100.5L71.5 99 M40 119L50 117.5 M56.5 135L58 124.5 M71.5 119.5L79 135 M109 119L115.5 135 M130.5 135L132 124.5 M150 117.5L152 135 M141 103L154.5 96 M124.5 110L138 102 M153.5 84L156.5 80 M130 85L132.5 85"/>
   </g>
   <circle cx="100" cy="100" r="20" pathLength="1" stroke-width="1.5"/>
   <circle cx="100" cy="100" r="16" pathLength="1" stroke-width=".75"/>
  </g>
 </svg>`

 function top() { window.scrollTo({top: 0, left: 0, behavior: 'instant'}) }
 function paint(value, message) {
  if (!overlay) return
  overlay.style.setProperty('--villa-load', value / 100)
  track.setAttribute('aria-valuenow', value)
  percent.textContent = value + '%'
  if (status.textContent !== message) status.textContent = message
 }
 function finish(fallback = false) {
  if (finishing) return
  finishing = true
  clearTimeout(deadline)
  paint(100, labels[fallback ? 4 : 3])
  top()
  // Let the completed bronze line and final percentage paint before lifting.
  setTimeout(() => {
   top()
   overlay?.classList.add('is-leaving')
   const reveal = () => {
    if (!active) return
    top()
    overlay?.remove()
    for (const node of locked) node.inert = false
    root.classList.remove('is-preloading')
    top()
    active = false
   }
   if (reduced.matches) return reveal()
   overlay?.addEventListener('transitionend', event => {
    if (event.target === overlay && event.propertyName === 'transform') reveal()
   })
   // Guard against a cancelled transition or a tab hidden during the lift.
   setTimeout(reveal, 900)
  }, reduced.matches ? 0 : 320)
 }
 function report(task, fraction = 1) {
  if (finishing || !(task in tasks) || !Number.isFinite(fraction)) return
  tasks[task] = Math.max(tasks[task], Math.min(1, fraction))
  const progress = Math.floor(Object.keys(weights).reduce((sum, key) => sum + weights[key] * tasks[key], 0))
  paint(progress, labels[tasks.parse === 1 ? 2 : tasks.document === 1 ? 1 : 0])
  if (Object.values(tasks).every(value => value === 1)) finish()
 }
 function prepare(image) {
  const decoded = image ? image.decode() : Promise.resolve()
  decoded.then(() => report('hero'), () => report('hero'))
  Promise.resolve(document.fonts?.ready).then(() => report('fonts'), () => report('fonts'))
 }
 const deadline = setTimeout(() => finish(true), 30000)
 window.villaPreloader = {report, prepare, fail: () => finish(true), get active() { return active }}
 // Start drawing once the markup is parsed, even if deferred 3D modules
 // are still downloading. Keep the document milestone on DOMContentLoaded.
 document.addEventListener('readystatechange', () => {
  top()
  if (!active) return
  overlay = document.querySelector('.villa-preloader')
  overlay.querySelector('.villa-preloader__content').insertAdjacentHTML('afterbegin', emblem)
  status = overlay.querySelector('.villa-preloader__status')
  percent = overlay.querySelector('.villa-preloader__percent')
  track = overlay.querySelector('.villa-preloader__track')
  for (const node of document.body.children) {
   if (node !== overlay && !node.inert) {
    node.inert = true
    locked.push(node)
   }
  }
  if (finishing) paint(100, labels[4])
 }, {once: true})
 document.addEventListener('DOMContentLoaded', () => report('document'), {once: true})
 window.addEventListener('pageshow', event => {
  if (!event.persisted) return
  clearStartHash()
  top()
 })
})()
