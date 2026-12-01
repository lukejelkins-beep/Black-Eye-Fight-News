/* Mobile tabs. The sections menu was removed (owner, 1 Dec 2026); see assets/phone-nav.js. */
(() => {
 'use strict';
 const $=(selector,scope=document)=>scope.querySelector(selector);
 const icon={
   home:'<path d="m3 10 9-7 9 7v11H3z"/><path d="M9 21v-7h6v7"/>',
   news:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>',
   fighters:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
   analysis:'<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
   film:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="m10 9 5 3-5 3z"/>',
   fights:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h4"/>',
   results:'<path d="M8 21h8M12 17v4M7 3h10v7a5 5 0 0 1-10 0zM7 5H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4"/>',
   social:'<path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5A9 9 0 0 1 4 11.5 8.4 8.4 0 0 1 12.5 3a8.4 8.4 0 0 1 8.5 8.5Z"/>'
 };
 const glyph=k=>'<svg aria-hidden="true" viewBox="0 0 24 24">'+icon[k]+'</svg>';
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
