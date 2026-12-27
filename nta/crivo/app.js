'use strict';
(()=>{
const C=Crivo,$=id=>document.getElementById(id),E=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const descriptions={'Pessoas':'Identidades, nomes, variantes e evidências de homonímia.','Parentescos':'Filiações, referências, ciclos e múltiplos caminhos de ascendência.','Famílias':'Uniões, registros repetidos e parentesco entre parceiros.','Eventos':'Datas, cronologia e natureza dos eventos.','Lugares':'Hierarquia, grafias e coordenadas — sem adivinhar localidades.','Fontes':'Fontes semelhantes, citações e menções individuais.'};
let geoNotes=[],doc=null,original='',filename='',analysis=null,queue=[],decisions={},history=[],redo=[],module='Pessoas',page=0,dbPromise=null,saveTimer=null,active=null,preview=null,visible=[],visibleGroups=[],groupPreview=null;
const status=s=>{$('status').textContent=s};
function theme(v){document.documentElement.dataset.theme=v;try{localStorage.setItem('nta-theme-v1',v)}catch{}}
try{theme(localStorage.getItem('nta-theme-v1')==='dark'?'dark':'light')}catch{theme('light')}
$('theme').onclick=()=>theme(document.documentElement.dataset.theme==='light'?'dark':'light');
function download(name,data,type='text/plain;charset=utf-8'){const a=document.createElement('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function db(){if(dbPromise)return dbPromise;dbPromise=new Promise((res,rej)=>{let req=indexedDB.open('crivo-local-v1',1);req.onupgradeneeded=()=>req.result.createObjectStore('sessions');req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error)});return dbPromise;}
function session(){return {format:'crivo-session-v1',filename,original,current:C.serialize(doc),queue,decisions,history,redo,geoNotes,module,page,size:$('page-size').value,filter:$('filter').value,query:$('query').value,view:$('view').value,priority:$('priority').value}}
async function persist(){if(!doc)return;try{const d=await db(),value=session();await new Promise((res,rej)=>{const t=d.transaction('sessions','readwrite');t.objectStore('sessions').put(value,'active');t.oncomplete=res;t.onerror=()=>rej(t.error)});}catch(e){status('Armazenamento local indisponível. Use Salvar sessão JSON para continuar depois. '+e.message);}}
function schedule(){clearTimeout(saveTimer);saveTimer=setTimeout(persist,350)}
function updateQueue(){analysis=C.audit(doc);const known=new Map(queue.map(c=>[c.key,c]));for(const c of analysis.cases)known.set(c.key,c);const live=new Set(analysis.cases.map(c=>c.key));queue=[...known.values()].filter(c=>live.has(c.key)||decisions[c.key]);}
function reset(text,name){doc=C.parse(text);original=text;filename=name;queue=[];decisions={};history=[];redo=[];geoNotes=[];module='Pessoas';page=0;updateQueue();$('filter').value='pending';$('query').value='';$('view').value='single';$('priority').value='all';render();schedule();status('Importação concluída. Original preservado na sessão; baixe uma cópia de segurança.');}
function stats(cases){let n=cases.length,done=0,later=0,ignored=0;for(const c of cases){const s=decisions[c.key]?.status;if(s==='later')later++;else if(s==='ignored')ignored++;else if(s)done++;}return {n,done,later,ignored,seen:done+later+ignored,pending:n-done-later-ignored,pct:n?Math.round((done+later+ignored)/n*100):100};}
function renderNav(){let html='';for(const m of C.MODS){const s=doc?stats(queue.filter(c=>c.module===m)):null;html+='<div><button data-module="'+E(m)+'" class="'+(m===module?'active':'')+'">'+E(m)+' <small>'+(s?s.pending:'—')+'</small></button><progress max="100" value="'+(s?s.pct:0)+'" aria-label="Progresso '+E(m)+'"></progress></div>'}$('modules').innerHTML=html;for(const b of $('modules').querySelectorAll('button'))b.onclick=()=>{module=b.dataset.module;page=0;if(!['Eventos','Lugares'].includes(module))$('view').value='single';render();schedule()};}
function label(id){const r=analysis.model.ix.get(id);return r?(r.tag==='INDI'?C.label(r)+' ('+id+')':id+' '+r.tag):id}
function list(a){return a.length?a.map(label).join(' · '):'Não informado'}
function nameDetails(r){const rows=C.nameProfile(r);return rows.length?'<details open><summary>Nomes registrados e tipos</summary><ul>'+rows.map(n=>'<li><b>'+E(n.kind)+'</b> · '+E(n.name)+(n.nick.length?' · Apelido: '+E(n.nick.join(' · ')):'')+(n.prefix?' · Título: '+E(n.prefix):'')+(n.suffix?' · Sufixo: '+E(n.suffix):'')+(n.given?' · Prenomes: '+E(n.given):'')+(n.surname?' · Sobrenome: '+E(n.surname):'')+(n.notes.length?' · Nota: '+E(n.notes.join(' · ')):'')+'</li>').join('')+'</ul><p class="small muted">Tipo não especificado não implica nome de nascimento ou de casamento.</p></details>':'';}
function person(id){const m=analysis.model,r=m.ix.get(id);if(!r)return '<article class="person">'+E(id)+' · referência indisponível</article>';
 let h='<article class="person"><small class="muted">'+E(r.tag+' '+id)+'</small><h3>'+E(r.tag==='INDI'?C.label(r):r.tag==='SOUR'?C.val(r,'TITL')||C.val(r,'AUTH')||id:id)+'</h3>';
 if(r.tag==='INDI'){const z=m.links.get(id);h+='<dl><dt>FamilySearch</dt><dd>'+E(C.fs(r).join(' · ')||'Não informado')+'</dd><dt>Sexo</dt><dd>'+E(C.val(r,'SEX')||'Não informado')+'</dd><dt>Variantes</dt><dd>'+E(C.names(r).join(' · '))+'</dd><dt>Pais</dt><dd>'+E(list([...z.parents]))+'</dd><dt>Cônjuges</dt><dd>'+E(list([...z.spouses]))+'</dd><dt>Filhos</dt><dd>'+E(list([...z.children]))+'</dd><dt>Filiação</dt><dd>'+E(z.origins.map(x=>x.fid+' '+(x.pedi||'não especificada')+' '+x.stat).join(' · ')||'—')+'</dd></dl>';}
 if(r.tag==='SOUR'){const uses=m.sourceUsage?.get(id)||[];h+='<dl><dt>Autor</dt><dd>'+E(C.val(r,'AUTH')||'—')+'</dd><dt>Publicação</dt><dd>'+E(C.val(r,'PUBL')||'—')+'</dd><dt>Citações</dt><dd>'+uses.length+'</dd></dl><details><summary>Onde esta fonte é citada ('+uses.length+')</summary><ul class="group-list">'+uses.map(u=>'<li>'+E(label(u.owner)+' · '+u.context+' · '+(u.page||'sem página')+(u.quality?' · QUAY '+u.quality:'')+(u.transcription?' · '+u.transcription:''))+'</li>').join('')+'</ul></details>';}
 if(r.tag==='FAM')h+='<dl><dt>Parceiros</dt><dd>'+E(list([...C.refs(r,'HUSB'),...C.refs(r,'WIFE')]))+'</dd><dt>Filhos</dt><dd>'+E(list(C.refs(r,'CHIL')))+'</dd></dl>';
 if(['INDI','FAM'].includes(r.tag))h+='<button class="small" data-editor="'+E(id)+'">Editar este registro</button>';
 if(r.tag==='INDI')h+=nameDetails(r);
 const ev=C.events(r);if(ev.length)h+='<details open><summary>Eventos ('+ev.length+')</summary><ul>'+ev.map(x=>'<li>'+E(x.tag+' · '+(x.date||'Sem data')+' · '+(x.place||'Sem local'))+'</li>').join('')+'</ul></details>';
 const src=C.documentEvidence(m,r);if(src.length)h+='<details><summary>Fontes ('+src.length+')</summary>'+src.map(x=>'<p class="small">'+E(x.context+' · '+x.id+' · '+x.title+' · '+x.page+' · '+x.qualityLabel+' · '+x.trace+(x.author?' · '+x.author:'')+(x.publication?' · '+x.publication:'')+(x.urls?.length?' · '+x.urls.join(' · '):'')+(x.text?' · '+x.text:''))+'</p>').join('')+'</details>';
 if(r.tag==='INDI')h+='<details><summary>Onde pesquisar?</summary><ul>'+C.research(m,id).map(x=>'<li>'+E(x)+'</li>').join('')+'</ul></details>';
 h+='<details><summary>GEDCOM integral do registro</summary><pre>'+E(C.render(r).join('\n'))+'</pre></details></article>';return h;
}
function evidence(c){const ev=c.evidence;if(!ev&&!c.paths&&!c.mentions)return '';let h='';if(ev?.classification)h+='<div class="identity-class"><span class="section-title">CLASSIFICAÇÃO CONTEXTUAL</span><h3>'+E(ev.classification)+'</h3><p class="small">Hipótese de revisão, nunca identificação automática.</p></div>';if(ev?.plus||ev?.minus)h+='<div class="evidence"><div><b class="positive">A favor</b><ul>'+((ev.plus||[]).map(x=>'<li>'+E(x)+'</li>').join('')||'<li>Sem evidência suficiente</li>')+'</ul></div><div><b class="negative">Contra / cautelas</b><ul>'+((ev.minus||[]).map(x=>'<li>'+E(x)+'</li>').join('')||'<li>Nenhuma contradição detectada nesta comparação</li>')+'</ul></div></div><p><b>Indício '+E(ev.confidence)+'</b> · escore heurístico '+E(ev.score)+' (não é probabilidade). '+E(ev.recommendation)+'</p>';
 if(ev?.documents){const d=ev.documents;h+='<details open><summary>Evidência documental comparada ('+d.countA+' × '+d.countB+' citações)</summary><p>'+d.totalSame+' coincidências de localizador no mesmo tipo de evento · '+d.totalDifferent+' em contextos diferentes.</p>'+[...d.same,...d.different].map(x=>'<div class="document-pair"><b>'+E(x.id+' · '+x.page)+'</b><div class="compare"><div><small>'+E(x.contextA+' · '+x.qualityA)+'</small><p>'+E(x.textA||'Sem transcrição')+'</p></div><div><small>'+E(x.contextB+' · '+x.qualityB)+'</small><p>'+E(x.textB||'Sem transcrição')+'</p></div></div></div>').join('')+'<p class="small muted">Citações não são necessariamente documentos independentes; QUAY é a avaliação registrada, não verificada pelo Crivo.</p></details>';}
 if(c.mentions?.length)h+='<details open><summary>Menções documentais · '+E(c.context||'contexto não informado')+'</summary>'+c.mentions.map(x=>'<p><b>'+E(x.role)+'</b> · '+E(x.excerpt)+'</p>').join('')+'<p class="small muted">Trechos literais para revisão. Não atribui automaticamente nomes, identidade nem parentesco.</p></details>';
 const paths=ev?.ancestry||c.paths;if(paths?.length)h+='<details><summary>Ascendência compartilhada / caminhos ('+paths.length+')</summary>'+paths.map(p=>'<p class="small"><b>'+E(label(p.id))+'</b> '+(p.degree?' · '+p.degree+' passos pelos caminhos exibidos':'')+(p.pathsA?' · '+p.pathsA+' × '+p.pathsB+' caminhos encontrados':'')+'<br>'+E((p.examplesA||[p.pathA||p.paths?.[0]||[]]).map(path=>path.map(label).join(' → ')).join(' | '))+'<br>'+E((p.examplesB||[p.pathB||p.paths?.[1]||[]]).map(path=>path.map(label).join(' → ')).join(' | '))+'</p>').join('')+'<p class="small muted">Busca limitada a 6–8 gerações e 4.096 caminhos; não prova identidade.</p></details>';
 return h;}
function render(){renderNav();$('welcome').hidden=!!doc;$('work').hidden=!doc;for(const id of ['save','original','report','atlas-report','export','undo','redo','rescan'])$(id).disabled=!doc;if(!doc)return;
 const s=stats(queue);$('file-label').textContent=filename+' · GEDCOM '+doc.version+' · '+analysis.model.people.size.toLocaleString('pt-BR')+' pessoas · '+analysis.model.families.size.toLocaleString('pt-BR')+' famílias · '+analysis.errors.length+' alertas estruturais';
 $('module-title').textContent=module;$('module-desc').textContent=descriptions[module];if($('catalog-open'))$('catalog-open').hidden=module!=='Lugares';$('overall').value=s.pct;$('overall-percent').textContent=s.pct+'%';
 $('metrics').innerHTML=[[s.seen,'Analisados'],[s.done,'Resolvidos'],[s.ignored,'Ignorados'],[s.pending+s.later,'Pendentes (incl. adiados)']].map(([v,k])=>'<div class="metric"><b>'+v.toLocaleString('pt-BR')+'</b><span>'+k+'</span></div>').join('');
 const filter=$('filter').value,searchNorm=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(),q=searchNorm($('query').value.trim()),size=+$('page-size').value,priority=$('priority').value;
 const category=c=>c.severity==='alta'||c.severity==='forte indício'?'high':c.severity==='informativa'?'info':'other';
 $('quality').innerHTML='<span><b>'+analysis.errors.length+'</b> alertas estruturais</span><span><b>'+queue.filter(c=>decisions[c.key]?.status==='later').length+'</b> investigações adiadas</span><span>Qualidade documental: não calculada</span>';
 const arr=queue.filter(c=>c.module===module&&(priority==='all'||category(c)===priority)&&(filter==='all'||filter==='pending'&&!decisions[c.key]||filter==='later'&&decisions[c.key]?.status==='later'||filter==='done'&&['done','ignored'].includes(decisions[c.key]?.status))&&(!q||searchNorm([c.kind,c.description,c.originalValue,c.proposal,c.evidence?.classification,...(c.mentions||[]).flatMap(x=>[x.role,x.excerpt]),...c.ids.flatMap(id=>[label(id),...(analysis.model.people.has(id)?C.fs(analysis.model.people.get(id)):[])])].join(' ')).includes(q)));
 const groupMode=$('view').value==='group',groupable=groupMode?C.batchGroups(doc,arr.filter(c=>!decisions[c.key])):[];
 $('group-hint').textContent=groupMode?'Grupos idênticos: '+groupable.length+' grupos / '+groupable.reduce((n,g)=>n+g.cases.length,0)+' ocorrências pendentes. Volte à visualização individual para demais casos. Nenhuma fusão é permitida em grupo.':'Dica: nos módulos Eventos e Lugares, utilize Grupos idênticos para revisar valores repetidos com segurança.';
 if(groupMode){renderGroups(groupable,size);return;}
 const pages=Math.max(1,Math.ceil(arr.length/size));page=Math.min(Math.max(page,0),pages-1);visible=arr.slice(page*size,(page+1)*size);$('page-label').textContent='Bloco '+(page+1)+' de '+pages+' · '+arr.length+' casos';$('prev').disabled=page===0;$('next').disabled=page>=pages-1;$('undo').disabled=!history.length;$('redo').disabled=!redo.length;
 $('cases').innerHTML=visible.map((c,i)=>'<article class="case"><div class="case-head"><div><div class="section-title">CASO '+(page*size+i+1)+' · '+E(c.module)+'</div><h2>'+E(c.kind)+'</h2></div><span class="pill">'+E(decisions[c.key]?.status==='later'?'Investigar':decisions[c.key]?'Revisado':c.severity||'A conferir')+'</span></div><p>'+E(c.description)+'</p>'+(c.proposal?'<p><b>Sugestão: </b>'+E(c.proposal)+'</p>':'')+'<div class="compare">'+c.ids.map(person).join('')+'</div>'+evidence(c)+(decisions[c.key]?'<p class="decision">Decisão: '+E(decisions[c.key].action+' · '+decisions[c.key].reason)+'</p>':'')+'<div class="case-footer"><button class="primary" data-review="'+i+'">Registrar decisão</button>'+(c.ids.filter(x=>analysis.model.people.has(x)).length>=2?'<button data-kin="'+i+'">Calcular parentesco</button>':'')+'</div><div id="kin-'+i+'"></div></article>').join('')||'<div class="case"><h2>Nenhum caso neste filtro</h2><p class="muted">Escolha outro módulo, filtro ou execute uma nova análise.</p></div>';
 for(const b of $('cases').querySelectorAll('[data-editor]'))b.onclick=()=>openEditor(b.dataset.editor);
 for(const b of $('cases').querySelectorAll('[data-review]'))b.onclick=()=>openDecision(visible[+b.dataset.review]);for(const b of $('cases').querySelectorAll('[data-kin]'))b.onclick=()=>{const i=+b.dataset.kin,c=visible[i],ids=c.ids.filter(x=>analysis.model.people.has(x)),k=C.kinship(analysis.model,...ids);$('kin-'+i).textContent=k?'Coancestria φ: '+(k.phi*100).toFixed(3)+'%; F de possível descendente: '+(k.phi*100).toFixed(3)+'%; F individuais: '+(k.fa*100).toFixed(3)+'% / '+(k.fb*100).toFixed(3)+'%. '+k.unknownParentSlots+' posições parentais desconhecidas; '+k.assumedOrigins+' origens presumidas. Fundadores supostos não aparentados; estimativa condicional, não prova genética.':'Cálculo indisponível (ciclo, dados insuficientes ou limite de 1.800 ancestrais).';};
}
function renderGroups(groups,size){
 const pages=Math.max(1,Math.ceil(groups.length/size));page=Math.min(Math.max(page,0),pages-1);visibleGroups=groups.slice(page*size,(page+1)*size);
 $('page-label').textContent='Bloco '+(page+1)+' de '+pages+' · '+groups.length+' grupos';$('prev').disabled=page===0;$('next').disabled=page>=pages-1;$('undo').disabled=!history.length;$('redo').disabled=!redo.length;
 $('cases').innerHTML=visibleGroups.map((g,i)=>'<article class="case group-card"><div class="case-head"><div><div class="section-title">GRUPO '+(page*size+i+1)+' · '+E(g.tag)+'</div><h2>'+E(g.kind)+'</h2></div><span class="pill">'+g.cases.length+' ocorrências</span></div><div class="group-values"><div><span>Original</span><b>'+E(g.original||'(vazio)')+'</b></div><div><span>Sugestão</span><b>'+E(g.proposal||'Preservar / investigar')+'</b></div></div><p class="small muted">'+E(g.ambiguous?'Data numérica ambígua: correção em lote bloqueada.':g.canCorrect?'Transformação textual idêntica; confira o contexto.':'Não existe correção inequívoca; nenhuma informação será inventada.')+'</p><details><summary>'+g.cases.length+' ocorrências — conferir registros</summary><ul class="group-list">'+g.cases.map(c=>'<li>'+E(label(c.ids[0]))+' · '+E(c.path.join('.'))+'</li>').join('')+'</ul></details><button class="primary" data-group="'+i+'">Revisar grupo</button></article>').join('')||'<div class="case"><h2>Não há grupos neste filtro</h2><p>Use ocorrências individuais para os outros achados.</p></div>';
 for(const b of $('cases').querySelectorAll('[data-group]'))b.onclick=()=>openGroup(visibleGroups[+b.dataset.group]);
}
function openGroup(g){
 groupPreview=null;$('group-content').innerHTML='<h2>Revisar '+g.cases.length+' ocorrências idênticas</h2><p><b>'+E(g.tag)+': </b>'+E(g.original)+' → '+E(g.proposal||'preservar')+'</p><p>As decisões abaixo são textuais. Não alteram identidade, parentesco ou citações. Se um registro exigir tratamento diferente, revise-o individualmente antes de aplicar o grupo.</p><label>Decisão<select id="group-action">'+(g.canCorrect?'<option value="correct">Aplicar padronização sugerida</option>':'')+'<option value="separate">Preservar valor original</option><option value="later">Investigar mais tarde</option><option value="ignore">Ignorar ocorrência</option></select></label><label>Justificativa obrigatória<textarea id="group-reason" rows="3" placeholder="Critério documental ou convenção adotada"></textarea></label><details><summary>Registros afetados ('+g.cases.length+' ocorrências)</summary><ul class="group-list">'+g.cases.map(c=>'<li>'+E(label(c.ids[0]))+' · '+E(c.path.join('.'))+'</li>').join('')+'</ul></details><div id="group-simulation"></div><div class="actions"><button class="primary" id="group-prepare">Simular grupo</button><button id="group-apply" disabled>Confirmar grupo</button></div>';
 const invalid=()=>{groupPreview=null;$('group-apply').disabled=true;$('group-simulation').textContent='';};$('group-action').onchange=invalid;$('group-reason').oninput=invalid;
 $('group-prepare').onclick=()=>{try{const action=$('group-action').value,reason=$('group-reason').value.trim();const p=C.batchReview(doc,g.cases,action,reason),changes=diff(doc,p.next);groupPreview={...p,action,reason,cases:g.cases,changes};$('group-simulation').innerHTML='<h3>Simulação concluída</h3><p>'+p.occurrences+' ocorrências em '+p.records+' registros. Nenhuma nova falha estrutural.</p><p>'+E(action==='correct'?g.original+' → '+g.proposal:'Valor original preservado; notas de revisão adicionadas.')+'</p><details><summary>Ver antes/depois de até 5 registros (todos no histórico)</summary>'+changes.slice(0,5).map(x=>'<h4>'+E(x.k)+'</h4><div class="diff"><pre>'+E(C.render(x.old).join('\n'))+'</pre><pre>'+E(C.render(x.next).join('\n'))+'</pre></div>').join('')+'</details>';$('group-apply').disabled=false;}catch(e){$('group-simulation').textContent=e.message;$('group-apply').disabled=true;groupPreview=null;}};
 $('group-apply').onclick=()=>{if(!groupPreview)return;const p=groupPreview;if(!confirm('Confirma a decisão para '+p.occurrences+' ocorrências em '+p.records+' registros? Nenhuma identidade será fundida.'))return;const at=new Date().toISOString(),entries=p.cases.map(c=>({key:c.key,old:decisions[c.key]||null,decision:{status:p.action==='later'?'later':p.action==='ignore'?'ignored':'done',action:'lote: '+p.action,reason:p.reason,at,ids:c.ids},case:c}));history.push({key:'lote-'+at,decision:{action:p.action,reason:p.reason,at,occurrences:p.occurrences},entries,changes:p.changes});for(const e of entries)decisions[e.key]=e.decision;redo=[];doc=p.next;groupPreview=null;$('group-dialog').close();updateQueue();render();schedule();status('Grupo registrado: '+p.occurrences+' ocorrências. A operação inteira pode ser desfeita.');};
 $('group-dialog').showModal();
}
$('close-group').onclick=()=>{$('group-dialog').close();groupPreview=null;};
const diff=C.recordPatch,patch=C.applyPatch;
function commit(next,c,action,reason,s){const old=decisions[c.key]||null,decision={status:s,action,reason,at:new Date().toISOString(),ids:c.ids};history.push({changes:diff(doc,next),key:c.key,old,decision,case:c});redo=[];doc=next;decisions[c.key]=decision;updateQueue();render();schedule();status('Decisão registrada. '+(analysis.errors.length?'Existem '+analysis.errors.length+' alertas estruturais a revisar.':'Validação estrutural sem alertas.'))}
$('undo').onclick=()=>{const h=history.pop();if(!h)return;doc=patch(doc,h.changes,false);if(h.geoBefore)geoNotes=h.geoBefore;for(const e of h.entries||[h]){if(e.old)decisions[e.key]=e.old;else delete decisions[e.key];}redo.push(h);updateQueue();render();schedule();status('Operação desfeita.')};$('redo').onclick=()=>{const h=redo.pop();if(!h)return;doc=patch(doc,h.changes,true);if(h.geoAfter)geoNotes=h.geoAfter;for(const e of h.entries||[h])decisions[e.key]=e.decision;history.push(h);updateQueue();render();schedule();status('Operação refeita.')};
// General editor: explicit record selection, staged mutation, then commit as a reversible editorial operation.
let editorPreview=null,editorId='',editorOp='',editorTarget='';
const pathValue=p=>p.join('.'),readPath=v=>v===''?[]:v.split('.').map(Number),opts=(rows,selected)=>rows.map(([v,l])=>'<option value="'+E(v)+'" '+(v===selected?'selected':'')+'>'+E(l)+'</option>').join('');
const field=(id,title,value='')=>'<label>'+E(title)+'<input id="'+id+'" value="'+E(value)+'"></label>';
const selectField=(id,title,rows,selected)=>'<label>'+E(title)+'<select id="'+id+'">'+opts(rows,selected)+'</select></label>';
const normLookup=v=>String(v||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
function openEditor(id=''){
 editorPreview=null;editorId=id;editorOp='';$('editor-content').innerHTML='<h2>Editor genealógico</h2><p class="muted">Escolha um registro, simule a alteração e confirme. Nenhuma fusão automática.</p>'+field('ed-search','Pesquisar por nome, ID GEDCOM ou FamilySearch',id)+'<div id="ed-results"></div><div id="ed-form"></div><label>Justificativa obrigatória<textarea id="ed-reason" rows="3"></textarea></label><div id="ed-preview"></div><div class="actions"><button class="primary" id="ed-prepare">Simular alteração</button><button id="ed-apply" disabled>Confirmar alteração</button></div>';
 const invalidate=()=>{editorPreview=null;$('ed-apply').disabled=true;$('ed-preview').textContent='';};
 const find=()=>{invalidate();const q=normLookup($('ed-search').value.trim());if(!q){$('ed-results').textContent='Digite um nome ou ID.';return;}const exact=analysis.model.ix.get($('ed-search').value.trim()),found=exact&&['INDI','FAM'].includes(exact.tag)?[exact]:[...analysis.model.people.values(),...analysis.model.families.values()].filter(r=>normLookup([r.id,C.label(r),...C.fs(r),...(r.tag==='FAM'?[...C.refs(r,'HUSB'),...C.refs(r,'WIFE')].map(label):[])].join(' ')).includes(q)).slice(0,30);
 $('ed-results').innerHTML=found.length?selectField('ed-record','Registro (até 30 resultados)',found.map(r=>[r.id,label(r.id)]),editorId)+'<button id="ed-select">Selecionar registro</button>':'Nenhum registro encontrado.';
 if(found.length)$('ed-select').onclick=()=>{editorId=$('ed-record').value;editorOp='';fillEditor();};};
 const fillEditor=()=>{invalidate();const r=analysis.model.ix.get(editorId);if(!r||!['INDI','FAM'].includes(r.tag)){$('ed-form').textContent='Selecione um registro.';return;}
 const operations=r.tag==='INDI'?[['name','Editar nome / adicionar variante'],['parentage','Classificar filiação'],['connect','Vincular a uma família existente'],['relocate','Transferir filho para outra família'],['association','Editar associação documental'],['citation','Transferir/copiar citação'],['events','Consolidar eventos do mesmo tipo']]:[['citation','Transferir/copiar citação'],['events','Consolidar eventos do mesmo tipo']];
 $('ed-form').innerHTML='<h3>'+E(label(editorId))+'</h3>'+selectField('ed-op','Operação',operations,editorOp)+'<div id="ed-fields"></div>';if(!operations.some(x=>x[0]===editorOp))editorOp=operations[0][0];$('ed-op').value=editorOp;$('ed-op').onchange=()=>{editorOp=$('ed-op').value;fillFields(r);};fillFields(r);
 };
 const fillFields=r=>{invalidate();const a=editorOp,z=$('ed-fields'),top=r.children.map((n,i)=>[n,[i]]),describe=([n,p])=>n.tag+' · '+(n.value||C.val(n,'DATE')||'sem valor')+' ['+pathValue(p)+']';
 if(a==='name'){const ns=top.filter(([n])=>n.tag==='NAME');z.innerHTML=selectField('ed-path','Nome', [...ns.map(x=>[pathValue(x[1]),describe(x)]),['new','Adicionar nome alternativo']])+ '<div id="ed-name-fields"></div>';
 const load=()=>{const n=$('ed-path').value==='new'?null:C.get(r,readPath($('ed-path').value)),t=C.val(n,'TYPE').toUpperCase(),parts=(n?.value||'').split('/'),types=[...new Set([...C.editorNameTypes,t])];
 const prefix=C.val(n,'NPFX'),rawGiven=parts[0]?.trim()||'',given=C.val(n,'GIVN')||(prefix&&rawGiven.startsWith(prefix+' ')?rawGiven.slice(prefix.length+1):rawGiven);
 const fields=[['given','Prenomes',given],['surname','Sobrenome',C.val(n,'SURN')||parts[1]?.trim()||''],['prefix','Título/patente',C.val(n,'NPFX')],['suffix','Sufixo',C.val(n,'NSFX')||parts[2]?.trim()||''],['nick','Apelido',C.val(n,'NICK')]];
 $('ed-name-fields').innerHTML=fields.map(([k,l,v])=>field('ed-'+k,l,v)).join('')+selectField('ed-type','Tipo do nome',types.map(x=>[x,x||'Não especificado']),t)+'<p class="small muted">O nome original e seus detalhes permanecem registrados no histórico e nota; outros NAME são preservados.</p>';invalidate();};$('ed-path').onchange=load;load();}
 else if(a==='connect'){z.innerHTML=field('ed-target','ID da família de destino')+selectField('ed-role','Papel',[['CHIL','Filho(a)'],['HUSB','HUSB (parceiro)'],['WIFE','WIFE (parceira)']])+'<p class="small muted">O vínculo será recíproco. Uma nova filiação fica duvidosa até comprovação; papéis ocupados não são substituídos.</p>';}
 else if(a==='parentage'||a==='relocate'){const fs=C.kids(r,'FAMC');z.innerHTML=selectField('ed-family','Família de origem',fs.map(n=>[n.value,label(n.value)]))+'<div id="ed-family-fields"></div>';
 const load=()=>{const n=fs.find(n=>n.value===$('ed-family').value),origin=analysis.model.links.get(editorId)?.origins.find(o=>o.fid===n?.value);
 $('ed-family-fields').innerHTML=a==='relocate'?field('ed-target','ID da família de destino')+'<p class="small muted">A nova filiação será duvidosa até comprovação; a anterior ficará em nota.</p>':selectField('ed-kind','Natureza',[['','Não informada'],['BIRTH','Nascimento / família de origem'],['ADOPTED','Adotiva'],['FOSTER','Acolhimento / tutela'],['SEALING','Selamento'],['SOCIOAFETIVO','Socioafetiva']],origin?.pedi||'')+selectField('ed-stat','Estado documental',[['','Não informado'],['PROVEN','Comprovado'],['CHALLENGED','Duvidoso'],['DISPROVEN','Refutado']],origin?.stat||'');invalidate();};$('ed-family').onchange=load;load();}
 else if(a==='association'){const as=top.filter(([n])=>n.tag==='ASSO');z.innerHTML=selectField('ed-path','Associação', [...as.map(x=>[pathValue(x[1]),describe(x)]),['new','Adicionar associação']])+'<div id="ed-association-fields"></div>';
 const load=()=>{const n=$('ed-path').value==='new'?null:C.get(r,readPath($('ed-path').value)),v7=doc.version.startsWith('7');$('ed-association-fields').innerHTML=field('ed-person','ID de outra pessoa',n?.value||'')+(v7?selectField('ed-role','Papel GEDCOM',C.editorRoles.map(x=>[x,x]),C.val(n,'ROLE')):'')+field('ed-phrase',v7?'Descrição de OTHER':'Papel documental (ex. Madrinha)',v7?C.val(C.kids(n,'ROLE')[0],'PHRASE'):C.val(n,'RELA'))+'<p class="small muted">Associação documental não significa parentesco. Não cria uma pessoa nem a identifica automaticamente.</p>';invalidate();};$('ed-path').onchange=load;load();}
 else if(a==='citation'){const parents=C.citationTargets(r).map(t=>t.path.join('.')),citations=[...C.walk(r)].filter(([n,p])=>n.tag==='SOUR'&&p.length&&parents.includes(p.slice(0,-1).join('.')));z.innerHTML=selectField('ed-path','Citação de origem',citations.map(([n,p])=>[pathValue(p),n.value+' · '+(C.val(n,'PAGE')||'sem PAGE')+' · '+C.get(r,p.slice(0,-1)).tag+' ['+pathValue(p)+']']))+field('ed-target','ID do registro de destino',r.id)+'<button id="ed-load-target">Carregar eventos do destino</button><div id="ed-destination"></div>'+selectField('ed-copy','Ação',[['move','Transferir (preservar anterior em nota)'],['copy','Copiar sem remover original']]);
 const load=()=>{editorTarget=$('ed-target').value.trim();const dst=analysis.model.ix.get(editorTarget);$('ed-destination').innerHTML=dst?selectField('ed-dest','Contexto de destino',C.citationTargets(dst).map(t=>[pathValue(t.path),t.tag+' · '+t.date+' '+t.place+' '+t.value])):'Registro não encontrado.';invalidate();};$('ed-load-target').onclick=load;load();}
 else if(a==='events'){const es=C.citationTargets(r).filter(t=>t.path.length&&t.tag!=='NAME');const rows=es.map(t=>[pathValue(t.path),t.tag+' · '+t.date+' '+t.place+' ['+pathValue(t.path)+']']);z.innerHTML=selectField('ed-keep','Evento principal',rows)+selectField('ed-drop','Outro evento (mesmo tipo)',rows)+['DATE','PLAC','TYPE'].map(t=>selectField('ed-'+t,'Se '+t+' divergir',[['','Exigir escolha'],['keep','Preservar principal'],['other','Usar valor do outro']])).join('')+'<p class="small muted">Citações, notas e mídias compatíveis são incorporadas; campos conflitantes com subestruturas bloqueiam a operação.</p>';}
 };
 $('ed-search').oninput=find;$('ed-reason').oninput=invalidate;$('editor-content').oninput=e=>{if(e.target.id!=='ed-search')invalidate();};$('editor-content').onchange=invalidate;
 $('ed-prepare').onclick=()=>{try{const reason=$('ed-reason').value.trim(),a=editorOp,id=editorId,v=k=>$(k).value,optional=k=>document.getElementById(k)?.value||'', p=()=>v('ed-path')==='new'?null:readPath(v('ed-path'));let next;
 if(a==='name')next=C.editName(doc,id,p(),Object.fromEntries(['given','surname','prefix','suffix','nick','type'].map(k=>[k,v('ed-'+k)])),reason);
 else if(a==='connect')next=C.connectFamily(doc,id,v('ed-target').trim(),v('ed-role'),reason);
 else if(a==='parentage')next=C.setParentage(doc,id,v('ed-family'),v('ed-kind'),v('ed-stat'),reason);
 else if(a==='relocate')next=C.relocateChild(doc,id,v('ed-family'),v('ed-target').trim(),reason);
 else if(a==='association')next=C.editAssociation(doc,id,p(),v('ed-person').trim(),optional('ed-role'),v('ed-phrase'),reason);
 else if(a==='citation'){if(!v('ed-path'))throw Error('Selecione uma citação.');if(!document.getElementById('ed-dest')||editorTarget!==v('ed-target').trim())throw Error('Carregue os eventos do destino atualizado.');next=C.moveCitation(doc,id,readPath(v('ed-path')),v('ed-target').trim(),readPath(v('ed-dest')),v('ed-copy')==='copy',reason);}
 else if(a==='events')next=C.consolidateEvent(doc,id,readPath(v('ed-keep')),readPath(v('ed-drop')),Object.fromEntries(['DATE','PLAC','TYPE'].map(t=>[t,v('ed-'+t)])),reason);
 else throw Error('Selecione um registro e a operação.');
 const changes=diff(doc,next);editorPreview={next,id,a,reason,base:doc};$('ed-preview').innerHTML='<h3>Antes e depois</h3><p>'+changes.length+' registros afetados. Nenhuma nova falha estrutural detectada.</p>'+changes.map(x=>'<details open><summary>'+E(x.k)+'</summary><div class="diff"><pre>'+E(C.render(x.old).join('\n'))+'</pre><pre>'+E(C.render(x.next).join('\n'))+'</pre></div></details>').join('');$('ed-apply').disabled=false;
 }catch(e){invalidate();$('ed-preview').textContent=e.message;}};
 $('ed-apply').onclick=()=>{const p=editorPreview;if(!p||p.base!==doc)return;if(!confirm('Confirma esta alteração editorial? A operação poderá ser desfeita.'))return;
 const decision={action:'editor: '+p.a,reason:p.reason,at:new Date().toISOString(),ids:[p.id]},key='editor-'+decision.at;history.push({key,decision,entries:[],changes:diff(doc,p.next)});redo=[];doc=p.next;editorPreview=null;$('editor-dialog').close();updateQueue();render();schedule();status('Alteração editorial registrada. Casos foram reanalisados; nenhuma decisão de auditoria foi marcada automaticamente.');};
 find();fillEditor();$('editor-dialog').showModal();
}
$('editor-open').onclick=()=>openEditor();$('editor-close').onclick=()=>{$('editor-dialog').close();editorPreview=null;};
// Place catalog: evidence from GEDCOM only, local annotations and explicit renaming.
let geoCatalog=null,geoEntry=null,geoPage=0,geoRowsPage=0,geoSelection=new Set(),geoPreview=null;
const geoName=g=>g.name||'(Local vazio)';
function openCatalog(){
 geoCatalog=C.catalogPlaces(doc);geoEntry=null;geoPage=0;geoRowsPage=0;geoSelection=new Set();geoPreview=null;
 const t=geoCatalog.totals;
 $('catalog-content').innerHTML='<h2>Catálogo de lugares</h2><p class="muted">Hierarquia derivada do acervo, não geocodificação. Nomes semelhantes, coordenadas coincidentes ou próximas não comprovam identidade geográfica.</p><div class="metrics">'+[[t.places,'Grafias literais'],[t.occurrences,'Ocorrências'],[t.variants,'Grafias com variantes'],[t.homonyms,'Contextos distintos'],[t.coordinates,'Coordenadas afastadas'],[t.incomplete,'Hierarquia incompleta']].map(([n,l])=>'<div class="metric"><b>'+n+'</b><span>'+E(l)+'</span></div>').join('')+'</div>'+field('geo-search','Pesquisar localidade ou contexto')+selectField('geo-filter','Exibir',[['all','Todas'],['variants','Possíveis variantes'],['homonyms','Possíveis homônimos/contextos distintos'],['coords','Coordenadas afastadas'],['incomplete','Hierarquia incompleta'],['classified','Classificadas']])+ '<div class="actions"><button id="geo-back">Lista de lugares</button><button id="geo-tree">Hierarquia territorial</button><button id="geo-notes">Classificações e nomes anteriores</button><button id="geo-export">Exportar catálogo JSON</button></div><div id="geo-body"></div>';
 $('geo-search').oninput=$('geo-filter').onchange=()=>{geoPage=0;showGeoList();};$('geo-back').onclick=()=>showGeoList();
 $('geo-tree').onclick=()=>{$('geo-body').innerHTML='<h3>Hierarquia territorial registrada ou sugerida</h3><p>Componentes declarados em FORM prevalecem; sem FORM, o município é uma hipótese baseada na posição. Não representa limites históricos comprovados.</p><ul class="group-list">'+geoCatalog.tree.map(t=>'<li>'+E(t.branch.join(' → '))+' · '+t.places+' grafias · '+t.occurrences+' ocorrências</li>').join('')+'</ul>';};
 $('geo-notes').onclick=()=>{$('geo-body').innerHTML='<h3>Classificações documentais</h3><p>Inclui grafias que já não aparecem no GEDCOM atual. Nenhum nome histórico é substituído ao classificar.</p>'+geoNotes.map(n=>'<article class="case"><h4>'+E(n.name)+'</h4><p>'+E(n.status+' · '+n.kind+(n.preferred?' · Referência: '+n.preferred:'')+(n.from||n.to?' · Vigência: '+(n.from||'?')+'–'+(n.to||'?'):''))+'</p><p>'+E(n.source+' · '+n.reason)+'</p></article>').join('');};
 $('geo-export').onclick=()=>download('crivo_catalogo_lugares.json',JSON.stringify({format:'crivo-geography-v1',totals:t,entries:geoCatalog.entries.map(g=>({name:g.name,hierarchy:g.hierarchy,forms:g.forms,contexts:g.contexts,yearRange:g.yearRange,count:g.rows.length,variants:g.variants,homonyms:g.homonyms,spatial:g.spatial})),annotations:geoNotes},null,2),'application/json');
 showGeoList();$('catalog-dialog').showModal();
}
function showGeoList(){
 geoEntry=null;geoPreview=null;const q=normLookup($('geo-search').value),f=$('geo-filter').value,items=geoCatalog.entries.filter(g=>(!q||normLookup([g.name,...g.hierarchy.parts,...g.variants,...g.homonyms].join(' ')).includes(q))&&(f==='all'||f==='variants'&&g.variants.length||f==='homonyms'&&g.homonyms.length||f==='coords'&&g.spatial.warning||f==='incomplete'&&g.incomplete||f==='classified'&&geoNotes.some(n=>n.name===g.name)));
 const pages=Math.max(1,Math.ceil(items.length/25));geoPage=Math.min(Math.max(geoPage,0),pages-1);const visible=items.slice(geoPage*25,(geoPage+1)*25);
 $('geo-body').innerHTML='<div class="pager"><button id="geo-prev">Anterior</button><span>'+items.length+' grafias · página '+(geoPage+1)+' de '+pages+'</span><button id="geo-next">Próxima</button></div><div class="geo-list">'+visible.map((g,i)=>'<button class="geo-item" data-geo="'+i+'"><b>'+E(geoName(g))+'</b><small>'+g.rows.length+' ocorrências'+(g.variants.length?' · variantes':'')+(g.homonyms.length?' · contextos distintos':'')+(g.spatial.warning?' · distância':'' )+(geoNotes.some(n=>n.name===g.name)?' · classificada':'')+'</small></button>').join('')+'</div>';
 $('geo-prev').disabled=geoPage===0;$('geo-next').disabled=geoPage>=pages-1;$('geo-prev').onclick=()=>{geoPage--;showGeoList();};$('geo-next').onclick=()=>{geoPage++;showGeoList();};for(const b of $('geo-body').querySelectorAll('[data-geo]'))b.onclick=()=>showGeoDetail(visible[+b.dataset.geo]);
}
function showGeoDetail(g){
 geoEntry=g;geoSelection=new Set();geoRowsPage=0;geoPreview=null;const h=g.hierarchy,n=geoNotes.find(n=>n.name===g.name)||{},s=g.spatial;
 const linkList=(xs,title)=>xs.length?'<details open><summary>'+E(title)+' ('+xs.length+')</summary><ul class="group-list">'+xs.map(x=>'<li>'+E(x)+'</li>').join('')+'</ul></details>':'';
 $('geo-body').innerHTML='<h3>'+E(geoName(g))+'</h3><p>'+g.rows.length+' ocorrências · '+E(g.yearRange?g.yearRange.join('–')+' (anos encontrados, não vigência territorial)':'sem ano identificado')+'</p><p><b>Hierarquia '+(h.declared?'declarada':'sugerida')+':</b> '+E([h.municipality,h.state,h.country].filter(Boolean).join(', ')||'Indeterminada')+(h.kind?' · '+E(h.kind):'')+'</p><p>'+E(h.labels.map(x=>x.level+': '+(x.value||'(vazio)')).join(' · '))+'</p>'+linkList(g.variants,'Grafias semelhantes (revisar)')+linkList(g.homonyms,'Mesmo nome local em contextos diferentes (não fundir)')+'<details open><summary>Coordenadas · '+s.valid+' válidas · '+s.missing+' sem MAP · '+s.invalid+' incompletas/inválidas</summary><p>'+s.points.length+' pontos distintos · maior afastamento '+(s.limited?'do primeiro ponto (comparação parcial)':'entre pontos')+': '+s.maxPair.toFixed(2)+' km. '+(s.limited?'Muitos pontos distintos: revisão individual.':s.warning?'Atenção: distância acima de 10 km. Revisão individual recomendada.':'Distância não prova equivalência.')+'</p><ul class="group-list">'+s.points.slice(0,30).map(p=>'<li>'+E(p.rawLat+' / '+p.rawLon)+' · '+p.count+' ocorrências</li>').join('')+'</ul></details><hr><h3>Classificação documental local</h3>'+selectField('geo-class','Classificação',['a conferir','histórico','variante confirmada','homônimo distinto','grafia preferida'].map(x=>[x,x]),n.status||'a conferir')+field('geo-kind','Tipo de localidade (sítio, paróquia, município...)',n.kind||h.kind)+field('geo-preferred','Grafia de referência (opcional)',n.preferred)+field('geo-from','Vigência inicial documentada (YYYY)',n.from)+field('geo-to','Vigência final documentada (YYYY)',n.to)+field('geo-source','Referência histórica/documental',n.source)+'<label>Justificativa<textarea id="geo-reason" rows="3">'+E(n.reason||'')+'</textarea></label><button id="geo-save">Salvar classificação sem alterar GEDCOM</button><p id="geo-note-status" class="muted"></p><hr><h3>Corrigir ocorrências selecionadas</h3><p class="small muted">O original ficará em nota no GEDCOM. FORM, MAP, fontes e demais subestruturas são preservadas. Não substituir topônimo histórico por moderno sem prova documental.</p>'+field('geo-replacement','Nova grafia',n.preferred||'')+'<label>Justificativa da correção<textarea id="geo-edit-reason" rows="3"></textarea></label><div class="actions"><button id="geo-select-all">Selecionar todas</button><button id="geo-deselect">Limpar seleção</button></div><div id="geo-rows"></div><div id="geo-preview"></div><div class="actions"><button id="geo-prepare" class="primary">Simular correção</button><button id="geo-apply" disabled>Confirmar correção</button></div>';
 const invalidate=()=>{geoPreview=null;$('geo-apply').disabled=true;$('geo-preview').textContent='';};
 $('geo-replacement').oninput=$('geo-edit-reason').oninput=invalidate;
 $('geo-save').onclick=()=>{try{const v=k=>$(k).value,ann=C.catalogAnnotation(g.name,{status:v('geo-class'),kind:v('geo-kind'),preferred:v('geo-preferred'),from:v('geo-from'),to:v('geo-to'),source:v('geo-source'),reason:v('geo-reason')}),before=geoNotes,after=[...geoNotes.filter(n=>n.name!==g.name),ann],at=new Date().toISOString();history.push({key:'geo-'+at,decision:{action:'Classificação de localidade',reason:ann.reason,at,ids:[]},entries:[],changes:[],geoBefore:before,geoAfter:after});redo=[];geoNotes=after;render();schedule();$('geo-note-status').textContent='Classificação salva na sessão e no catálogo, reversível. GEDCOM intacto.';}catch(e){$('geo-note-status').textContent=e.message;}};
 $('geo-select-all').onclick=()=>{geoSelection=new Set(g.rows.map((_,i)=>i));paintRows();invalidate();};
 $('geo-deselect').onclick=()=>{geoSelection.clear();paintRows();invalidate();};
 function paintRows(){const pages=Math.ceil(g.rows.length/40);geoRowsPage=Math.max(0,Math.min(geoRowsPage,pages-1));const start=geoRowsPage*40;
 $('geo-rows').innerHTML='<div class="pager"><button id="geo-rows-prev">Anterior</button><span>'+geoSelection.size+' selecionadas · '+(geoRowsPage+1)+'/'+pages+'</span><button id="geo-rows-next">Próxima</button></div><ul class="geo-occurrences">'+g.rows.slice(start,start+40).map((r,j)=>'<li><label><input type="checkbox" data-geo-row="'+(start+j)+'" '+(geoSelection.has(start+j)?'checked':'')+'><span><b>'+E(label(r.id))+'</b> · '+E(r.context+' '+(r.date||'sem data'))+'<br><small>'+E(r.point?r.point.rawLat+' / '+r.point.rawLon:'sem coordenada válida')+' · '+E(r.form?'FORM '+r.form:'sem FORM')+' · '+E(r.sources.join(' · ')||'sem fonte direta')+'</small></span></label></li>').join('')+'</ul>';
 $('geo-rows-prev').disabled=geoRowsPage===0;$('geo-rows-next').disabled=geoRowsPage>=pages-1;$('geo-rows-prev').onclick=()=>{geoRowsPage--;paintRows();};$('geo-rows-next').onclick=()=>{geoRowsPage++;paintRows();};
 for(const b of $('geo-rows').querySelectorAll('[data-geo-row]'))b.onchange=()=>{const i=+b.dataset.geoRow;if(b.checked)geoSelection.add(i);else geoSelection.delete(i);paintRows();invalidate();};}
 paintRows();
 $('geo-prepare').onclick=()=>{try{const reason=$('geo-edit-reason').value.trim(),replacement=$('geo-replacement').value,rows=[...geoSelection].map(i=>g.rows[i]),next=C.renamePlaces(doc,rows,replacement,reason),changes=diff(doc,next);geoPreview={base:doc,next,reason,changes,count:rows.length};$('geo-preview').innerHTML='<h3>Simulação: '+rows.length+' ocorrências em '+changes.length+' registros</h3><p>'+E(g.name+' → '+replacement)+'</p><details><summary>Antes/depois de até cinco registros (todos no histórico)</summary>'+changes.slice(0,5).map(x=>'<div class="diff"><pre>'+E(C.render(x.old).join('\n'))+'</pre><pre>'+E(C.render(x.next).join('\n'))+'</pre></div>').join('')+'</details>';$('geo-apply').disabled=false;}catch(e){invalidate();$('geo-preview').textContent=e.message;}};
 $('geo-apply').onclick=()=>{const p=geoPreview;if(!p||p.base!==doc)return;if(!confirm('Confirma a correção de '+p.count+' ocorrências? Os nomes anteriores permanecem em nota.'))return;const at=new Date().toISOString();history.push({key:'geo-edit-'+at,decision:{action:'Correção de localidade',reason:p.reason,at,ids:p.changes.map(x=>x.k)},entries:[],changes:p.changes});redo=[];doc=p.next;geoPreview=null;$('catalog-dialog').close();updateQueue();render();schedule();status('Localidades corrigidas. Alteração reversível; coordenadas e fontes preservadas.');};
}
$('catalog-open').onclick=openCatalog;$('catalog-close').onclick=()=>{$('catalog-dialog').close();geoPreview=null;};
function openDecision(c){active=c;preview=null;const mergeable=c.merge&&c.ids.length===2&&c.ids.every(x=>analysis.model.ix.has(x));const hasPerson=c.ids.some(x=>analysis.model.people.has(x));$('decision-content').innerHTML='<h2>'+E(c.kind)+'</h2><p>'+E(c.ids.join(' · '))+'</p><label>Decisão<select id="action"><option value="separate">Manter separados / preservar como está</option><option value="later">Investigar posteriormente</option><option value="ignore">Ignorar ocorrência</option><option value="correct">Corrigir campo</option><option value="transfer">Transferir informação para nota</option>'+(mergeable?'<option value="merge">Unificar (simular antes)</option>':'')+(hasPerson?'<option value="link">Vincular a uma família</option>':'')+'<option value="mention">Separar menções / preservar variantes como hipótese</option></select></label><div id="fields"></div><label>Justificativa do genealogista (obrigatória)<textarea id="reason" rows="3" placeholder="Documento, evidência ou motivo da decisão"></textarea></label><div id="simulation"></div><div class="actions"><button id="prepare" class="primary">Visualizar alteração</button><button id="apply" disabled>Confirmar decisão</button></div>';
 const fields=()=>{preview=null;$('apply').disabled=true;$('simulation').textContent='';const a=$('action').value;let h='';
 if(a==='merge')h='<label>Registro principal<select id="principal">'+c.ids.map(x=>'<option value="'+E(x)+'">'+E(label(x))+'</option>').join('')+'</select></label><p class="small muted">O outro registro será incorporado. A simulação bloqueia alterações estruturais perigosas e preserva fontes e IDs anteriores.</p>';
 if(a==='correct'||a==='transfer'){h='<label>Registro<select id="record">'+c.ids.filter(x=>analysis.model.ix.has(x)).map(x=>'<option value="'+E(x)+'">'+E(label(x))+'</option>').join('')+'</select></label><label>Campo<select id="field"></select></label><label id="new-value">Novo valor<input id="value"></label>';}
 if(a==='link')h='<label>Pessoa<select id="person">'+c.ids.filter(x=>analysis.model.people.has(x)).map(x=>'<option>'+E(x)+'</option>').join('')+'</select></label><label>ID da família (ex. @F123@)<input id="family" value="'+E(c.ids.find(x=>analysis.model.families.has(x))||'')+'"></label><label>Papel<select id="role"><option>CHIL</option><option>HUSB</option><option>WIFE</option></select></label><label>Tipo de filiação (para filho)<select id="pedi"><option value="">Não informada</option><option>BIRTH</option><option>ADOPTED</option><option>FOSTER</option><option>SEALING</option></select></label>';
 $('fields').innerHTML=h;if(a==='transfer')$('new-value').hidden=true;if(a==='correct'||a==='transfer'){const fill=()=>{const r=analysis.model.ix.get($('record').value);if(!r)return;const opts=[...C.walk(r)].filter(([n])=>a==='correct'?['DATE','PLAC','NAME','SEX','LATI','LONG'].includes(n.tag):['DATE','PLAC','LATI','LONG'].includes(n.tag)||/^@[^@\s]+@$/.test(n.value)&&!analysis.model.ix.has(n.value)&&n.value!=='@VOID@');$('field').innerHTML=opts.map(([n,path])=>'<option value="'+E(path.join('.'))+'" '+(c.ids[0]===$('record').value&&c.path?.join('.')===path.join('.')?'selected':'')+'>'+E(n.tag+' · '+n.value+' ['+path.join('.')+']')+'</option>').join('');const pick=()=>{const p=$('field').value.split('.').filter(Boolean).map(Number);$('value').value=c.path?.join('.')===p.join('.')&&c.proposal?c.proposal:C.get(r,p)?.value||''};$('field').onchange=pick;pick()};$('record').onchange=fill;fill();}
 };
 $('action').onchange=fields;fields();$('decision-content').addEventListener('input',invalidate,{once:false});$('decision-content').addEventListener('change',invalidate,{once:false});$('prepare').onclick=prepare;$('apply').onclick=apply;$('decision-dialog').showModal();
}
function invalidate(e){if(['apply','prepare'].includes(e.target.id))return;preview=null;if($('apply'))$('apply').disabled=true;}
function prepare(){try{if(analysis.errors.some(e=>e.type==='ID duplicado'))throw Error('IDs duplicados na origem: edição bloqueada para evitar perda de registros; corrija a declaração no arquivo de origem.');const c=active,a=$('action').value,reason=$('reason').value.trim();if(!reason)throw Error('Informe a justificativa.');let next=doc,warnings=[],s=a==='later'?'later':a==='ignore'?'ignored':'done';
 if(a==='merge'){const keep=$('principal').value,remove=c.ids.find(x=>x!==keep),m=C.merge(doc,keep,remove,reason);if(m.blockers.length)throw Error('Fusão bloqueada: '+m.blockers.join(' · '));next=m.next;warnings=m.warnings;}
 else if(a==='correct'){if(!$('field').value)throw Error('Não há campo selecionado.');next=C.correct(doc,$('record').value,$('field').value.split('.').map(Number),$('value').value,reason);}
 else if(a==='transfer'){if(!$('field').value)throw Error('Não há campo selecionado.');next=C.transfer(doc,$('record').value,$('field').value.split('.').map(Number),reason);}
 else if(a==='link')next=C.link(doc,$('person').value,$('family').value.trim(),$('role').value,$('pedi').value,reason);
 else for(const id of c.ids)next=C.recordDecision(next,id,a==='separate'?'Manter separado/preservado':a==='later'?'Investigar posteriormente':a==='ignore'?'Ocorrência ignorada':'Menções/variantes preservadas como hipótese',reason);
 const changes=diff(doc,next);preview={next,c,a,reason,s};$('simulation').innerHTML='<h3>Antes e depois</h3><p>'+changes.length+' registros afetados. '+E(warnings.join(' · '))+'</p>'+changes.map(x=>'<details '+(changes.length<3?'open':'')+'><summary>'+E(x.k)+'</summary><div class="diff"><pre>'+E(x.old?C.render(x.old).join('\n'):'[novo]')+'</pre><pre>'+E(x.next?C.render(x.next).join('\n'):'[incorporado]')+'</pre></div></details>').join('')+(a==='merge'?'<p class="negative">Esta é uma fusão de identidade. Confirme apenas após examinar a documentação.</p>':'');$('apply').disabled=false;
 }catch(e){preview=null;$('apply').disabled=true;$('simulation').textContent=e.message;}}
function apply(){if(!preview)return;const {next,c,a,reason,s}=preview;if(a==='merge'&&!confirm('Autoriza explicitamente esta fusão? A operação fica registrada e pode ser desfeita.'))return;commit(next,c,a,reason,s);preview=null;$('decision-dialog').close();}
$('close-dialog').onclick=()=>$('decision-dialog').close();
$('prev').onclick=()=>{page--;render();schedule()};$('next').onclick=()=>{page++;render();schedule()};for(const id of ['filter','page-size','query','view','priority'])$(id).oninput=()=>{page=0;render();schedule()};$('rescan').onclick=()=>{updateQueue();render();schedule();status('Reanálise concluída. Decisões anteriores preservadas.')}
$('open').onclick=$('start').onclick=()=>$('file').click();$('load-session').onclick=()=>$('session-file').click();
function replacing(){return !doc||confirm('Abrir outro acervo? Salve a sessão atual primeiro se desejar preservar o progresso.');}
$('file').onchange=async e=>{const f=e.target.files[0];if(!f)return;try{if(!replacing())return;status('Analisando arquivo local…');await new Promise(r=>setTimeout(r,30));const t=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await f.arrayBuffer());reset(t,f.name);}catch(e){status('Importação interrompida: '+e.message+'; use GEDCOM UTF-8.')}finally{$('file').value=''}};
function loadSession(s){if(s.format!=='crivo-session-v1')throw Error('Formato de sessão incompatível.');const d=C.parse(s.current);C.parse(s.original);doc=d;original=s.original;filename=s.filename;queue=Array.isArray(s.queue)?s.queue:[];decisions=s.decisions||{};history=s.history||[];redo=s.redo||[];geoNotes=Array.isArray(s.geoNotes)?s.geoNotes:[];module=C.MODS.includes(s.module)?s.module:'Pessoas';page=s.page||0;$('page-size').value=s.size||'7';$('filter').value=s.filter||'pending';$('query').value=s.query||'';$('view').value=s.view||'single';$('priority').value=s.priority||'all';updateQueue();render();schedule();status('Sessão privada retomada.');}
$('session-file').onchange=async e=>{try{if(e.target.files[0]&&replacing())loadSession(JSON.parse(await e.target.files[0].text()))}catch(e){status(e.message)}finally{$('session-file').value=''}};
$('restore').onclick=async()=>{try{if(!replacing())return;const d=await db(),s=await new Promise((res,rej)=>{const r=d.transaction('sessions').objectStore('sessions').get('active');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});if(!s)throw Error('Nenhuma sessão local salva.');loadSession(s)}catch(e){status(e.message)}};
$('save').onclick=()=>download(filename.replace(/\.ged(com)?$/i,'')+'.crivo.json',JSON.stringify(session()),'application/json');
$('original').onclick=()=>download(filename,original);
$('report').onclick=()=>download('crivo_relatorio.json',JSON.stringify({version:doc.version,review:stats(queue),structural:analysis.errors,geography:geoNotes,cases:queue.map(c=>({...c,decision:decisions[c.key]||null})),history:history.map(h=>({key:h.key,decision:h.decision,entries:h.entries,geoBefore:h.geoBefore,geoAfter:h.geoAfter,changes:h.changes.map(x=>({id:x.k,before:x.old?C.render(x.old).join('\n'):null,after:x.next?C.render(x.next).join('\n'):null}))}))},null,2),'application/json');
// A separate portable report: the complete audit report stays available.
let atlasCases=[];
function atlasBatch(){const offset=(+($('atlas-batch').value||0))*C.ATLAS_BATCH;return atlasCases.slice(offset,offset+C.ATLAS_BATCH)}
function atlasScope(){atlasCases=C.atlasPending(queue,decisions,{module:$('atlas-module').value,includeInfo:$('atlas-info').checked});$('atlas-batch').replaceChildren(...Array.from({length:Math.ceil(atlasCases.length/C.ATLAS_BATCH)},(_,i)=>new Option('Lote '+(i+1)+' · '+(i*C.ATLAS_BATCH+1)+'–'+Math.min(atlasCases.length,(i+1)*C.ATLAS_BATCH),String(i))));$('atlas-count').textContent=atlasCases.length+' pendência(s) disponível(is). Cada lote traz até '+C.ATLAS_BATCH+' casos; baixe os lotes desejados.';$('atlas-download').disabled=!atlasCases.length}
$('atlas-report').onclick=()=>{$('atlas-module').value='all';$('atlas-info').checked=false;atlasScope();$('atlas-dialog').showModal()};
$('atlas-module').onchange=$('atlas-info').onchange=atlasScope;
$('atlas-close').onclick=()=>$('atlas-dialog').close();
$('atlas-download').onclick=async()=>{const b=$('atlas-download'),batch=atlasBatch(),version=doc,name=filename.replace(/\.ged(com)?$/i,''),n=+($('atlas-batch').value||0)+1;b.disabled=true;try{const report=await C.atlasReport(analysis.model,batch,decisions);if(doc!==version)throw Error('A sessão mudou. Reabra a transferência.');download(name+'_pendencias_atlas_'+n+'.json',JSON.stringify(report,null,2),'application/json');$('atlas-count').textContent=report.findings.length+' pendência(s) no lote '+n+'. Importe o JSON em Pesquisas pendentes no Atlas.'}catch(e){$('atlas-count').textContent=e.message}finally{b.disabled=!atlasCases.length}};
$('export').onclick=()=>{const errors=C.validate(doc);if(errors.length){status('Exportação saneada bloqueada: '+errors.length+' alertas estruturais. Consulte Parentescos e corrija primeiro; o original continua disponível.');return;}const content=history.length?C.serialize(doc):original;try{C.parse(content);download(filename.replace(/\.ged(com)?$/i,'')+'_crivo.ged',content);status('GEDCOM exportado após validação. Importável no Atlas; mantenha a cópia original.')}catch(e){status(e.message)}};
// Fictional demo: first cousins (one ancestral couple), homonymous siblings, one duplicate identity pair.
const demo=`0 HEAD
1 SOUR CRIVO
1 GEDC
2 VERS 5.5.1
2 FORM LINEAGE-LINKED
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Bento /Vale/
1 SEX M
1 FAMS @F1@
0 @I2@ INDI
1 NAME Clara /Vale/
1 SEX F
1 FAMS @F1@
0 @I3@ INDI
1 NAME Ulisses /Vale/
1 SEX M
1 FAMC @F1@
1 FAMS @F2@
0 @I4@ INDI
1 NAME Iara /Vale/
1 SEX F
1 FAMC @F1@
1 FAMS @F3@
0 @I5@ INDI
1 NAME Lua /Vale/
1 SEX F
1 BIRT
2 DATE 1900
2 PLAC Vila Fictícia, CE
1 FAMC @F2@
1 FAMS @F4@
0 @I6@ INDI
1 NAME Sol /Horizonte/
1 SEX M
1 BIRT
2 DATE 1901
1 FAMC @F3@
1 FAMS @F4@
0 @I7@ INDI
1 NAME Estela /Horizonte/
1 SEX F
1 FAMC @F4@
0 @I8@ INDI
1 NAME Lua /Vale/
1 SEX F
1 BIRT
2 DATE 1890
1 FAMC @F2@
0 @I9@ INDI
1 NAME Nilo /Nuvem/
1 SEX M
1 BIRT
2 DATE 13/02/1902
1 _FSFTID FICT-000
1 SOUR @S1@
2 PAGE 52
0 @I10@ INDI
1 NAME Nilo /Nuvem/
1 SEX M
1 BIRT
2 DATE 13 FEB 1902
1 _FSFTID FICT-000
1 SOUR @S1@
2 PAGE 52
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 CHIL @I4@
0 @F2@ FAM
1 HUSB @I3@
1 CHIL @I5@
1 CHIL @I8@
0 @F3@ FAM
1 WIFE @I4@
1 CHIL @I6@
0 @F4@ FAM
1 HUSB @I6@
1 WIFE @I5@
1 CHIL @I7@
0 @S1@ SOUR
1 TITL Livro fictício da Vila
0 TRLR
`;
$('example').onclick=$('start-demo').onclick=()=>{if(replacing())reset(demo,'exemplo_ficticio.ged')};renderNav();
})();
