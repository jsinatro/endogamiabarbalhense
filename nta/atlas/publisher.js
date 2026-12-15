'use strict';
const AtlasPublisher=(()=>{
let token='', ready=false, opening=false, pendingSnapshot=null, mediaRequest=0;
const local=location.origin==='http://127.0.0.1:8769';
const W=()=>AtlasWorkspace;
const el=(...args)=>W().el(...args);
function button(label,fn,primary=false){const b=el('button',label,'tool-btn'+(primary?' edit-primary':''));b.type='button';b.onclick=fn;return b}
async function api(path,body){
 const r=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json','X-Atlas-Token':token},body:JSON.stringify(body),cache:'no-store'});
 const data=await r.json();if(!r.ok)throw Error(data.error||'Falha no serviço local.');return data;
}
function active(){const a=W().getActive();if(!a||a.demo||!a.bytes)throw Error('Abra ou importe o GEDCOM mestre do Endogamia (não o exemplo).');return a}
function db(){return new Promise((resolve,reject)=>{const r=indexedDB.open('nta-atlas-publicador-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function read(key){const d=await db();try{return await new Promise((resolve,reject)=>{const r=d.transaction('drafts').objectStore('drafts').get(key);r.onsuccess=()=>resolve(r.result||{key,bios:[],photos:[]});r.onerror=()=>reject(r.error)})}finally{d.close()}}
async function change(key,fn){const d=await db();try{await new Promise((resolve,reject)=>{const t=d.transaction('drafts','readwrite'),s=t.objectStore('drafts'),r=s.get(key);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Rascunho não salvo.'));r.onsuccess=()=>{const v=r.result||{key,bios:[],photos:[]};try{fn(v);s.put(v)}catch(e){reject(e);t.abort()}}})}finally{d.close()}}
function ident(a,id){const f=AtlasEdit.fields(decodeAtlasGedcom(a.bytes),id);if(f.familySearchId==='KZJS-B46')return '0';if(f.bookId)return 'EB-'+f.bookId.replace(/\./g,'-');if(f.atlasId){if(!AtlasEdit.validAtlas(f.atlasId))throw Error('ID Atlas inválido. Revise o GEDCOM mestre.');return f.atlasId}if(AtlasEdit.validFs(f.familySearchId))return f.familySearchId;throw Error('Identificador permanente ausente. Gere os IDs no Atlas.')}
async function ensureIdentities(){
 const a=active(),ids=AtlasEdit.missingAtlasIds(AtlasEdit.parse(decodeAtlasGedcom(a.bytes)));
 if(ids.length){const next=await W().change('Identificadores permanentes Atlas',doc=>{for(const id of ids)AtlasEdit.assignAtlasId(doc,id);return selected});if(!next)throw Error('O acervo mudou. Abra novamente a publicação.');return {a:next,count:ids.length}}
 return {a,count:0};
}
function notice(message){W().dialog('Atlas Publicador',(box,error)=>{box.append(el('p',message,'edit-muted'),error)})}
const photoURL=p=>p.existing||p.file?'/api/gallery-image/'+encodeURIComponent(p.existing||p.file):'data:'+(['image/jpeg','image/png','image/webp'].includes(p.mime)?p.mime:'image/jpeg')+';base64,'+p.data;
function canPublishPhoto(a,id){
 const C=Crivo,record=C.model(C.parse(decodeAtlasGedcom(a.bytes))).people.get('@'+String(id).replace(/^@|@$/g,'')+'@');
 return !!record&&AtlasReportsModel.visibility(C,record,false).allowed;
}
function requirePhotoPerson(a,id){
 if(!canPublishPhoto(a,id))throw Error('O portal publica somente pessoas falecidas elegíveis. Esta ficha é privada ou ainda não tem óbito/sepultamento registrado.');
}
async function person(id,kind,requiresTree=false){

 try{
 if(kind!=='bio')requirePhotoPerson(active(),id);
 const {a}=await ensureIdentities(), key=a.id, candidate=ident(a,id), identifying=await api('person',{id:candidate}), publicId=identifying.id, draft=await read(key), name=people[id]?.name||id;
 if(kind==='bio'){
 const current=draft.bios.find(x=>x.id===publicId);const existing=current?current.text:identifying.biography;
 W().dialog('Biografia para o portal',(box,error,d)=>{
 box.append(el('p',name+' · '+publicId+' · rascunho local até a publicação.','edit-muted'));
 const form=el('form'), field=W().field(form,'Biografia (Markdown)','text',existing,'textarea');field.maxLength=50000;field.rows=12;field.required=true;
 W().submit(form,box,error,d,async()=>{if(!field.value.trim())throw Error('Informe a biografia.');await change(key,v=>{v.bios=v.bios.filter(x=>x.id!==publicId);v.bios.push({id:publicId,text:field.value,base:current?current.base:existing,uid:crypto.randomUUID(),name})})},'Salvar rascunho');
 });
 }else{
 const primary=kind==='portrait';
 const info=await api('gallery',{id:publicId});requiresTree=requiresTree||!info.personPublished;
 W().dialog(primary?'Alterar foto de perfil':'Adicionar foto à galeria',(box,error,d)=>{
 box.append(el('p',name+' · a foto ficará na galeria da pessoa e, após publicação, também na galeria geral. Use somente fotos autorizadas, sem pessoas protegidas.','edit-muted'));
 const form=el('form'),file=W().field(form,'Escolher fotografia (JPG, PNG ou WebP)','photo','','file');file.accept='image/jpeg,image/png,image/webp';file.required=true;
 const preview=el('img',undefined,'atlas-upload-preview');preview.hidden=true;preview.alt='Fotografia completa';form.append(preview);
 const caption=W().field(form,'Legenda / contexto','caption'),credit=W().field(form,'Crédito / procedência','credit'),portrait=W().field(form,'Definir como foto principal do perfil','portrait',primary,'checkbox');
 const cropHost=el('div',undefined,'atlas-crop-host'),cropper=AtlasPortraitCrop.mount(cropHost);form.append(cropHost);cropHost.hidden=!portrait.checked;
 let url='';file.onchange=()=>{if(url)URL.revokeObjectURL(url);const f=file.files[0];url=f?URL.createObjectURL(f):'';preview.hidden=!url||portrait.checked;if(url)preview.src=url;else preview.removeAttribute('src');cropper.load(url)};portrait.onchange=()=>{cropHost.hidden=!portrait.checked;preview.hidden=!url||portrait.checked};d.addEventListener('close',()=>{if(url)URL.revokeObjectURL(url)},{once:true});
 caption.maxLength=1000;credit.maxLength=1000;
 W().submit(form,box,error,d,async()=>{const f=file.files[0];if(!f||f.size>10*1024*1024||!['image/jpeg','image/png','image/webp'].includes(f.type))throw Error('Escolha uma fotografia JPG, PNG ou WebP de até 10 MB.');if(W().getActive()?.id!==key)throw Error('O acervo mudou. Reabra a ficha.');requirePhotoPerson(active(),id);const usePortrait=portrait.checked,portraitCrop=usePortrait?cropper.value():null,captionText=caption.value,creditText=credit.value;const data=AtlasAdvanced.encode64(await f.arrayBuffer());await change(key,v=>v.photos.push({id:publicId,data,caption:captionText,credit:creditText,portrait:usePortrait,makePrimary:usePortrait,...(usePortrait?{portraitCrop}:{}),uid:crypto.randomUUID(),name,filename:f.name,mime:f.type,requiresTree}));refreshPersonMedia(id)},primary?'Salvar foto de perfil':'Salvar foto na galeria');
 });
 }
 }catch(e){notice(e.message)}
}
async function gallery(id){
 try{
 const current=active(),eligible=!!id&&canPublishPhoto(current,id);const {a}=eligible?await ensureIdentities():{a:current},key=a.id,name=people[id]?.name||'Nenhuma pessoa selecionada';
 let publicId='',identityError='';
 try{publicId=ident(a,id)}catch(e){identityError=e.message}
 const result=await api('gallery',{id:publicId}),draft=await read(key);publicId=result.personId||publicId;
 W().dialog('Galeria geral de fotos',(box,error,d)=>{
 box.append(el('p','Pessoa selecionada: '+name,'edit-muted'));
 if(identityError)box.append(el('p',identityError,'edit-error'));
 if(publicId&&eligible){
 const add=button('Enviar nova fotografia',()=>{d.close();person(id,'photo',!result.personPublished)},true);
 box.append(add);
 if(!result.personPublished)box.append(el('p','Esta pessoa ainda não está publicada. Ao publicar a foto ou o vínculo, marque Atualizar a árvore pública.','edit-muted'));
 }
 box.append(el('h3','Vincular fotografia já existente'),el('p','Selecione uma foto do acervo publicado. O mesmo arquivo poderá aparecer nas fichas de várias pessoas, sem duplicação.','edit-muted'));
 const search=el('input');search.type='search';search.placeholder='Buscar por pessoa, legenda ou crédito';search.setAttribute('aria-label','Buscar fotografia existente');search.style.width='100%';
 const count=el('p','','edit-muted'),list=el('div',undefined,'atlas-gallery-picker');Object.assign(list.style,{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(175px,1fr))',gap:'10px',maxHeight:'52vh',overflowY:'auto'});
 const pending=new Set(draft.photos.filter(x=>x.id===publicId&&x.existing).map(x=>x.existing));
 function normalize(text){return String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()}
 function render(){
 const query=normalize(search.value.trim());const filtered=result.photos.filter(x=>normalize([x.title,x.caption,x.credit,x.file,...x.people].join(' ')).includes(query));
 count.textContent=filtered.length+' fotografia(s) encontrada(s)';list.replaceChildren();
 for(const photo of filtered){
 const card=el('section',undefined,'atlas-gallery-choice');Object.assign(card.style,{border:'1px solid var(--border)',borderRadius:'8px',padding:'8px',display:'flex',flexDirection:'column',gap:'6px',minWidth:'0'});
 const image=el('img');image.src='/api/gallery-image/'+encodeURIComponent(photo.file);image.alt=photo.title||'Fotografia publicada';image.loading='lazy';Object.assign(image.style,{width:'100%',height:'130px',objectFit:'contain',background:'var(--surface)',borderRadius:'5px'});
 card.append(image,el('strong',photo.title||photo.file));
 if(photo.caption)card.append(el('small',photo.caption));
 if(photo.credit)card.append(el('small','Crédito: '+photo.credit));
 if(photo.people.length)card.append(el('small','Vinculada a: '+photo.people.join(', ')));
 const linked=photo.ids.includes(publicId),staged=pending.has(photo.file);
 if(linked||staged){card.append(el('p',linked?'Já vinculada a esta pessoa':'Vínculo salvo como rascunho','edit-muted'))}
 else if(publicId&&eligible){
 const form=el('div');let group;
 if(photo.portrait){const label=el('label',' Marcar como foto de grupo');group=el('input');group.type='checkbox';label.prepend(group);label.title='Isso altera a classificação da foto para todas as pessoas vinculadas';form.append(label)}
 const link=button('Vincular a '+name,async()=>{
 link.disabled=true;error.textContent='';
 try{
 if(W().getActive()?.id!==key)throw Error('O acervo mudou. Reabra a Galeria.');
 await change(key,v=>{if(!v.photos.some(x=>x.id===publicId&&x.existing===photo.file))v.photos.push({id:publicId,existing:photo.file,filename:photo.file,group:!!group?.checked,requiresTree:!result.personPublished,uid:crypto.randomUUID(),name})});
 pending.add(photo.file);render();refreshPersonMedia(id);
 }catch(e){error.textContent=e.message;link.disabled=false}
 });
 link.style.whiteSpace='normal';form.append(link);card.append(form);
 }
 list.append(card);
 }
 }
 search.oninput=render;box.append(search,count,list,error);render();
 });
 }catch(e){notice(e.message)}
}
function openPersonalGallery(){
 if(fsActive()){applyFsTab('photos');P.querySelector('.fs-tabs')?.scrollIntoView({block:'nearest',behavior:'smooth'})}
 else P.querySelector('[data-fs-section=photos]')?.scrollIntoView({block:'start',behavior:'smooth'});
}
function mediaImage(photo){const img=el('img');img.src=photoURL(photo);img.alt=photo.caption||photo.title||'Fotografia';img.loading='lazy';return img}
function inspectPhoto(photo){
 W().dialog(photo.title||'Fotografia',(box,error)=>{
 const img=mediaImage(photo);img.className='atlas-photo-large';box.append(img);
 if(photo.caption)box.append(el('p',photo.caption));
 if(photo.credit)box.append(el('p','Crédito: '+photo.credit,'edit-muted'));
 if(photo.people?.length)box.append(el('p','Pessoas vinculadas: '+photo.people.join(', '),'edit-muted'));
 });
}
async function promote(id,photo,key,publicId,stage=null){
 try{
 if(active().id!==key)throw Error('O acervo mudou. Reabra a ficha.');
 requirePhotoPerson(active(),id);
 const source=stage&&!stage.existing?stage:photo,initial=stage?.portraitCrop||photo.portraits?.[publicId]?.crop;
 W().dialog('Enquadrar foto de perfil',(box,error,d)=>{
 const form=el('form'),cropHost=el('div',undefined,'atlas-crop-host'),cropper=AtlasPortraitCrop.mount(cropHost,initial);
 form.append(cropHost);cropper.load(photoURL(source),initial);
 box.append(el('p','O retrato é separado da fotografia original. A galeria continua exibindo a imagem completa.','edit-muted'));
 box.append(button('Enviar outra foto de perfil',()=>{d.close();person(id,'portrait')}));
 W().submit(form,box,error,d,async()=>{
 if(active().id!==key)throw Error('O acervo mudou. Reabra a ficha.');
 requirePhotoPerson(active(),id);
 const portraitCrop=cropper.value();
 await change(key,v=>{
  if(stage&&!stage.existing){const upload=v.photos.find(x=>x.uid===stage.uid);if(!upload)throw Error('O rascunho não está mais disponível.');Object.assign(upload,{portrait:true,makePrimary:true,portraitCrop});}
  else {v.photos=v.photos.filter(x=>!(x.id===publicId&&x.existing===photo.file&&x.makePrimary));v.photos.push({id:publicId,existing:photo.file,filename:photo.file,makePrimary:true,portraitCrop,uid:crypto.randomUUID(),name:people[id]?.name||id});}
 });
 refreshPersonMedia(id);
 },'Salvar enquadramento');
 });
 }catch(e){notice(e.message)}
}
async function refreshPersonMedia(id){
 const section=P.querySelector('[data-fs-section=photos]');if(!section||section.dataset.person!==String(id))return;
 const grid=section.querySelector('.atlas-person-photo-grid'),status=section.querySelector('.atlas-media-status'),avatar=P.querySelector('.atlas-profile-photo'),tab=P.querySelector('[data-fs-tab=photos]'),version=++mediaRequest;
 const valid=()=>section.isConnected&&version===mediaRequest&&String(selected)===String(id);
 try{
 const a=active(),key=a.id,eligible=canPublishPhoto(a,id);let candidate='';try{candidate=ident(a,id)}catch{}
 const [result,draft]=await Promise.all([api('gallery',{id:candidate}),read(key)]);
 if(!valid()||W().getActive()?.id!==key)return;
 const publicId=result.personId||candidate,photos=publicId?result.photos.filter(p=>p.ids.includes(publicId)):[],pending=publicId?draft.photos.filter(p=>p.id===publicId||p.id===candidate):[];
 const publishedPrimary=photos.find(p=>p.portraits?.[publicId])||photos.find(p=>p.portrait),stagedPrimary=[...pending].reverse().find(p=>p.makePrimary||(!p.existing&&p.portrait&&!publishedPrimary));
 const main=stagedPrimary||publishedPrimary;
 avatar.querySelector('.atlas-avatar-picture')?.remove();
 if(main){
 const framed=el('span',undefined,'atlas-avatar-picture'),publishedCrop=!stagedPrimary&&main.portraits?.[publicId],image=mediaImage(publishedCrop?{file:publishedCrop.file,title:main.title}:main);
 framed.append(image);if(stagedPrimary?.portraitCrop)AtlasPortraitCrop.place(image,stagedPrimary.portraitCrop);avatar.prepend(framed);
 avatar.onclick=()=>{const original=stagedPrimary?.existing?photos.find(p=>p.file===stagedPrimary.existing):main;if(original)promote(id,original,key,publicId,stagedPrimary||null);else person(id,'portrait')};
 }else avatar.onclick=()=>person(id,'portrait');
 avatar.classList.toggle('atlas-avatar-staged',!!stagedPrimary);
 avatar.title=eligible?'Alterar foto de perfil':'Ficha privada — fotos do portal não disponíveis';
 avatar.disabled=!eligible;
 section.querySelectorAll('[data-photo-upload]').forEach(b=>b.disabled=!eligible);
 const pendingLinks=pending.filter(p=>p.existing&&!p.makePrimary&&!photos.some(x=>x.file===p.existing)),uploads=pending.filter(p=>!p.existing);
 const count=photos.length+uploads.length+pendingLinks.length;
 tab.textContent='Fotos'+(count?' ('+count+')':'');
 status.textContent=(!eligible?'Ficha privada ou óbito não registrado. As fotos do portal são reservadas aos falecidos elegíveis. ': '')+(pending.length?pending.length+' alteração(ões) em rascunho. Publique para atualizar o site.':count?count+' fotografia(s) na galeria.':'Nenhuma fotografia vinculada.');
 grid.replaceChildren();
 function card(photo,stage=null){
 const card=el('article',undefined,'atlas-person-photo-card'),view=button('',()=>inspectPhoto(photo));view.className='atlas-photo-view';view.setAttribute('aria-label','Ampliar fotografia: '+(photo.caption||photo.title||photo.filename||'Foto'));view.append(mediaImage(photo));card.append(view);
 const body=el('div',undefined,'atlas-photo-card-body'),primary=stage?stage===stagedPrimary:!stagedPrimary&&photo===publishedPrimary;
 if(primary)body.append(el('span',stagedPrimary?'Foto de perfil · rascunho':'Foto de perfil','atlas-media-label'));
 if(stage&&!primary)body.append(el('span','Rascunho','atlas-media-label'));
 const promotion=!stage&&pending.find(p=>p.makePrimary&&p.existing===photo.file);
 if(promotion)body.append(el('span','Novo retrato · rascunho','atlas-media-label'));
 body.append(el('strong',photo.caption||photo.title||photo.filename||'Fotografia'));
 if(photo.credit)body.append(el('small','Crédito: '+photo.credit));
 if(eligible&&(!stage||!stage.existing))body.append(button(primary||promotion?'Enquadrar foto de perfil':'Definir como foto de perfil',()=>promote(id,photo,key,publicId,stage||promotion||null)));
 if(stage||promotion)body.append(button('Descartar rascunho',async()=>{if(!confirm('Descartar apenas esta alteração local?'))return;try{await change(key,v=>{v.photos=v.photos.filter(x=>x.uid!==(stage||promotion).uid)});refreshPersonMedia(id)}catch(e){notice(e.message)}}));
 card.append(body);grid.append(card);
 }
 for(const upload of uploads)card(upload,upload);
 for(const link of pendingLinks){const photo=result.photos.find(x=>x.file===link.existing);if(photo)card(photo,link)}
 for(const photo of photos)card(photo);
 }catch(e){if(valid()){status.textContent='Não foi possível carregar as fotos: '+e.message;grid.replaceChildren(button('Tentar novamente',()=>refreshPersonMedia(id)))}}
}
function decorate(id){
 if(!ready)return;
 const header=P.querySelector('.person-header'),area=header?.querySelector('.edit-actions'),nav=P.querySelector('.fs-tabs');if(!area||!nav||P.querySelector('[data-fs-section=photos]'))return;
 const avatar=header.querySelector('.avatar');
 if(avatar){const b=button(avatar.textContent,()=>person(id,'portrait'));b.className=avatar.className+' atlas-profile-photo';b.title='Alterar foto de perfil';b.setAttribute('aria-label','Alterar foto de perfil de '+(people[id]?.name||id));const camera=el('span','','atlas-camera-icon');camera.setAttribute('aria-hidden','true');b.append(camera);avatar.replaceWith(b)}
 const bio=button('Biografia do portal',()=>person(id,'bio')),div=el('div',undefined,'atlas-publisher-actions');div.append(bio);area.append(div);
 const tab=button('Fotos',openPersonalGallery);tab.dataset.fsTab='photos';tab.setAttribute('role','tab');tab.setAttribute('aria-selected','false');nav.querySelector('[data-fs-tab=memories]')?.after(tab);
 if(!tab.isConnected)nav.append(tab);
 const section=el('section',undefined,'atlas-person-photos');section.dataset.fsSection='photos';section.dataset.person=String(id);section.hidden=fsActive()&&fsTab!=='photos';
 const head=el('div',undefined,'atlas-media-heading'),actions=el('div',undefined,'atlas-media-actions'),add=button('Adicionar foto',()=>person(id,'photo'),true),link=button('Vincular da galeria geral',()=>gallery(id));add.dataset.photoUpload='';link.dataset.photoUpload='';head.append(el('h3','Galeria de '+(people[id]?.name||id),'subheading'));actions.append(add,link);head.append(actions);
 const status=el('p','Carregando fotos…','atlas-media-status edit-muted');status.setAttribute('aria-live','polite');section.append(head,status,el('div',undefined,'atlas-person-photo-grid'));P.append(section);
 const direct=button('Fotos',openPersonalGallery);direct.classList.add('atlas-direct-photos');area.append(direct);
 if(typeof AtlasReports!=='undefined')AtlasReports.decorate(id);
 refreshPersonMedia(id);
}
function diagnostic(){
 W().dialog('Administração do site',(box,error)=>{
 const out=el('div'),actions=el('div',undefined,'edit-actions');
 box.append(el('p','Verifique a instalação sem alterar o GEDCOM, os arquivos do portal ou enviar commits.','edit-muted'),actions,out,error);
 let busy=false;
 async function run(online){
 if(busy)return;busy=true;for(const b of actions.querySelectorAll('button'))b.disabled=true;
 error.textContent='';out.replaceChildren(el('p',online?'Consultando o GitHub…':'Verificando a cópia local…'));
 try{
 const result=await api('status',{online});out.replaceChildren();
 for(const item of result.checks){const row=el('p');row.append(el('strong',(item.ok?'✓ ':'⚠ ')+item.label+' — '),document.createTextNode(item.message));out.append(row)}
 const recovery=result.recovery;
 if(recovery?.state==='ready'){
 const panel=el('div');panel.append(el('h3','Publicação aguardando confirmação de envio'),el('p','Commit '+recovery.commit.slice(0,12)+' · '+recovery.files+' arquivo(s) público(s). A autorização original foi preservada.'));
 panel.append(button('Recuperar envio',async()=>{
 if(busy||!confirm('Retomar o envio deste commit anteriormente autorizado ao Endogamia Barbalhense?'))return;
 busy=true;const buttons=box.querySelectorAll('button');for(const b of buttons)b.disabled=true;error.textContent='';
 try{const r=await api('retry',{});if(r.published){pendingSnapshot=null;panel.replaceChildren(el('p',r.message),el('p','Rascunhos locais foram preservados. Revise-os antes de uma nova publicação.','edit-muted'));}else panel.prepend(el('p',r.message));}
 catch(e){error.textContent=e.message}finally{busy=false;for(const b of buttons)b.disabled=false}
 },true));out.append(panel);
 }else if(recovery?.state==='blocked'){out.append(el('h3','Recuperação bloqueada'),el('p',recovery.message),el('p','Nada será descartado ou enviado automaticamente. Revise a cópia oficial antes de continuar.','edit-muted'))}
 else if(result.pending)out.append(el('p','Há envio pendente. Atualize o serviço local para recuperar.','edit-muted'));
 else out.append(el('p','Nenhuma publicação aguardando recuperação.','edit-muted'));
 out.append(el('p','Este diagnóstico não testa a permissão de escrita no GitHub nem substitui a prévia de privacidade.','edit-muted'));
 }catch(e){out.replaceChildren();error.textContent=e.message}finally{busy=false;for(const b of actions.querySelectorAll('button'))b.disabled=false}
 }
 actions.append(button('Verificar localmente',()=>run(false)),button('Consultar GitHub',()=>run(true),true));
 run(false);
 });
}
async function publishing(quick=false){
 if(opening)return;opening=true;
 try{
 const status=await api('status',{});if(!status.pending)pendingSnapshot=null;else if(!pendingSnapshot){diagnostic();return}
 const {a,count}=await ensureIdentities(),key=a.id;let drafts=await read(key);const chosen=new Set(quick?[]:[...drafts.bios,...drafts.photos].map(x=>x.uid));
 W().dialog(quick?'Publicar alterações da árvore':'Publicar no Endogamia Barbalhense',(box,error,d)=>{
 const content=el('div'),output=el('div'),actions=el('div',undefined,'edit-actions');error.style.whiteSpace='pre-wrap';
 box.append(el('p','Acervo: '+a.name+' · o GEDCOM mestre nunca será enviado ao GitHub.','edit-muted'));
 if(count)box.append(el('p',count+' identificador(es) Atlas atribuído(s) automaticamente e gravado(s) no acervo local.','edit-muted'));
 box.append(button('Baixar GEDCOM mestre atualizado',()=>{const now=active();if(now.id===key)W().download(now.bytes,AtlasAdminModel.masterFilename())}));
 box.append(el('p','Guarde essa versão como mestre para preservar os novos identificadores. O nome inclui a data e a hora de Brasília.','edit-muted'),content,output,actions,error);
 const tree=el('input');tree.type='checkbox';tree.checked=quick;
 const l=el('label','Atualizar a árvore pública usando o GEDCOM atual (opcional)','edit-field');l.prepend(tree);content.append(l);if(!quick)content.append(el('p','Fotos e biografias são publicadas sem alterar a árvore por padrão. Marque esta opção somente para atualizar deliberadamente o GEDCOM público.','edit-muted'));if(quick){l.hidden=true;content.hidden=true;box.append(el('p','Somente o catálogo de falecidos elegíveis será publicado. Fotos e biografias pendentes não entram neste envio.','edit-muted'));}
 const list=el('div');content.append(list);
 const picked=v=>({key:v.key,bios:v.bios.filter(x=>chosen.has(x.uid)),photos:v.photos.filter(x=>chosen.has(x.uid))});
 const signature=v=>JSON.stringify(v);
 const selectionNotice=el('p','','edit-muted');
 const invalidate=()=>{if(pendingSnapshot)return;output.replaceChildren();selectionNotice.textContent='Selecione os rascunhos e gere uma nova prévia.'};
 const selectionBar=el('div',undefined,'edit-actions');
 selectionBar.append(button('Selecionar todos',()=>{for(const x of [...drafts.bios,...drafts.photos])chosen.add(x.uid);render();invalidate()}),button('Desmarcar todos',()=>{chosen.clear();render();invalidate()}));
 content.insertBefore(selectionBar,list);content.insertBefore(selectionNotice,list);
 if(!quick)box.append(el('p','Somente os itens marcados entram no lote. Os demais rascunhos continuam salvos. A árvore pública é uma opção independente.','edit-muted'));
 function render(){
 const current=picked(drafts);
 list.replaceChildren(el('p','Selecionados: '+current.bios.length+'/'+drafts.bios.length+' biografia(s) · '+current.photos.length+'/'+drafts.photos.length+' foto(s).'));
 for(const [type,items] of [['bios',drafts.bios],['photos',drafts.photos]])for(const item of items){
 const row=el('div',undefined,'edit-actions'),label=el('label',(type==='bios'?'Biografia: ':item.makePrimary?'Foto de perfil: ':item.existing?'Vincular foto: ':'Nova foto: ')+item.name+(item.filename?' — '+item.filename:''));
 const pick=el('input');pick.type='checkbox';pick.checked=chosen.has(item.uid);pick.onchange=()=>{if(pick.checked)chosen.add(item.uid);else chosen.delete(item.uid);render();invalidate()};label.prepend(pick);row.append(label);
 if(item.requiresTree)row.append(el('small','Pessoa ainda não publicada ao criar o rascunho; a prévia verifica a situação atual.','edit-muted'));
 row.append(button('Remover rascunho',async()=>{if(!confirm('Descartar apenas este rascunho local?'))return;try{await change(key,v=>{v[type]=v[type].filter(x=>x.uid!==item.uid)});chosen.delete(item.uid);drafts=await read(key);render();invalidate();if(selected)refreshPersonMedia(selected)}catch(e){error.textContent=e.message}}));list.append(row)
 }}
 render();
 let busy=false;
 function setBusy(on){busy=on;for(const b of box.querySelectorAll('button,input'))b.disabled=on}
 d.addEventListener('cancel',preventCancel);
 function preventCancel(e){if(busy)e.preventDefault()}
 async function finish(r,snapshot){
 output.replaceChildren(el('p',r.message));
 if(r.pending){pendingSnapshot={key,snapshot};output.append(button('Repetir envio',async()=>{if(busy)return;setBusy(true);try{await finish(await api('retry',{}),snapshot)}catch(e){error.textContent=e.message}finally{setBusy(false)}}));return}
 if(r.published){pendingSnapshot=null;const uids=new Set([...snapshot.bios,...snapshot.photos].map(x=>x.uid));await change(key,v=>{v.bios=v.bios.filter(x=>!uids.has(x.uid));v.photos=v.photos.filter(x=>!uids.has(x.uid))});drafts=await read(key);render();if(selected)refreshPersonMedia(selected);output.append(el('p','Commit: '+r.commit.slice(0,12)));const link=el('a','Abrir portal');link.href='https://www.endogamiabarbalhense.com.br/';link.target='_blank';link.rel='noopener noreferrer';output.append(link)}
 }
 actions.append(button(quick?'Revisar alterações':'Gerar prévia',async()=>{
 if(busy)return;if(pendingSnapshot){error.textContent='Repita o envio pendente primeiro.';return}setBusy(true);error.textContent='';output.replaceChildren(el('p','Validando acervo e sincronizando a cópia local…'));
 try{
 const current=active();if(current.id!==key)throw Error('O acervo mudou. Reabra a publicação.');
 const allDrafts=await read(key),snapshot=picked(allDrafts),revision=current.revision,updateTree=tree.checked;
 if(!updateTree&&!snapshot.bios.length&&!snapshot.photos.length)throw Error('Selecione ao menos um rascunho ou a atualização da árvore.');
 if(snapshot.bios.length>100||snapshot.photos.length>20)throw Error('O lote aceita até 100 biografias e 20 fotos/vínculos. Desmarque os excedentes.');
 const result=await api('preview',{gedcom:AtlasAdvanced.encode64(current.bytes),updateTree,bios:snapshot.bios,photos:snapshot.photos});
 output.replaceChildren();if(result.unchanged){output.append(el('p',result.message));return}
 const s=result.summary;output.append(el('h3','Revisão antes do envio'),el('p',result.tree?'Árvore: '+s.old+' → '+s.new+' pessoas públicas; '+s.added+' novas, '+s.modified+' alteradas, '+s.removed+' removidas. Famílias: '+s.families_old+' → '+s.families_new+'.':'A árvore pública não será alterada.'));
 if(result.masterWarning)output.append(el('p',result.masterWarning,'edit-error'));
 if(result.publicDiff){
  const groups=[['added','Novas fichas'],['modified','Fichas com dados ou vínculos alterados'],['removed','Fichas a retirar']];
  for(const [kind,label] of groups){const rows=result.publicDiff[kind]||[];if(!rows.length)continue;const section=el('details',undefined,'admin-public-diff');section.open=kind==='modified'&&rows.length<=12;section.append(el('summary',label+' ('+rows.length+')'));for(const row of rows){const line=el('div',undefined,'admin-match-row');line.append(el('strong',row.name));for(const change of row.changes||[])line.append(el('small',change.field+': '+(change.before||'Não informado')+' → '+(change.after||'Não informado')));section.append(line)}output.append(section)}
 }
 for(const item of result.items)output.append(el('p',item));
 for(const item of snapshot.bios){const details=el('details'),summary=el('summary','Revisar texto: '+item.name),pre=el('pre',item.text);pre.style.whiteSpace='pre-wrap';details.append(summary,pre);output.append(details)}
 for(const item of snapshot.photos){const details=el('details'),summary=el('summary','Revisar foto: '+item.name),img=el('img');img.src=item.existing?'/api/gallery-image/'+encodeURIComponent(item.existing):'data:'+( ['image/jpeg','image/png','image/webp'].includes(item.mime)?item.mime:'image/jpeg')+';base64,'+item.data;img.alt='Foto a publicar';img.style.maxWidth='100%';img.style.maxHeight='240px';details.append(summary,img);if(item.portraitCrop){const circle=el('div',undefined,'atlas-crop-review'),face=el('img');face.src=img.src;face.alt='Retrato enquadrado';circle.append(face);AtlasPortraitCrop.place(face,item.portraitCrop);details.append(el('p','Retrato de perfil (somente o enquadramento):'),circle)}if(item.makePrimary)details.append(el('p','Definir como retrato principal. A foto anterior continuará na galeria.'));if(item.existing)details.append(el('p','Vínculo com arquivo existente; sem novo upload.'+(item.group?' Classificar como foto de grupo.':'')));else details.append(el('p',item.caption),el('p',item.credit));output.append(details)}

 output.append(el('p','Arquivos autorizados: '+result.files.join(', '),'edit-muted'));
 const review=el('label',' Conferi o conteúdo selecionado, inclusive nomes de terceiros, legendas e fotografias, e autorizo sua divulgação pública.','edit-field'),accepted=el('input');accepted.type='checkbox';review.prepend(accepted);output.append(review);
 let removal=null;
 if(result.tree&&s.removed>0){const warning=el('label','Para confirmar a retirada intencional, digite '+s.removed+' (quantidade de registros).','edit-field');removal=el('input');removal.type='text';removal.inputMode='numeric';removal.placeholder=String(s.removed);warning.append(removal);output.append(el('p','Atenção: a árvore ficará com registros removidos. Confira se este é o GEDCOM mestre correto.','edit-error'),warning)}
 const confirmBtn=button('Confirmar e publicar',async()=>{if(busy)return;error.textContent='';try{
 const now=active(),fresh=await read(key);
 if(now.id!==key||now.revision!==revision||tree.checked!==updateTree||signature(fresh)!==signature(allDrafts)||signature(picked(fresh))!==signature(snapshot))throw Error('O acervo, os rascunhos ou a seleção mudaram. Gere outra prévia.');
 if(!accepted.checked||(removal&&removal.value.trim()!==String(s.removed)))throw Error('Confirme a revisão de privacidade e, se houver, a retirada de registros.');
 if(!confirm('Confirma publicar estes dados e imagens na internet?'))return;
 setBusy(true);await finish(await api('publish',{plan:result.plan,...(removal?{confirmedRemovals:s.removed}:{})}),snapshot);
 }catch(e){error.textContent=e.message}finally{setBusy(false)}},true);output.append(confirmBtn);
 }catch(e){output.replaceChildren();error.textContent=e.message}finally{setBusy(false)}
 },true));
 tree.onchange=invalidate;
 if(pendingSnapshot?.key===key){const snapshot=pendingSnapshot.snapshot;output.append(el('p','Há envio pendente nesta sessão.'),button('Repetir envio',async()=>{if(busy)return;setBusy(true);try{await finish(await api('retry',{}),snapshot)}catch(e){error.textContent=e.message}finally{setBusy(false)}}));}

 });
 }catch(e){notice(e.message)}finally{opening=false}
}
async function init(){
 if(!local)return;
 const b=document.getElementById('atlas-publish');if(!b)return;
 try{const response=await fetch('/api/session',{cache:'no-store'});if(!response.ok)return;token=(await response.json()).token;if(!token)return;ready=true;if(typeof AtlasReports!=='undefined')AtlasReports.activate();b.hidden=false;b.onclick=()=>publishing(false);const check=button('Administração',diagnostic);check.id='atlas-publication-diagnosis';b.insertAdjacentElement('afterend',check);const g=document.getElementById('atlas-gallery');if(g){g.hidden=false;g.onclick=()=>gallery(selected)}if(typeof selected!=='undefined'&&selected){decorate(selected);applyFsTab(fsTab,false)};if(typeof AtlasAdmin!=='undefined')AtlasAdmin.init()}catch{}
}
return {init,decorate,publishTree:()=>publishing(true),publishAll:()=>publishing(false)};
})();
