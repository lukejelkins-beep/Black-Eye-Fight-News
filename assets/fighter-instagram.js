/* Instagram on fighter profiles (owner, 9 Dec 2026): the fighter's latest Instagram post and latest reel, on the
 * profile's Instagram tab. The tab is shown only when BEFN holds at least one of the two.
 * Data: data/fighter-instagram.json, built by scripts/build-site.mjs from the committed snapshot
 * data/instagram/instagram-embeds.csv (scripts/instagram-embeds.mjs). Matched on the profile's BEFN slug.
 * Display: Instagram's official blockquote embed and https://www.instagram.com/embed.js, so the photo or video loads from
 * Instagram, never from BEFN. embed.js is added only when a reader opens the tab. Posts and reels only: stories and
 * highlights are never embedded (the build drops any other link). */
(function(root){
 "use strict";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
 const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
 const dateText=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||""));return m?(+m[3])+" "+MONTHS[+m[2]-1]+" "+m[1]:"";};
 const PERMALINK=/^https:\/\/www\.instagram\.com\/(p|reel|tv)\/[A-Za-z0-9_-]{5,40}\/$/;
 const data={fighters:null,loading:null};

 /* The fighter's entry {name, username, post?, reel?} with only valid permalinks, or null. */
 function entryFor(slug,fighters){
  // Keys are slugs without hyphens (Muse's "ajfletcher" and the profile's "aj-fletcher" are one fighter).
  const e=fighters&&/^[a-z0-9-]+$/.test(String(slug||""))?fighters[String(slug).replace(/-/g,"")]:null;
  if(!e)return null;
  const post=e.post&&PERMALINK.test(e.post.url||"")?e.post:null;
  const reel=e.reel&&PERMALINK.test(e.reel.url||"")&&/\/reel\//.test(e.reel.url)?e.reel:null;
  return post||reel?{...e,post,reel}:null;
 }
 function itemHTML(it,label){
  const when=dateText(it.date);
  return '<figure class="befn-ig-item"><figcaption class="befn-ig-label">'+esc(label)+(when?' <span>· '+esc(when)+'</span>':'')+'</figcaption>'+
   '<blockquote class="instagram-media" data-instgrm-permalink="'+esc(it.url)+'" data-instgrm-version="14" data-instgrm-captioned>'+
   (it.caption?'<p class="befn-ig-caption">'+esc(it.caption)+'</p>':'')+
   '<p><a href="'+esc(it.url)+'" target="_blank" rel="noopener noreferrer">View on Instagram ↗</a></p></blockquote></figure>';
 }
 /* The tab's content, or "" when BEFN holds neither item. */
 function panelHTML(e){
  if(!e)return "";
  const who=e.username?'<a href="https://www.instagram.com/'+esc(e.username)+'/" target="_blank" rel="noopener noreferrer">@'+esc(e.username)+'</a>':"";
  return '<section class="befn-pa-sec befn-ig"><h3>Latest on Instagram'+(who?' <span class="befn-ig-user">'+who+'</span>':'')+'</h3>'+
   '<div class="befn-ig-grid'+(e.post&&e.reel?'':' is-one')+'">'+(e.post?itemHTML(e.post,"Latest post"):"")+(e.reel?itemHTML(e.reel,"Latest reel"):"")+'</div></section>';
 }

 // ---------- browser ----------
 function load(){
  if(data.loading||typeof fetch!=="function")return data.loading||Promise.resolve();
  data.loading=fetch("data/fighter-instagram.json").then(r=>r.ok?r.json():null).catch(()=>null).then(j=>{
   data.fighters=j&&j.schema===1&&j.fighters||{};
   const d=root.document&&root.document.querySelector("#fighterDialog[open]");
   if(d&&root.BEFNProfileA)root.BEFNProfileA.layout(d);
  });
  return data.loading;
 }
 function embedScript(){
  const doc=root.document;
  if(root.instgrm&&root.instgrm.Embeds&&root.instgrm.Embeds.process){root.instgrm.Embeds.process();return;}
  if(doc.getElementById("befn-instagram-embed"))return;
  const s=doc.createElement("script");s.id="befn-instagram-embed";s.async=true;s.src="https://www.instagram.com/embed.js";
  s.onload=()=>root.instgrm&&root.instgrm.Embeds&&root.instgrm.Embeds.process();
  s.onerror=()=>s.remove();
  doc.head.appendChild(s);
 }
 /* Fill the open profile's Instagram slot. m: the profile model (slug, kind). Safe to call after every re-render: the
  slot is only rewritten when the fighter changes, so embeds Instagram has already drawn stay put. */
 function decorate(dialog,m){
  load();
  const slot=dialog&&dialog.querySelector("[data-befn-ig-slot]");
  if(!slot||!m)return;
  const key=m.kind==="boxing"?"":String(m.slug||"");
  if(slot.dataset.igFor===key&&slot.dataset.igReady===String(!!data.fighters))return;
  const html=data.fighters&&key?panelHTML(entryFor(key,data.fighters)):"";
  slot.dataset.igFor=key;slot.dataset.igReady=String(!!data.fighters);
  slot.innerHTML=html;
  const panel=slot.closest("[data-pa-panel]");
  if(html&&panel&&!panel.hidden)embedScript();
 }
 if(root.document)root.document.addEventListener("click",e=>{
  const b=e.target.closest&&e.target.closest('#fighterDialog [data-pa-tab="instagram"]');
  if(b&&root.document.querySelector("#fighterDialog [data-befn-ig-slot] .instagram-media"))setTimeout(embedScript,0);
 });
 const api={entryFor,panelHTML,decorate,load,_data:data};
 root.BEFNInstagram=api;
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
