'use strict';
const AtlasSourceUI=(()=>{
const W=AtlasWorkspace,{el,dialog,field,submit,values,change,download}=W;
const doc=()=>AtlasEdit.parse(decodeAtlasGedcom(activeBytes));
function btn(label,action){const b=el('button',label,'tool-btn');b.type='button';b.onclick=action;return b}
function guarded(bytes,action){if(activeBytes!==bytes)throw Error('A coleção mudou. Abra a ferramenta novamente.');return action()}
function sourceForm(id=null){const bytes=activeBytes;dialog(id?'Editar fonte':'Cadastrar fonte',(box,error,d)=>{
 const s=id?AtlasSources.details(doc(),id):{},form=el('form');box.append(el('p','A fonte é compartilhada dentro desta coleção. Editar o título ou a transcrição geral atualiza todas as referências vinculadas.','edit-muted'));
 field(form,'Título da fonte','title',s.title||'','textarea').required=true;field(form,'Autor ou instituição','author',s.author||'');field(form,'Publicação / localização do acervo','publication',s.publication||'','textarea');field(form,'Abreviatura','abbr',s.abbr||'');field(form,'Transcrição geral da fonte','text',s.text||'','textarea').maxLength=12000;
 submit(form,box,error,d,()=>guarded(bytes,()=>change(id?'Editar fonte '+id:'Cadastrar fonte',x=>{AtlasSources.saveSource(x,id,values(form));return selected})));
 })}
function nameFor(id){if(people[id])return people[id].name+' · '+id;const f=Object.values(people).flatMap(p=>p.unions||[]).find(f=>f.id===id);return 'Família '+id+(f?' · '+f.parents.map(k=>people[k]?.name||k).join(' + '):'')}
function newCitationSource(id,targetKey=null){
 const bytes=activeBytes;dialog('Cadastrar e vincular fonte',(box,error,d)=>{
  const data=doc(),form=el('form');
  box.append(el('p','Cadastre a fonte uma vez e vincule a referência ao evento ou à pessoa na mesma operação.','edit-muted'));
  const target=field(form,'Evento ou registro','target',targetKey||'record','select',AtlasSources.targets(data,id).map(t=>[t.key,t.label]));if(targetKey!==null)target.disabled=true;
  field(form,'Título da fonte','title','','textarea').required=true;field(form,'Autor, paróquia ou instituição','author');field(form,'Publicação / localização do acervo','publication','','textarea');
  field(form,'Página, folha, assento ou referência','page','','textarea');field(form,'Transcrição do trecho que comprova o fato','text','','textarea').maxLength=12000;
  field(form,'Qualidade da evidência','quality','','select',[['','Não avaliada'],['0','0 — Questionável'],['1','1 — Baixa'],['2','2 — Evidência secundária'],['3','3 — Evidência direta']]);
  submit(form,box,error,d,()=>guarded(bytes,()=>{const v=values(form);if(AtlasSources.catalog(data).some(s=>AtlasSources.normalize(s.title)===AtlasSources.normalize(v.title))&&!confirm('Já há uma fonte com este título. Você deseja cadastrar outra fonte em vez de reutilizar a existente?'))throw Error('Use Vincular fonte existente.');return change('Cadastrar e vincular fonte',x=>{const sid=AtlasSources.saveSource(x,null,{title:v.title,author:v.author,publication:v.publication});AtlasSources.saveCitation(x,id,target.value,sid,v);return selected})}),'Salvar fonte e citação');
 })
}
function citationForm(id,item=null,targetKey=null){
 const bytes=activeBytes;dialog(item?'Editar citação':'Vincular fonte',(box,error,d)=>{
 const data=doc(),catalog=AtlasSources.catalog(data),form=el('form');
 if(!item&&!catalog.length){box.append(el('p','Ainda não há fontes nesta coleção.'),btn('Cadastrar e vincular fonte',()=>{d.close();newCitationSource(id,targetKey)}));return}
 const target=field(form,'Evento ou registro','target',item?.target||targetKey||'record','select',AtlasSources.targets(data,id).map(t=>[t.key,t.label]));if(item||targetKey!==null)target.disabled=true;
 const search=field(form,'Filtrar fontes pelo título ou ID','search','');const source=field(form,'Fonte existente','source',item?.sourceId||'','select',[]);
 function options(){const q=AtlasSources.normalize(search.value),old=source.value;source.replaceChildren(new Option('Selecione uma fonte',''));for(const s of catalog.filter(s=>AtlasSources.normalize([s.title,s.author,s.id].join(' ')).includes(q)))source.add(new Option((s.title||'Sem título')+' · '+s.id,s.id));if(item&&!catalog.some(s=>s.id===item.sourceId))source.add(new Option(item.inline||item.sourceId||'Citação textual existente',item.sourceId));source.value=item?item.sourceId:old}
 options();search.oninput=options;if(item){source.disabled=true;search.disabled=true}else source.required=true;
 field(form,'Página, folha, assento ou referência','page',item?.page||'','textarea');const quality=field(form,'Qualidade da evidência','quality',item?.quality||'','select',[['','Não avaliada'],['0','0 — Questionável'],['1','1 — Baixa'],['2','2 — Evidência secundária'],['3','3 — Evidência direta']]);if(item?.quality&&!['0','1','2','3'].includes(item.quality)){quality.add(new Option('Valor legado: '+item.quality,item.quality));quality.value=item.quality}field(form,'Transcrição deste trecho','text',item?.text||'','textarea').maxLength=12000;
 submit(form,box,error,d,()=>guarded(bytes,()=>change(item?'Editar citação':'Vincular fonte existente',x=>{AtlasSources.saveCitation(x,id,target.value,source.value,values(form),item?.index??null);return selected})));
 })}
function manage(id,targetKey=null){
 const bytes=activeBytes;dialog('Fontes e citações',(box,error,d)=>{
 const p=people[id],data=doc(),familyIds=[...new Set([...(p?.parentFamilies||[]),...(p?.unions||[])].map(x=>x.id).filter(Boolean))],ids=targetKey===null?[id,...familyIds]:[id];
 const names=new Map(AtlasSources.catalog(data).map(s=>[s.id,s.title]));
 box.append(el('p','Escolha a pessoa ou um núcleo familiar. Uma citação pode comprovar um evento específico, sem duplicar a fonte.','edit-muted'),error);
 for(const rid of ids){const section=el('section',undefined,'source-group');section.append(el('strong',nameFor(rid)),btn('Vincular fonte existente',()=>{d.close();citationForm(rid,null,targetKey)}),btn('Cadastrar e vincular fonte',()=>{d.close();newCitationSource(rid,targetKey)}));
 for(const c of AtlasSources.cites(data,rid).filter(c=>targetKey===null||c.target===targetKey)){const row=el('div',undefined,'edit-list');row.append(el('strong',names.get(c.sourceId)||c.inline||c.sourceId||'Fonte sem título'),el('small',c.context+(c.page?' · '+c.page:'')));if(c.text)row.append(el('p',c.text,'source-transcript'));if(c.sourceId)row.append(btn('Editar citação',()=>{d.close();citationForm(rid,c)}));else row.append(el('small','Citação textual legada preservada.'));row.append(btn('Desvincular',async()=>{if(!confirm('Remover apenas esta citação e seus detalhes? A fonte permanecerá na biblioteca.'))return;try{await guarded(bytes,()=>change('Desvincular citação',x=>{AtlasSources.removeCitation(x,rid,c.index);return selected}));d.close()}catch(e){error.textContent=e.message}}));section.append(row)}
 box.append(section)}
 })}
const mimeExt={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','application/pdf':'pdf'};
function attach(id){const bytes=activeBytes;dialog('Anexar documento à fonte',(box,error,d)=>{
 box.append(el('p','Anexos locais: até 10 MB por arquivo e 50 MB por coleção. Incluídos no backup completo do Atlas.','edit-muted'));
 const form=el('form'),file=field(form,'Documento ou fotografia','file','','file');file.accept=Object.keys(mimeExt).join(',');file.required=true;field(form,'Título do documento','title');
 submit(form,box,error,d,async()=>{const f=file.files[0];if(!f||!Object.hasOwn(mimeExt,f.type)||!f.size||f.size>10*1024*1024)throw Error('Arquivo inválido ou acima de 10 MB.');if((W.getActive()?.media||[]).reduce((s,m)=>s+m.bytes.byteLength,0)+f.size>50*1024*1024)throw Error('Limite de anexos da coleção atingido.');const buffer=await f.arrayBuffer();if(!AtlasAdvanced.validMedia(f.type,buffer))throw Error('Conteúdo não corresponde ao tipo indicado.');const path='media/'+crypto.randomUUID()+'.'+mimeExt[f.type],title=values(form).title||f.name.slice(0,150);await guarded(bytes,()=>change('Anexo documental '+id,x=>{AtlasSources.attach(x,id,path,title,f.type);return selected},[{path,title,mime:f.type,bytes:buffer}]))},'Salvar documento');
 })}
function view(id){dialog('Ficha da fonte',(box,error,d)=>{
 const data=doc(),s=AtlasSources.details(data,id),urls=[];
 box.append(el('h3',s.title||id),el('small','ID '+id),btn('Editar fonte',()=>{d.close();sourceForm(id)}),btn('Anexar documento',()=>{d.close();attach(id)}),btn('Vincular repositório',()=>{d.close();AtlasRecordUI.repositoryLink(id)}));
 for(const [label,val] of [['Autor',s.author],['Publicação / acervo',s.publication],['Abreviatura',s.abbr],['Repositórios',s.repositories.join(' · ')],['Transcrição geral',s.text]])if(val){box.append(el('strong',label),el('p',val,'source-transcript'))}
 for(const m of AtlasSources.media(data,id)){const item=(W.getActive()?.media||[]).find(x=>x.path===m.path),row=el('div',undefined,'edit-list');row.append(el('strong',m.title),el('small',m.path));if(item){if(item.mime.startsWith('image/')){const url=URL.createObjectURL(new Blob([item.bytes],{type:item.mime}));urls.push(url);const image=el('img');image.src=url;image.alt=m.title;image.className='atlas-media-thumb';row.append(image)}row.append(btn('Baixar documento',()=>download(item.bytes,item.path.split('/').pop())))}else row.append(el('small','Referência externa — arquivo não importado.'));box.append(row)}
 d.addEventListener('close',()=>urls.forEach(URL.revokeObjectURL),{once:true});
 const related=[];for(const r of data.records){if(!['INDI','FAM'].includes(r.tag)||!r.id)continue;for(const c of AtlasSources.cites(data,r.id,r))if(c.sourceId===id)related.push({id:r.id,context:c.context,page:c.page})}
 box.append(el('h3','Citações vinculadas · '+related.length));for(const c of related.slice(0,100)){const row=el('div',undefined,'edit-list');row.append(el('strong',nameFor(c.id)),el('small',c.context+(c.page?' · '+c.page:'')));if(people[c.id])row.append(btn('Abrir pessoa',()=>{d.close();showPerson(c.id)}));box.append(row)}if(related.length>100)box.append(el('small','Exibindo as primeiras 100 citações.'));
 })}
function library(){if(!activeBytes)return;dialog('Biblioteca de fontes',(box,error,d)=>{
 const data=doc(),items=AtlasSources.catalog(data),input=el('input'),list=el('div',undefined,'source-list'),status=el('small');input.type='search';input.placeholder='Título, autor ou ID';input.setAttribute('aria-label','Pesquisar fontes');box.append(el('p','Fontes compartilhadas apenas dentro da árvore aberta. Nenhum dado enviado ao servidor.','edit-muted'),btn('Cadastrar fonte',()=>{d.close();sourceForm()}),input,status,list,error);
 function render(){const q=AtlasSources.normalize(input.value),found=items.filter(s=>AtlasSources.normalize([s.title,s.author,s.publication,s.id].join(' ')).includes(q));status.textContent=found.length+' fonte(s) · exibindo até 100';list.replaceChildren();for(const s of found.slice(0,100)){const row=el('div',undefined,'edit-list');row.append(el('strong',s.title||'Fonte sem título'),el('small',s.id+' · '+s.count+' citação(ões)'+(s.author?' · '+s.author:'')),btn('Abrir fonte',()=>{d.close();view(s.id)}));list.append(row)}if(!found.length)list.append(el('p','Nenhuma fonte cadastrada ou encontrada.'))}input.oninput=render;render()
 })}
function decorate(id){const area=P.querySelector('.edit-actions'),section=P.querySelector('[data-fs-section=sources]');if(area){const old=[...area.querySelectorAll('button')].find(b=>b.textContent==='Adicionar fonte');if(old){old.textContent='Fontes e citações';old.onclick=()=>manage(id)}else area.append(btn('Fontes e citações',()=>manage(id)))}if(section){section.insertBefore(btn('Gerenciar citações',()=>manage(id)),section.children[1]||null);section.insertBefore(btn('Biblioteca de fontes',library),section.children[2]||null)}}
function init(){document.getElementById('workspace-sources').onclick=library;document.getElementById('fs-sources').onclick=library}
return {init,decorate,view,manage};
})();