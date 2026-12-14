'use strict';
const AtlasVisualUI=(()=>{
const V=AtlasVisualModel,M=AtlasStudioModel,{el}=AtlasWorkspace;
const views=[['pedigree','Pedigree'],['costados','Costados numerados'],['genogram','Genograma'],['timeline','Linha do tempo'],['map','Mapa de eventos'],['paths','Caminhos de parentesco']];
const button=(s,fn)=>{const b=el('button',s,'tool-btn');b.type='button';b.onclick=fn;return b};
const note=s=>el('p',s,'studio-muted');
function render(root,d,{picker,openPerson,selected}){
 const byId=new Map(d.persons.map(p=>[p.id,p])),name=id=>byId.get(id)?.name||id;
 const chooser=picker(root,'Pessoa de referência',selected),controls=el('div',undefined,'studio-actions'),view=el('select'),depth=el('select'),scope=el('select'),otherBox=el('div'),other=picker(otherBox,'Segunda pessoa'),out=el('div',undefined,'visual-output');
 view.setAttribute('aria-label','Visualização');depth.setAttribute('aria-label','Gerações');scope.setAttribute('aria-label','Abrangência da cronologia');
 for(const [k,label] of views)view.add(new Option(label,k));view.value='pedigree';
 for(let n=2;n<=7;n++)depth.add(new Option(n+' gerações',String(n)));depth.value='4';
 scope.add(new Option('Individual','individual'));scope.add(new Option('Familiar','family'));scope.value='individual';
 controls.append(view,depth,scope,button('Atualizar',draw));root.append(controls,otherBox,out);
 function card(id,detail=''){
  const p=byId.get(id),b=p?button(p.name,()=>openPerson(id)):el('div','Não registrado','visual-person');
  b.className='visual-person';b.dataset.sex=p?.sex||'U';
  if(p)b.append(el('small',[p.birthYear||'?',p.deathYear||'?'].join(' – ')+' · '+id));
  if(detail)b.append(el('small',detail));return b;
 }
 function frame(){
  const box=el('div',undefined,'visual-frame'),bar=el('div',undefined,'visual-toolbar'),viewport=el('div',undefined,'visual-viewport'),canvas=el('div',undefined,'visual-canvas');let zoom=1;
  const display=el('span','100%');function scale(n){const ratio=Math.max(.35,Math.min(2,n))/zoom;const cy=(viewport.scrollTop||0)+(viewport.clientHeight||0)/2,cx=(viewport.scrollLeft||0)+(viewport.clientWidth||0)/2;zoom*=ratio;canvas.style.zoom=String(zoom);viewport.scrollTop=Math.max(0,cy*ratio-(viewport.clientHeight||0)/2);viewport.scrollLeft=Math.max(0,cx*ratio-(viewport.clientWidth||0)/2);display.textContent=Math.round(zoom*100)+'%'}
  function center(){viewport.scrollLeft=0;viewport.scrollTop=Math.max(0,(Number(canvas.dataset.center)||0)*zoom-(viewport.clientHeight||300)/3)}
  bar.append(button('−',()=>scale(zoom-.15)),display,button('+',()=>scale(zoom+.15)),button('100%',()=>scale(1)),button('Centralizar',center),button('Tela cheia',async()=>{try{if(document.fullscreenElement===box)await document.exitFullscreen();else if(box.requestFullscreen)await box.requestFullscreen();else box.classList.toggle('visual-expanded')}catch{box.classList.toggle('visual-expanded')}}));
  viewport.setAttribute('tabindex','0');viewport.setAttribute('aria-label','Área rolável do gráfico');viewport.append(canvas);box.append(bar,viewport);out.append(box);return {canvas,center};
 }
 function draw(){
  out.replaceChildren();const id=chooser.value,k=view.value;depth.hidden=!['pedigree','costados','paths'].includes(k);scope.hidden=k!=='timeline';otherBox.hidden=k!=='paths';
  if(!byId.has(id)){out.append(note('Escolha uma pessoa para começar.'));return}
  if(k==='pedigree'||k==='costados'){
   const r=V.pedigree(d,id,+depth.value),known=r.slots.filter(x=>x.id&&!x.cycle).length-1,repeats=[...r.counts.values()].filter(n=>n>1).length;
   out.append(note(known+' posições ancestrais preenchidas de '+(r.slots.length-1)+' · '+repeats+' ancestrais repetidos. Posições não preenchidas não são pessoas diferentes. O vínculo de origem registrado pode não ser comprovadamente biológico.'));
   if(r.warnings.length)out.append(note(r.warnings.join(' · ')));
   const label=s=>'Nº '+s.n+(s.cycle?' · ciclo interrompido':s.id&&r.counts.get(s.id)>1?' · repetido ('+r.counts.get(s.id)+'×)':'');
   if(k==='costados'){
    const table=el('div',undefined,'visual-costados');for(let g=0;g<=r.depth;g++){const group=el('section');group.append(el('h3',g===0?'Pessoa central':'Geração '+g));for(const s of r.slots.filter(x=>x.g===g))group.append(card(s.id,label(s)));table.append(group)}out.append(table);
    out.append(button('Exportar costados CSV',()=>AtlasWorkspace.download(new TextEncoder().encode(M.csv([['Posição','Geração','ID GEDCOM','Nome','Situação'],...r.slots.map(s=>[s.n,s.g,s.id,name(s.id),s.cycle?'Ciclo':s.id?'Registrado':'Desconhecido'])])),'atlas-costados-numerados.csv')));
   }else{
    const {canvas,center}=frame();canvas.classList.add('visual-pedigree');const h=2**r.depth*78,w=(r.depth+1)*240;canvas.style.width=w+'px';canvas.style.height=h+'px';
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 '+w+' '+h);svg.setAttribute('aria-hidden','true');svg.classList.add('visual-edges');
    const y=s=>(s.n-2**s.g+.5)*h/2**s.g;
    for(const s of r.slots){if(s.g){const parent=r.slots[Math.floor(s.n/2)-1],x=(s.g-1)*240+210,mid=x+15,line=document.createElementNS('http://www.w3.org/2000/svg','path');line.setAttribute('d','M '+x+' '+y(parent)+' H '+mid+' V '+y(s)+' H '+(s.g*240+10));svg.append(line)}const b=card(s.id,label(s)),holder=el('div',undefined,'visual-slot');holder.style.left=s.g*240+10+'px';holder.style.top=y(s)+'px';holder.append(b);canvas.append(holder)}canvas.prepend(svg);canvas.dataset.center=String(h/2);requestAnimationFrame(center);
   }
  }else if(k==='genogram'){
   out.append(note('Núcleos familiares documentados em três níveis. Quadrado: masculino; círculo: feminino; losango: não informado. Linhas ligam membros ao registro familiar, não provam parentesco biológico. Cada família tem o próprio ID.'));
   const {canvas}=frame();canvas.classList.add('visual-genogram');
   for(const group of V.familyGroups(d,id)){const section=el('section');section.append(el('h3',group.label));if(!group.families.length)section.append(note('Nenhum núcleo registrado.'));for(const f of group.families){const unit=el('article',undefined,'visual-family'),parents=el('div',undefined,'visual-members'),children=el('div',undefined,'visual-members');for(const p of f.parents)parents.append(card(p,p===id?'Pessoa central':''));for(const c of f.children)children.append(card(c,c===id?'Pessoa central':'Filho(a)'));unit.append(parents,el('div',f.id+' · '+(f.events.find(e=>e.tag==='MARR')?.date||'União / família registrada'),'visual-family-link'),children);section.append(unit)}canvas.append(section)}
  }else if(k==='timeline'){
   const events=V.chronology(d,id,scope.value==='family');out.append(note('Datas com qualificadores, intervalos, calendários especiais e datas ausentes ficam em uma seção separada. Eventos do mesmo ano não têm ordem exata presumida.'));
   for(const [title,items] of [['Ano registrado',events.filter(x=>x.year!==null)],['Datas incertas ou ausentes',events.filter(x=>x.year===null)]]){out.append(el('h3',title));if(!items.length)out.append(note('Nenhum evento.'));for(const e of items){const row=el('article',undefined,'visual-event');row.append(el('strong',e.date||'Sem data'),el('div',e.label+' · '+e.name),note([e.place,e.value].filter(Boolean).join(' · ')));if(e.kind==='INDI')row.append(button('Abrir ficha',()=>openPerson(e.record)));out.append(row)}}
  }else if(k==='map'){
   const {mapped,missing}=V.locations(d,id);out.append(note('Mapa esquemático de coordenadas cadastradas, offline. Não consulta serviços externos nem presume trajetos. Eventos familiares são identificados como tais.'));
   if(mapped.length){
    const {canvas}=frame(),plot=el('div',undefined,'visual-map');plot.setAttribute('aria-label','Grade de latitude e longitude');canvas.append(plot);
    const points=new Map();for(const e of mapped){const key=e.lat+','+e.lon;if(!points.has(key))points.set(key,[]);points.get(key).push(e)}
    const coords=[...points.values()].map(es=>es[0]),minX=Math.min(...coords.map(e=>e.lon)),maxX=Math.max(...coords.map(e=>e.lon)),minY=Math.min(...coords.map(e=>e.lat)),maxY=Math.max(...coords.map(e=>e.lat)),spanX=Math.max(maxX-minX,.1),spanY=Math.max(maxY-minY,.1);
    let i=0;for(const es of points.values()){const e=es[0],n=++i,b=button(String(n),()=>document.getElementById('visual-point-'+n)?.scrollIntoView({block:'center'}));b.className='visual-pin';b.style.left=(10+80*(e.lon-minX+(spanX-(maxX-minX))/2)/spanX)+'%';b.style.top=(90-80*(e.lat-minY+(spanY-(maxY-minY))/2)/spanY)+'%';b.setAttribute('aria-label',e.path);plot.append(b);const info=el('article',undefined,'visual-event');info.id='visual-point-'+n;info.append(el('strong',n+' · '+e.path),note(e.lat+', '+e.lon),...es.map(x=>note(x.label+' · '+(x.date||'Sem data')+' · '+x.name)));out.append(info)}
   }
   out.append(el('h3','Eventos sem coordenadas vinculadas ('+missing.length+')'));for(const e of missing)out.append(note(e.label+' · '+(e.date||'Sem data')+' · '+(e.place||'Lugar sem cadastro válido')));if(!mapped.length)out.append(note('Cadastre coordenadas em Lugares e vincule o registro ao evento para exibi-lo aqui.'));
  }else{
   const b=other.value;if(!byId.has(b)||b===id){out.append(note('Selecione duas pessoas diferentes.'));return}
   const r=M.relationship(d.graph,id,b,+depth.value),common=r.common.filter(c=>c.independent>0);
   out.append(note(common.length+' ancestrais comuns com caminhos independentes · '+(r.truncated?'Resultado parcial pelo limite de cálculo. ':'')+'Até quatro exemplos por ancestral; não é coeficiente genético.'));
   const {canvas}=frame();canvas.classList.add('visual-paths');for(const a of common.slice(0,50)){const unit=el('article',undefined,'visual-path');unit.append(el('h3',name(a.id)+' · '+M.relationshipLabel(...a.closest)),note(a.independent+' pares de caminhos independentes encontrados'));for(const [l,r] of a.examples){const line=el('div',undefined,'visual-pathline');for(const [j,x] of [...l,...r.slice(0,-1).reverse()].entries()){if(j)line.append(el('span',j<l.length?'→':'←'));line.append(card(x,x===a.id?'Ancestral comum':''))}unit.append(line)}canvas.append(unit)}if(common.length>50)out.append(note('Exibidos 50 ancestrais; consulte a seção Parentescos para a lista completa.'));if(!common.length)out.append(note('Nenhum caminho independente encontrado no horizonte selecionado.'));
  }
 }
 view.onchange=draw;chooser.onchange=draw;other.onchange=draw;scope.onchange=draw;depth.onchange=draw;draw();
}
return {render};
})();
