'use strict';
/* Contextual person editor. It delegates writes to existing, validated editors. */
const AtlasPersonUI=(()=>{
 const W=AtlasWorkspace,I=AtlasPersonInput,G=AtlasStudioModel,{el}=W;let memoBytes=null,memoDoc=null,memoKinshipBytes=null,memoKinship=null;
 const doc=()=>{if(memoBytes!==activeBytes){memoDoc=AtlasEdit.parse(decodeAtlasGedcom(activeBytes));memoBytes=activeBytes}return memoDoc};
  const genealogy=()=>{if(memoKinshipBytes!==activeBytes){memoKinship=G.index(doc(),people);memoKinshipBytes=activeBytes}return memoKinship};
  function coupleKinship(a,b){const result=G.documentedCommonAncestors(genealogy(),a,b,8),box=el('div',undefined,'atlas-couple-kinship');box.append(el('strong',result.common.length?'Ancestral(is) comum(ns) documentado(s)':'Nenhum ancestral comum localizado'));if(result.common.length){for(const item of result.common.slice(0,5)){const line=el('div',undefined,'atlas-couple-ancestor');line.append(relative(item.id,'Ancestral comum'),el('small',G.relationshipLabel(...item.closest)+' · '+item.independent+' caminho(s) independente(s)'));box.append(line)}if(result.common.length>5)box.append(el('small',(result.common.length-5)+' outro(s) ancestral(is) comum(ns) no horizonte.'))}else box.append(el('small',result.incomplete?'Ascendência incompleta: os registros disponíveis não permitem concluir ausência de parentesco.':'Não localizado até 8 gerações; isso não comprova ausência de parentesco.'));if(result.common.length&&result.incomplete)box.append(el('small','Há ramos sem progenitores registrados; os ancestrais listados são os vínculos comuns encontrados, não uma reconstrução completa.'));if(result.truncated||result.depthLimited)box.append(el('small','Busca limitada: '+(result.truncated?'limite computacional atingido. ':'')+(result.depthLimited?'há ascendência além de 8 gerações.':'')));return box}
 function button(label,action,cls='atlas-context-action'){const b=el('button',label,'tool-btn '+cls);b.type='button';b.onclick=action;return b}
 const text=(label,value)=>{const b=el('div',undefined,'atlas-context-copy');b.append(el('small',label),el('strong',value||'Não informado',value?'':'atlas-unknown'));return b};
 function line(label,value,action,actionLabel='Editar',extras=[]){
  const r=el('div',undefined,'atlas-context-row');const copy=text(label,value);copy.className+=' atlas-editable-value';copy.onclick=action;r.append(copy);const actions=el('div',undefined,'atlas-row-actions');const b=button(actionLabel,action);b.setAttribute('aria-label',actionLabel+' '+label);actions.append(b,...extras);r.append(actions);return r;
 }
 function eventLine(id,label,event,tag){
  const value=event?[I.dateDisplay(event.date),event.place,event.value&&event.value!=='Y'&&event.value!=='N'?event.value:''].filter(Boolean).join(' · ')||(event.tag==='DEAT'&&event.value==='Y'?'Falecimento registrado, sem data':'Registrado, sem detalhes'):'';
  const cite=event?button(event.citations?event.citations+' fonte(s)':'Fonte +',()=>AtlasSourceUI.manage(id,String(event.index)),'atlas-context-action atlas-source-action'):null;
  if(cite)cite.setAttribute('aria-label','Fontes de '+label);
  return line(label,value,()=>AtlasRecordUI.eventForm(id,event||null,tag),event?'Editar':'Adicionar',cite?[cite]:[]);
 }
 function eventsOf(events,tags){return events.filter(e=>tags.includes(e.tag))}
 function vitalRows(id,p,events){
  const panel=el('div',undefined,'atlas-context-list');
  panel.append(line('Nome completo',p.name,()=>W.quickPersonEditor(id,'name')),line('Sexo registrado',({M:'Masculino',F:'Feminino',X:'Outro / X'})[p.sex]||'',()=>W.quickPersonEditor(id,'sex')));
  for(const [label,tags] of [['Nascimento',['BIRT']],['Batismo',['CHR','BAPM']],['Falecimento',['DEAT']],['Sepultamento',['BURI']]]){
   const matches=eventsOf(events,tags);
   if(!matches.length)panel.append(eventLine(id,label,null,tags[0]));
   else matches.forEach((e,i)=>panel.append(eventLine(id,matches.length>1?label+' · registro '+(i+1):label,e,e.tag)));
  }
  const alternatives=(p.names||[]).filter(n=>n!==p.name);
  if(alternatives.length)panel.append(text('Nomes alternativos',alternatives.join(' · ')));
  const footer=el('div',undefined,'atlas-context-footer');footer.append(button('Todos os eventos',()=>AtlasRecordUI.profileEvents(id)),button('Editar ficha completa',()=>W.personEditor(id)));
  panel.append(footer);return panel;
 }
 function relative(id,role){
  const p=people[id];if(!p)return null;
  const r=el('button',undefined,'atlas-relative-row');r.type='button';r.dataset.id=id;r.setAttribute('aria-label','Abrir ficha: '+p.name+', '+role);
  const icon=el('span',p.name.charAt(0),'fs-person-icon '+(p.sex==='F'?'f':p.sex==='M'?'m':'u'));
  const copy=el('span',undefined,'atlas-relative-copy');copy.append(el('small',role),el('strong',p.name),el('small',[String(p.birthYear||'?')+' — '+String(p.deathYear||'?'),p.birthPlace||p.deathPlace||''].filter(Boolean).join(' · ')));
  r.append(icon,copy,el('span','›','atlas-relative-arrow'));return r;
 }
 function addRelative(id,role,label,familyId=''){return button('+ '+label,()=>W.relationship(id,{role,familyId}),'atlas-context-action atlas-add-relative')}
 function slot(id,personId,role,label,familyId){
  if(personId&&people[personId])return relative(personId,label+' registrado(a)');
  const row=el('div',undefined,'atlas-context-row atlas-empty-relative');row.append(text(label,'Não informado'),addRelative(id,role,'Adicionar '+label.toLowerCase(),familyId));return row;
 }
 function correctGroup(id,familyId){return button('Corrigir vínculos desta família',()=>correctLinks(id,familyId),'atlas-context-action atlas-correct-group')}
 function correctLinks(center,familyId=''){
  const bytes=activeBytes;if(!bytes||!people[center])return;
  const p=people[center],families=[...new Map([...(p.parentFamilies||[]),...(p.unions||[])].filter(f=>!familyId||f.id===familyId).map(f=>[f.id,f])).values()];
  W.dialog('Corrigir vínculos — '+p.name,(box,error,d)=>{
   box.append(el('p','Escolha o registro familiar incorreto. Nenhuma pessoa será excluída; apenas o vínculo selecionado será removido. Para cadastrar o vínculo correto, use os botões Adicionar na ficha.','edit-muted'));
   if(!families.length){box.append(el('p','Nenhum vínculo familiar registrado.'));return}
   const form=el('form'),options=[],entries=[];
   for(const f of families){
    for(const [role,personId] of [['HUSB',f.husbandId],['WIFE',f.wifeId],...f.children.map(x=>['CHIL',x])]){
     if(!personId)continue;
     const name=people[personId]?.name||personId,kind=role==='HUSB'?'Pai / cônjuge':role==='WIFE'?'Mãe / cônjuge':'Filho(a)';
     entries.push({role,personId,familyId:f.id});options.push([String(entries.length-1),name+' · '+kind+' · '+f.id+(personId===center?' (pessoa atual)':'')]);
    }
   }
   const selection=W.field(form,'Qual participação está incorreta?','membership','','select',[['','Escolha uma participação…'],...options]);selection.required=true;
   const preview=el('div',undefined,'atlas-relative-preview');preview.setAttribute('aria-live','polite');form.append(preview);
   const consent=W.field(form,'Conferi as pessoas afetadas e quero remover apenas este vínculo.','consent',false,'checkbox');consent.required=true;
   const refresh=()=>{
    const entry=selection.value===''?null:entries[Number(selection.value)];preview.replaceChildren();consent.checked=false;consent.disabled=true;
    if(!entry){preview.append(el('small','Selecione uma participação para conferir o impacto.'));return}
    try{
     const plan=AtlasEdit.unlinkPlan(doc(),entry.personId,entry.familyId,entry.role),name=people[entry.personId]?.name||entry.personId,others=[...new Set(entry.role==='CHIL'?plan.parents:[...plan.parents,...plan.children])].filter(x=>x!==entry.personId);
     preview.append(el('strong','Remover '+name+' da família '+entry.familyId));
     preview.append(el('p',entry.role==='CHIL'?'Somente esta pessoa deixará de ser filha neste grupo. Os irmãos permanecerão vinculados.':'A participação será removida de todo este núcleo, inclusive como progenitor(a) de todos os filhos deste grupo.'));
     if(others.length){preview.append(el('small','Pessoas diretamente afetadas: '+others.map(x=>people[x]?.name||x).join(' · ')))}
     if(plan.hasFamilyDetails)preview.append(el('small','Atenção: os eventos, notas e fontes do registro familiar continuarão nesta família. Confira-os antes de adicionar outro vínculo.'));
     preview.append(el('small','A versão anterior ficará no histórico da coleção.'));consent.disabled=false;
    }catch(e){preview.append(el('strong','Correção bloqueada'),el('p',e.message,'edit-muted'))}
   };
   selection.onchange=refresh;refresh();
   W.submit(form,box,error,d,()=>{
    if(bytes!==activeBytes)throw Error('A coleção mudou. Abra a ficha novamente.');
    if(!consent.checked||consent.disabled||selection.value==='')throw Error('Confira e confirme o impacto antes de remover.');
    const entry=entries[Number(selection.value)];
    return W.change('Correção de vínculo '+entry.familyId,document=>{AtlasEdit.unlinkSafe(document,entry.personId,entry.familyId,entry.role);return center});
   },'Remover vínculo');
  })
 }
 function group(title,sub){const g=el('div',undefined,'atlas-family-card');const h=el('div',undefined,'atlas-family-heading');h.append(el('strong',title));if(sub)h.append(el('small',sub));g.append(h);return g}
 function familyCards(id,p,events){
  const container=el('div',undefined,'atlas-family-cards');
  const origins=p.parentFamilies||[],unions=p.unions||[];
  const intro=el('p','Escolha uma pessoa para abrir sua ficha ou inclua um familiar diretamente no grupo correto.','atlas-family-intro');container.append(intro);
  if(!origins.length){const g=group('Pais e irmãos','Família de origem ainda não registrada');g.append(slot(id,null,'father','Pai',''),slot(id,null,'mother','Mãe',''));container.append(g)}
  else origins.forEach((f,i)=>{
   const hypothesis=p.parentFamilyStatus?.[f.id]?.hypothesis;const g=group(hypothesis?'Filiação alternativa — hipótese':origins.length>1?'Família de origem '+(i+1):'Pais e irmãos',f.id+(hypothesis?' · Não confirmada':''));if(hypothesis)g.append(el('p','Vínculo documental a investigar; não representa ascendência biológica confirmada.','atlas-family-intro'));
   g.append(slot(id,f.husbandId,'father','Pai',f.id),slot(id,f.wifeId,'mother','Mãe',f.id));
   const siblings=(f.children||[]).filter(x=>x!==id&&people[x]);for(const sibling of siblings)g.append(relative(sibling,'Irmão(ã) nesta família'+(hypothesis||people[sibling]?.parentFamilyStatus?.[f.id]?.hypothesis?' — hipótese':'')));
   g.append(addRelative(id,'sibling','Adicionar irmão(ã) nesta família',f.id),correctGroup(id,f.id));container.append(g);
  });
  if(!unions.length){const g=group('Cônjuges e filhos','Nenhuma união ou descendência registrada');g.append(addRelative(id,'partner','Adicionar cônjuge'),addRelative(id,'child','Adicionar filho(a)'));container.append(g)}
  else {
   unions.forEach((f,i)=>{
    const g=group(unions.length>1?'União / família '+(i+1):'Cônjuges e filhos',f.id);
    const spouses=f.parents.filter(x=>x!==id&&people[x]);for(const spouse of spouses){g.append(relative(spouse,'Cônjuge / parceiro(a)'),coupleKinship(id,spouse));}
    if(!spouses.length)g.append(addRelative(id,'partner','Adicionar cônjuge',f.id));
    const marriages=events.filter(e=>e.record===f.id&&e.tag==='MARR');
    if(!marriages.length)g.append(eventLine(f.id,'Casamento',null,'MARR'));
    else marriages.forEach((e,i)=>g.append(eventLine(f.id,marriages.length>1?'Casamento · registro '+(i+1):'Casamento',e,'MARR')));
    for(const child of f.children.filter(x=>people[x]))g.append(relative(child,'Filho(a)'+(people[child]?.parentFamilyStatus?.[f.id]?.hypothesis?' — hipótese':'')));
    g.append(addRelative(id,'child','Adicionar filho(a) nesta família',f.id),correctGroup(id,f.id));container.append(g);
   });
   container.append(addRelative(id,'partner','Adicionar outra união','__new'));
  }
  return container;
 }
 function decorate(id){
  const p=people[id],facts=P.querySelector('[data-fs-section=facts]'),family=P.querySelector('[data-fs-section=family]');if(!p||!facts||!family||!activeBytes)return;
  let events;try{events=AtlasRecords.events(doc(),new Set([id,...(p.unions||[]).map(f=>f.id)]))}catch(e){return} // fallback retains original profile
  const vitals=vitalRows(id,p,events.filter(e=>e.record===id)),families=familyCards(id,p,events);
  // Replace the read-only projections, not the existing documentary/advanced actions.
  facts.querySelector('.facts')?.replaceWith(vitals);facts.querySelector('.fs-extra')?.remove();
  family.querySelector('.fs-family-content')?.replaceWith(families);family.querySelector('.kin')?.remove();
  const advanced=facts.querySelector('.studio-profile-extra');if(advanced){const d=el('details',undefined,'atlas-profile-details');d.append(el('summary','Pesquisa, identificação e histórico'));d.open=document.documentElement.dataset.atlasExperience==='advanced';advanced.replaceWith(d);d.append(advanced)}
  const history=button('Histórico da pessoa',()=>W.history(id));const footer=el('div',undefined,'atlas-context-footer');footer.append(history);facts.append(footer);
 }
 return {decorate,correctLinks};
})();
