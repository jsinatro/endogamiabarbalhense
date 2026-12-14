'use strict';
const AtlasPublisher=(()=>{
let token='', ready=false, opening=false, pendingSnapshot=null;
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
async function change(key,fn){const d=await db();try{await new Promise((resolve,reject)=>{const t=d.transaction('drafts','readwrite'),s=t.objectStore('drafts'),r=s.get(key);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error||Error('Rascunho não salvo.'));r.onsuccess=()=>{const v=r.result||{key,bios:[],photos:[]};fn(v);s.put(v)}})}finally{d.close()}}
function ident(a,id){const f=AtlasEdit.fields(decodeAtlasGedcom(a.bytes),id);if(f.familySearchId==='KZJS-B46')return '0';if(f.bookId)return 'EB-'+f.bookId.replace(/\./g,'-');if(f.atlasId){if(!AtlasEdit.validAtlas(f.atlasId))throw Error('ID Atlas inválido. Revise o GEDCOM mestre.');return f.atlasId}if(AtlasEdit.validFs(f.familySearchId))return f.familySearchId;throw Error('Identificador permanente ausente. Gere os IDs no Atlas.')}
async function ensureIdentities(){
 const a=active(),ids=AtlasEdit.missingAtlasIds(AtlasEdit.parse(decodeAtlasGedcom(a.bytes)));
 if(ids.length){const next=await W().change('Identificadores permanentes Atlas',doc=>{for(const id of ids)AtlasEdit.assignAtlasId(doc,id);return selected});if(!next)throw Error('O acervo mudou. Abra novamente a publicação.');return {a:next,count:ids.length}}
 return {a,count:0};
}
function notice(message){W().dialog('Atlas Publicador',(box,error)=>{box.append(el('p',message,'edit-muted'),error)})}
async function person(id,kind,requiresTree=false){
 try{
 const {a}=await ensureIdentities(), key=a.id, candidate=ident(a,id), identifying=await api('person',{id:candidate}), publicId=identifying.id, draft=await read(key), name=people[id]?.name||id;
 if(kind==='bio'){
 const current=draft.bios.find(x=>x.id===publicId);const existing=current?current.text:identifying.biography;
 W().dialog('Biografia para o portal',(box,error,d)=>{
 box.append(el('p',name+' · '+publicId+' · rascunho local até a publicação.','edit-muted'));
 const form=el('form'), field=W().field(form,'Biografia (Markdown)','text',existing,'textarea');field.maxLength=50000;field.rows=12;field.required=true;
 W().submit(form,box,error,d,async()=>{if(!field.value.trim())throw Error('Informe a biografia.');await change(key,v=>{v.bios=v.bios.filter(x=>x.id!==publicId);v.bios.push({id:publicId,text:field.value,base:current?current.base:existing,uid:crypto.randomUUID(),name})})},'Salvar rascunho');
 });
 }else{
 W().dialog('Fotografia para o portal',(box,error,d)=>{
 box.append(el('p',name+' · '+publicId+' · use somente foto autorizada para publicação, sem pessoas protegidas.','edit-muted'));
 const form=el('form'),file=W().field(form,'Fotografia (JPG, PNG ou WebP)','photo','','file');file.accept='image/jpeg,image/png,image/webp';file.required=true;
 const caption=W().field(form,'Legenda / contexto','caption'),credit=W().field(form,'Crédito / procedência','credit'),portrait=W().field(form,'Usar como retrato individual','portrait',true,'checkbox');
 W().submit(form,box,error,d,async()=>{const f=file.files[0];if(!f||f.size>10*1024*1024)throw Error('Escolha uma fotografia de até 10 MB.');const data=AtlasAdvanced.encode64(await f.arrayBuffer());await change(key,v=>v.photos.push({id:publicId,data,caption:caption.value,credit:credit.value,portrait:portrait.checked,uid:crypto.randomUUID(),name,filename:f.name,mime:f.type,requiresTree}))},'Salvar rascunho');
 });
 }
 }catch(e){notice(e.message)}
}
async function gallery(id){
 try{
 const {a}=await ensureIdentities(),key=a.id,name=people[id]?.name||'Nenhuma pessoa selecionada';
 let publicId='',identityError='';
 try{publicId=ident(a,id)}catch(e){identityError=e.message}
 const result=await api('gallery',{id:publicId}),draft=await read(key);publicId=result.personId||publicId;
 W().dialog('Galeria do portal',(box,error,d)=>{
 box.append(el('p','Pessoa selecionada: '+name,'edit-muted'));
 if(identityError)box.append(el('p',identityError,'edit-error'));
 if(publicId){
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
 else if(publicId){
 const form=el('div');let group;
 if(photo.portrait){const label=el('label',' Marcar como foto de grupo');group=el('input');group.type='checkbox';label.prepend(group);label.title='Isso altera a classificação da foto para todas as pessoas vinculadas';form.append(label)}
 const link=button('Vincular a '+name,async()=>{
 link.disabled=true;error.textContent='';
 try{
 if(W().getActive()?.id!==key)throw Error('O acervo mudou. Reabra a Galeria.');
 await change(key,v=>{if(!v.photos.some(x=>x.id===publicId&&x.existing===photo.file))v.photos.push({id:publicId,existing:photo.file,filename:photo.file,group:!!group?.checked,requiresTree:!result.personPublished,uid:crypto.randomUUID(),name})});
 pending.add(photo.file);render();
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
function decorate(id){if(!ready)return;const area=P.querySelector('.person-header .edit-actions');if(!area||area.querySelector('.atlas-publisher-actions'))return;
 const div=el('div',undefined,'atlas-publisher-actions');div.append(button('Biografia do portal',()=>person(id,'bio')),button('Galeria do portal',()=>gallery(id)));area.append(div)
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
async function publishing(){
 if(opening)return;opening=true;
 try{
 const status=await api('status',{});if(!status.pending)pendingSnapshot=null;else if(!pendingSnapshot){diagnostic();return}
 const {a,count}=await ensureIdentities(),key=a.id;let drafts=await read(key);const chosen=new Set([...drafts.bios,...drafts.photos].map(x=>x.uid));
 W().dialog('Publicar no Endogamia Barbalhense',(box,error,d)=>{
 const content=el('div'),output=el('div'),actions=el('div',undefined,'edit-actions');error.style.whiteSpace='pre-wrap';
 box.append(el('p','Acervo: '+a.name+' · o GEDCOM mestre nunca será enviado ao GitHub.','edit-muted'));
 if(count)box.append(el('p',count+' identificador(es) Atlas atribuído(s) automaticamente e gravado(s) no acervo local.','edit-muted'));
 box.append(button('Baixar GEDCOM mestre atualizado',()=>{const now=active();if(now.id===key)W().download(now.bytes,now.name.replace(/\.ged(com)?$/i,'')+'-Atlas.ged')}));
 box.append(el('p','Guarde essa versão como mestre para preservar os novos identificadores.','edit-muted'),content,output,actions,error);
 const tree=el('input');tree.type='checkbox';tree.checked=(!drafts.bios.length&&!drafts.photos.length)||drafts.photos.some(x=>x.requiresTree);
 const l=el('label','Atualizar a árvore pública usando o GEDCOM atual','edit-field');l.prepend(tree);content.append(l);
 const list=el('div');content.append(list);
 const picked=v=>({key:v.key,bios:v.bios.filter(x=>chosen.has(x.uid)),photos:v.photos.filter(x=>chosen.has(x.uid))});
 const signature=v=>JSON.stringify(v);
 const selectionNotice=el('p','','edit-muted');
 const invalidate=()=>{if(pendingSnapshot)return;output.replaceChildren();selectionNotice.textContent='Selecione os rascunhos e gere uma nova prévia.'};
 const selectionBar=el('div',undefined,'edit-actions');
 selectionBar.append(button('Selecionar todos',()=>{for(const x of [...drafts.bios,...drafts.photos])chosen.add(x.uid);render();invalidate()}),button('Desmarcar todos',()=>{chosen.clear();render();invalidate()}));
 content.insertBefore(selectionBar,list);content.insertBefore(selectionNotice,list);
 box.append(el('p','Somente os itens marcados entram no lote. Os demais rascunhos continuam salvos. A árvore pública é uma opção independente.','edit-muted'));
 function render(){
 const current=picked(drafts);
 list.replaceChildren(el('p','Selecionados: '+current.bios.length+'/'+drafts.bios.length+' biografia(s) · '+current.photos.length+'/'+drafts.photos.length+' foto(s).'));
 for(const [type,items] of [['bios',drafts.bios],['photos',drafts.photos]])for(const item of items){
 const row=el('div',undefined,'edit-actions'),label=el('label',(type==='bios'?'Biografia: ':item.existing?'Vincular foto: ':'Nova foto: ')+item.name+(item.filename?' — '+item.filename:''));
 const pick=el('input');pick.type='checkbox';pick.checked=chosen.has(item.uid);pick.onchange=()=>{if(pick.checked)chosen.add(item.uid);else chosen.delete(item.uid);render();invalidate()};label.prepend(pick);row.append(label);
 if(item.requiresTree)row.append(el('small','Requer atualização da árvore pública.','edit-muted'));
 row.append(button('Remover rascunho',async()=>{if(!confirm('Descartar apenas este rascunho local?'))return;try{await change(key,v=>{v[type]=v[type].filter(x=>x.uid!==item.uid)});chosen.delete(item.uid);drafts=await read(key);render();invalidate()}catch(e){error.textContent=e.message}}));list.append(row)
 }}
 render();
 let busy=false;
 function setBusy(on){busy=on;for(const b of box.querySelectorAll('button,input'))b.disabled=on}
 d.addEventListener('cancel',preventCancel);
 function preventCancel(e){if(busy)e.preventDefault()}
 async function finish(r,snapshot){
 output.replaceChildren(el('p',r.message));
 if(r.pending){pendingSnapshot={key,snapshot};output.append(button('Repetir envio',async()=>{if(busy)return;setBusy(true);try{await finish(await api('retry',{}),snapshot)}catch(e){error.textContent=e.message}finally{setBusy(false)}}));return}
 if(r.published){pendingSnapshot=null;const uids=new Set([...snapshot.bios,...snapshot.photos].map(x=>x.uid));await change(key,v=>{v.bios=v.bios.filter(x=>!uids.has(x.uid));v.photos=v.photos.filter(x=>!uids.has(x.uid))});drafts=await read(key);render();output.append(el('p','Commit: '+r.commit.slice(0,12)));const link=el('a','Abrir portal');link.href='https://www.endogamiabarbalhense.com.br/';link.target='_blank';link.rel='noopener noreferrer';output.append(link)}
 }
 actions.append(button('Gerar prévia',async()=>{
 if(busy)return;if(pendingSnapshot){error.textContent='Repita o envio pendente primeiro.';return}setBusy(true);error.textContent='';output.replaceChildren(el('p','Validando acervo e sincronizando a cópia local…'));
 try{
 const current=active();if(current.id!==key)throw Error('O acervo mudou. Reabra a publicação.');
 const allDrafts=await read(key),snapshot=picked(allDrafts),revision=current.revision,updateTree=tree.checked;
 if(!updateTree&&!snapshot.bios.length&&!snapshot.photos.length)throw Error('Selecione ao menos um rascunho ou a atualização da árvore.');
 if(snapshot.bios.length>100||snapshot.photos.length>20)throw Error('O lote aceita até 100 biografias e 20 fotos/vínculos. Desmarque os excedentes.');
 if(!updateTree&&snapshot.photos.some(x=>x.requiresTree))throw Error('Um item selecionado requer a árvore pública. Marque a atualização ou desmarque o item.');
 const result=await api('preview',{gedcom:AtlasAdvanced.encode64(current.bytes),updateTree,bios:snapshot.bios,photos:snapshot.photos});
 output.replaceChildren();if(result.unchanged){output.append(el('p',result.message));return}
 const s=result.summary;output.append(el('h3','Revisão antes do envio'),el('p',result.tree?'Árvore: '+s.old+' → '+s.new+' pessoas públicas; '+s.added+' novas, '+s.modified+' alteradas, '+s.removed+' removidas. Famílias: '+s.families_old+' → '+s.families_new+'.':'A árvore pública não será alterada.'));
 for(const item of result.items)output.append(el('p',item));
 for(const item of snapshot.bios){const details=el('details'),summary=el('summary','Revisar texto: '+item.name),pre=el('pre',item.text);pre.style.whiteSpace='pre-wrap';details.append(summary,pre);output.append(details)}
 for(const item of snapshot.photos){const details=el('details'),summary=el('summary','Revisar foto: '+item.name),img=el('img');img.src=item.existing?'/api/gallery-image/'+encodeURIComponent(item.existing):'data:'+( ['image/jpeg','image/png','image/webp'].includes(item.mime)?item.mime:'image/jpeg')+';base64,'+item.data;img.alt='Foto a publicar';img.style.maxWidth='100%';img.style.maxHeight='240px';details.append(summary,img);if(item.existing)details.append(el('p','Vínculo com arquivo existente; sem novo upload.'+(item.group?' Classificar como foto de grupo.':'')));else details.append(el('p',item.caption),el('p',item.credit));output.append(details)}

 output.append(el('p','Arquivos autorizados: '+result.files.join(', '),'edit-muted'));
 const review=el('label',' Conferi o conteúdo selecionado, inclusive nomes de terceiros, legendas e fotografias, e autorizo sua divulgação pública.','edit-field'),accepted=el('input');accepted.type='checkbox';review.prepend(accepted);output.append(review);
 let removal=null;
 if(result.tree&&s.removed>0){const warning=el('label',' Confirmo a retirada de '+s.removed+' registro(s) do catálogo público.','edit-field');removal=el('input');removal.type='checkbox';warning.prepend(removal);output.append(el('p','Atenção: a árvore ficará com registros removidos. Confira se este é o GEDCOM mestre correto.','edit-error'),warning)}
 const confirmBtn=button('Confirmar e publicar',async()=>{if(busy)return;error.textContent='';try{
 const now=active(),fresh=await read(key);
 if(now.id!==key||now.revision!==revision||tree.checked!==updateTree||signature(fresh)!==signature(allDrafts)||signature(picked(fresh))!==signature(snapshot))throw Error('O acervo, os rascunhos ou a seleção mudaram. Gere outra prévia.');
 if(!accepted.checked||(removal&&!removal.checked))throw Error('Confirme a revisão de privacidade e, se houver, a retirada de registros.');
 if(!confirm('Confirma publicar estes dados e imagens na internet?'))return;
 setBusy(true);await finish(await api('publish',{plan:result.plan}),snapshot);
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
 try{const response=await fetch('/api/session',{cache:'no-store'});if(!response.ok)return;token=(await response.json()).token;if(!token)return;ready=true;b.hidden=false;b.onclick=publishing;const check=button('Administração',diagnostic);check.id='atlas-publication-diagnosis';b.insertAdjacentElement('afterend',check);const g=document.getElementById('atlas-gallery');if(g){g.hidden=false;g.onclick=()=>gallery(selected)}if(typeof selected!=='undefined'&&selected)decorate(selected)}catch{}
}
return {init,decorate};
})();
