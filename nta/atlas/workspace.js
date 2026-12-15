'use strict';
const AtlasWorkspace=(()=>{
let dbPromise,active=null,busy=false,unsavedDemo=true;const lastKey='nta-atlas-last-workspace-v1';
const newKey=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const getDB=()=>dbPromise??=new Promise((resolve,reject)=>{const req=indexedDB.open('nta-atlas-workspaces',1);req.onupgradeneeded=()=>req.result.createObjectStore('trees',{keyPath:'id'});req.onsuccess=()=>resolve(req.result);req.onerror=()=>{dbPromise=null;reject(req.error)};req.onblocked=()=>{dbPromise=null;reject(Error('Feche outras abas do Atlas para liberar o armazenamento.'))}});
async function readAll(){const db=await getDB();return new Promise((resolve,reject)=>{const req=db.transaction('trees').objectStore('trees').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function get(id){const db=await getDB();return new Promise((resolve,reject)=>{const req=db.transaction('trees').objectStore('trees').get(id);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)})}
async function write(item,expected=null){const db=await getDB();return new Promise((resolve,reject)=>{const tx=db.transaction('trees','readwrite'),store=tx.objectStore('trees'),q=store.get(item.id);let reason,previous;q.onsuccess=()=>{const old=q.result;previous=old;if(expected===null?!!old:old?.revision!==expected){reason=Error('Esta árvore foi alterada em outra aba. Abra a versão salva antes de continuar.');tx.abort();return}store.put(item)};tx.oncomplete=async()=>{try{if(typeof AtlasPreserve!=='undefined')await AtlasPreserve.automatic(item,previous)}finally{resolve(item)}};tx.onabort=()=>reject(reason||tx.error||Error('Não foi possível gravar a coleção.'));tx.onerror=()=>reject(tx.error)})}
function remember(id){try{if(id)localStorage.setItem(lastKey,id);else localStorage.removeItem(lastKey)}catch{}}
function last(){try{return localStorage.getItem(lastKey)}catch{return null}}
function status(msg,error=false){const el=document.getElementById('workspace-status');if(el){el.textContent=msg;el.dataset.error=String(error)}}
function bind(item,demo=true){active=item;unsavedDemo=item?item.demo:demo;remember(item?.id);status(item?'Salvo neste navegador · '+item.name+' · v'+item.revision:demo?'Demonstração fictícia · nenhuma alteração salva':'Coleção ainda não salva neste navegador',!item&&!demo);if(typeof AtlasCloud!=='undefined')AtlasCloud.schedule()}
function fresh(bytes,name,demo){return {id:newKey(),name,demo,bytes,original:bytes,revision:1,updated:Date.now(),history:[],media:[]}}
async function importTree(bytes,name){const item=fresh(bytes,name,false);await write(item);return item}
function display(item,person){const raw=parseAtlasGedcom(decodeAtlasGedcom(item.bytes));bind(item);loadDataset(raw,item.bytes,item.name,item.demo?'Demonstração fictícia salva':'Árvore local salva',person);status('Salvo neste navegador · '+item.name+' · v'+item.revision)}
async function start(initialId){try{const id=last(),item=id?await get(id):null;if(item){display(item,initialId);return}}catch(e){status('Armazenamento indisponível: '+e.message,true)}await openDemo(initialId)}
const oldSnapshot=(item,label)=>({bytes:item.bytes,revision:item.revision,at:Date.now(),label});
async function change(label,operation,attachments=[]){if(busy||!activeBytes)throw Error('Aguarde a operação atual.');busy=true;const before=active,bytes=activeBytes,ticket=loadTicket,person=selected;try{const doc=AtlasEdit.parse(decodeAtlasGedcom(bytes));const newPerson=operation(doc)||person;const text=AtlasEdit.utf8(doc),nextBytes=new TextEncoder().encode(text).buffer;const raw=parseAtlasGedcom(text);const base=before||fresh(bytes,activeFilename,unsavedDemo);const next={...base,media:[...(base.media||[]),...attachments],bytes:nextBytes,revision:base.revision+1,updated:Date.now(),history:[oldSnapshot(base,'Antes: '+label),...base.history].slice(0,15)};await write(next,before?.revision??null);if(ticket!==loadTicket||active!==before||activeBytes!==bytes)return;const root=fsRoot;bind(next);people=raw.individuals;visiblePeople=Object.values(people).sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));activeBytes=nextBytes;activeFilename=next.name;$('#total').textContent=raw.meta.totalIndividuals.toLocaleString('pt-BR');$('#families').textContent=raw.meta.totalFamilies.toLocaleString('pt-BR');$('#ged-source').textContent=(next.demo?'Demonstração fictícia salva':'Árvore local salva')+' · '+raw.meta.totalIndividuals+' pessoas';if(root&&people[root])fsRoot=root;else fsRoot=newPerson;showPerson(newPerson);feedback('Alteração gravada na coleção local. Exporte o GEDCOM para backup.');return next}finally{busy=false}}
// A Nexo return replaces only the active revision, retaining its identity, original and local media.
async function incorporateNexo(exchange){
 if(busy||!active||!activeBytes)throw Error('Abra e salve a árvore mestre primeiro.');
 busy=true;const before=active,bytes=activeBytes,ticket=loadTicket,person=selected;
 try{
  await NTANexoTransfer.verify(Crivo,exchange,before);
  if(active!==before||activeBytes!==bytes||loadTicket!==ticket)throw Error('A árvore mudou durante a conferência.');
  const doc=AtlasEdit.parse(NTANexoTransfer.decode(exchange.result)),text=AtlasEdit.utf8(doc),nextBytes=new TextEncoder().encode(text).buffer;
  parseAtlasGedcom(text);
  const next={...before,bytes:nextBytes,revision:before.revision+1,updated:Date.now(),history:[oldSnapshot(before,'Antes da incorporação Nexo'),...before.history].slice(0,15)};
  await write(next,before.revision);
  if(active===before&&activeBytes===bytes&&loadTicket===ticket){++loadTicket;display(next,person);feedback('Ramo incorporado. A versão anterior permanece no histórico.');}
  return next;
 }finally{busy=false}
}
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function dialog(title,build){const d=el('dialog',undefined,'atlas-editor');d.setAttribute('aria-label',title);const box=el('div',undefined,'edit-body'),head=el('div',undefined,'edit-head');head.append(el('h2',title));const close=el('button','Fechar','tool-btn');close.type='button';close.onclick=()=>{if(!busy)d.close()};head.append(close);box.append(head);const error=el('p','','edit-error');error.setAttribute('role','alert');d.addEventListener('cancel',ev=>{if(busy)ev.preventDefault()});d.addEventListener('close',()=>d.remove(),{once:true});d.append(box);document.body.append(d);build(box,error,d);d.showModal();return d}
function field(form,label,name,value='',type='text',opts=[]){const l=el('label',label,'edit-field'),input=type==='select'?el('select'):type==='textarea'?el('textarea'):el('input');input.name=name;if(type==='select'){for(const [v,t] of opts){const o=el('option',t);o.value=v;input.append(o)}input.value=value}else if(type==='checkbox'){input.type='checkbox';input.checked=!!value}else{if(type!=='textarea')input.type=type;input.value=value??'';if(type==='text')input.maxLength=200;if(type==='textarea'){input.maxLength=2000;input.rows=5}}l.append(input);form.append(l);return input}
function personFields(form,data={}){
 const n=AtlasPersonInput.splitName(data.name),identity=el('div',undefined,'atlas-person-fields'),vitals=el('div',undefined,'atlas-person-fields');
 identity.append(el('h3','Identificação'));
 field(identity,'Nome(s)','given',n.given).required=true;field(identity,'Sobrenome(s) — se conhecido','surname',n.surname);field(identity,'Sufixo (Júnior, Filho, Neto etc.) — opcional','suffix',n.suffix);
 field(identity,'Sexo registrado','sex',data.sex||'U','select',[['U','Não informado'],['M','Masculino'],['F','Feminino'],['X','Outro / X']]);
 field(identity,'ID FamilySearch — opcional','familySearchId',data.familySearchId||'');
 vitals.append(el('h3','Nascimento e falecimento'),el('p','Datas: 12/04/1875, abr 1875, 1875, cerca de 1875, antes de 1900 ou entre 1870 e 1880. Deixe o que não sabe em branco.','edit-muted'));
 field(vitals,'Data de nascimento','birthDate',AtlasPersonInput.dateDisplay(data.birthDate));field(vitals,'Local de nascimento','birthPlace',data.birthPlace||'');
 field(vitals,'Data de falecimento','deathDate',AtlasPersonInput.dateDisplay(data.deathDate));field(vitals,'Local de falecimento','deathPlace',data.deathPlace||'');field(vitals,'Falecimento registrado, mesmo sem data','deathRecorded',data.deathRecorded||false,'checkbox');
 form.append(identity,vitals);
}
function personValues(form,data={}){const v=values(form);return {...v,name:AtlasPersonInput.name(v.given,v.surname,v.suffix,data.name||''),birthDate:AtlasPersonInput.date(v.birthDate,data.birthDate||''),deathDate:AtlasPersonInput.date(v.deathDate,data.deathDate||'')}}
function values(form){const out=Object.fromEntries(new FormData(form));out.deathRecorded=form.elements.deathRecorded?.checked||false;return out}
function submit(form,box,error,d,action,label='Salvar alteração'){const btn=el('button',label,'tool-btn edit-primary');btn.type='submit';form.append(btn,error);box.append(form);form.onsubmit=async ev=>{ev.preventDefault();btn.disabled=true;error.textContent='';try{await action();d.close()}catch(e){error.textContent=e.message||String(e);btn.disabled=false}}}
function personEditor(id=null,focus='given'){
 if(!activeBytes)return;const bytes=activeBytes,data=id?AtlasEdit.fields(decodeAtlasGedcom(bytes),id):{};
 const dlg=dialog(id?'Editar pessoa — '+(people[id]?.name||id):'Cadastrar pessoa',(box,error,d)=>{
  box.append(el('p','Altere apenas o que deseja corrigir. Para fatos com várias versões, use a edição do evento na ficha. Os demais registros e fontes são preservados.','edit-muted'));
  const form=el('form');personFields(form,data);
  submit(form,box,error,d,()=>{if(bytes!==activeBytes)throw Error('A coleção mudou. Abra a ficha novamente.');const v=personValues(form,data);return change(id?'Edição de pessoa':'Cadastro de pessoa',doc=>id?AtlasEdit.updatePerson(doc,id,v):AtlasEdit.addPerson(doc,v))},id?'Salvar alterações':'Cadastrar pessoa');
 });dlg.querySelector('[name="'+focus+'"]')?.focus();return dlg;
}
function quickPersonEditor(id,kind){
 if(!activeBytes||!people[id]||!['name','sex'].includes(kind))return;
 const bytes=activeBytes,data=AtlasEdit.fields(decodeAtlasGedcom(bytes),id),n=AtlasPersonInput.splitName(data.name);
 return dialog((kind==='name'?'Editar nome':'Editar sexo registrado')+' — '+people[id].name,(box,error,d)=>{
  box.append(el('p','Somente este dado será alterado. Os outros eventos e fontes permanecem como estão.','edit-muted'));
  const form=el('form');
  if(kind==='name'){field(form,'Nome(s)','given',n.given).required=true;field(form,'Sobrenome(s)','surname',n.surname);field(form,'Sufixo — opcional','suffix',n.suffix)}
  else{const opts=[['U','Não informado'],['M','Masculino'],['F','Feminino'],['X','Outro / X']];if(!opts.some(x=>x[0]===data.sex))opts.push([data.sex,'Valor original: '+data.sex]);field(form,'Sexo registrado','sex',data.sex, 'select',opts)}
  submit(form,box,error,d,()=>{
   if(bytes!==activeBytes)throw Error('A coleção mudou. Abra a ficha novamente.');
   const v=values(form),next=kind==='name'?{...data,name:AtlasPersonInput.name(v.given,v.surname,v.suffix,data.name)}:{...data,sex:v.sex};
   if(next.name===data.name&&next.sex===data.sex)return;
   return change(kind==='name'?'Correção de nome':'Correção de sexo registrado',doc=>AtlasEdit.updateIdentity(doc,id,kind==='name'?{name:next.name}:{sex:next.sex}));
  },'Salvar alterações')
 })
}
function relationship(id,options={}){
 if(!activeBytes||!people[id])return;const bytes=activeBytes;
 const labels={father:'Pai',mother:'Mãe',partner:'Cônjuge / parceiro(a)',child:'Filho(a)',sibling:'Irmão(ã) da mesma família'};
 dialog(options.role?'Adicionar '+(labels[options.role]||'familiar')+' — '+people[id].name:'Adicionar familiar — '+people[id].name,(box,error,d)=>{
 box.append(el('p','Escolha o parentesco e procure primeiro uma pessoa já cadastrada. Nenhum vínculo existente será substituído.','edit-muted'));
 const form=el('form'),role=field(form,'Parentesco','role',options.role||'','select',[['','Escolha o parentesco'],...Object.entries(labels)]);role.required=true;
 const family=field(form,'Família em que será incluído o vínculo','family','','select'),slot=field(form,'Papel da pessoa nesta nova família','slot',people[id].sex==='F'?'WIFE':'HUSB','select',[['HUSB','Pai / cônjuge 1'],['WIFE','Mãe / cônjuge 2']]);
 const partner=field(form,'Papel do novo cônjuge','partner',people[id].sex==='F'?'HUSB':'WIFE','select',[['HUSB','Pai / cônjuge 1'],['WIFE','Mãe / cônjuge 2']]);
 const mode=field(form,'Quem será vinculado?','mode','existing','select',[['existing','Pessoa já cadastrada'],['new','Cadastrar nova pessoa']]);
 const search=field(form,'Buscar por nome, ID, ano ou local','query');search.placeholder='Ex.: Maria 1875 Barbalha';
 const target=field(form,'Selecionar pessoa','target','','select'),preview=el('div',undefined,'atlas-relative-preview');preview.setAttribute('aria-live','polite');form.append(preview);
 const searchModes=el('div',undefined,'atlas-relative-search-modes');searchModes.setAttribute('role','group');searchModes.setAttribute('aria-label','Como localizar a pessoa');
 let searchMode='name',fsIndex=null;const modeButtons=[];
 for(const [key,label] of [['name','Nome / dados'],['id','ID exato'],['recent','Recentes']]){
  const b=el('button',label,'tool-btn');b.type='button';modeButtons.push([key,b]);searchModes.append(b);
  b.onclick=()=>{searchMode=key;search.value='';target.value='';refreshSearch();if(key!=='recent')search.focus()};
 }
 search.parentElement.before(searchModes);
 const newFields=el('div',undefined,'atlas-relative-new');personFields(newFields,{});form.append(newFields);
 let families=[];
 function refreshFamily(preferred=''){
  if(!role.value){family.replaceChildren(new Option('Escolha o parentesco primeiro',''));family.disabled=true;refreshRoles();return}
  family.disabled=false;families=AtlasEdit.familyOptions(decodeAtlasGedcom(bytes),id,role.value);
  const usable=f=>role.value==='father'?!f.husband:role.value==='mother'?!f.wife:role.value==='partner'?!(f.husband&&f.wife):true;
  family.replaceChildren(new Option('Escolha a família…','__choose'));
  for(const f of families){const name=[f.husband,f.wife].filter(Boolean).map(k=>people[k]?.name||k).join(' + '),o=new Option((name||'Pais não informados')+' · '+f.id+(usable(f)?'':' · vínculo já preenchido'),f.id);o.disabled=!usable(f);family.add(o)}
  family.add(new Option(families.length?'Criar outra família (não alterar as existentes)':'Criar nova família',''));
  const available=families.filter(usable);
  if(preferred==='__new')family.value='';
  else if(preferred&&available.some(f=>f.id===preferred))family.value=preferred;
  else if(available.length===1)family.value=available[0].id;
  else if(families.length===0)family.value='';
  refreshRoles();
 }
 function refreshRoles(){
  const f=families.find(x=>x.id===family.value);slot.parentElement.hidden=!(role.value==='child'||role.value==='partner')||family.value!=='';
  partner.parentElement.hidden=role.value!=='partner'||family.value==='__choose';
  if(role.value==='partner'&&f)partner.value=f.husband?'WIFE':'HUSB';
  if(role.value==='partner'&&!f&&family.value==='')partner.value=slot.value==='HUSB'?'WIFE':'HUSB';
 }
 function showPreview(){preview.replaceChildren();const p=people[target.value];preview.hidden=!p||mode.value==='new';if(p){preview.append(el('strong',p.name),el('small',AtlasPersonInput.personText(p,people).slice(p.name.length+3)));const spouse=(p.spouseIds||[]).map(x=>people[x]?.name).filter(Boolean);if(spouse.length)preview.append(el('small','Cônjuges: '+spouse.join(' · ')));}}
 function refreshSearch(){
  const old=target.value,q=search.value.trim(),exact=q.replace(/^@|@$/g,'').toUpperCase();let list=[];
  for(const [key,b] of modeButtons)b.setAttribute('aria-pressed',String(searchMode===key));
  search.placeholder=searchMode==='id'?'Ex.: GDWY-NB4 ou I0012':'Ex.: Maria 1875 Barbalha';search.parentElement.hidden=mode.value==='new'||searchMode==='recent';
  if(searchMode==='recent')list=(typeof fsRecent!=='undefined'?fsRecent:[]).map(k=>people[k]).filter(p=>p&&p.id!==id);
  else if(searchMode==='id'&&exact){
   if(!fsIndex){fsIndex=new Map();try{for(const r of NexoBatch.parse(NTANexoTransfer.decode(bytes),'Pesquisa').records)if(r.type==='INDI'&&r.fs.length===1)fsIndex.set(r.id.replace(/^@|@$/g,''),r.fs[0])}catch{}}
   list=visiblePeople.filter(p=>p.id!==id&&(p.id.toUpperCase()===exact||fsIndex.get(p.id)?.toUpperCase()===exact));
  }else if(searchMode==='name'&&q)list=visiblePeople.filter(p=>p.id!==id&&AtlasPersonInput.matches(p,q,people));
  const hint=searchMode==='recent'?'Nenhuma pessoa recente':q?'Nenhuma pessoa encontrada':'Digite para procurar';
  target.replaceChildren(new Option(list.length?'Selecione uma pessoa ('+list.length+' encontrada(s))':hint,''));
  for(const p of list.slice(0,100))target.add(new Option(AtlasPersonInput.personText(p,people),p.id));
  if(list.slice(0,100).some(p=>p.id===old))target.value=old;
  else if(searchMode==='id'&&list.length===1)target.value=list[0].id;
  showPreview()
 }
 function refreshMode(){const isNew=mode.value==='new';newFields.hidden=!isNew;for(const input of newFields.querySelectorAll('input,select'))input.disabled=!isNew;searchModes.hidden=isNew;search.parentElement.hidden=isNew||searchMode==='recent';target.parentElement.hidden=isNew;target.required=!isNew;target.disabled=isNew;search.disabled=isNew;showPreview()}
 role.onchange=()=>refreshFamily();family.onchange=refreshRoles;slot.onchange=refreshRoles;search.oninput=refreshSearch;target.onchange=showPreview;mode.onchange=refreshMode;refreshFamily(options.familyId);refreshSearch();refreshMode();
 submit(form,box,error,d,()=>{
  if(bytes!==activeBytes)throw Error('A coleção mudou. Abra a ficha novamente.');
  const v=values(form);if(!v.role||v.family==='__choose')throw Error('Escolha o parentesco e a família.');
  let newData=null;if(v.mode==='new'){newData=personValues(form);const name=norm(newData.name.replace(/\//g,' ').replace(/\s+/g,' ').trim());const similar=visiblePeople.filter(p=>norm(p.name)===name);if(similar.length&&!confirm('Já existe(m) '+similar.length+' pessoa(s) com este nome. Você verificou que se trata de uma pessoa diferente?'))throw Error('Revise os resultados em Pessoa já cadastrada.');}
  return change('Inclusão de vínculo familiar',doc=>{const targetId=newData?AtlasEdit.addPerson(doc,newData):v.target;if(!targetId)throw Error('Selecione a pessoa.');AtlasEdit.relate(doc,id,targetId,v.role,v.family,v.slot,v.partner);return id});
 },'Salvar vínculo');
 });
}
function noteEditor(id){dialog('Adicionar nota',(box,error,d)=>{const form=el('form');field(form,'Nota ou memória','note','','textarea').required=true;submit(form,box,error,d,()=>change('Nota adicionada',doc=>{AtlasEdit.addNote(doc,id,values(form).note);return id}))})}
function sourceEditor(id){dialog('Adicionar fonte',(box,error,d)=>{const form=el('form');field(form,'Título da fonte','title').required=true;field(form,'Página, livro ou referência','page');submit(form,box,error,d,()=>change('Fonte adicionada',doc=>{const v=values(form);AtlasEdit.addSource(doc,id,v.title,v.page);return id}))})}
async function restore(item,snap){if(busy)throw Error('Aguarde.');busy=true;try{parseAtlasGedcom(decodeAtlasGedcom(snap.bytes));const next={...item,bytes:snap.bytes,revision:item.revision+1,updated:Date.now(),history:[oldSnapshot(item,'Antes da restauração'),...item.history].slice(0,15)};await write(next,item.revision);++loadTicket;display(next,selected)}finally{busy=false}}
function download(bytes,name){const url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'})),a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function library(){dialog('Minhas árvores neste navegador',(box,error,d)=>{box.append(el('p','As coleções ficam neste navegador, sem conta ou sincronização. Exporte backups: limpar os dados do site pode apagá-las.','edit-muted'));box.append(error);readAll().then(items=>{if(!d.open)return;if(!items.length)box.append(el('p','Nenhuma coleção salva. Importe um GEDCOM ou edite a demonstração.'));for(const item of items.sort((a,b)=>b.updated-a.updated)){const row=el('div',undefined,'edit-list');row.append(el('strong',(item.demo?'Exemplo · ':'')+item.name),el('small','Versão '+item.revision+' · '+new Date(item.updated).toLocaleString('pt-BR')));const open=el('button','Abrir','tool-btn');open.onclick=()=>{if(busy)return;try{++loadTicket;display(item);d.close()}catch(e){error.textContent=e.message}};const exp=el('button','Exportar','tool-btn');exp.onclick=()=>download(item.bytes,item.name);row.append(open,exp);box.append(row)}}).catch(e=>error.textContent=e.message)})}
function history(personId=null){dialog(personId?'Histórico da pessoa':'Histórico da coleção',(box,error,d)=>{const item=active;box.append(el('p','Até 15 versões anteriores, além do arquivo original. Restaurar cria nova versão e afeta toda a coleção.','edit-muted'),error);if(!item){box.append(el('p','Nenhuma alteração salva.'));return}let rows=[{bytes:item.original,label:'Arquivo original',revision:1},...item.history];if(personId){box.append(el('p','Filtro pelo registro individual, sem comparar alterações em registros familiares independentes.','edit-muted'));const ordered=[{bytes:item.bytes,revision:item.revision},...item.history],find=snap=>AtlasEdit.parse(decodeAtlasGedcom(snap.bytes)).records.find(r=>r.id===personId&&r.tag==='INDI')?.lines.join('\n')||'';try{const changed=new Set();for(let i=1;i<ordered.length;i++)if(find(ordered[i-1])!==find(ordered[i]))changed.add(ordered[i].revision);rows=rows.filter(x=>changed.has(x.revision)||x.label==='Arquivo original')}catch(e){error.textContent='Não foi possível comparar as versões: '+e.message;return}}
 const filter=el('input');filter.type='search';filter.placeholder='Filtrar por revisão ou descrição';filter.setAttribute('aria-label',filter.placeholder);const area=el('div');const dl=el('button','Exportar histórico CSV','tool-btn');dl.onclick=()=>download(new TextEncoder().encode(AtlasStudioModel.csv([['Revisão','Data','Descrição'],...rows.map(s=>[s.revision,s.at?new Date(s.at).toISOString():'',s.label])])),'historico-atlas.csv');box.append(filter,dl,area);
 function render(){area.replaceChildren();for(const snap of rows.filter(s=>String(s.revision).includes(filter.value)||norm(s.label).includes(norm(filter.value)))){const row=el('div',undefined,'edit-list');row.append(el('strong',snap.label),el('small','Versão '+snap.revision+(snap.at?' · '+new Date(snap.at).toLocaleString('pt-BR'):'')));const dl=el('button','Baixar GEDCOM','tool-btn'),res=el('button','Restaurar coleção','tool-btn');dl.onclick=()=>download(snap.bytes,'versao-'+snap.revision+'-'+item.name);res.onclick=async()=>{if(!confirm('Restaurar toda a coleção a esta versão? A atual ficará no histórico.'))return;res.disabled=true;try{await restore(item,snap);d.close()}catch(e){error.textContent=e.message;res.disabled=false}};row.append(dl,res);area.append(row)}}filter.oninput=render;render()})}
function decorate(id){const header=P.querySelector('.person-header>div:last-child');if(!header)return;const area=el('div',undefined,'edit-actions');for(const [label,action] of [['Editar pessoa',()=>personEditor(id)],['Adicionar familiar',()=>relationship(id)],['Adicionar nota',()=>noteEditor(id)],['Adicionar fonte',()=>sourceEditor(id)]]){const b=el('button',label,'tool-btn');b.type='button';b.onclick=action;area.append(b)}header.append(area)}
function init(){document.getElementById('workspace-library').onclick=library;document.getElementById('workspace-history').onclick=()=>history();document.getElementById('workspace-add').onclick=()=>personEditor();document.getElementById('fs-library').onclick=library;document.getElementById('fs-add').onclick=()=>personEditor();document.getElementById('fs-history').onclick=()=>history()}
return {history,start,bind,importTree,decorate,init,status,change,incorporateNexo,dialog,field,submit,values,el,download,readAll,write,fresh,display,personEditor,quickPersonEditor,relationship,getActive:()=>active,get,isBusy:()=>busy};
})();