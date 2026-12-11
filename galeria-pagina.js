'use strict';
const $=s=>document.querySelector(s), norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(), make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el};
async function showGallery(){
 const grid=$('#photo-grid'),message=$('#gallery-empty');let db={},legacy={};
 try{const r=await fetch('./data/catalogo-publico.json',{cache:'no-store'});if(r.ok){const data=await r.json();legacy=data.legacyIds||{};db=Object.fromEntries(Object.entries(data.individuals||{}).filter(([,p])=>p&&p.isLiving!==true&&p.name!=='Pessoa protegida'&&(p.deathRecorded===true||Number(p.deathYear)>0||(Number(p.birthYear)>0&&Number(p.birthYear)<new Date().getFullYear()-110))));}}catch{}
 const photos=await readGallery(),resolve=id=>legacy[String(id)]||String(id),items=[];
 $('#gallery-total').textContent=photos.length.toLocaleString('pt-BR');
 for(const g of photos){
  const ids=galleryIds(g,db,resolve),card=make('article',null,'tile photo'),preview=make('a'),img=make('img'),details=make('div',null,'photo-details');preview.href=galleryImage(g);preview.target='_blank';preview.rel='noopener noreferrer';preview.setAttribute('aria-label','Ampliar fotografia de '+g.title);img.src=galleryImage(g);img.alt=g.title;img.loading='lazy';preview.append(img);
  details.append(make('strong',g.title));if(g.caption)details.append(make('small',g.caption,'photo-caption'));if(g.credit)details.append(make('small',g.credit,'photo-credit'));
  if(ids.length){for(const id of ids){const nav=make('div',null,'photo-links'),a=make('a',ids.length>1?db[id].name:'Ver ficha →'),tree=make('a','Ver árvore ↗');a.href='./acervo.html?v=15#pessoa='+encodeURIComponent(id);tree.href='./acervo.html?v=15&view=ancestors#pessoa='+encodeURIComponent(id);nav.append(a,tree);details.append(nav)}}else details.append(make('small','Ficha ainda não disponível no GEDCOM atual','photo-unlinked'));
  card.append(preview,details);grid.append(card);items.push({card,linked:ids.length>0,search:norm([g.title,g.caption,g.credit,...ids.flatMap(id=>[db[id].name,...(Array.isArray(db[id].alternateNames)?db[id].alternateNames:[])])].join(' '))});
 }
 const render=()=>{const q=norm($('#gallery-search').value.trim()),kind=$('#gallery-filter').value;let n=0;for(const item of items){const show=(!q||q.split(/\s+/).every(t=>item.search.includes(t)))&&(kind==='all'||(kind==='linked'&&item.linked)||(kind==='pending'&&!item.linked));item.card.hidden=!show;if(show)n++}message.hidden=n!==0;$('#gallery-count').textContent=n+' de '+photos.length+' fotografia(s)'};
 $('#gallery-search').addEventListener('input',render);$('#gallery-filter').addEventListener('change',render);render();
}
showGallery();if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
