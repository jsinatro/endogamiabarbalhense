'use strict';
/* Tabular kinship recursion (phi). No inference from surnames, no external calls.
   https://academic.oup.com/bioinformatics/article/35/6/1002/5085372 (Kirkpatrick et al.) */
const AtlasEndogamyModel=(()=>{
const MAX=2500;
const ref=s=>/^@([^@\s]+)@$/.exec(s||'')?.[1]||'';
function blocks(r){const out=[];let b;for(const l of r.lines.slice(1)){const m=/^\s*(\d+)\s+([A-Z0-9_]+)(?:\s+(.*))?$/i.exec(l);if(!m)continue;const x={level:+m[1],tag:m[2].toUpperCase(),value:(m[3]||'').trim()};if(x.level===1){b={...x,children:[]};out.push(b)}else if(b)b.children.push(x)}return out}
function input(doc){
 const people=new Map(),families=new Map(),links=new Map();
 for(const r of doc.records.filter(r=>r.id)){
  const bs=blocks(r);
  if(r.tag==='INDI')people.set(r.id,{id:r.id,adoption:bs.some(b=>b.tag==='ADOP'),links:bs.filter(b=>b.tag==='FAMC').map(b=>({id:ref(b.value),types:b.children.filter(x=>x.level===2&&x.tag===(b.children.some(y=>y.level===2&&y.tag==='_CRIVO_PEDI')?'_CRIVO_PEDI':'PEDI')).map(x=>x.value.toLowerCase()),flags:b.children.some(x=>x.tag==='_NEXO_STATUS'||['STAT','_FREL','_MREL','_PEDI'].includes(x.tag)&&x.value.toLowerCase()!=='proven')}))});
  if(r.tag==='FAM'){
   const father=bs.filter(b=>b.tag==='HUSB'),mother=bs.filter(b=>b.tag==='WIFE'),children=bs.filter(b=>b.tag==='CHIL');
   const parents=[...father,...mother].map(b=>ref(b.value)),invalid=father.length>1||mother.length>1||parents.some(x=>!x)||new Set(parents).size!==parents.length;
   const f={id:r.id,parents,children:children.map(b=>ref(b.value)),invalid,marriage:bs.some(b=>b.tag==='MARR'),flagged:new Set(children.filter(b=>b.children.some(x=>['_FREL','_MREL','PEDI','_PEDI','STAT'].includes(x.tag)&&!['birth','biological','natural','proven'].includes(x.value.toLowerCase()))).map(b=>ref(b.value)))};
   families.set(r.id,f);for(const id of f.children){if(!links.has(id))links.set(id,new Set());links.get(id).add(f.id)}
  }
 }
 const nodes=new Map();
 for(const p of people.values()){
  const n={id:p.id,parents:[],type:'frontier',reason:''};nodes.set(p.id,n);
  const fail=s=>{n.reason=s;n.type='blocked'};
  const candidates=new Map();let invalid=false;
  for(const l of p.links){if(!l.id||!families.has(l.id)||candidates.has(l.id)){invalid=true;break}candidates.set(l.id,l)}
  if(invalid){fail('Referência de origem inválida ou repetida');continue}
  for(const id of links.get(p.id)||[])if(!candidates.has(id))candidates.set(id,{id,types:[],flags:false});
  if(!candidates.size)continue;
  const birth=[],unknown=[];let unsupported=false;
  for(const l of candidates.values()){
   if(l.types.length>1||l.flags){unsupported=true;continue}
   const t=l.types[0]||'';
   if(['birth','natural'].includes(t))birth.push(l);
   else if(!t)unknown.push(l);
   else if(!['adopted','adoptive','foster','sealing'].includes(t))unsupported=true;
  }
  if(unsupported||birth.length>1||(!birth.length&&unknown.length>1)){fail('Origem ambígua, contestada ou não interpretável');continue}
  const chosen=birth[0]||unknown[0];
  if(!chosen){n.type='nonbiological';continue} // no biological parent recorded
  if(!birth.length&&p.adoption){fail('Adoção registrada sem origem biológica explícita');continue}
  const f=families.get(chosen.id);
  if(f.invalid||f.flagged.has(p.id)||!f.children.includes(p.id)||f.parents.some(id=>!people.has(id)||id===p.id)){fail('Vínculo de origem inconsistente ou parentalidade contestada');continue}
  if(!f.parents.length){n.type='frontier';continue}
  n.parents=f.parents.slice();n.type=birth.length?'birth':'assumed';n.family=f.id;
 }
 return {nodes,families};
}
// Kahn sort: blocked ancestry and cycles propagate to descendants without recursion.
function calculate(data,ids=null,allowAssumed=false){
 const subset=new Set(),todo=ids?[...ids]:[...data.nodes.keys()];
 while(todo.length){const id=todo.pop();if(subset.has(id))continue;subset.add(id);if(subset.size>MAX)throw Error('Limite de '+MAX+' pessoas na análise. Use a comparação individual ou uma árvore menor.');const n=data.nodes.get(id);if(n)todo.push(...n.parents)}
 const blocked=new Map(),deps=new Map(),children=new Map(),ready=[],order=[],quality=new Map();
 for(const id of subset){const n=data.nodes.get(id);if(!n)blocked.set(id,'Pessoa ausente');else if(n.reason)blocked.set(id,n.reason);else if(n.type==='assumed'&&!allowAssumed)blocked.set(id,'Origem sem tipo biológico explícito');const parents=n?.parents||[];deps.set(id,parents.length);for(const p of parents){if(!children.has(p))children.set(p,[]);children.get(p).push(id)}if(!parents.length)ready.push(id)}
 for(let k=0;k<ready.length;k++){const id=ready[k],n=data.nodes.get(id);order.push(id);
  const bad=n?.parents.find(p=>blocked.has(p));if(bad&&!blocked.has(id))blocked.set(id,'Ancestral com vínculo não calculável: '+bad);
  if(n&&!blocked.has(id))quality.set(id,{assumed:n.type==='assumed'||n.parents.some(p=>quality.get(p)?.assumed),unknown:n.parents.length<2||n.parents.some(p=>quality.get(p)?.unknown)});
  for(const c of children.get(id)||[]){deps.set(c,deps.get(c)-1);if(deps.get(c)===0)ready.push(c)}
 }
 for(const id of subset)if(deps.get(id)>0)blocked.set(id,'Ciclo de ascendência ou descendência de ciclo');
 const good=order.filter(id=>!blocked.has(id)),pos=new Map(good.map((id,i)=>[id,i])),mat=good.map((id,i)=>new Float64Array(i+1)); // <= 25.1 MB
 function phiIndex(i,j){if(i===undefined||j===undefined)return 0;return i>=j?mat[i][j]:mat[j][i]}
 for(let i=0;i<good.length;i++){
  const ps=data.nodes.get(good[i]).parents.map(p=>pos.get(p)),a=ps[0],b=ps[1];
  for(let j=0;j<i;j++)mat[i][j]=(phiIndex(a,j)+phiIndex(b,j))/2;
  mat[i][i]=(1+phiIndex(a,b))/2;
 }
 function pair(a,b){if(!pos.has(a)||!pos.has(b))return {value:null,reason:[...new Set([blocked.get(a)||(!pos.has(a)?'Pessoa fora do cálculo':''),blocked.get(b)||(!pos.has(b)?'Pessoa fora do cálculo':'')].filter(Boolean))].join(' · ')};return {value:phiIndex(pos.get(a),pos.get(b)),assumed:quality.get(a).assumed||quality.get(b).assumed,unknown:quality.get(a).unknown||quality.get(b).unknown}}
 function individual(id){const n=data.nodes.get(id);if(!pos.has(id))return {value:null,reason:blocked.get(id)||'Pessoa fora do cálculo'};if(n.parents.length!==2)return {value:null,reason:'Sem dois progenitores identificados (fronteira do acervo)'};const r=pair(...n.parents);return {...r,assumed:r.assumed||n.type==='assumed'}}
 return {pair,individual,blocked,calculated:good.length,scope:subset.size};
}
function frontier(data,start,limit=10000){
 const seen=new Set(),roots=[],unresolved=[],todo=[start];while(todo.length&&seen.size<limit){const id=todo.pop();if(seen.has(id))continue;seen.add(id);const n=data.nodes.get(id);
 if(!n||n.reason){unresolved.push(id);continue}if(!n.parents.length)roots.push(id);else todo.push(...n.parents)}
 const set=new Set(roots),families=[...data.families.values()].filter(f=>!f.invalid&&f.parents.length===2&&f.parents.every(x=>set.has(x))&&f.children.some(c=>seen.has(c)&&data.nodes.get(c)?.family===f.id));
 return {roots,unresolved,families,truncated:todo.some(x=>!seen.has(x)),visited:seen.size};
}
// Documentary family network: bipartite graph, bounded BFS, no duplicate person or family nodes.
function network(d,id,radius=2,cap=100){
 const pmap=new Map(d.persons.map(p=>[p.id,p])),members=new Map(),fmap=new Map(d.families.map(f=>[f.id,f]));
 for(const f of d.families)for(const p of new Set([...f.parents,...f.children])){if(!members.has(p))members.set(p,[]);members.get(p).push(f)}
 const nodes=new Map(),edges=new Map(),queue=[];let truncated=false;
 function add(kind,key,level){const k=kind+':'+key;if(nodes.has(k))return k;if(nodes.size>=cap){truncated=true;return ''}nodes.set(k,{key:k,kind,id:key,level});queue.push(k);return k}
 if(!pmap.has(id))return {nodes:[],edges:[],truncated:false};
 add('p',id,0);
 for(let i=0;i<queue.length;i++){const n=nodes.get(queue[i]);if(n.kind==='p'){
  if(n.level>=radius*2)continue;for(const f of members.get(n.id)||[])add('f',f.id,n.level+1)
 }else{const f=fmap.get(n.id);for(const p of new Set([...f.parents,...f.children]))if(pmap.has(p))add('p',p,n.level+1)}}
 for(const n of nodes.values())if(n.kind==='f'){const f=fmap.get(n.id);for(const [role,ids] of [['parent',f.parents],['child',f.children]])for(const p of new Set(ids))if(nodes.has('p:'+p))edges.set(n.key+'|'+p+'|'+role,{from:n.key,to:'p:'+p,role})}
 return {nodes:[...nodes.values()],edges:[...edges.values()],truncated};
}
return {input,calculate,frontier,network,MAX};
})();
