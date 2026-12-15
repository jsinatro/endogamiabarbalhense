'use strict';
/* Relatórios privados, somente leitura. Motor independente de DOM e rede. */
const AtlasReportsModel=(()=>{
 const ref=id=>'@'+String(id||'').replace(/^@|@$/g,'')+'@',plain=id=>id.replace(/^@|@$/g,'');
 const unique=a=>[...new Set(a)], esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const labels={gift:'Álbum de história familiar',profile:'Ficha genealógica',ancestors:'Árvore de ascendência',descendants:'Árvore de descendência',audit:'Caderno de revisão genealógica'};
 const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'],pt=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
 function date(s){return String(s||'').replace(/\b(ABT|BEF|AFT|EST|CAL|BET|AND|FROM|TO|INT)\b/g,v=>({ABT:'cerca de',BEF:'antes de',AFT:'após',EST:'estimado',CAL:'calculado',BET:'entre',AND:'e',FROM:'de',TO:'até',INT:'interpretado'})[v]).replace(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\b/g,v=>pt[months.indexOf(v)])}
 function visibility(C,r,include){
  const has=t=>C.kids(r,t).length>0,values=t=>C.refs(r,t).map(v=>v.trim().toUpperCase()),yes=t=>C.kids(r,t).some(e=>e.value.trim().toUpperCase()!=='N'&&(e.value.trim().toUpperCase()==='Y'||C.val(e,'DATE')||C.val(e,'PLAC')));
  const name=C.names(r)[0]||'',restricted=has('RESN')||values('_NEXO_ALT').some(v=>/^RESN(?:\s|$)/.test(v))||/^(pessoa protegida|living|private|vivo|viva)$/i.test(name),privateFlag=restricted||has('_NEXO_PRIVACY')||values('_NEXO_ALT').some(v=>/^DEAT\s+N(?:\s|$)/.test(v))||values('DEAT').includes('N')||[...values('_LIVING'),...values('LIVING')].some(v=>!['N','NO','FALSE','0'].includes(v));
  const dates=t=>C.kids(r,t).map(e=>C.val(e,'DATE')).filter(Boolean),years=a=>a.flatMap(s=>[...s.matchAll(/\b\d{4}\b/g)].map(x=>Number(x[0]))),birth=years(dates('BIRT')),death=years([...dates('DEAT'),...dates('BURI')]);
  const contradictory=death.some(y=>y>new Date().getFullYear())||(birth.length&&death.length&&Math.max(...death)<Math.min(...birth));
  const dead=!privateFlag&&!contradictory&&(yes('DEAT')||yes('BURI'));
  return {dead,allowed:!restricted&&(include||dead)};
 }
 // A mesma disposição vertical é compartilhada pelo PDF e pela prévia HTML.
 function ancestorLayout(panel){
  const columns=panel.columns.map(a=>a.slice());while(columns.length>1&&!columns.at(-1).length)columns.pop();
  const slots=2**(columns.length-1);
  return {slots,level:panel.level,layers:columns.map((r,j)=>r.map(z=>({...z,start:z.slot*slots/2**j,span:slots/2**j,parent:j?columns[j-1].findIndex(x=>x.slot===Math.floor(z.slot/2)):-1})))};
 }
 function descendantPanels(rows){
  if(!rows.length)return [];
  const byId=new Map(rows.map(r=>[r.p.id,r])),queue=[rows[0]],expanded=new Set(),panels=[];
  // Até quatro caixas na base: famílias maiores continuam em painéis adicionais.
  for(let k=0;k<queue.length;k++){
   const r=queue[k];if(expanded.has(r.p.id))continue;expanded.add(r.p.id);
   const segments=[];
   for(const child of r.children){
    const gs=byId.get(child.p.id)?.children||[];
    if(!gs.length)segments.push({child,gs:[],units:1});
    else for(let i=0;i<gs.length;i+=4){const chunk=gs.slice(i,i+4);segments.push({child,gs:chunk,units:chunk.length});for(const g of chunk)if(byId.has(g.p.id)&&!expanded.has(g.p.id))queue.push(byId.get(g.p.id))}
   }
   const batches=[];let batch=[],units=0;
   for(const seg of segments){if(units+seg.units>4){batches.push(batch);batch=[];units=0}batch.push(seg);units+=seg.units}
   if(batch.length||!batches.length)batches.push(batch);
   batches.forEach((list,part)=>{
    const slots=Math.max(1,list.reduce((a,b)=>a+b.units,0)),layers=[[{p:r.p,via:'',start:0,span:slots,parent:-1}]],children=[],grandchildren=[];let start=0;
    list.forEach(({child,gs,units},i)=>{
     children.push({...child,start,span:units,parent:0,via:child.via||''});
     gs.forEach((g,j)=>grandchildren.push({...g,start:start+j,span:1,parent:i,via:g.via||''}));
     start+=units;
    });
    if(children.length)layers.push(children);if(grandchildren.length)layers.push(grandchildren);
    panels.push({slots,level:r.level,layers,part});
   });
  }
  return panels;
 }
 function make(C,text,rootId,options={},audit){
  const type=options.type||'gift',include=options.include===true,depth=Math.max(1,Math.min(10,Math.trunc(Number(options.depth)||5))),root=ref(rootId);
  if(!labels[type])throw Error('Tipo de relatório desconhecido.');
  const doc=C.parse(text),m=C.model(doc),r=m.people.get(root);
  if(!r)throw Error('Pessoa não encontrada no GEDCOM mestre.');
  const can=id=>!!m.people.get(id)&&visibility(C,m.people.get(id),include).allowed;
  if(!can(root))throw Error('Pessoa sem óbito registrado ou com restrição de privacidade. Confira a opção de relatório privado e as restrições da ficha.');
  const persons=new Map(),warnings=new Set(),hidden=new Set(),MAX=1200;
  function person(id){
   if(!m.people.has(id))return null;
   if(!can(id)){hidden.add(id);return null}
   if(persons.has(id))return persons.get(id);
   if(persons.size>=MAX)throw Error('O recorte ultrapassa 1.200 pessoas. Reduza o número de gerações para manter o PDF legível.');
   const rr=m.people.get(id),ev=t=>C.kids(rr,t).filter(e=>e.value.trim().toUpperCase()!=='N').map(e=>({date:date(C.val(e,'DATE')),place:C.val(e,'PLAC'),registered:e.value.trim().toUpperCase()==='Y'})).filter(e=>e.date||e.place||e.registered);
   const p={id:plain(id),name:C.names(rr)[0]||'Nome não registrado',birth:ev('BIRT'),death:ev('DEAT'),burial:ev('BURI'),sex:({'M':'Masculino','F':'Feminino','X':'Outro'})[C.val(rr,'SEX')]||'Não informado',dead:visibility(C,rr,include).dead};
   persons.set(id,p);return p;
  }
  // Só vínculos recíprocos, não suspensos. Origens concorrentes não viram fatos.
  const originCache=new Map();
  function origins(id){
   if(originCache.has(id))return originCache.get(id);
   const rr=m.people.get(id),z=m.links.get(id),ok=(z?.origins||[]).filter(o=>o.ps.length&&o.ps.length<=2&&(!o.stat||o.stat==='PROVEN')&&C.refs(rr,'FAMC').includes(o.fid)&&o.ps.every(p=>p!==id&&C.refs(m.people.get(p),'FAMS').includes(o.fid)));
   const sets=unique(ok.map(o=>o.ps.slice().sort().join('|')+'|'+(o.pedi||'ND')));
   if(sets.length>1)warnings.add('Filiações concorrentes: não expandidas até revisão.');
   if((z?.origins||[]).length>ok.length)warnings.add('Vínculos sem reciprocidade, duvidosos ou inválidos não foram expandidos.');
   const out=sets.length===1?ok[0]:null;originCache.set(id,out);return out;
  }
  const relationship=o=>({'BIRTH':'Filiação biológica registrada','ADOPTED':'Filiação adotiva','FOSTER':'Família de acolhimento','SEALING':'Vínculo de selamento','SOCIOAFETIVO':'Filiação socioafetiva'})[o?.pedi]||(o?.pedi?'Filiação de outro tipo':'Filiação registrada; natureza não especificada');
  const getParents=id=>{const o=origins(id);return o?o.ps.map(p=>({id:p,label:relationship(o)})):[]};
  function getChildren(id){
   return [...(m.links.get(id)?.children||[])].flatMap(c=>{const o=origins(c);return o?.ps.includes(id)?[{id:c,label:relationship(o)}]:[]});
  }
  const p0=person(root);
  function diagram(){
   // Uma página de cada vez, até três níveis por painel. Repetições permanecem visíveis.
   const panels=[],queue=[{id:root,level:0,path:[],via:''}],expanded=new Set();
   while(queue.length){
    const {id,level,path,via}=queue.shift(),key=id+'|'+level;if(expanded.has(key))continue;expanded.add(key);
    if(panels.length>=500)throw Error('Muitos painéis de ascendência. Reduza as gerações.');
    const columns=[[],[],[]];
    function visit(current,idx,slot,trail,rel){
     if(trail.includes(current)){warnings.add('Ciclo de filiação interrompido.');return}
     const p=person(current);if(!p)return;
     columns[idx].push({p,slot,via:rel});
     if(level+idx>=depth-1)return;
     const parents=getParents(current);
     if(idx===2){if(parents.length)queue.push({id:current,level:level+idx,path:trail,via:rel});return}
     parents.forEach((x,i)=>visit(x.id,idx+1,slot*2+i,[...trail,current],'Vínculo com '+p.name+' · '+x.label));
    }
    visit(id,0,0,path,via);if(columns[0].length)panels.push({level,columns});
   }
   return panels;
  }
  function descend(){
   const rows=[],seen=new Set(),queue=[{id:root,level:0,parents:[]}];
   for(let i=0;i<queue.length;i++){
    const x=queue[i],p=person(x.id);if(!p)continue;
    if(seen.has(x.id))continue;seen.add(x.id);
    const links=x.level<depth-1?getChildren(x.id):[],children=[];
    for(const child of links){if(child.id===x.id||x.parents.includes(child.id)){warnings.add('Ciclo de filiação interrompido.');continue}const c=person(child.id);if(c){children.push({p:c,via:child.label});queue.push({id:child.id,level:x.level+1,parents:[...x.parents,x.id]})}}
    if(children.length||x.level===0)rows.push({p,level:x.level,children});
    if(queue.length>10000)throw Error('Recorte muito extenso. Reduza as gerações.');
   }
   return rows;
  }
  const ancestry=['gift','ancestors'].includes(type)?diagram():[],descendants=type==='descendants'?descend():[];
  const families=[],seenFamilies=new Set();
  if(['profile','gift'].includes(type)){
   const scope=type==='profile'?[root]:[...persons.keys()];
   for(const id of scope){
    const own=m.links.get(id),origin=origins(id),fids=unique([...(origin?[origin.fid]:[]),...(own?.unions||[])]);
    for(const fid of fids){
     if(seenFamilies.has(fid))continue;seenFamilies.add(fid);
     const f=m.families.get(fid);if(!f)continue;
     const parents=unique([...C.refs(f,'HUSB'),...C.refs(f,'WIFE')]),ps=parents.filter(x=>m.people.has(x)&&C.refs(m.people.get(x),'FAMS').includes(fid)).map(person).filter(Boolean);
     const children=unique(C.refs(f,'CHIL')).filter(c=>origins(c)?.fid===fid&&m.people.has(c)).map(c=>({p:person(c),via:relationship(origins(c))})).filter(c=>c.p);
     if(!ps.length&&!children.length)continue;
     // Marriage date can identify a hidden spouse; omit when not all spouses are visible.
     const marriages=parents.length===ps.length?C.kids(f,'MARR').map(e=>[date(C.val(e,'DATE')),C.val(e,'PLAC')].filter(Boolean).join(' · ')).filter(Boolean):[];
     families.push({parents:ps,children,marriages});
    }
   }
  }
  const alerts=[];
  if(type==='audit'||(type==='gift'&&options.review)){
   const items=audit?.byPerson?.get(plain(root))||[];
   for(const a of items){
    if(!include&&(a.peopleIds||[]).some(x=>!can(ref(x))))continue;
    alerts.push({type:a.type,level:a.level,desc:include&&(a.peopleIds||[]).every(x=>can(ref(x)))?a.desc:'Verifique a ficha e os vínculos no administrador.'});
   }
   if(C.kids(r,'_NEXO_FAMC').length||C.kids(r,'_NEXO_ALT').length)alerts.push({type:'Alternativas documentais preservadas',level:'Atenção',desc:'Há hipóteses ou informações alternativas no registro. Confira a ficha antes de alterar a árvore.'});
  }
  return {type,include,depth,form:options.form!==false,root:p0,ancestry,descendants,descendantLayout:descendantPanels(descendants),families,alerts,persons:[...persons.values()].sort((a,b)=>a.name.localeCompare(b.name,'pt-BR')),hidden:hidden.size,warnings:[...warnings],reviewed:type==='audit'||(type==='gift'&&options.review===true)};
 }
 function event(e){return e.length?e.map(x=>esc([x.date,x.place].filter(Boolean).join(' · ')||'Registrado')).join('<br>'):'Não informado'}
 function span(p){const years=e=>e.map(x=>x.date.match(/\b\d{4}\b/g)?.join('–')).filter(Boolean).join(' / ');return [years(p.birth)||'?',years(p.death)||years(p.burial)||(p.dead?'†':'sem óbito registrado')].join(' — ')}
 function card(p,v=''){
  const detail=(label,items,missing)=>items?.length?items.map(e=>'<span>'+esc(label+': '+(e.date||'data não informada'))+'<br>'+esc(e.place||'Local não informado')+'</span>').join(''):'<span>'+esc(label+': '+missing)+'</span>';
  return '<div class="person"><strong>'+esc(p.name)+'</strong>'+detail('Nasc.',p.birth,'não informado')+detail('Óbito',p.death,p.dead?'data não informada':'sem registro')+(!p.death?.length&&p.burial?.length?detail('Sep.',p.burial,'não informado'):'')+(v?'<small>'+esc(v)+'</small>':'')+'</div>';
 }
 function render(m,{brand='Endogamia Barbalhense',generated=new Date().toLocaleDateString('pt-BR')}={}){
  const tree=m.type!=='profile'&&m.type!=='audit',title=m.type==='gift'?'Raízes de '+m.root.name:labels[m.type],section=(title,body)=>'<section><h2>'+esc(title)+'</h2>'+body+'</section>';
  const profile=section('Dados da pessoa','<dl><div><dt>Nascimento</dt><dd>'+event(m.root.birth)+'</dd></div><div><dt>Falecimento</dt><dd>'+event(m.root.death)+'</dd></div><div><dt>Sepultamento</dt><dd>'+event(m.root.burial)+'</dd></div><div><dt>Sexo registrado</dt><dd>'+esc(m.root.sex)+'</dd></div></dl>');
  const chart=(layout,caption,up)=>{
   const ordered=layout.layers.map((r,j)=>({r,j}));if(up)ordered.reverse();
   return '<section class="chart"><h2>'+esc(caption)+'</h2><div class="vertical-tree">'+ordered.map(({r,j})=>'<div class="generation"><h3>'+esc(j===0?'Indivíduo de referência':up?(j===1?'Pais':'Avós'):(j===1?'Filhos':'Netos'))+'</h3><div class="nodes" style="--slots:'+layout.slots+'">'+r.map(z=>{
    const parent=j?layout.layers[j-1][z.parent]?.p:null;
    const via=j&&parent?'Vínculo com '+parent.name+(z.via?' · '+z.via.split(' · ').at(-1):''):'';
    return '<div class="node" style="grid-column:'+(z.start+1)+' / span '+z.span+'">'+card(z.p,via)+'</div>';
   }).join('')+'</div></div>').join('')+'</div></section>';
  };
  const ancestry=m.ancestry.map((panel,i)=>chart(ancestorLayout(panel),i?'Ramo de '+panel.columns[0][0].p.name:'Ascendência de '+m.root.name,true)).join('');
  const descendants=descendantPanels(m.descendants).map((panel,i)=>chart(panel,(i?'Ramo de ':'Descendência de ')+panel.layers[0][0].p.name+(panel.part?' · continuação':''),false)).join('');
  const families=m.families.length?section('Grupos familiares',m.families.map(f=>'<article class="family"><h3>'+esc(f.parents.map(p=>p.name).join(' e ')||'Grupo familiar')+'</h3>'+(f.marriages.length?'<p>Casamento: '+esc(f.marriages.join(' / '))+'</p>':'')+(f.children.length?'<div class="children">'+f.children.map(x=>card(x.p,x.via)).join('')+'</div>':'<p>Sem filhos incluídos neste recorte.</p>')+'</article>').join('')):'';
  const index=m.type==='gift'?section('Caderno de conferência','<table><thead><tr><th>Pessoa</th><th>Nascimento</th><th>Falecimento / sepultamento</th></tr></thead><tbody>'+m.persons.map(p=>'<tr><td>'+esc(p.name)+'</td><td>'+event(p.birth)+'</td><td>'+event(p.death.length?p.death:p.burial)+'</td></tr>').join('')+'</tbody></table>'):'';
  const review=m.reviewed?section('Pontos a investigar',m.alerts.length?m.alerts.map(a=>'<article class="finding"><strong>'+esc(a.type)+' · '+esc(a.level)+'</strong><p>'+esc(a.desc)+'</p></article>').join(''):'<p>Nenhum alerta automático incluído para esta pessoa. Isso não comprova que todos os dados estejam corretos.</p>'):'';
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>'+esc(title+' — '+brand)+'</title><style>'+
  '@page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}body{margin:0 auto;max-width:1150px;font:12pt/1.45 system-ui,sans-serif;color:#243239;background:#fff}header{border-top:6px solid #17323b;padding:16px 0;border-bottom:1px solid #c7d7d5;margin-bottom:18px}header small{letter-spacing:.09em;text-transform:uppercase;color:#186d69;font-weight:700}h1{font-family:Georgia,serif;font-size:30pt;margin:8px 0 0;line-height:1.12}h2{font-family:Georgia,serif;font-size:20pt;color:#16464b;margin:16px 0 10px}h3{font-size:12pt;margin:5px 0}p{margin:6px 0}dt,.person span,small{color:#465b5e;font-size:10pt}dd{margin:4px 0;font-weight:550}dl{display:grid;grid-template-columns:1fr 1fr;gap:12px}dl>div,.person,.finding{border:1px solid #c8d8d4;border-radius:6px;padding:9px;overflow-wrap:anywhere;break-inside:avoid}.person{background:#f5f8f7;border-left:4px solid #246d69;display:grid;gap:3px;font-size:11pt;line-height:1.2}.person small{font-size:8pt}.vertical-tree{display:grid;gap:12px}.generation h3{color:#186d69;text-align:center}.nodes{display:grid;grid-template-columns:repeat(var(--slots),minmax(0,1fr));gap:8px;align-items:stretch}.node{display:flex;align-items:center;justify-content:center;min-width:0}.node .person{width:100%;max-width:240px}.chart{break-inside:avoid}.new-page{break-before:auto}.family{border:1px solid #c8d8d4;border-radius:7px;padding:10px;margin:10px 0}.children{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px;padding:10px 0 0 12px;border-left:2px solid #a5c0bd;margin-top:7px}.finding{margin:8px 0}table{width:100%;border-collapse:collapse;font-size:10pt}thead{display:table-header-group}th{text-align:left;background:#e4eeeb;color:#17323b}td,th{padding:7px 9px;border-bottom:1px solid #d6e1de;overflow-wrap:anywhere}tr{break-inside:avoid}.notice{border:1px solid #cbdad5;background:#eef5f2;padding:12px;border-radius:6px;margin:14px 0;font-size:10pt}.toolbar{display:flex;justify-content:space-between;gap:10px;padding:12px;background:#17323b;color:white;position:sticky;top:0}.toolbar button{font:inherit;background:#fff;color:#17323b;border:0;border-radius:5px;padding:7px 12px;cursor:pointer}footer{margin-top:20px;border-top:1px solid #c8d8d4;padding-top:10px;font-size:9pt;color:#41575b}@media screen{body{padding:0 22px 22px}.toolbar{margin:0 -22px}section{margin-bottom:20px}}@media print{.toolbar{display:none}body{max-width:none;font-size:11pt}header{margin-bottom:10px}h2,h3{break-after:avoid}*{print-color-adjust:exact;-webkit-print-color-adjust:exact}}'+
  '</style></head><body><div class="toolbar"><span>Prévia local · revise antes de compartilhar</span><button id="print">Salvar PDF / Imprimir</button></div><header><small>'+esc(brand)+' · '+(m.include?'Acervo familiar privado':'Recorte de falecidos')+'</small><h1>'+esc(labels[m.type])+'</h1><p>'+esc(m.root.name)+' · '+esc(generated)+'</p></header>'+
  '<p>'+m.persons.length+' pessoa(s) incluída(s)'+(tree?' · até '+m.depth+' gerações solicitadas':'')+'.</p>'+
  (m.type==='profile'||m.type==='gift'?profile:'')+ancestry+(m.type==='descendants'?section('Ramos de descendência',descendants):'')+families+index+review+
  '<div class="notice"><strong>Conferência familiar</strong><p>As informações refletem o GEDCOM mestre na data de geração. Corrija datas, nomes e vínculos com base em documentos. Ausência de óbito não comprova que a pessoa esteja viva. '+(m.hidden?'Há pessoas omitidas por privacidade; o ramo não foi conectado artificialmente. ':'')+esc(m.warnings.join(' '))+'</p>'+(m.include?'<p><strong>Uso privado:</strong> não publique dados de terceiros nem compartilhe sem autorização.</p>':'')+'</div>'+
  (m.type==='gift'?'<p>Um presente em agradecimento por colaborar na preservação da memória de sua família.</p>':'')+'<footer>'+esc(brand)+' · Relatório gerado localmente · '+esc(generated)+'</footer></body></html>';
 }
 return {make,render,visibility,labels,date,ancestorLayout,descendantPanels};
})();
if(typeof module!=='undefined')module.exports=AtlasReportsModel;
