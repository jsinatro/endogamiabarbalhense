'use strict';
const AtlasDuplicates=(()=>{
const info=s=>{const m=s.match(/^\s*(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Z0-9_]+)(?:[ \t]+(.*))?$/i);return m?{level:+m[1],tag:m[3].toUpperCase(),value:m[4]||''}:null};
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const keyName=s=>norm(s).split(' ').filter(x=>!['de','da','do','das','dos','e'].includes(x)).join(' ');
const ref=s=>/^@([^@\s]+)@$/.exec(s||'')?.[1];
const ptr=id=>'@'+id+'@';
const tags=new Set(['_FSFTID','_FSID','_FSPID','FSFTID']);
const single=new Set(['SEX','BIRT','DEAT','BURI','CREM','CHR','BAPM','ADOP','UID','RIN','RFN','AFN','_FSFTID','_FSID','_FSPID','FSFTID','RESN','CHAN']);
function blocks(lines,level=1){const out=[];let block=null;for(const line of lines){const q=info(line);if(q?.level===level){block={...q,lines:[line]};out.push(block)}else if(block)block.lines.push(line)}return out}
const exact=b=>b.lines.join('\n').trimEnd();
function getIds(r){return [...new Set(blocks(r.lines.slice(1)).filter(b=>tags.has(b.tag)).map(b=>b.value.trim().toUpperCase()).filter(Boolean))]}
function findCandidates(people,doc,limit=500){
 const records=new Map(doc.records.filter(r=>r.tag==='INDI').map(r=>[r.id,r])),groups=new Map(),pairs=new Map();let skipped=0,capped=false;
 const add=(k,id)=>{if(!k)return;const a=groups.get(k)||[];a.push(id);groups.set(k,a)};
 for(const p of Object.values(people)){const r=records.get(String(p.id));if(!r)continue;for(const n of new Set([p.name,...(p.names||[])].map(keyName).filter(n=>n.split(' ').length>=2&&n!=='nome nao informado')))add('n:'+n,String(p.id));for(const fs of getIds(r))add('f:'+fs,String(p.id))}
 const score=(a,b,reason)=>{const p=people[a],q=people[b],reasons=[reason],warnings=[];let value=reason==='Identificador FamilySearch igual'?100:45;if(p.birthYear&&q.birthYear){if(+p.birthYear===+q.birthYear){value+=25;reasons.push('Mesmo ano de nascimento')}else if(Math.abs(+p.birthYear-+q.birthYear)<=2){value+=12;reasons.push('Nascimento próximo')}else{value-=20;warnings.push('Anos de nascimento diferentes')}}if(p.deathYear&&q.deathYear&&+p.deathYear!==+q.deathYear){value-=15;warnings.push('Anos de falecimento diferentes')}if(p.sex&&q.sex&&p.sex!=='U'&&q.sex!=='U'&&p.sex!==q.sex){value-=35;warnings.push('Sexo registrado diferente')}const rel=p=>new Set([p.fatherId,p.motherId,...(p.spouseIds||[]),...(p.childrenIds||[])].filter(Boolean).map(String));const r=rel(p),s=rel(q);if([...r].some(x=>s.has(x))){value+=20;reasons.push('Familiar em comum')}return {a,b,value:Math.max(0,Math.min(100,value)),reasons,warnings}};
 for(const [k,ids0] of groups){const ids=[...new Set(ids0)];if(ids.length>80){skipped++;continue}for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){const [a,b]=[ids[i],ids[j]].sort(),key=JSON.stringify([a,b]),reason=k.startsWith('f:')?'Identificador FamilySearch igual':'Nome normalizado igual';if(pairs.has(key)){if(reason.startsWith('Identificador'))pairs.set(key,score(a,b,reason));continue}if(pairs.size>=10000){capped=true;continue}pairs.set(key,score(a,b,reason))}}
 const all=[...pairs.values()].sort((a,b)=>b.value-a.value||a.a.localeCompare(b.a)||a.b.localeCompare(b.b));return {items:all.slice(0,limit),total:all.length,skipped,capped};
}
function merge(doc,keep,drop){
 if(!keep||!drop||keep===drop)throw Error('Escolha duas pessoas distintas.');
 const a=doc.records.find(r=>r.id===keep&&r.tag==='INDI'),b=doc.records.find(r=>r.id===drop&&r.tag==='INDI');if(!a||!b)throw Error('Pessoa não encontrada.');
 const families=doc.records.filter(r=>r.tag==='FAM'),edges=new Map();
 for(const f of families){const bs=blocks(f.lines.slice(1)),parents=bs.filter(x=>['HUSB','WIFE'].includes(x.tag)).map(x=>ref(x.value)).filter(Boolean),children=bs.filter(x=>x.tag==='CHIL').map(x=>ref(x.value)).filter(Boolean);for(const p of parents){const s=edges.get(p)||new Set();children.forEach(c=>s.add(c));edges.set(p,s)}}
 function reaches(start,target){const seen=new Set(),todo=[start];while(todo.length){const n=todo.pop();if(n===target)return true;if(seen.has(n))continue;seen.add(n);todo.push(...(edges.get(n)||[]))}return false}
 if(reaches(keep,drop)||reaches(drop,keep))throw Error('Fusão bloqueada: uma pessoa é ancestral da outra.');
 const rewrite=line=>{const q=info(line);return q&&q.level>0&&ref(q.value)===drop?line.replace(/@[^@\s]+@\s*$/,ptr(keep)):line};
 // Work on a copy. Every failure leaves the original document untouched.
 const copy={...doc,ids:new Set(doc.ids),records:doc.records.map(r=>({...r,lines:r.lines.map(rewrite)}))};
 const ca=copy.records.find(r=>r.id===keep),cb=copy.records.find(r=>r.id===drop);
 const kept=blocks(ca.lines.slice(1)),incoming=blocks(cb.lines.slice(1));let added=0,combined=0,refs=0,ignoredChange=0;
 const fsA=getIds(a),fsB=getIds(b);if(fsA.length&&fsB.length&&fsA.some(x=>!fsB.includes(x))&&fsB.some(x=>!fsA.includes(x)))throw Error('Identificadores FamilySearch divergentes. Revise antes da fusão.');
 function joinDetail(x,y){
  if(x.value!==y.value){if(!x.value&&y.value)x.lines[0]=y.lines[0];else if(y.value)throw Error('Valores divergentes em '+x.tag+'. Revise antes da fusão.')}
  const sub=blocks(x.lines.slice(1),2),other=blocks(y.lines.slice(1),2);
  const safeMulti=new Set(['SOUR','NOTE','SNOTE','OBJE','ASSO']);
  for(const t of other){if(sub.some(z=>exact(z)===exact(t)))continue;if(!safeMulti.has(t.tag)&&sub.some(z=>z.tag===t.tag))throw Error('Dados divergentes em '+x.tag+'/'+t.tag+'. Revise antes da fusão.');sub.push(t)}
  x.lines=[x.lines[0],...sub.flatMap(z=>z.lines)];x.value=info(x.lines[0]).value;
 }
 for(const t of incoming){if(kept.some(x=>exact(x)===exact(t)))continue;
  if(t.tag==='CHAN'&&kept.some(x=>x.tag==='CHAN')){ignoredChange++;continue}
  const match=single.has(t.tag)?kept.filter(x=>x.tag===t.tag):['FAMC','FAMS'].includes(t.tag)?kept.filter(x=>x.tag===t.tag&&x.value===t.value):[];
  if(match.length){if(match.length!==1)throw Error('Registro possui múltiplos campos '+t.tag+'. Revise antes da fusão.');joinDetail(match[0],t);combined++}
  else{kept.push(t);added++}
 }
 ca.lines=[ca.lines[0],...kept.flatMap(x=>x.lines)];
 copy.records=copy.records.filter(r=>r.id!==drop);copy.ids.delete(drop);
 // Family links are checked after remapping, preserving metadata where compatible.
 for(const f of copy.records.filter(r=>r.tag==='FAM')){
  const original=families.find(x=>x.id===f.id);if(!original||!original.lines.some(x=>{const q=info(x);return q&&['HUSB','WIFE','CHIL'].includes(q.tag)&&[keep,drop].includes(ref(q.value))}))continue;
  const bs=blocks(f.lines.slice(1)),out=[];
  for(const t of bs){if(['HUSB','WIFE','CHIL'].includes(t.tag)){const same=out.find(x=>x.tag===t.tag&&x.value===t.value);if(same){if(exact(same)!==exact(t))joinDetail(same,t);continue}}out.push(t)}
  const roles=out.filter(x=>['HUSB','WIFE','CHIL'].includes(x.tag)),hus=roles.filter(x=>x.tag==='HUSB'),wives=roles.filter(x=>x.tag==='WIFE'),parents=[...hus,...wives].map(x=>ref(x.value)),children=roles.filter(x=>x.tag==='CHIL').map(x=>ref(x.value));
  if(hus.length>1||wives.length>1||new Set(parents).size!==parents.length||parents.some(x=>children.includes(x)))throw Error('Fusão criaria papéis familiares incompatíveis em '+f.id+'.');
  f.lines=[f.lines[0],...out.flatMap(x=>x.lines)];
  for(const tag of ['FAMC','FAMS']){const expected=tag==='FAMC'?children.includes(keep):parents.includes(keep),actual=kept.some(x=>x.tag===tag&&ref(x.value)===f.id);if(expected!==actual)throw Error('Vínculo recíproco ausente em '+f.id+'. Corrija a família antes da fusão.')}
 }
 for(const r of doc.records)if(r.id!==drop)for(const line of r.lines){const q=info(line);if(q?.level>0&&ref(q.value)===drop)refs++}
 if(copy.records.some(r=>r.lines.some(line=>{const q=info(line);return q?.level>0&&ref(q.value)===drop})))throw Error('Referência residual não resolvida.');
 return {doc:copy,added,combined,refs,ignoredChange};
}
return {findCandidates,merge,keyName};
})();