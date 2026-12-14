'use strict';
const AtlasEndogamyUI=(()=>{
const E=AtlasEndogamyModel,M=AtlasStudioModel,{el}=AtlasWorkspace;
const btn=(t,fn)=>{const b=el('button',t,'tool-btn');b.type='button';b.onclick=fn;return b};
const note=(t,cls='studio-muted')=>el('p',t,cls);
const pct=v=>v===null?'Não calculável':(v*100).toLocaleString('pt-BR',{maximumFractionDigits:6})+'%';
function render(root,d,doc,{picker,openPerson,selected,second,list,row,csv}){
 const model=E.input(doc),names=new Map(d.persons.map(p=>[p.id,p])),name=id=>names.get(id)?.name||id;
 root.append(note('Análise genealógica, não exame genético. O coeficiente φ mede o compartilhamento esperado por ancestralidade; F de uma pessoa é φ entre seus progenitores. Todos os resultados pressupõem fundadores desconhecidos não aparentados e sem endogamia. Um zero significa apenas que nenhum parentesco foi calculado no modelo. Não é garantia de ausência de parentesco.'));
 const opts=el('div',undefined,'endo-options'),check=el('input'),label=el('label');check.type='checkbox';check.id='endo-assumed';label.append(check,el('span','Considerar famílias de origem únicas sem tipo declarado como vínculos biológicos (estimativa condicional)'));opts.append(label,note('Desmarcado: somente ligações explicitamente biológicas. Origem ausente é fronteira desconhecida. Famílias ambíguas, vínculos contestados e ciclos bloqueiam o cálculo afetado.'));root.append(opts);
 const pair=el('div',undefined,'studio-pair'),a=picker(pair,'Pessoa A',selected),b=picker(pair,'Pessoa B (opcional)',second),bar=el('div',undefined,'studio-actions'),out=el('div',undefined,'endo-output');root.append(pair,bar,out);
 const scopeLabel=()=>check.checked?'Estimativa com vínculos não classificados permitidos':'Somente vínculos biológicos explícitos';
 const status=r=>r.value===null?r.reason:(r.assumed?'Vínculos sem classificação presumidos · ':'')+'Fronteira desconhecida: fundadores presumidos independentes';
 const metric=(title,r)=>{const box=el('div',undefined,'endo-metric');box.append(el('small',title),el('strong',pct(r.value)),note(status(r)));return box};
 function task(fn){out.replaceChildren();try{fn()}catch(e){out.append(note(e.message,'edit-error'))}}
 function need(){if(!names.has(a.value))throw Error('Selecione a pessoa A.');return a.value}
 function compare(){task(()=>{
  const id=need(),other=b.value;if(other===id)throw Error('Escolha duas pessoas diferentes ou deixe B vazia.');
  const c=E.calculate(model,other?[id,other]:[id],check.checked),grid=el('div',undefined,'endo-grid');
  grid.append(metric('Endogamia individual F · '+name(id),c.individual(id)));
  if(other){grid.append(metric('Endogamia individual F · '+name(other),c.individual(other)),metric('Parentesco φ · '+name(id)+' × '+name(other),c.pair(id,other)));out.append(note('O φ desse par também corresponde ao F esperado de um filho biológico desse par, sob as mesmas premissas.'))}
  out.prepend(grid);out.append(note(scopeLabel()+' · '+c.calculated+'/'+c.scope+' pessoas na ascendência processada. Nenhuma conclusão clínica.'));
  const pairs=[['Medida','Pessoa A','Pessoa B','Valor decimal','Situação','Premissa'],['F',name(id),'',c.individual(id).value,status(c.individual(id)),scopeLabel()]];
  if(other){for(const [t,x,y,r] of [['F',other,'',c.individual(other)],['φ',id,other,c.pair(id,other)]])pairs.push([t,name(x),y?name(y):'',r.value,status(r),scopeLabel()])}
  out.append(btn('Exportar comparação (CSV)',()=>csv('atlas-comparacao-endogamia',pairs)));
  if(other){const r=M.relationship(d.graph,id,other,8),common=r.common.filter(x=>x.independent>0);out.append(el('h3','Caminhos documentais (até 8 gerações)'),note('Consulta independente do cálculo. Pode incluir vínculos de origem sem tipo. '+(r.truncated?'Resultado parcial.':'')));
  list(out,common,x=>name(x.id),x=>{const n=row(name(x.id),M.relationshipLabel(...x.closest)+' · '+x.independent+' pares de caminhos independentes',[btn('Abrir ficha',()=>openPerson(x.id))]);const detail=el('details');detail.append(el('summary','Examinar exemplos'));for(const [l,r] of x.examples)detail.append(note(l.map(name).join(' → ')),note(r.map(name).join(' → ')));n.firstChild.append(detail);return n})}
 })}
 function batch(){task(()=>{
  const c=E.calculate(model,null,check.checked),families=[...model.families.values()].filter(f=>f.parents.length===2||f.invalid),results=families.map(f=>({f,result:f.invalid||f.parents.length!==2?{value:null,reason:'Papéis parentais inválidos'}:c.pair(...f.parents)}));
  results.sort((x,y)=>(y.result.value??-1)-(x.result.value??-1));
  const positive=results.filter(x=>x.result.value>0),unknown=results.filter(x=>x.result.value===null),zero=results.filter(x=>x.result.value===0);
  const grid=el('div',undefined,'endo-grid');for(const [label,value] of [['Uniões analisadas',results.length],['φ positivo',positive.length],['φ zero no modelo',zero.length],['Não calculáveis',unknown.length],['Positivas entre calculáveis',positive.length+zero.length?pct(positive.length/(positive.length+zero.length)):'—']]){const item=el('div',undefined,'endo-metric');item.append(el('small',label),el('strong',String(value)));grid.append(item)}out.append(grid,note(scopeLabel()+'. Inclui registros familiares com dois progenitores/cônjuges, diferenciando casamento registrado de outras uniões. '+c.calculated+'/'+c.scope+' pessoas processadas; denominador é o número de famílias listadas, não toda a população.'));
  const select=el('select'),listBox=el('div');select.setAttribute('aria-label','Filtrar uniões');for(const [k,t] of [['positive','Com parentesco calculado'],['all','Todas'],['blocked','Não calculáveis'],['zero','Zero no modelo']])select.add(new Option(t,k));select.value='positive';out.append(select,listBox);
  function refresh(){listBox.replaceChildren();const rows=select.value==='positive'?positive:select.value==='blocked'?unknown:select.value==='zero'?zero:results;list(listBox,rows,x=>x.f.id+' '+x.f.parents.map(name).join(' '),x=>row(x.f.parents.map(name).join(' + ')||x.f.id,x.f.id+' · '+(x.f.marriage?'Casamento registrado':'Família / união')+' · φ '+pct(x.result.value)+' · '+status(x.result),x.f.parents.filter(p=>names.has(p)).map(p=>btn('Ficha: '+name(p),()=>openPerson(p)))))}
  select.onchange=refresh;refresh();
  out.append(btn('Exportar todas as uniões (CSV)',()=>csv('atlas-endogamia-unioes',[['Família','Pessoa A','Pessoa B','Casamento registrado','φ decimal','Situação','Premissa'],...results.map(x=>[x.f.id,name(x.f.parents[0]),name(x.f.parents[1]),x.f.marriage?'Sim':'Não',x.result.value,status(x.result),scopeLabel()])])),btn('Exportar F individual (CSV)',()=>csv('atlas-endogamia-pessoas',[['ID','Nome','F decimal','Situação','Premissa'],...d.persons.map(p=>{const r=c.individual(p.id);return [p.id,p.name,r.value,status(r),scopeLabel()]})])));
 })}
 function founders(){task(()=>{
  const id=need(),r=E.frontier(model,id);out.append(el('h3','Fronteira ancestral de '+name(id)),note('Critério documental: ascendentes sem progenitores biológicos registrados no grafo aceito (origens sem classificação incluídas). São candidatos a fundadores do acervo, não fundadores históricos da população. Uma família fundadora candidata tem dois indivíduos nessa fronteira e um filho no ramo analisado. '+(r.truncated?'Busca parcial pelo limite.':'')),note(r.roots.length+' pessoas na fronteira · '+r.families.length+' famílias candidatas · '+r.unresolved.length+' origens inconsistentes ou ambíguas. Ciclos podem impedir que um ramo alcance a fronteira.'));
  list(out,r.roots,x=>name(x),x=>row(name(x),x+' · '+(model.nodes.get(x)?.type==='nonbiological'?'Só origem não biológica registrada':'Sem ascendência conhecida'),[btn('Abrir ficha',()=>openPerson(x))]));
  out.append(el('h3','Famílias candidatas'));list(out,r.families,x=>x.parents.map(name).join(' '),x=>row(x.parents.map(name).join(' + '),x.id,x.parents.map(p=>btn('Ficha: '+name(p),()=>openPerson(p)))));
  if(r.unresolved.length){out.append(el('h3','Origens a revisar'));list(out,r.unresolved,x=>name(x),x=>row(name(x),model.nodes.get(x)?.reason||'Vínculo inconsistente',[btn('Abrir ficha',()=>openPerson(x))]))}
  out.append(btn('Exportar fronteira (CSV)',()=>csv('atlas-fundadores-candidatos',[['Tipo','ID','Nome / integrantes','Critério'],...r.roots.map(x=>['Pessoa',x,name(x),'Sem origem biológica registrada']),...r.families.map(x=>['Família',x.id,x.parents.map(name).join(' + '),'Dois membros na fronteira']),...r.unresolved.map(x=>['Revisar',x,name(x),model.nodes.get(x)?.reason])])))
 })}
 function network(){task(()=>{
  const id=need();out.append(note('Rede documental: cada pessoa e cada família aparece uma única vez. Linhas contínuas = progenitor/cônjuge registrado; tracejadas = filho registrado. Não equivalem a confirmação biológica. Selecione o alcance; limite de 100 nós.'));
  const select=el('select'),frame=el('div',undefined,'visual-frame'),toolbar=el('div',undefined,'visual-toolbar'),vp=el('div',undefined,'visual-viewport'),canvas=el('div',undefined,'endo-network');let zoom=1;
  select.setAttribute('aria-label','Alcance da rede');for(let i=1;i<=3;i++)select.add(new Option(i+' nível(is) familiar(es)',String(i)));select.value='2';
  const info=el('p',undefined,'studio-muted'),z=el('span','100%');const scale=n=>{zoom=Math.max(.35,Math.min(2,n));canvas.style.zoom=String(zoom);z.textContent=Math.round(zoom*100)+'%'};
  toolbar.append(select,btn('−',()=>scale(zoom-.15)),z,btn('+',()=>scale(zoom+.15)),btn('Centralizar',()=>{vp.scrollLeft=0;vp.scrollTop=0}),btn('Tela cheia',async()=>{try{if(document.fullscreenElement===frame)await document.exitFullscreen();else if(frame.requestFullscreen)await frame.requestFullscreen();else frame.classList.toggle('visual-expanded')}catch{frame.classList.toggle('visual-expanded')}}));vp.append(canvas);frame.append(toolbar,vp);out.append(info,frame);
  function draw(){const r=E.network(d,id,+select.value);canvas.replaceChildren();const groups=new Map();for(const n of r.nodes){if(!groups.has(n.level))groups.set(n.level,[]);groups.get(n.level).push(n)}
   const height=Math.max(260,...[...groups.values()].map(g=>g.length*78+16)),width=(Math.max(0,...groups.keys())+1)*240;
   canvas.style.width=width+'px';canvas.style.height=height+'px';const pos=new Map(),svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 '+width+' '+height);svg.classList.add('visual-edges');svg.setAttribute('aria-hidden','true');
   for(const [level,ns] of groups)for(const [i,n] of ns.entries()){const x=level*240+12,y=i*78+12;pos.set(n.key,{x,y:y+32});const holder=el('div',undefined,'endo-node');holder.style.left=x+'px';holder.style.top=y+'px';const p=names.get(n.id);const card=n.kind==='p'?btn(name(n.id),()=>openPerson(n.id)):el('div','Família '+n.id,'endo-family');if(n.kind==='p'){card.className='visual-person';card.dataset.sex=p?.sex||'U';card.append(el('small',n.id+(n.id===id?' · Pessoa central':'')))}else card.append(el('small','Registro familiar'));holder.append(card);canvas.append(holder)}
   for(const e of r.edges){const a=pos.get(e.from),b=pos.get(e.to),right=a.x<b.x,ax=a.x+(right?200:0),bx=b.x+(right?0:200),line=document.createElementNS('http://www.w3.org/2000/svg','path');line.setAttribute('d','M '+ax+' '+a.y+' C '+(ax+(bx-ax)/2)+' '+a.y+' '+(ax+(bx-ax)/2)+' '+b.y+' '+bx+' '+b.y);if(e.role==='child')line.setAttribute('stroke-dasharray','5 4');svg.append(line)}canvas.prepend(svg);info.textContent=r.nodes.length+' nós · '+r.edges.length+' vínculos'+(r.truncated?' · Limite alcançado; rede parcial':'');vp.scrollTop=0;vp.scrollLeft=0}
  select.onchange=draw;draw();
 })}
 bar.append(btn('Calcular coeficientes',compare),btn('Analisar uniões do acervo',batch),btn('Famílias fundadoras',founders),btn('Rede familiar',network));
 check.onchange=()=>{out.replaceChildren(note('Premissa alterada. Execute a análise novamente.'))};
 out.append(note('Escolha uma análise. Os dados permanecem neste navegador.'));
}
return {render};
})();
