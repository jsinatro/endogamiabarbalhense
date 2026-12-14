'use strict';
const AtlasAdvanced=(()=>{
const W=AtlasWorkspace,{el,dialog,field,submit,values,change,download}=W;
function factEditor(id,item=null){
 if(typeof AtlasRecordUI!=='undefined'){const d=AtlasEdit.parse(decodeAtlasGedcom(activeBytes)),e=item?AtlasRecords.events(d).find(e=>e.record===id&&e.index===item.index):null;if(!item||e){AtlasRecordUI.eventForm(id,e);return}}
 dialog(item?'Editar fato':'Adicionar fato',(box,error,d)=>{
  const form=el('form'),tag=field(form,'Tipo de fato','tag',item?.tag||'RESI','select',Object.entries(AtlasEdit.factTypes));
  if(item)tag.disabled=true;
  field(form,'Tipo personalizado (se aplicável)','type',item?.type||'');
  field(form,'Descrição / valor','value',item?.value||'');
  field(form,'Data (formato GEDCOM)','date',item?.date||'');
  field(form,'Local','place',item?.place||'');
  submit(form,box,error,d,()=>change(item?'Edição de fato':'Inclusão de fato',doc=>AtlasEdit.editFact(doc,id,item?.index??'',{...values(form),tag:tag.value})));
 });
}
function manageFacts(id){
 dialog('Fatos da pessoa',(box,error,d)=>{
  box.append(el('p','Nascimento e falecimento são editados em Editar pessoa.','edit-muted'),error);
  const add=el('button','Adicionar fato','tool-btn');add.onclick=()=>{d.close();factEditor(id)};box.append(add);
  for(const item of AtlasEdit.facts(decodeAtlasGedcom(activeBytes),id)){
   const row=el('div',undefined,'edit-list');row.append(el('strong',item.label),el('small',[item.value,item.date,item.place].filter(Boolean).join(' · ')));
   const edit=el('button','Editar','tool-btn'),remove=el('button','Remover','tool-btn');edit.onclick=()=>{d.close();factEditor(id,item)};
   remove.onclick=async()=>{if(!confirm('Remover este fato e seus detalhes? A versão anterior ficará no histórico.'))return;remove.disabled=true;try{await change('Remoção de fato',doc=>AtlasEdit.removeFact(doc,id,item.index,item.tag));d.close()}catch(e){error.textContent=e.message;remove.disabled=false}};
   row.append(edit,remove);box.append(row);
  }
 });
}
function manageLinks(id){AtlasPersonUI.correctLinks(id)}
const mediaTypes={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','application/pdf':'pdf'};
const maxFile=10*1024*1024,maxMedia=50*1024*1024;
function validMedia(mime,bytes){
 const b=new Uint8Array(bytes),ascii=(offset,s)=>[...s].every((x,i)=>b[offset+i]===x.charCodeAt(0));
 return mime==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:mime==='image/png'?b[0]===137&&ascii(1,'PNG\r\n')&&b[6]===26&&b[7]===10:mime==='image/webp'?ascii(0,'RIFF')&&ascii(8,'WEBP'):mime==='image/gif'?ascii(0,'GIF87a')||ascii(0,'GIF89a'):mime==='application/pdf'?ascii(0,'%PDF-'):false;
}
function attach(id){
 dialog('Adicionar fotografia ou documento',(box,error,d)=>{
  box.append(el('p','JPG, PNG, WebP, GIF ou PDF até 10 MB. Limite de 50 MB de anexos por coleção. O arquivo GEDCOM sozinho não contém os anexos.','edit-muted'));
  const form=el('form'),f=field(form,'Arquivo','file','','file');f.accept=Object.keys(mediaTypes).join(',');f.required=true;field(form,'Título ou legenda','title');
  submit(form,box,error,d,async()=>{
   const file=f.files[0];if(!file||!Object.hasOwn(mediaTypes,file.type)||!file.size||file.size>maxFile)throw Error('Selecione um arquivo de tipo e tamanho permitido.');
   if((W.getActive()?.media||[]).reduce((s,x)=>s+x.bytes.byteLength,0)+file.size>maxMedia)throw Error('Limite de anexos da coleção atingido.');
   const bytes=await file.arrayBuffer();if(!validMedia(file.type,bytes))throw Error('O conteúdo não corresponde ao tipo informado.');
   const key=crypto.randomUUID(),path='media/'+key+'.'+mediaTypes[file.type],title=values(form).title||file.name.slice(0,150);
   await change('Anexo incluído',doc=>AtlasEdit.addMedia(doc,id,path,title,file.type),[{path,title,mime:file.type,bytes}]);
  },'Salvar anexo');
 });
}
function showMedia(id){
 dialog('Fotografias e documentos',(box,error,d)=>{
  box.append(el('p','Anexos locais desta pessoa. Referências externas do GEDCOM não são abertas automaticamente.','edit-muted'),error);
  const add=el('button','Adicionar fotografia ou documento','tool-btn');add.onclick=()=>{d.close();attach(id)};box.append(add);
  const paths=new Set((people[id]?.mediaItems||[]).flatMap(x=>x.files)),list=(W.getActive()?.media||[]).filter(x=>paths.has(x.path)),urls=[];
  if(!list.length)box.append(el('p','Nenhum arquivo local anexado.'));
  d.addEventListener('close',()=>urls.forEach(url=>URL.revokeObjectURL(url)),{once:true});
  for(const item of list){
   const row=el('div',undefined,'edit-list');row.append(el('strong',item.title),el('small',Math.ceil(item.bytes.byteLength/1024)+' KB · '+item.mime));
   if(item.mime.startsWith('image/')){const url=URL.createObjectURL(new Blob([item.bytes],{type:item.mime}));urls.push(url);const img=el('img');img.src=url;img.alt=item.title;img.loading='lazy';img.className='atlas-media-thumb';row.append(img)}
   const dl=el('button','Baixar arquivo','tool-btn');dl.onclick=()=>download(item.bytes,item.path.split('/').pop());row.append(dl);box.append(row);
  }
 });
}
function encode64(bytes){const a=new Uint8Array(bytes);let out='';for(let i=0;i<a.length;i+=24576)out+=btoa(String.fromCharCode(...a.subarray(i,i+24576)));return out}
function decode64(s,limit){if(typeof s!=='string'||s.length>Math.ceil(limit/3)*4+4||!/^[A-Za-z0-9+/]*={0,2}$/.test(s))throw Error('Dados de backup inválidos ou grandes demais.');const out=Uint8Array.from(atob(s),x=>x.charCodeAt(0));if(out.byteLength>limit)throw Error('Limite excedido.');return out.buffer}
async function backup(item){
 if(!item)throw Error('Importe ou salve uma árvore primeiro.');
 if(item.bytes.byteLength>20*1024*1024||item.original.byteLength>20*1024*1024)throw Error('GEDCOM grande demais para este formato de backup.');
 const content={format:'NTA-ATLAS-BACKUP',version:1,name:item.name,demo:item.demo,gedcom:encode64(item.bytes),original:encode64(item.original),media:(item.media||[]).map(x=>({path:x.path,title:x.title,mime:x.mime,data:encode64(x.bytes)}))};
 download(new TextEncoder().encode(JSON.stringify(content)),item.name.replace(/\.(ged|gedcom)$/i,'')+'.nta.json');
}
async function restoreBackup(file){
 if(!file||file.size>130*1024*1024)throw Error('Selecione um backup de até 130 MB.');
 const x=JSON.parse(await file.text());if(x.format!=='NTA-ATLAS-BACKUP'||x.version!==1||typeof x.name!=='string'||!Array.isArray(x.media))throw Error('Formato de backup não reconhecido.');
 const bytes=decode64(x.gedcom,20*1024*1024),original=decode64(x.original,20*1024*1024);parseAtlasGedcom(decodeAtlasGedcom(bytes));parseAtlasGedcom(decodeAtlasGedcom(original));
 const paths=new Set();let total=0;
 const media=x.media.map(m=>{
  if(!Object.hasOwn(mediaTypes,m.mime)||!new RegExp('^media/[A-Za-z0-9_-]+\\.'+mediaTypes[m.mime]+'$').test(m.path)||paths.has(m.path)||typeof m.title!=='string')throw Error('Anexo inválido.');
  paths.add(m.path);const bytes=decode64(m.data,maxFile);total+=bytes.byteLength;if(total>maxMedia||!validMedia(m.mime,bytes))throw Error('Anexo inválido ou limite excedido.');return {path:m.path,title:m.title.slice(0,200),mime:m.mime,bytes};
 });
 const item={...W.fresh(bytes,x.name.slice(0,200),!!x.demo),original,media};await W.write(item);++loadTicket;W.display(item);
}
function backupDialog(){
 dialog('Backup e recuperação',(box,error,d)=>{
  box.append(el('p','O backup inclui o GEDCOM atual, o original e os anexos locais. O histórico das 15 versões não integra este pacote. Importar cria outra coleção. O backup não é criptografado.','edit-muted'),error);
  const b=el('button','Baixar backup completo','tool-btn');b.disabled=!W.getActive();b.onclick=async()=>{try{await backup(W.getActive())}catch(e){error.textContent=e.message}};box.append(b);const auto=el('button','Checkpoints automáticos','tool-btn');auto.onclick=()=>{d.close();AtlasPreserve.dialog()};box.append(auto);
  const form=el('form'),f=field(form,'Restaurar arquivo .nta.json','backup','','file');f.accept='.json';f.required=true;
  submit(form,box,error,d,()=>restoreBackup(f.files[0]),'Importar como nova árvore');
 });
}
function decorate(id){
 const actions=P.querySelector('.edit-actions');
 const buttons=[['Fatos',()=>manageFacts(id)],['Corrigir vínculos',()=>manageLinks(id)],['Fotos e documentos',()=>showMedia(id)]];
 if(actions)for(const [label,action] of buttons){const b=el('button',label,'tool-btn');b.type='button';b.onclick=action;actions.append(b)}
 for(const [section,label,action] of [['timeline','Gerenciar fatos',()=>manageFacts(id)],['family','Corrigir vínculos',()=>manageLinks(id)],['memories','Fotografias e documentos',()=>showMedia(id)]]){const target=P.querySelector('[data-fs-section='+section+']');if(!target)continue;const b=el('button',label,'tool-btn');b.type='button';b.onclick=action;target.insertBefore(b,target.children[1]||null)}
}
function init(){document.getElementById('workspace-backup').onclick=backupDialog;document.getElementById('fs-backup').onclick=backupDialog;}
return {backup,init,decorate,validMedia,encode64,decode64,attach,showMedia};
})();