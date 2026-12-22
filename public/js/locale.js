const languages=['fr','ar','en']
export function language(){
 const value=new URL(location.href).searchParams.get('lang')
 if(languages.includes(value))return value
 try{
  const stored=localStorage.getItem('vdo.lang')
  if(languages.includes(stored))return stored
 }catch{}
 return 'fr'
}
export function setLanguage(lang){
 const root=document.documentElement
 root.lang=lang
 root.dir=lang==='ar'?'rtl':'ltr'
 try{localStorage.setItem('vdo.lang',lang)}catch{}
 const url=new URL(location.href)
 if(url.searchParams.has('lang')){
  url.searchParams.set('lang',lang)
  window.history.replaceState(window.history.state,'',url)
 }
}
