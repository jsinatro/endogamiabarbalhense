'use strict';
(()=>{
const $=s=>document.querySelector(s), norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!=null)el.textContent=text;if(cls)el.className=cls;return el};
const grid=$('#photo-grid'),viewer=$('#photo-viewer'),shareDialog=$('#gallery-share-dialog'),stage=$('#viewer-stage'),photoScroll=$('#viewer-photo-scroll'),img=$('#viewer-image'),zoom=$('#viewer-zoom');
const prev=$('#viewer-prev'),next=$('#viewer-next'),title=$('#viewer-title'),caption=$('#viewer-caption'),credit=$('#viewer-credit'),people=$('#viewer-people');
let items=[],visible=[],active=null,db={},legacy={},lastTrigger=null,shareData=null,touch=null;
const resolve=id=>legacy[String(id)]||String(id);
function globalURL(){const url=new URL('./galeria.html',location.href);return url.href}
function photoURL(item){const url=new URL(globalURL());url.hash='foto='+encodeURIComponent(item.g.file);return url.href}
function hashPhoto(){if(!location.hash.startsWith('#foto='))return null;try{return decodeURIComponent(location.hash.slice(6))}catch{return null}}
function setZoom(on){stage.classList.toggle('viewer-zoomed',on);zoom.setAttribute('aria-pressed',String(on));zoom.querySelector('span').textContent=on?'Ajustar foto':'Ampliar';zoom.title=on?'Ajustar fotografia':'Ampliar fotografia';photoScroll.scrollTop=0;photoScroll.scrollLeft=0}
function sequence(){return visible.includes(active)?visible:items}
function updatePhoto(item){
 active=item;const g=item.g;setZoom(false);img.src=galleryImage(g);img.alt=g.title;title.textContent=g.title;caption.textContent=g.caption||'';caption.hidden=!g.caption;credit.textContent=g.credit?'Crédito: '+g.credit:'Crédito ainda não informado';people.replaceChildren();
 const seq=sequence();$('#viewer-counter').textContent=(seq.indexOf(item)+1)+' de '+seq.length;prev.disabled=next.disabled=seq.length<2;
 people.append(make('h3',item.ids.length?'Pessoas relacionadas':'Vínculos genealógicos'));
 if(item.ids.length){for(const id of item.ids){const section=make('div',null,'viewer-person'),name=make('strong',db[id].name),links=make('div',null,'viewer-person-links'),a=make('a','Ver ficha'),tree=make('a','Ver árvore ↗');a.href='./arvore.html?v=18#pessoa='+encodeURIComponent(id);tree.href='./arvore.html?v=18&view=ancestors#pessoa='+encodeURIComponent(id);links.append(a,tree);section.append(name,links);people.append(section)}}else{people.append(make('p','Esta fotografia ainda não possui uma ficha vinculada no catálogo público.'))}
 const incompleta=!item.ids.length||!g.caption||/identificar/i.test(g.caption);
 if(incompleta){const box=make('div',null,'viewer-identify');box.append(make('h3','Você reconhece esta foto?'),make('p','Se você sabe quem aparece, onde foi tirada ou de quando é, me conte. É assim que o acervo cresce.'));const links=make('div',null,'viewer-person-links');const wa=make('a','Contar pelo WhatsApp');wa.href='https://wa.me/5511996495465?text='+encodeURIComponent('Olá, João! Reconheci uma foto da galeria do Endogamia Barbalhense: '+g.title+' ('+photoURL(item)+'). Quero ajudar a identificar.');wa.target='_blank';wa.rel='noopener noreferrer';const col=make('a','Colaborar pelo site');col.href='/#colabore';links.append(wa,col);box.append(links);people.append(box)}
}
function openPhoto(item,fromHistory=false){
 if(!viewer.open){lastTrigger=document.activeElement;updatePhoto(item);viewer.showModal();document.body.classList.add('gallery-modal-open');$('#viewer-close').focus({preventScroll:true})}else updatePhoto(item);
 if(!fromHistory){if(hashPhoto()===item.g.file)return;if(history.state?.galleryViewer&&location.hash.startsWith('#foto='))history.replaceState({galleryViewer:true},'',photoURL(item));else history.pushState({galleryViewer:true},'',photoURL(item))}
}
function closeVisual(){if(!viewer.open)return;if(shareDialog.open)shareDialog.close();viewer.close();document.body.classList.remove('gallery-modal-open');active=null;setZoom(false);if(lastTrigger?.isConnected&&!lastTrigger.closest('[hidden]'))lastTrigger.focus({preventScroll:true});else $('#gallery-search').focus({preventScroll:true})}
function closePhoto(){if(!viewer.open)return;closeVisual();if(hashPhoto()){if(history.state?.galleryViewer)history.back();else history.replaceState(null,'',globalURL())}}
function syncHistory(){const file=hashPhoto(),item=items.find(x=>x.g.file===file);if(item){if(!viewer.open||active!==item)openPhoto(item,true)}else closeVisual()}
function step(delta){if(!active)return;const seq=sequence(),i=seq.indexOf(active);if(seq.length<2)return;const item=seq[(i+delta+seq.length)%seq.length];updatePhoto(item);history.replaceState(history.state,'',photoURL(item))}
function prepareShare(item){
 const label=item?item.g.title:'Galeria de fotografias',url=item?photoURL(item):globalURL();
 shareData={title:label+' · Endogamia Barbalhense',text:item?label+' — Endogamia Barbalhense':'Explore o acervo fotográfico do Endogamia Barbalhense.',url};
 $('#share-heading').textContent=item?'Compartilhar fotografia':'Compartilhar galeria';$('#share-description').textContent=item?label:'Compartilhe o acervo genealógico de Barbalha.';$('#share-url').value=url;$('#share-feedback').textContent='';
 $('#share-whatsapp').href='https://wa.me/?text='+encodeURIComponent(shareData.text+'\n'+url);
 $('#share-native').hidden=typeof navigator.share!=='function';shareDialog.showModal();if(!viewer.open)document.body.classList.add('gallery-modal-open')
}
async function copyShare(){
 try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(shareData.url);else{const field=$('#share-url');field.focus();field.select();if(!document.execCommand('copy'))throw Error('copy unavailable')}$('#share-feedback').textContent='Link copiado!'}catch{const field=$('#share-url');field.focus();field.select();$('#share-feedback').textContent='Selecione e copie o link acima.'}
}
$('#share-gallery').addEventListener('click',()=>prepareShare(null));$('#cite-photo').onclick=async()=>{if(!active)return;const g=active.g,today=new Date().toLocaleDateString('pt-BR',{day:'numeric',month:'long',year:'numeric'});const text=g.title+'. Fotografia do acervo do Endogamia Barbalhense'+(g.credit?', crédito: '+g.credit:'')+'. '+photoURL(active)+' Acesso em '+today+'.';try{await navigator.clipboard.writeText(text);credit.textContent=(g.credit?'Crédito: '+g.credit+' · ':'')+'Citação copiada.'}catch{credit.textContent=text}};$('#share-photo').addEventListener('click',()=>{if(active)prepareShare(active)});
$('#share-close').addEventListener('click',()=>shareDialog.close());shareDialog.addEventListener('click',e=>{if(e.target===shareDialog)shareDialog.close()});shareDialog.addEventListener('close',()=>{if(!viewer.open)document.body.classList.remove('gallery-modal-open')});
$('#share-copy').addEventListener('click',copyShare);$('#share-native').addEventListener('click',async()=>{try{await navigator.share(shareData);$('#share-feedback').textContent='Compartilhamento concluído.'}catch(e){if(e.name!=='AbortError')$('#share-feedback').textContent='Use o WhatsApp ou copie o link.'}});
$('#viewer-close').addEventListener('click',closePhoto);$('#viewer-return').addEventListener('click',closePhoto);viewer.addEventListener('cancel',e=>{e.preventDefault();closePhoto()});viewer.addEventListener('click',e=>{if(e.target===viewer)closePhoto()});
prev.addEventListener('click',()=>step(-1));next.addEventListener('click',()=>step(1));zoom.addEventListener('click',()=>setZoom(!stage.classList.contains('viewer-zoomed')));
document.addEventListener('keydown',e=>{if(!viewer.open||shareDialog.open||e.altKey||e.ctrlKey||e.metaKey||stage.classList.contains('viewer-zoomed'))return;if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();step(e.key==='ArrowLeft'?-1:1)}});
photoScroll.addEventListener('touchstart',e=>{const t=e.touches[0];touch=e.touches.length===1&&!stage.classList.contains('viewer-zoomed')?{x:t.clientX,y:t.clientY}:null},{passive:true});
photoScroll.addEventListener('touchend',e=>{if(!touch||!e.changedTouches.length)return;const t=e.changedTouches[0],dx=t.clientX-touch.x,dy=t.clientY-touch.y;touch=null;if(Math.abs(dx)>55&&Math.abs(dx)>Math.abs(dy)*1.5)step(dx<0?1:-1)},{passive:true});
photoScroll.addEventListener('touchcancel',()=>{touch=null},{passive:true});
window.addEventListener('popstate',syncHistory);window.addEventListener('hashchange',syncHistory);
function render(){const q=norm($('#gallery-search').value.trim()),kind=$('#gallery-filter').value;visible=items.filter(item=>(!q||q.split(/\s+/).every(t=>item.search.includes(t)))&&(kind==='all'||(kind==='linked'&&item.ids.length)||(kind==='pending'&&!item.ids.length)));const set=new Set(visible);for(const item of items)item.card.hidden=!set.has(item);$('#gallery-empty').hidden=visible.length!==0;$('#gallery-count').textContent=visible.length+' de '+items.length+(items.length===1?' fotografia':' fotografias')}
async function showGallery(){
 try{const r=await fetch('./data/catalogo-publico.json',{cache:'no-store'});if(r.ok){const data=await r.json();legacy=data.legacyIds||{};db=Object.fromEntries(Object.entries(data.individuals||{}).filter(([,p])=>p&&p.isLiving===false&&p.name!=='Pessoa protegida'&&p.deathRecorded===true).map(([id,p])=>[id,{...p,name:/[A-Za-zÀ-ÿ]/.test(String(p.name||''))?p.name:'Nome não registrado'}]));}}catch{}
 const photos=await readGallery();$('#gallery-total').textContent=photos.length.toLocaleString('pt-BR');
 for(const g of photos){
  const ids=galleryIds(g,db,resolve),card=make('article',null,'gallery-photo-card'),button=make('button',null,'gallery-photo-open'),thumb=make('img'),info=make('div',null,'gallery-photo-info'),name=make('strong',g.title),sub=make('small',g.credit||'Acervo genealógico');
  button.type='button';button.setAttribute('aria-label','Abrir fotografia: '+g.title);thumb.src=galleryImage(g);thumb.alt=g.title;thumb.loading='lazy';thumb.decoding='async';button.append(thumb,make('span','Ver fotografia','gallery-photo-hover'));info.append(name,sub);card.append(button,info);grid.append(card);
  const item={g,ids,card,search:norm([g.title,g.caption,g.credit,...ids.flatMap(id=>[db[id].name,...(Array.isArray(db[id].alternateNames)?db[id].alternateNames:[])])].join(' '))};button.addEventListener('click',()=>openPhoto(item));items.push(item)
 }
 $('#gallery-search').addEventListener('input',render);$('#gallery-filter').addEventListener('change',render);render();syncHistory()
}
showGallery();if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js').catch(()=>{}));
})();
