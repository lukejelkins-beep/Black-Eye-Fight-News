/* Mobile tabs. The sections menu was removed (owner, 1 Dec 2026); see assets/phone-nav.js. */
(() => {
 'use strict';
 const $=(selector,scope=document)=>scope.querySelector(selector);
 /* Icons come from assets/nav-icons.js, shared with the Sumo tab bar (owner, 1 Dec 2026). */
 const glyph=k=>window.BEFNNavIcons?window.BEFNNavIcons.svg(k):'';
 /* News is a tab (owner, 29 Nov 2026, after the MMA panel found it hard to reach on a phone): six tabs. */
 const items=[['home','Home','home'],['news','News','news'],['fights','Fights','fights'],['fighters','Fighters','fighters'],['analysis','Analysis','analysis'],['social','Fight Talk','social']];
 const groupOf={calendar:'fights',results:'fights',highlights:'fights',champions:'fighters',leaderboards:'analysis'};
 function active(){
   const route=location.hash.slice(1).split('/')[0]||'home';
   const key=groupOf[route]||route;
   document.querySelectorAll('.befn-mobile-tabs a').forEach(a=>{
     if(a.dataset.key===key)a.setAttribute('aria-current','page');
     else a.removeAttribute('aria-current');
   });
 }
 function init(){
   if(document.querySelector('.befn-mobile-tabs'))return;
   const rail=$('.navrail');if(!rail)return;
   /* The phone top bar (logo, sport tabs) is built by assets/phone-nav.js, which also puts Alerts
      and Install in the footer. */
   const dock=document.createElement('nav');dock.className='befn-mobile-tabs';dock.setAttribute('aria-label','Mobile quick navigation');
   items.forEach(([key,label,iconKey])=>{
     const a=document.createElement('a');a.href='#'+key;a.dataset.key=key;
     a.innerHTML=glyph(iconKey)+'<span>'+label+'</span>';
     dock.append(a);
   });
   document.body.append(dock);
   active();window.addEventListener('hashchange',active);
   const homeLabel=()=>{const span=dock.querySelector('a[data-key="home"] span');if(span)span.textContent=(window.BEFNSport?.get?.()||'all')==='all'?'Home':'Overview';};
   homeLabel();document.addEventListener('befn:sport-change',()=>{homeLabel();active();});
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
 else init();
})();
