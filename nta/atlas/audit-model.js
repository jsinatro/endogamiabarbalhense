'use strict';
const AtlasAudit=(()=>{
const kinds={id:'Identificador repetido',death:'Óbito anterior ao nascimento',age:'Longevidade superior a 115 anos',living:'Sem óbito após 110 anos',parent:'Idade parental incompatível',wedding:'Casamento fora do ciclo de vida',alone:'Pessoa sem vínculos',reference:'Referência inexistente',reciprocal:'Vínculo sem reciprocidade',cycle:'Ciclo de ancestralidade',role:'Papéis familiares incompatíveis',date:'Data futura',birth:'Nascimento sem data',origin:'Múltiplas famílias de origem',chronology:'Cronologia de eventos'};
const ref=s=>/^@([^@\s]+)@$/.exec(s||'')?.[1];
const unknown=[-Infinity,Infinity];
function bounds(raw){
 const s=String(raw||'').trim().toUpperCase();
 if(!s||/[@()]/.test(s)||/^(ABT|CAL|EST|INT)\b/.test(s)||/\b(BCE|BC)\b/.test(s))return unknown;
 const m=s.match(/^(?:(\d{1,2}) )?(?:(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?(\d{4})$/);
 if(m){const y=+m[3];if(y<1)return unknown;return [y,y]}
 const one=/^(BEF|AFT|FROM|TO) (.+)$/.exec(s);if(one&&!/\bTO\b/.test(one[2])){const x=bounds(one[2]);if(!Number.isFinite(x[0])||!Number.isFinite(x[1]))return unknown;return ['BEF','TO'].includes(one[1])?[-Infinity,x[1]]:[x[0],Infinity]}
 const pair=/^(BET) (.+) AND (.+)$|^(FROM) (.+) TO (.+)$/.exec(s);if(pair){const a=bounds(pair[2]||pair[5]),b=bounds(pair[3]||pair[6]);if(Number.isFinite(a[0])&&Number.isFinite(b[1])&&a[0]<=b[1])return [a[0],b[1]]}
 return unknown;
}
function age(b,e){const [bl,bh]=bounds(b),[el,eh]=bounds(e);return [el-bh-1,eh-bl].map((n,i)=>Number.isNaN(n)?unknown[i]:n)}
const before=(a,b)=>bounds(a)[1]<bounds(b)[0];
function records(text){let current;const out=[];for(const line of text.replace(/^\uFEFF/,'').split(/\r\n|\n|\r/)){const m=line.match(/^\s*(\d+)\s+(?:(@[^@\s]+@)\s+)?([A-Z0-9_]+)(?:[ \t]+(.*))?$/i);if(!m)continue;const q={level:+m[1],id:m[2]?.slice(1,-1),tag:m[3].toUpperCase(),value:(m[4]||'').trim()};if(q.level===0){current={...q,lines:[]};out.push(current)}else if(current)current.lines.push(q)}return out}
function blocks(r){const out=[];let b;for(const x of r.lines){if(x.level===1){b={...x,children:[]};out.push(b)}else if(b)b.children.push(x)}return out}
function inspect(text,people,now=new Date().getFullYear()){
 const recs=records(text),ids=new Map(),persons=new Map(),fams=new Map(),alerts=[],seen=new Set(),byPerson=new Map();
 for(const r of recs){if(r.id&&!ids.has(r.id))ids.set(r.id,r);if(r.tag==='INDI'&&r.id&&!persons.has(r.id))persons.set(r.id,blocks(r));if(r.tag==='FAM'&&r.id&&!fams.has(r.id))fams.set(r.id,blocks(r))}
 const refs=(bs,t)=>[...new Set(bs.filter(b=>b.tag===t).map(b=>ref(b.value)).filter(Boolean))];
 const event=(bs,t)=>bs.find(b=>b.tag===t);const dt=b=>b?.children.find(x=>x.level===2&&x.tag==='DATE')?.value||'';
 const map=new Map();for(const [id,bs] of persons){const p=people[id]||{},birth=dt(event(bs,'BIRT')),death=dt(event(bs,'DEAT')),burial=dt(event(bs,'BURI')),dead=bs.some(b=>['DEAT','BURI','CREM'].includes(b.tag)&&b.value!=='N');map.set(id,{id,name:p.name||id,sex:p.sex,birth,death,burial,dead,bs,famc:refs(bs,'FAMC'),fams:refs(bs,'FAMS')})}
 const family=new Map();for(const [id,bs] of fams){family.set(id,{id,bs,hus:refs(bs,'HUSB'),wife:refs(bs,'WIFE'),children:refs(bs,'CHIL'),marriages:bs.filter(b=>b.tag==='MARR').map(dt).filter(Boolean)})}
 function add(kind,id,desc,level='Atenção',related=[]){const k=JSON.stringify([kind,id,desc]);if(seen.has(k))return;seen.add(k);const peopleIds=[...new Set([id,...related].filter(x=>persons.has(x)))];const a={kind,type:kinds[kind],id,name:map.get(id)?.name||'Registro familiar ou documental',desc,level,peopleIds};alerts.push(a);for(const p of peopleIds){if(!byPerson.has(p))byPerson.set(p,[]);byPerson.get(p).push(a)}}
 const repeated=new Set();for(const r of recs){if(!r.id)continue;if(repeated.has(r.id))add('id',r.id,'O identificador está declarado mais de uma vez.','Alta');repeated.add(r.id)}
 const linked=new Set(),edges=new Map();
 for(const f of family.values()){
 const parents=[...new Set([...f.hus,...f.wife])],children=f.children,all=[...parents,...children];
 for(const id of all)if(persons.has(id))linked.add(id);
 if(f.hus.length>1||f.wife.length>1||f.hus.some(id=>f.wife.includes(id))||parents.some(id=>children.includes(id)))add('role',f.id,'Há múltiplos ocupantes de um papel ou uma pessoa é simultaneamente progenitor e filho.','Alta',all);
 for(const id of all){const p=map.get(id);if(!p)continue;for(const [list,tag] of [[parents,'FAMS'],[children,'FAMC']])if(list.includes(id)&&!(tag==='FAMS'?p.fams:p.famc).includes(f.id))add('reciprocal',f.id,p.name+' ('+id+') não possui '+tag+' para esta família.','Alta',[id])}
 for(const id of parents){const p=map.get(id);if(!p)continue;const es=edges.get(id)||new Set();for(const c of children)if(persons.has(c))es.add(c);edges.set(id,es);
 for(const d of f.marriages){if(before(d,p.birth)||before(p.death||p.burial,d))add('wedding',id,'Casamento '+d+' em '+f.id+' fora do período de vida registrado.','Alta')}
 for(const cid of children){const c=map.get(cid);if(!c)continue;const pedigree=c.bs.find(b=>b.tag==='FAMC'&&ref(b.value)===f.id)?.children.find(x=>x.level===2&&x.tag==='PEDI')?.value.toLowerCase();if(pedigree&&pedigree!=='birth')continue;const [lo,hi]=age(p.birth,c.birth),max=p.sex==='F'||(p.sex!=='M'&&f.wife.includes(id))?65:85;if(hi<13||lo>max)add('parent',id,'Idade parental incompatível no nascimento de '+c.name+' ('+cid+'). Verifique a filiação biológica.','Alta',[cid])}
 }}
 for(const p of map.values()){
 const end=p.death||p.burial,[lo,hi]=age(p.birth,end);
 if(hi<0)add('death',p.id,'Óbito/sepultamento '+end+' anterior ao nascimento '+p.birth+'.','Alta');
 if(lo>115)add('age',p.id,'Idade mínima estimável de '+lo+' anos.','Alta');
 if(!p.dead&&age(p.birth,String(now))[0]>110)add('living',p.id,'Nascimento '+p.birth+'; não há óbito, sepultamento ou cremação registrados.');
 if(!linked.has(p.id))add('alone',p.id,'Nenhum vínculo familiar encontrado no lado FAM.','Informativa');
 if(!p.birth)add('birth',p.id,'Registro sem data de nascimento.','Informativa');
 if(p.famc.length>1)add('origin',p.id,'Há '+p.famc.length+' famílias de origem indicadas. Verifique a natureza de cada vínculo.','Informativa');
 for(const id of p.famc){const f=family.get(id);if(f&&!f.children.includes(p.id))add('reciprocal',p.id,'FAMC '+id+' não contém o vínculo CHIL correspondente.','Alta')}
 for(const id of p.fams){const f=family.get(id);if(f&&!f.hus.includes(p.id)&&!f.wife.includes(p.id))add('reciprocal',p.id,'FAMS '+id+' não contém o vínculo HUSB/WIFE correspondente.','Alta')}
 for(const b of p.bs){const d=dt(b);if(d&&bounds(d)[0]>now)add('date',p.id,b.tag+' contém uma data futura: '+d+'.');if(['BAPM','CHR'].includes(b.tag)&&before(d,p.birth))add('chronology',p.id,'Batismo '+d+' anterior ao nascimento '+p.birth+'.','Alta');if(['BURI','CREM'].includes(b.tag)&&before(d,p.death))add('chronology',p.id,b.tag+' '+d+' anterior ao óbito '+p.death+'.','Alta')}
 }
 const pointerTags=new Map([['FAMC','FAM'],['FAMS','FAM'],['HUSB','INDI'],['WIFE','INDI'],['CHIL','INDI'],['ASSO','INDI'],['ALIA','INDI'],['SOUR','SOUR'],['OBJE','OBJE'],['REPO','REPO'],['NOTE','NOTE'],['SNOTE','SNOTE']]);
 for(const r of recs){for(const l of r.lines){const target=ref(l.value),type=pointerTags.get(l.tag);if(!target||!type||target==='VOID')continue;const found=ids.get(target);if(!found||found.tag!==type)add('reference',r.id||r.tag,l.tag+' '+target+(found?' aponta para tipo '+found.tag+' em vez de '+type: ' não existe no GEDCOM')+'.','Alta',family.has(r.id)?[...family.get(r.id).hus,...family.get(r.id).wife,...family.get(r.id).children]:[])}}
 const color=new Map();for(const id of persons.keys()){if(color.has(id))continue;const stack=[{id,next:[...(edges.get(id)||[])],i:0}];color.set(id,1);while(stack.length){const s=stack.at(-1);if(s.i===s.next.length){color.set(s.id,2);stack.pop();continue}const c=s.next[s.i++];if(color.get(c)===1)add('cycle',s.id,'Ciclo de filiação envolvendo '+c+'.','Alta',[c]);else if(!color.has(c)){color.set(c,1);stack.push({id:c,next:[...(edges.get(c)||[])],i:0})}}}
 const levels={'Alta':0,'Atenção':1,'Informativa':2};alerts.sort((a,b)=>levels[a.level]-levels[b.level]||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));return {alerts,byPerson,people:persons.size,families:family.size};
}
return {inspect,bounds,age,kinds};
})();