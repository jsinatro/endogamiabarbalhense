'use strict';
/* Read-only views; no inferred links, approximate dates or coordinates. */
const AtlasVisualModel=(()=>{
function pedigree(d,id,depth=4){
 depth=Math.max(1,Math.min(7,Math.floor(Number(depth)||4)));
 const people=new Map(d.persons.map(p=>[p.id,p])),slots=[],counts=new Map(),warnings=[];
 function visit(person,n,g,path){
  const cycle=!!person&&path.includes(person),p=people.get(person),valid=!!p&&!cycle;
  slots.push({n,g,id:p?.id||'',cycle});if(cycle)warnings.push('Ciclo na posição '+n);
  if(valid)counts.set(person,(counts.get(person)||0)+1);
  if(g===depth)return;
  const origin=valid&&p.parentFamilies?.find(f=>f.id===d.origins.get(person));
  const links=new Set(valid?d.graph.get(person)||[]:[]);
  const father=origin&&links.has(origin.husbandId)?origin.husbandId:'',mother=origin&&links.has(origin.wifeId)?origin.wifeId:'';
  if(origin&&father&&father===mother){warnings.push('Papéis parentais conflitantes na posição '+n);visit('',n*2,g+1,[]);visit('',n*2+1,g+1,[]);return}
  const next=valid?[...path,person]:[];
  visit(father,n*2,g+1,next);visit(mother,n*2+1,g+1,next);
 }
 visit(id,1,0,[]);
 return {depth,slots:slots.sort((a,b)=>a.n-b.n),counts,warnings};
}
function familyGroups(d,id){
 const origin=d.families.filter(f=>f.children.includes(id));
 const parents=new Set(origin.flatMap(f=>f.parents));
 const grandparents=d.families.filter(f=>f.children.some(x=>parents.has(x))&&!origin.includes(f));
 const own=d.families.filter(f=>f.parents.includes(id));
 const seen=new Set();return [['Famílias dos pais',grandparents],['Famílias de origem',origin],['Uniões e filhos',own]].map(([label,fs])=>({label,families:fs.filter(f=>{if(seen.has(f.id))return false;seen.add(f.id);return true})}));
}
function exactYear(value){
 const m=/^(?:(?:\d{1,2} )?(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?(\d{4})$/i.exec(String(value||'').trim());
 return m?Number(m[1]):null;
}
function chronology(d,id,family=false){
 const related=new Set([id]),families=new Set();
 for(const f of d.families){if(f.parents.includes(id)||f.children.includes(id)){families.add(f.id);if(family)for(const x of [...f.parents,...f.children])related.add(x)}}
 const events=d.events.filter(e=>e.kind==='INDI'?related.has(e.record):families.has(e.record)&& (family||d.familyById.get(e.record)?.parents.includes(id)));
 return events.map(e=>({...e,year:exactYear(e.date)})).sort((a,b)=>(a.year??Infinity)-(b.year??Infinity));
}
function locations(d,id){
 const places=new Map(d.registeredPlaces.map(p=>[p.id,p])),mapped=[],missing=[];
 for(const e of chronology(d,id)){
  const p=places.get(e.placeId),lat=Number(p?.latitude),lon=Number(p?.longitude);
  if(p&&String(p.latitude??'').trim()&&String(p.longitude??'').trim()&&Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180)mapped.push({...e,lat,lon,path:p.path||p.name});
  else if(e.place||e.placeId)missing.push(e);
 }
 return {mapped,missing};
}
return {pedigree,familyGroups,exactYear,chronology,locations};
})();
