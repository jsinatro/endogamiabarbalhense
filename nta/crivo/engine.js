/* Crivo — motor independente, sem chamadas de rede. */
'use strict';
const Crivo=(()=>{
const MODS=['Pessoas','Parentescos','Famílias','Eventos','Lugares','Fontes'];
const P=/^@[^@\s]+@$/, L=/^(\d+) (?:(@[^@\s]+@) )?([A-Za-z0-9_]+)(?: (.*))?$/;
const norm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\//g,' ').replace(/\s+/g,' ').trim();
const uniq=a=>[...new Set(a.filter(Boolean))], kids=(n,t)=>n?.children?.filter(x=>x.tag===t)||[], one=(n,t)=>kids(n,t)[0], val=(n,t)=>one(n,t)?.value||'', refs=(n,t)=>kids(n,t).map(x=>x.value), node=(tag,value='',children=[])=>({tag,value,children,id:null});
const clone=x=>JSON.parse(JSON.stringify(x));
function* walk(n,path=[]){yield [n,path];for(let i=0;i<n.children.length;i++)yield*walk(n.children[i],[...path,i]);}
function parse(text){
 const roots=[],stack=[];let line=0;
 for(const raw of text.replace(/^\uFEFF/,'').replace(/\r\n|\r/g,'\n').replace(/\n$/,'').split('\n')){
  line++;const m=L.exec(raw);if(!m)throw Error('Linha '+line+' inválida; arquivo original não alterado.');
  const level=+m[1],n={tag:m[3],id:m[2]||null,value:m[4]||'',children:[],raw};
  if(level>stack.length)throw Error('Salto de nível na linha '+line);
  stack.length=level;if(!level)roots.push(n);else stack[level-1].children.push(n);stack.push(n);
 }
 if(roots[0]?.tag!=='HEAD'||roots.at(-1)?.tag!=='TRLR')throw Error('HEAD/TRLR ausente.');
 const version=val(one(roots[0],'GEDC'),'VERS');if(!/^5\.5(?:\.1)?$|^7\.0(?:\.\d+)?$/.test(version))throw Error('Versão não suportada: '+version);
 return {roots,version,original:text};
}
function render(n,l=0){return [(n.raw!=null?(+n.raw.match(/^\d+/)[0]===l?n.raw:n.raw.replace(/^\d+(?= )/,String(l))):null)??(l+' '+(n.id?n.id+' ':'')+n.tag+(n.value?' '+n.value:'')),...n.children.flatMap(c=>render(c,l+1))]}
const serialize=d=>d.roots.flatMap(r=>render(r)).join('\n')+'\n';
const index=d=>new Map(d.roots.filter(x=>x.id).map(x=>[x.id,x]));
const get=(n,path)=>path.reduce((x,i)=>x?.children[i],n);
const set=(n,v)=>{n.value=v;delete n.raw};
const names=r=>kids(r,'NAME').map(n=>n.value.replace(/\//g,' ').replace(/\s+/g,' ').trim());
const label=r=>names(r)[0]||r?.id||'Sem nome';
const fs=r=>uniq([...refs(r,'_FSFTID'),...refs(r,'_FSID'),...kids(r,'EXID').filter(n=>/familysearch/i.test(val(n,'TYPE'))).map(n=>n.value)]);
const dates=(r,t)=>kids(r,t).map(e=>val(e,'DATE')).filter(Boolean);
const events=r=>r.children.filter(x=>one(x,'DATE')||one(x,'PLAC')).map(x=>({tag:x.tag,date:val(x,'DATE'),place:val(x,'PLAC')}));
const fsp=r=>r?fs(r):[];
const months='JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' '),pt='JAN FEV MAR ABR MAI JUN JUL AGO SET OUT NOV DEZ'.split(' ');
function date(s){
 const original=s,s0=s.trim().toUpperCase();let v=s0.replace(/^(?:CERCA DE|APROX\.?|C\.)\s+/,'ABT ').replace(/^ANTES DE /,'BEF ').replace(/^(?:DEPOIS DE|APÓS) /,'AFT ').replace(/^ENTRE (.+) E (.+)$/,'BET $1 AND $2');
 const atom=x=>{x=x.replace(/\bDE\b/g,' ').replace(/\s+/g,' ').trim();let a=x.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/);
 if(a){const m=+a[2];if(m<1||m>12)return null;x=a[1]+' '+months[m-1]+' '+a[3];}
 const full=['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];x=x.split(' ').map(t=>pt.includes(t)?months[pt.indexOf(t)]:full.includes(t)?months[full.indexOf(t)]:t).join(' ');
 a=x.match(/^(?:(\d{1,2}) )?(?:(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC) )?(\d{1,4})$/);
 if(!a||+a[3]<1||a[1]&&!a[2])return null;
 let y=+a[3],m=months.indexOf(a[2])+1,day=+a[1]||0,leap=y%4===0&&(y%100!==0||y%400===0),max=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
 if(a[1]&&(day<1||day>max[m-1]))return null;
 const f=(mm,dd)=>y*10000+mm*100+dd;return {text:[day?String(day).padStart(2,'0'):'',a[2],a[3]].filter(Boolean).join(' '),lo:f(m||1,day||1),hi:f(m||12,day||(m?max[m-1]:31))};};
 let range=v.match(/^(BET|FROM) (.+) (AND|TO) (.+)$/);if(range){const a=atom(range[2]),b=atom(range[4]);return a&&b&&a.lo<=b.hi&&((range[1]==='BET')===(range[3]==='AND'))?{valid:true,text:range[1]+' '+a.text+' '+range[3]+' '+b.text,lo:a.lo,hi:b.hi}: {valid:false,text:original};}
 let q=v.match(/^(ABT|BEF|AFT|EST|CAL|FROM|TO) (.+)$/);if(q){const a=atom(q[2]);if(!a)return {valid:false,text:original};return {valid:true,text:q[1]+' '+a.text,lo:q[1]==='FROM'?a.lo:q[1]==='AFT'?a.hi+1:-Infinity,hi:q[1]==='TO'?a.hi:q[1]==='BEF'?a.lo-1:Infinity};}
 if(/^\(|^@#D|^(?:JULIAN|HEBREW|FRENCH_R)/.test(v))return {valid:null,text:original};
 const a=atom(v);return a?{valid:true,...a}:{valid:false,text:original};
}
const ambiguousNumeric=s=>/(?:^|\s)(?:0?[1-9]|1[0-2])[\/.-](?:0?[1-9]|1[0-2])[\/.-]\d{4}(?:$|\s)/.test(s);
const bounded=(r,t)=>dates(r,t).filter(s=>!ambiguousNumeric(s)).map(date).filter(x=>x.valid&&Number.isFinite(x.lo)&&Number.isFinite(x.hi));
const disjoint=(a,b)=>a.length&&b.length&&a.every(x=>b.every(y=>x.hi<y.lo||y.hi<x.lo));
const before=(a,b)=>a.some(x=>b.some(y=>x.hi<y.lo));
const yr=x=>Math.floor(x/10000);
function model(d){
 const ix=index(d),people=new Map([...ix].filter(([,r])=>r.tag==='INDI')),families=new Map([...ix].filter(([,r])=>r.tag==='FAM'));
 const links=new Map([...people.keys()].map(id=>[id,{parents:new Set(),spouses:new Set(),children:new Set(),origins:[],unions:[]}]));
 for(const [fid,f] of families){const ps=uniq([...refs(f,'HUSB'),...refs(f,'WIFE')]).filter(x=>people.has(x));
 for(const p of ps){const z=links.get(p);z.unions.push(fid);for(const x of ps)if(x!==p)z.spouses.add(x);for(const c of refs(f,'CHIL'))if(people.has(c))z.children.add(c);}
 for(const c of uniq(refs(f,'CHIL'))){if(!people.has(c))continue;const z=links.get(c),fc=kids(people.get(c),'FAMC').find(n=>n.value===fid),pedi=(val(fc,'_CRIVO_PEDI')||(val(fc,'PEDI')==='OTHER'&&norm(val(one(fc,'PEDI'),'PHRASE'))==='socioafetivo'?'SOCIOAFETIVO':val(fc,'PEDI'))).toUpperCase(),stat=val(fc,'STAT').toUpperCase();
 z.origins.push({fid,ps,pedi,stat});for(const x of ps)z.parents.add(x);}
 }
 // Biological model: explicit BIRTH preferred, other PEDI excluded, unspecified only if unique; ambiguous origins omitted.
 const bio=new Map(),uncertain=new Set();
 for(const [id,z] of links){const ok=z.origins.filter(x=>!x.stat||x.stat==='PROVEN').filter(x=>!x.pedi||x.pedi==='BIRTH'),explicit=ok.filter(x=>x.pedi==='BIRTH'),choice=explicit.length?explicit:ok;
 const sets=uniq(choice.map(x=>x.ps.slice().sort().join('|')));if(sets.length===1&&choice[0].ps.length<=2){bio.set(id,choice[0].ps);if(!choice[0].pedi||choice[0].ps.length<2)uncertain.add(id);}else{bio.set(id,[]);if(choice.length||z.origins.length)uncertain.add(id);}}
 return {ix,people,families,links,bio,uncertain};
}
function topology(graph){const inD=new Map([...graph.keys()].map(k=>[k,0])),down=new Map();for(const [id,ps] of graph)for(const p of ps){if(!inD.has(p))continue;inD.set(id,inD.get(id)+1);if(!down.has(p))down.set(p,[]);down.get(p).push(id);}
 const queue=[...inD].filter(([,v])=>!v).map(([k])=>k);for(let i=0;i<queue.length;i++)for(const ch of down.get(queue[i])||[]){inD.set(ch,inD.get(ch)-1);if(!inD.get(ch))queue.push(ch);}
 return {order:queue,remaining:[...inD].filter(([,v])=>v).map(([k])=>k)};}
function validate(d,m=model(d)){
 const errors=[],seen=new Set();const err=(type,id,detail)=>errors.push({type,id,detail,key:type+'|'+id+'|'+detail});
 for(const r of d.roots){if(r.id){if(seen.has(r.id))err('ID duplicado',r.id,'declaração repetida');seen.add(r.id);}
 for(const [n] of walk(r))if(P.test(n.value)&&!['CONT','CONC'].includes(n.tag)&&!m.ix.has(n.value)&&n.value!=='@VOID@')err('Referência quebrada',r.id||r.tag,n.tag+' '+n.value);
 }
 for(const [id,r] of m.people)for(const t of ['FAMC','FAMS'])for(const f of refs(r,t)){if(!m.families.has(f)||!(t==='FAMC'?refs(m.families.get(f),'CHIL'):[...refs(m.families.get(f),'HUSB'),...refs(m.families.get(f),'WIFE')]).includes(id))err('Vínculo não recíproco',id,t+' '+f);}
 for(const [id,r] of m.people)for(const t of ['FAMC','FAMS'])if(new Set(refs(r,t)).size!==refs(r,t).length)err('Vínculo repetido',id,t);
 for(const [id,f] of m.families){const ps=[...refs(f,'HUSB'),...refs(f,'WIFE')],cs=refs(f,'CHIL');if(new Set(ps).size!==ps.length||new Set(cs).size!==cs.length||ps.some(x=>cs.includes(x))||refs(f,'HUSB').length>1||refs(f,'WIFE').length>1)err('Papéis incompatíveis',id,'membros repetidos ou genitor também filho');
 for(const [t,rs] of [['FAMS',ps],['FAMC',cs]])for(const x of rs)if(!m.people.has(x)||!refs(m.people.get(x),t).includes(id))err('Vínculo não recíproco',id,t+' '+x);}
 const all=new Map([...m.links].map(([k,v])=>[k,[...v.parents]])),cyc=topology(all).remaining;if(cyc.length)err('Ciclo de ascendência',cyc[0],cyc.join(' '));return errors;
}
// Breadth-limited paths for explanation, not identity. Repeated paths are valid.
function ancestry(m,start,depth=8){const paths=new Map(),q=[[start]];let truncated=false;for(let i=0;i<q.length;i++){const path=q[i],last=path.at(-1);if(path.length>1){if(!paths.has(last))paths.set(last,[]);paths.get(last).push(path);}if(path.length>depth)continue;for(const p of m.bio.get(last)||[])if(!path.includes(p)){if(q.length>=4096){truncated=true;break;}q.push([...path,p]);}}return {paths,truncated};}
function commonAnc(m,a,b){const x=ancestry(m,a),y=ancestry(m,b),rows=[];x.paths.set(a,[[a]]);y.paths.set(b,[[b]]);for(const [id,paths] of x.paths)if(y.paths.has(id))rows.push({id,a:paths,b:y.paths.get(id),distance:Math.min(...paths.map(x=>x.length-1))+Math.min(...y.paths.get(id).map(x=>x.length-1))});return rows.sort((x,y)=>x.distance-y.distance);}
function kinship(m,a,b){
 if(!m.people.has(a)||!m.people.has(b))return null;const all=new Set(),q=[a,b];
 for(let i=0;i<q.length;i++){const x=q[i];if(all.has(x))continue;all.add(x);if(all.size>1800)return null;q.push(...(m.bio.get(x)||[]));}
 const graph=new Map([...all].map(x=>[x,m.bio.get(x)||[]])),{order,remaining}=topology(graph);if(remaining.length)return null;
 const pos=new Map(order.map((x,i)=>[x,i])),A=new Float64Array(order.length*(order.length+1)/2),at=(i,j)=>i<0||j<0?0:A[Math.max(i,j)*(Math.max(i,j)+1)/2+Math.min(i,j)];
 let missing=0,assumed=0;for(let i=0;i<order.length;i++){const ps=graph.get(order[i]),p=pos.get(ps[0])??-1,q=pos.get(ps[1])??-1;
 missing+=2-ps.length;if(m.uncertain.has(order[i]))assumed++;for(let j=0;j<i;j++)A[i*(i+1)/2+j]=(at(p,j)+at(q,j))/2;A[i*(i+1)/2+i]=1+at(p,q)/2;}
 return {phi:at(pos.get(a),pos.get(b))/2,fa:at(pos.get(a),pos.get(a))-1,fb:at(pos.get(b),pos.get(b))-1,ancestors:order.length,unknownParentSlots:missing,assumedOrigins:assumed};
}
function sourceInfo(m,r){let out=[];for(const [n,path] of walk(r))if(n.tag==='SOUR'){const s=m.ix.get(n.value);out.push({id:n.value,title:val(s,'TITL')||val(s,'ABBR')||n.value,page:val(n,'PAGE'),quality:val(n,'QUAY'),author:val(s,'AUTH'),publication:val(s,'PUBL'),urls:s?[...walk(s)].filter(([x])=>['WWW','_URL','URL'].includes(x.tag)).map(([x])=>x.value):[],text:[...walk(n)].filter(([x])=>x.tag==='TEXT').map(([x])=>x.value).join(' | '),path});}return out;}
// Preserve recorded name types; never infer maiden/married names from surname changes.
const nameTypes={BIRTH:'Nascimento',MAIDEN:'Solteira (declarado)',MARRIED:'Casamento',AKA:'Também conhecido como',IMMIGRANT:'Imigração',ADOPTED:'Adoção',PROFESSIONAL:'Profissional'};
function nameProfile(r){
 return kids(r,'NAME').map(n=>{const type=val(n,'TYPE'),key=norm(type).toUpperCase();return {name:n.value,kind:nameTypes[key]||type||'Não especificado',type, given:val(n,'GIVN'),surname:val(n,'SURN'),prefix:val(n,'NPFX'),suffix:val(n,'NSFX'),nick:refs(n,'NICK'),notes:refs(n,'NOTE')};});
}
const particles=new Set(['de','da','do','das','dos','e']);
function tokens(s){return norm(s).replace(/[^a-z0-9 ]/g,' ').split(/ +/).filter(x=>x&&!particles.has(x));}
function nameOverlap(a,b){const x=tokens(a),y=tokens(b);if(x.length<2||y.length<2||x[0]!==y[0])return false;const common=x.filter(t=>y.includes(t));return new Set(common).size>=2&&common.length/Math.min(x.length,y.length)>=0.75;}
function exactDay(a,b){return a.some(x=>b.some(y=>x.lo===x.hi&&y.lo===y.hi&&x.lo===y.lo));}
function dayGap(a,b){const t=n=>{const d=new Date(0);d.setUTCFullYear(yr(n),Math.floor(n/100)%100-1,n%100);d.setUTCHours(0,0,0,0);return d.getTime();};return Math.abs(t(a)-t(b))/86400000;}
function documentEvidence(m,r){
 return sourceInfo(m,r).map(s=>{const context=get(r,s.path.slice(0,-1))?.tag||r.tag,quality={'0':'QUAY 0 — não confiável ou estimada','1':'QUAY 1 — questionável','2':'QUAY 2 — secundária','3':'QUAY 3 — primária/direta ou predominante (avaliação registrada)'}[s.quality]||'QUAY não informado';
 return {...s,context,qualityLabel:quality,trace:s.page&&s.text?'Localizador e transcrição':s.page?'Localizador sem transcrição':s.text?'Transcrição sem localizador':'Sem localizador/transcrição'};});
}
function compareDocuments(m,A,B){
 const a=documentEvidence(m,A),b=documentEvidence(m,B),same=[],different=[];
 // Same source/page = same locator, not proof of same person or independent evidence.
 const keys=new Map();for(const t of b)if(P.test(t.id)&&t.page){const k=t.id+'|'+norm(t.page);if(!keys.has(k))keys.set(k,[]);keys.get(k).push(t);}
 for(const s of a){if(!P.test(s.id)||!s.page)continue;for(const t of keys.get(s.id+'|'+norm(s.page))||[]){
 const row={id:s.id,page:s.page,contextA:s.context,contextB:t.context,textA:s.text,textB:t.text,qualityA:s.qualityLabel,qualityB:t.qualityLabel};
 if(s.context===t.context)same.push(row);else different.push(row);
 }}
 return {countA:a.length,countB:b.length,same:same.slice(0,8),different:different.slice(0,8),totalSame:same.length,totalDifferent:different.length};
}
function evidence(m,a,b){
 const A=m.people.get(a),B=m.people.get(b),x=m.links.get(a),y=m.links.get(b),plus=[],minus=[],intersection=(a,b)=>[...a].filter(v=>b.has(v));let score=0,conflict=false;
 const sameName=names(A).some(n=>names(B).some(k=>norm(k)===norm(n))),sameFS=fsp(A).some(id=>fsp(B).includes(id));
 if(sameName){plus.push('Nome ou variante coincidente');score+=1;}
 else if(names(A).some(n=>names(B).some(k=>nameOverlap(n,k))))plus.push('Prenome e componentes do nome coincidentes; mudança de sobrenome não demonstra casamento.');
 if(sameFS){plus.push('Mesmo identificador FamilySearch (identificador cadastral, não prova documental)');score+=4;}else if(fs(A).length&&fs(B).length)minus.push('IDs FamilySearch diferentes (não provam identidade distinta)');
 const bp=bounded(A,'BIRT'),bq=bounded(B,'BIRT'),birthConflict=!!disjoint(bp,bq),sameDay=exactDay(bp,bq);
 if(bp.length&&bq.length){if(birthConflict){minus.push('Intervalos de nascimento distintos');score-=3;conflict=true;}else{plus.push(sameDay?'Mesmo dia registrado de nascimento':'Intervalos de nascimento compatíveis');score+=2;}}
 if(val(A,'SEX')&&val(B,'SEX')&&val(A,'SEX')!==val(B,'SEX')){minus.push('Sexo registrado divergente');score-=4;conflict=true;}
 for(const tag of ['DEAT','CHR','BAPM'])if(disjoint(bounded(A,tag),bounded(B,tag))){minus.push(tag+' divergente');score-=2;conflict=true;}
 const shared=intersection(x.parents,y.parents),sp=intersection(x.spouses,y.spouses),ch=intersection(x.children,y.children),orig=intersection(new Set(x.origins.map(o=>o.fid)),new Set(y.origins.map(o=>o.fid))),siblings=shared.length>0||orig.length>0;
 if(shared.length){plus.push('Genitores em comum: '+shared.join(' '));score+=1;}
 if(siblings)minus.push('Possíveis irmãos homônimos/gêmeos, inclusive reaproveitamento de nome após óbito; pais em comum não provam identidade.');
 if(x.parents.size&&y.parents.size&&([...x.parents].some(i=>!y.parents.has(i))||[...y.parents].some(i=>!x.parents.has(i)))){minus.push('Filiação divergente');score-=3;conflict=true;}
 if(sp.length){plus.push('Cônjuge em comum: '+sp.join(' '));score+=2;}else if(x.spouses.size&&y.spouses.size)minus.push('Cônjuges diferentes; considerar uniões sucessivas');
 if(ch.length){plus.push('Filhos em comum: '+ch.join(' '));score+=2;}
 const placeA=events(A).filter(e=>e.tag==='BIRT'&&e.place).map(e=>norm(e.place)),placeB=events(B).filter(e=>e.tag==='BIRT'&&e.place).map(e=>norm(e.place));
 if(placeA.some(v=>placeB.includes(v))){plus.push('Local de nascimento registrado igual');score+=1;}else if(placeA.length&&placeB.length)minus.push('Local de nascimento divergente');
 const docs=compareDocuments(m,A,B);if(docs.totalSame){plus.push('Fonte, localizador e tipo de evento coincidentes; confira se o assento identifica a mesma pessoa.');score+=1;}if(docs.totalDifferent)minus.push('Mesmo localizador em contextos distintos; verificar papéis no documento.');
 const reused=siblings&&(before(bounded(A,'DEAT'),bq)||before(bounded(B,'DEAT'),bp));if(reused)minus.push('Óbito de um antes do nascimento do outro: possível reutilização do nome.');
 const commons=commonAnc(m,a,b),ancestor=commons.some(c=>c.id===a||c.id===b);
 if(ancestor){minus.push('As pessoas estão em uma relação de ascendência: fundir pode gerar ciclo.');conflict=true;}
 const closeSiblings=siblings&&!sp.length&&!ch.length;
 const classification=ancestor?'Ascendente/descendente':reused?'Possível reutilização de nome':closeSiblings&&sameDay?'Possíveis gêmeos ou registros duplicados':closeSiblings?'Possíveis irmãos homônimos':conflict?'Divergências de identidade':sameFS?'Identificador coincidente':(sp.length||ch.length)&&sameName&&bp.length&&bq.length&&!birthConflict?'Possível duplicidade contextual':sameName?'Homônimos a distinguir':'Variantes a conferir';
 const confidence=score>=7&&!minus.length&&(sp.length||ch.length)&&!conflict?'forte indício':score>=4&&!conflict&&!closeSiblings?'moderado':'insuficiente';
 return {plus,minus,score,confidence,classification,documents:docs,ancestry:commons.slice(0,12).map(c=>({id:c.id,degree:c.distance,pathA:c.a[0],pathB:c.b[0],pathsA:c.a.length,pathsB:c.b.length,examplesA:c.a.slice(0,3),examplesB:c.b.slice(0,3)})),recommendation:conflict||closeSiblings||minus.length?'Manter separados até comprovação independente.':'Comparar documentos originais; unificar somente com autorização.'};
}
// Locate literal role mentions; do not extract/assign a person based on nearby words.
function roleMentions(text){
 const re=/\b(padrinh[oa]s?|madrinha[s]?|testemunh[ao]s?|declarantes?|vig[aá]ri[oa]s?|padres?|sacerdotes?|celebrantes?|oficiantes?|escriv[aã]o|informantes?)\b/giu,out=[];let m;
 while((m=re.exec(text))&&out.length<12){const from=Math.max(0,m.index-70),to=Math.min(text.length,m.index+m[0].length+100);out.push({role:m[0],excerpt:(from?'…':'')+text.slice(from,to)+(to<text.length?'…':'')});}
 return out;
}
const uf={CE:'Ceará',PE:'Pernambuco',PB:'Paraíba',SP:'São Paulo',RJ:'Rio de Janeiro',MG:'Minas Gerais',BA:'Bahia',PI:'Piauí',RN:'Rio Grande do Norte',AL:'Alagoas',SE:'Sergipe',MA:'Maranhão',PR:'Paraná',SC:'Santa Catarina',RS:'Rio Grande do Sul',ES:'Espírito Santo',GO:'Goiás',DF:'Distrito Federal',MT:'Mato Grosso',MS:'Mato Grosso do Sul',PA:'Pará',AM:'Amazonas',AC:'Acre',RO:'Rondônia',RR:'Roraima',AP:'Amapá',TO:'Tocantins'};
function place(s){
 const stateName=x=>(Object.hasOwn(uf,String(x))?uf[String(x)]:'')||Object.values(uf).find(y=>norm(y)===norm(x)),country=x=>/^(brasil|brazil|brésil|brasile)$/i.test(x);
 let text=String(s),split=text.match(/^(.*?)\s*[-/]\s*([^,/-]+?)(\s*,\s*(?:Brasil|Brazil|Brésil|Brasile))?$/i);
 if(split&&stateName(split[2].trim()))text=split[1]+', '+split[2].trim()+(split[3]||'');
 let v=text.split(',').map(x=>x.trim()),last=v.at(-1);
 if(country(last)){v[v.length-1]='Brasil';const st=stateName(v.at(-2));if(v.length>1&&st)v[v.length-2]=st;}
 else if(v.length>=2){const st=stateName(last);
 // Amazonas is a jurisdiction in multiple countries; absent a country, leave full name as recorded.
 if(st&&(Object.hasOwn(uf,last)||!['Amazonas'].includes(st)))v.splice(v.length-1,1,st,'Brasil');}
 return v.join(', ');
}
function coordinate(tag,value){
 const v=String(value||'').trim().toUpperCase(),lat=tag==='LATI',pos=lat?'N':'E',neg=lat?'S':'W',lim=lat?90:180;
 const m=v.match(/^([NSEW+-]?)(\d+)(?:[.,](\d+))?$/);if(!m||!['',pos,neg,'+','-'].includes(m[1]))return {valid:false,text:value};
 const integer=m[2].replace(/^0+(?=\d)/,''),decimal=m[3]||'',num=Number(integer+(decimal?'.'+decimal:''));if(!Number.isFinite(num)||num>lim)return {valid:false,text:value};
 return {valid:true,text:([neg,'-'].includes(m[1])?neg:pos)+integer+(decimal?'.'+decimal:'')};
}
// Geography is derived from the imported document, never an external gazetteer lookup.
const placeForm=(d,n)=>val(n,'FORM')||val(one(d.roots[0],'PLAC'),'FORM');
function placeProposal(d,n){
 // FORM declares positional meaning, including empty components. Do not change cardinality.
 const f=placeForm(d,n);if(!f)return place(n.value);
 return n.value.split(',').map(x=>x.trim()).join(', ');
}
const geoNorm=s=>String(s||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
const placeKey=s=>place(s).split(',').map(geoNorm).join(',');
function placeHierarchy(value,form=''){
 const parts=String(value).split(',').map(x=>x.trim()),formParts=form?String(form).split(',').map(x=>x.trim()):[],labels=parts.map((v,i)=>({value:v,level:formParts[i]||'Nível '+(i+1)}));
 const canonical=place(value).split(',').map(x=>x.trim()),findLevel=re=>parts[formParts.findIndex(x=>re.test(geoNorm(x)))]||'';
 const country=form?findLevel(/^(pais|country|nation)$/):/^(brasil|brazil)$/i.test(canonical.at(-1))?'Brasil':'';
 const statePos=country?canonical.length-2:-1,state=form?findLevel(/^(estado|state|province|provincia|uf)$/):statePos>=0?Object.values(uf).find(x=>geoNorm(x)===geoNorm(canonical[statePos]))||'':'';
 const municipality=form?findLevel(/^(municipio|municipality|cidade|city|town)$/):state&&statePos>0?canonical[statePos-1]:'';

 const first=parts[0]||'',kind=/^(s[ií]tio|fazenda|distrito|subdistrito|par[oó]quia|igreja|capela|cemit[eé]rio|bairro|povoado|vila|comunidade|engenho|cart[oó]rio)\b/i.exec(first)?.[1]||'';
 return {parts,declared:!!form,labels,country,state,municipality,kind,context:canonical.slice(1).map(geoNorm).join(','),leaf:geoNorm(canonical[0]),complete:!!(country&&state&&municipality),formMismatch:!!form&&parts.length!==formParts.length};
}
function mapPoint(n){
 const map=one(n,'MAP');if(!map)return null;const a=coordinate('LATI',val(map,'LATI')),b=coordinate('LONG',val(map,'LONG'));
 if(!a.valid||!b.valid)return null;const num=x=>(/^[SW]/.test(x)?-1:1)*Number(x.slice(1));return {lat:num(a.text),lon:num(b.text),rawLat:val(map,'LATI'),rawLon:val(map,'LONG')};
}
function distanceKm(a,b){
 const rad=x=>x*Math.PI/180,lat=rad(b.lat-a.lat),lon=rad(b.lon-a.lon),h=Math.sin(lat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(lon/2)**2;
 return 6371*2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}
function spatialSummary(rows){
 const points=new Map();for(const x of rows)if(x.point){const p=x.point,key=p.lat+','+p.lon;if(!points.has(key))points.set(key,{...p,count:0});points.get(key).count++;}
 const list=[...points.values()],anchor=list[0];let max=0,furthest=null;for(const x of list){const km=distanceKm(anchor,x);if(km>max){max=km;furthest=x;}}
 const limited=list.length>256;let maxPair=max;if(!limited)for(let i=0;i<list.length;i++)for(let j=i+1;j<list.length;j++)maxPair=Math.max(maxPair,distanceKm(list[i],list[j]));
 return {points:list,valid:rows.filter(x=>x.point).length,missing:rows.filter(x=>!x.hasMap).length,invalid:rows.filter(x=>x.hasMap&&!x.point).length,maxFromFirst:max,maxPair,limited,furthest,warning:limited||maxPair>10};
}
function catalogPlaces(d){
 const groups=new Map(),variants=new Map(),leaves=new Map(),tree=new Map();
 for(const r of d.roots){if(!r.id)continue;for(const [n,p] of walk(r)){if(n.tag!=='PLAC')continue;
 const parent=get(r,p.slice(0,-1)),form=placeForm(d,n),context=parent?.tag||r.tag,dt=val(parent,'DATE'),h=placeHierarchy(n.value,form),point=mapPoint(n);
 const row={id:r.id,path:p,original:n.value,form,context,date:dt,point,hasMap:!!one(n,'MAP'),sources:uniq([...refs(parent,'SOUR'),...refs(r,'SOUR')])};
 if(!groups.has(n.value))groups.set(n.value,{name:n.value,rows:[],hierarchy:h,forms:new Set(),dates:[],contexts:new Map()});
 const g=groups.get(n.value);g.rows.push(row);g.forms.add(form);if(dt)g.dates.push(dt);g.contexts.set(context,(g.contexts.get(context)||0)+1);
 }}
 for(const g of groups.values()){
 g.spatial=spatialSummary(g.rows);g.forms=[...g.forms];g.contexts=Object.fromEntries(g.contexts);
 // Dates stay verbatim; year range is descriptive, not the jurisdiction's period of validity.
 const year=g.dates.flatMap(s=>[...s.matchAll(/(?:^|\D)(\d{4})(?=\D|$)/g)].map(m=>Number(m[1])));g.yearRange=year.length?[Math.min(...year),Math.max(...year)]:null;
 const key=placeKey(g.name),h=g.hierarchy;
 if(!variants.has(key))variants.set(key,[]);variants.get(key).push(g);
 if(h.leaf){if(!leaves.has(h.leaf))leaves.set(h.leaf,[]);leaves.get(h.leaf).push(g);}
 const branch=[h.country||'País não identificado',h.state||'Estado não identificado',h.municipality||'Município não identificado'];
 const tk=JSON.stringify(branch);if(!tree.has(tk))tree.set(tk,{branch,places:0,occurrences:0});const t=tree.get(tk);t.places++;t.occurrences+=g.rows.length;
 }
 for(const g of groups.values()){
 g.variants=(variants.get(placeKey(g.name))||[]).filter(x=>x!==g).map(x=>x.name);
 g.homonyms=(leaves.get(g.hierarchy.leaf)||[]).filter(x=>x!==g&&g.hierarchy.context&&x.hierarchy.context&&g.hierarchy.context!==x.hierarchy.context&&placeKey(x.name)!==placeKey(g.name)).map(x=>x.name);
 g.incomplete=!g.hierarchy.complete||g.forms.length>1||g.hierarchy.formMismatch;
 }
 const entries=[...groups.values()].sort((a,b)=>b.rows.length-a.rows.length||a.name.localeCompare(b.name,'pt-BR'));
 return {entries,tree:[...tree.values()].sort((a,b)=>b.occurrences-a.occurrences),totals:{places:entries.length,occurrences:entries.reduce((s,g)=>s+g.rows.length,0),variants:entries.filter(g=>g.variants.length).length,homonyms:entries.filter(g=>g.homonyms.length).length,coordinates:entries.filter(g=>g.spatial.warning).length,incomplete:entries.filter(g=>g.incomplete).length}};
}
function catalogAnnotation(name,values){
 const status=String(values.status||''),allowed=['a conferir','histórico','variante confirmada','homônimo distinto','grafia preferida'];
 if(!allowed.includes(status))throw Error('Classificação geográfica inválida.');
 const preferred=lineValue(values.preferred),kind=lineValue(values.kind),from=lineValue(values.from),to=lineValue(values.to),source=lineValue(values.source),reason=String(values.reason||'').trim();
 if(!reason)throw Error('Justifique a classificação.');
 if([from,to].some(y=>y&&!/^\d{4}$/.test(y))||(from&&to&&Number(from)>Number(to)))throw Error('Período inválido; informe anos YYYY em ordem.');
 if(status==='variante confirmada'&&(!preferred||preferred===name))throw Error('Informe a grafia de referência diferente da original.');
 if(status==='histórico'&&!source)throw Error('Informe a referência documental da denominação histórica.');
 return {name,status,preferred,kind,from,to,source,reason};
}
function renamePlaces(d,rows,replacement,reason){
 replacement=lineValue(replacement);if(!replacement||!replacement.split(',').some(x=>x.trim()))throw Error('Informe uma denominação válida.');
 if(!rows.length||new Set(rows.map(x=>x.id+'|'+x.path.join('.'))).size!==rows.length)throw Error('Selecione ocorrências distintas.');
 if(new Set(rows.map(x=>x.original)).size!==1)throw Error('Revise uma grafia por operação.');
 if(rows[0].original===replacement)throw Error('Nome não alterado.');
 if(rows.length>1&&spatialSummary(rows).warning)throw Error('Coordenadas distantes: revise ocorrências individualmente; não consolidar em grupo.');
 return editorial(d,reason,({edit,log})=>{
 const checked=[],changed=new Map();for(const row of rows){const r=edit(row.id),n=get(r,row.path);
 if(!['INDI','FAM','SOUR','REPO'].includes(r.tag))throw Error('Tipo de registro não suportado para edição de lugar.');
 if(n?.tag!=='PLAC'||n.value!==row.original||placeForm(d,n)!==row.form)throw Error('Ocorrência desatualizada; reabra o catálogo.');
 if(row.form&&replacement.split(',').length!==n.value.split(',').length)throw Error('FORM exige preservar o número de níveis; revise a hierarquia declarada.');
 checked.push({...row,point:mapPoint(n),hasMap:!!one(n,'MAP')});changed.set(row.id,r);
 }
 if(rows.length>1&&(spatialSummary(checked).warning||new Set(checked.map(x=>x.form)).size>1))throw Error('Contextos geográficos ou FORM distintos; revise separadamente.');
 for(const row of checked){const r=changed.get(row.id),n=get(r,row.path);set(n,replacement);log(r,'PLAC anterior ('+row.context+', '+(row.date||'sem data')+', caminho '+row.path.join('.')+'): '+row.original+'; atual: '+replacement+'; coordenadas e subestruturas mantidas');}
 });
}
function audit(d){
 const m=model(d),cases=[],seen=new Set();m.sourceUsage=new Map();const add=(module,kind,ids,description,opts={})=>{const key=module+'|'+kind+'|'+ids.slice().sort().join('~')+'|'+(opts.path?.join('.')||'')+'|'+(opts.discriminator||'');if(seen.has(key))return;seen.add(key);cases.push({key,module,kind,ids,description,...opts});};
 for(const e of validate(d,m))add('Parentescos',e.type,[e.id],e.detail,{severity:'alta',discriminator:e.detail});
 const buckets=new Map(),fids=new Map(),variants=new Map(),sourcegroups=new Map();
 function bucket(map,k,id){if(!k)return;if(!map.has(k))map.set(k,new Set());map.get(k).add(id);}
 for(const [id,r] of m.people){const n=one(r,'NAME'),z=m.links.get(id);for(const nm of names(r))if(norm(nm).split(' ').length>=2)bucket(buckets,norm(nm),id);for(const x of fs(r))bucket(fids,x,id);
 if(n&&kids(r,'NAME').some(x=>x.value.split('/').length===3&&(val(x,'GIVN')&&norm(val(x,'GIVN'))!==norm(x.value.split('/')[0])||val(x,'SURN')&&norm(val(x,'SURN'))!==norm(x.value.split('/')[1]))))add('Pessoas','Componentes do nome divergentes',[id],'Compare NAME, GIVN e SURN; preservar variantes.');
 if(!n||!n.value.replace(/\//g,'').trim()||n.value.split('/').length!==3||!n.value.split('/')[1])add('Pessoas','Nome incompleto',[id],'Manter grafia e não inventar sobrenome.');
 if(new Set(refs(r,'SEX')).size>1)add('Pessoas','Sexo contraditório',[id],'Valores diferentes; conferir fontes.');
 for(const ev of r.children.filter(x=>['BIRT','CHR','ADOP'].includes(x.tag)))for(const fid of refs(ev,'FAMC'))if(m.families.has(fid)&&!refs(r,'FAMC').includes(fid))add('Parentescos','Família citada no evento sem filiação',[id,fid],ev.tag+' referencia uma família, mas não há FAMC individual. Conferir papel documental antes de vincular.',{severity:'alta',discriminator:ev.tag});
 if(!z.origins.length&&!z.unions.length)add('Parentescos','Indivíduo isolado',[id],'Sem família vinculada; procurar pais e cônjuges nas fontes.');
 if(z.origins.filter(o=>!o.pedi||o.pedi==='BIRTH').length>1)add('Parentescos','Origens múltiplas',[id,...z.origins.map(o=>o.fid)],'Verificar filiação biológica, adotiva ou não confirmada.');
 for(const [a,b] of [['BIRT','DEAT'],['BIRT','CHR'],['BIRT','BAPM'],['DEAT','BURI']])if(before(bounded(r,b),bounded(r,a)))add('Eventos','Cronologia contraditória',[id],b+' anterior a '+a,{discriminator:a+b,severity:'alta'});
 for(const t of ['BIRT','DEAT','CHR','BAPM','BURI'])if(kids(r,t).length>1)add('Eventos','Eventos repetidos',[id],t+': comparar datas, lugares e citações.',{discriminator:t});
 const anc=ancestry(m,id,6);const rep=[...anc.paths].filter(([,p])=>p.length>1);if(rep.length)add('Parentescos','Colapso de pedigree',[id],rep.length+' ancestral(is) com múltiplos caminhos até 6 gerações. Não são duplicatas.',{paths:rep.slice(0,8).map(([k,p])=>({id:k,paths:p.slice(0,4)})),severity:'informativa'});
 }
 const pairs=new Set();for(const b of [buckets,fids])for(const group of b.values()){const arr=[...group];for(let i=0;i<arr.length;i++)for(let j=i+1;j<arr.length;j++){const pair=[arr[i],arr[j]].sort(),key=pair.join('|');if(pairs.has(key))continue;pairs.add(key);const ev=evidence(m,...pair);add('Pessoas','Identidade a conferir',pair,'Nome/variante ou ID coincidente não autoriza fusão.',{merge:true,evidence:ev,severity:ev.confidence});}}
 // Similaridade de transcrição apenas no contexto de um vínculo concreto.
 const near=(a,b)=>{if(a===b||Math.abs(a.length-b.length)>1||a.length<8||b.length<8)return false;let i=0,j=0,err=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++err>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++;}return err+(i<a.length||j<b.length?1:0)<=1;};
 for(const z of m.links.values())for(const group of [z.children,z.spouses]){const a=[...group];for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){const pair=[a[i],a[j]].sort(),key=pair.join('|');if(pairs.has(key))continue;const na=norm(label(m.people.get(pair[0]))),nb=norm(label(m.people.get(pair[1])));if(near(na,nb)){pairs.add(key);add('Pessoas','Possível divergência de transcrição',pair,'Uma edição de distância em nome de pessoas com vínculo familiar comum; preservar grafias históricas.',{merge:true,evidence:evidence(m,...pair)});}}}
 // Within a concrete shared relationship, identify conservative surname/variant differences.
 for(const z of m.links.values())for(const group of [z.children,z.spouses,z.parents]){const a=[...group];for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){const pair=[a[i],a[j]].sort(),key=pair.join('|');if(pairs.has(key))continue;const A=m.people.get(pair[0]),B=m.people.get(pair[1]);if(names(A).some(n=>names(B).some(k=>nameOverlap(n,k)))){pairs.add(key);const ev=evidence(m,...pair);add('Pessoas','Possíveis variantes de nome',pair,'Componentes do nome semelhantes em pessoas com vínculo comum. Não pressupõe nome de casada ou identidade.',{merge:true,evidence:ev,severity:ev.confidence});}}}
 for(const [id,r] of m.people)for(const other of refs(r,'ALIA'))if(m.people.has(other)&&other!==id){const pair=[id,other].sort(),key=pair.join('|');if(!pairs.has(key)){pairs.add(key);add('Pessoas','Identidade alternativa registrada',pair,'ALIA faz referência explícita a outra pessoa: validar o documento, não fundir automaticamente.',{merge:true,evidence:evidence(m,...pair)});}}
 const couples=new Map();for(const [id,f] of m.families){const ps=uniq([...refs(f,'HUSB'),...refs(f,'WIFE')]);if(ps.length<2)add('Famílias','Família incompleta',[id],'Ausência de um ou ambos os parceiros; não inferir.');
 if(ps.length===2){bucket(couples,ps.slice().sort().join('|'),id);const com=commonAnc(m,...ps);if(com.length)add('Famílias','Casal com ancestrais comuns',[id,...ps],'Parentesco documentado; não é erro nem indicação de fusão.',{evidence:{ancestry:com.slice(0,10).map(c=>({id:c.id,degree:c.distance,pathA:c.a[0],pathB:c.b[0]}))},severity:'informativa'});}
 for(const p of ps){const r=m.people.get(p);if(r&&before(bounded(f,'MARR'),bounded(r,'BIRT')))add('Eventos','Casamento anterior ao nascimento',[p,id],'Conferir casamento e nascimento.',{severity:'alta'});}
 const chs=uniq(refs(f,'CHIL')).filter(x=>m.people.has(x));
 for(let i=0;i<chs.length;i++)for(let j=i+1;j<chs.length;j++){const a=m.people.get(chs[i]),b=m.people.get(chs[j]),x=bounded(a,'BIRT'),y=bounded(b,'BIRT');if(x.some(u=>y.some(v=>u.lo===u.hi&&v.lo===v.hi&&u.lo===v.lo)))add('Pessoas','Possíveis gêmeos',[chs[i],chs[j],id],'Mesmo dia de nascimento; não fundir por parentesco.');else if(x.some(u=>y.some(v=>{if(u.lo!==u.hi||v.lo!==v.hi)return false;return dayGap(u.lo,v.lo)<240;})))add('Eventos','Intervalo reduzido entre irmãos',[chs[i],chs[j],id],'Menos de 240 dias entre datas exatas; conferir gemelaridade ou filiação.');}
 for(const c of refs(f,'CHIL')){const ch=m.people.get(c);if(!ch)continue;for(const p of ps){const pr=m.people.get(p);if(!pr)continue;const z=m.links.get(c).origins.find(o=>o.fid===id);if(z&&(z.pedi&&z.pedi!=='BIRTH'||z.stat&&z.stat!=='PROVEN'))continue;
 const b=bounded(ch,'BIRT'),pb=bounded(pr,'BIRT'),pd=bounded(pr,'DEAT');if(before(b,pb))add('Parentescos','Genitor nasceu depois do filho',[p,c,id],'Nascimento incompatível.',{severity:'alta'});
 const age=val(pr,'SEX')==='F'?13:15;if(b.some(x=>pb.some(y=>yr(x.hi)-yr(y.lo)<age)))add('Eventos','Idade parental reduzida',[p,c,id],'Limite de idade aparente; verificar datas e PEDI.',{severity:'alta'});
 if(val(pr,'SEX')==='F'&&b.some(x=>pb.some(y=>yr(x.lo)-yr(y.hi)>56)))add('Eventos','Idade materna elevada',[p,c,id],'Idade mínima aproximada superior a 55 anos; conferir filiação.',{severity:'alta'});
 if(val(pr,'SEX')==='M'&&pd.some(x=>b.some(y=>{let yy=yr(x.hi),mm=Math.floor(x.hi/100)%100,day=x.hi%100,dt=new Date(Date.UTC(yy,mm-1+9,day));return dt.getUTCFullYear()*10000+(dt.getUTCMonth()+1)*100+dt.getUTCDate()<y.lo;})))add('Eventos','Óbito paterno mais de 9 meses antes do nascimento',[p,c,id],'Conferir datas ou filiação.',{severity:'alta'});
 if(val(pr,'SEX')==='F'&&before(pd,b))add('Eventos','Óbito materno anterior ao nascimento',[p,c,id],'Conferir datas e filiação.',{severity:'alta'});
 }}
 }
 for(const g of couples.values()){const a=[...g];for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++)add('Famílias','Mesmo casal',[a[i],a[j]],'Pode ser registro duplicado ou união sucessiva; examine os eventos.',{merge:true});}
 for(const r of d.roots){if(!r.id)continue;for(const [n,path] of walk(r)){
 if(path.length&&n.tag==='SOUR'&&m.ix.get(n.value)?.tag==='SOUR'){
 if(!m.sourceUsage.has(n.value))m.sourceUsage.set(n.value,[]);
 m.sourceUsage.get(n.value).push({owner:r.id,path,context:get(r,path.slice(0,-1))?.tag||r.tag,page:val(n,'PAGE'),quality:val(n,'QUAY'),transcription:[...walk(n)].filter(([x])=>x.tag==='TEXT').map(([x])=>x.value).join(' | ')});
 }
 if(n.tag==='DATE'){const x=date(n.value);if(x.valid===false||x.valid&&x.text!==n.value)add('Eventos',x.valid?'Padronizar data':'Data não reconhecida',[r.id],'Original: '+n.value,{path,field:'DATE',originalValue:n.value,discriminator:n.value,proposal:x.valid?x.text:undefined});}
 if(n.tag==='PLAC'){const v=placeProposal(d,n);if(v!==n.value||n.value.split(',').filter(x=>x.trim()).length<3)add('Lugares',v!==n.value?'Padronizar local':'Local incompleto',[r.id],'Preservar denominação histórica; não inferir município.',{path,field:'PLAC',originalValue:n.value,discriminator:n.value,proposal:v!==n.value?v:undefined});bucket(variants,norm(n.value),n.value);
 const map=one(n,'MAP');if(map&&(!one(map,'LATI')||!one(map,'LONG')))add('Lugares','Coordenada incompleta',[r.id],'MAP sem latitude ou longitude; não inferir.',{path});}
 if(['LATI','LONG'].includes(n.tag)&&get(r,path.slice(0,-1))?.tag==='MAP'){const c=coordinate(n.tag,n.value);if(!c.valid||c.text!==n.value)add('Lugares',c.valid?'Padronizar coordenada':'Coordenada inválida',[r.id],c.valid?'Converter representação sem alterar o ponto geográfico ou arredondar.':'Coordenada fora do intervalo ou formato reconhecido; conferir fonte.',{path,field:n.tag,originalValue:n.value,discriminator:n.value,proposal:c.valid?c.text:undefined});}

 if(['TEXT','NOTE'].includes(n.tag)&&!n.value.startsWith('Crivo:')&&!P.test(n.value)){const content=[n.value,...kids(n,'CONT').map(x=>x.value),...kids(n,'CONC').map(x=>x.value)].join(' '),mentions=roleMentions(content);if(mentions.length)add('Fontes','Papel documental citado',[r.id],'Menção textual: conferir a pessoa, o papel e o evento no original. Não atribui identidade automaticamente.',{path,mentions,context:get(r,path.slice(0,-1))?.tag||r.tag});}
 if(n.tag==='ASSO'||n.tag==='_ASSO')add('Fontes','Menção de pessoa',[r.id],'Papel: '+(val(n,'RELA')||val(n,'ROLE')||'não informado')+'; '+n.value,{path,mentions:[{role:val(n,'RELA')||val(n,'ROLE')||'não informado',excerpt:n.value}],context:get(r,path.slice(0,-1))?.tag||r.tag});
 }
 if(r.tag==='SOUR'){const t=norm(val(r,'TITL')),a=norm(val(r,'AUTH')),pub=norm(val(r,'PUBL'));if(t&&(a||pub))bucket(sourcegroups,[t,a,pub].join('|'),r.id);}
 }
 for(const g of sourcegroups.values()){const a=[...g];if(a.length>1)for(let i=1;i<a.length;i++)add('Fontes','Referência semelhante',[a[0],a[i]],'Título/autoria/publicação coincidentes. Citações PAGE/DATA devem permanecer individuais.',{merge:true});}
 for(const vs of variants.values()){if(vs.size>1){/* variantes preservadas nos registros; sem tabela de locais global */}}
 return {model:m,cases,errors:validate(d,m)};
}
function note(r,text,version){const chunks=[];for(const line of String(text).split(/\r?\n/)){if(version.startsWith('7')){chunks.push({tag:chunks.length?'CONT':'NOTE',value:line});}else{let a=Array.from(line);let first=true;do{chunks.push({tag:chunks.length?(first?'CONT':'CONC'):'NOTE',value:a.splice(0,180).join('')});first=false;}while(a.length);}}
 const n=node('NOTE',chunks.shift()?.value||'');n.children=chunks.map(x=>node(x.tag,x.value));r.children.push(n);}
const bare=n=>JSON.stringify([n.tag,n.value,n.children.map(bare)]);
function transaction(d,changes){const roots=d.roots.slice();for(const [i,n] of changes)roots[i]=n;return {...d,roots:roots.filter(Boolean)};}
function recordPatch(a,b){
 const x=new Map(),y=new Map(),out=[];for(let i=0;i<a.roots.length;i++){const r=a.roots[i];if(r.id)x.set(r.id,{r,i});}
 for(let i=0;i<b.roots.length;i++){const r=b.roots[i];if(r.id)y.set(r.id,{r,i});}
 for(const [k,v] of x){const w=y.get(k);if(!w||v.r!==w.r)out.push({k,old:v.r,oldIndex:v.i,next:w?.r||null,nextIndex:w?.i??-1});}
 for(const [k,v] of y)if(!x.has(k))out.push({k,old:null,oldIndex:-1,next:v.r,nextIndex:v.i});return out;
}
function applyPatch(d,changes,forward){
 const keys=new Set(changes.map(c=>c.k)),roots=d.roots.filter(r=>!keys.has(r.id||'!'+r.tag)),adds=changes.map(c=>({r:forward?c.next:c.old,i:forward?c.nextIndex:c.oldIndex})).filter(x=>x.r).sort((a,b)=>a.i-b.i);
 for(const x of adds)roots.splice(x.i,0,x.r);return {...d,roots};
}
function merge(d,keep,remove,reason){
 if(!reason.trim())throw Error('Justificativa obrigatória.');if(keep===remove)throw Error('Escolha registros distintos.');
 const m=model(d),a=m.ix.get(keep),b=m.ix.get(remove);if(!a||!b||a.tag!==b.tag||!['INDI','FAM','SOUR'].includes(a.tag))throw Error('Registros incompatíveis.');
 const warnings=[],blockers=[];
 if(a.tag==='INDI'){
 const x=m.links.get(keep),y=m.links.get(remove);
 if(val(a,'SEX')&&val(b,'SEX')&&val(a,'SEX')!==val(b,'SEX'))blockers.push('Sexo divergente: corrija ou documente separadamente antes de fundir.');
 if(x.parents.size&&y.parents.size&&([...x.parents].some(i=>!y.parents.has(i))||[...y.parents].some(i=>!x.parents.has(i))))blockers.push('Filiação diferente: resolva a divergência primeiro.');
 if(disjoint(bounded(a,'BIRT'),bounded(b,'BIRT')))blockers.push('Nascimento incompatível: revisar antes de fundir.');
 for(const t of ['DEAT','CHR','BAPM'])if(disjoint(bounded(a,t),bounded(b,t)))blockers.push(t+' incompatível: revisar as evidências antes de fundir.');
 if(x.parents.size&&y.parents.size&&[...x.parents].every(i=>y.parents.has(i)))warnings.push('Pais em comum: possível irmão homônimo ou gêmeo. Exija documento independente.');
 }else if(a.tag==='FAM'){
 for(const t of ['HUSB','WIFE'])if(val(a,t)&&val(b,t)&&val(a,t)!==val(b,t))blockers.push('Parceiros distintos.');
 if(disjoint(bounded(a,'MARR'),bounded(b,'MARR')))blockers.push('Casamentos em datas distintas: possível união sucessiva.');
 }
 if(a.tag==='SOUR')for(const t of ['TITL','ABBR','AUTH','PUBL','TEXT','DATA','REPO'])if(one(a,t)&&one(b,t)&&bare(one(a,t))!==bare(one(b,t)))blockers.push('Fonte com conteúdo distinto em '+t+': não fundir sem conciliação documental.');
 if(blockers.length)return {blockers,warnings};
 const main=clone(a),signature=new Set(main.children.map(bare));
 for(const n of b.children){if(signature.has(bare(n)))continue;
 // Singleton conflict is preserved verbatim in a note, not silently overwritten. Sources/media links remain structural.
 const single=a.tag==='SOUR'?['TITL','ABBR','AUTH','PUBL','TEXT','DATA','REPO']:a.tag==='INDI'?['SEX','BIRT','DEAT']:['HUSB','WIFE','MARR','DIV'];
 if(single.includes(n.tag)&&one(main,n.tag)&&val(main,n.tag)!==n.value&&['TITL','ABBR','AUTH','PUBL','TEXT','HUSB','WIFE','SEX'].includes(n.tag)){
 note(main,'Crivo: divergência preservada de '+remove+'\n'+render(n,1).join('\n'),d.version);warnings.push('Valor alternativo '+n.tag+' preservado em nota.');
 }else{main.children.push(clone(n));signature.add(bare(n));}}
 note(main,'Crivo: incorporação autorizada de '+remove+' em '+keep+'. '+reason,d.version);
 // Old identifier stored as text, not a dangling pointer.
 main.children.push(node('REFN','Crivo anterior '+remove.replace(/@/g,'')));
 let changes=[];
 for(let i=0;i<d.roots.length;i++){let r=d.roots[i];if(r===b){changes.push([i,null]);continue;}let c=r===a?main:null;
 if([...walk(r)].some(([n])=>n.value===remove&&!['CONC','CONT'].includes(n.tag))||c){c=c||clone(r);for(const [n] of walk(c))if(n.value===remove&&!['CONC','CONT'].includes(n.tag))set(n,keep);
 // Deduplicate structurally identical familial pointers only; differing PEDI/notes preserved and flagged.
 const seen=new Set();c.children=c.children.filter(n=>{if(!['FAMC','FAMS','HUSB','WIFE','CHIL'].includes(n.tag))return true;const k=bare(n);if(seen.has(k))return false;seen.add(k);return true;});changes.push([i,c]);}}
 const next=transaction(d,changes),oldErrors=new Set(validate(d).map(e=>e.key)),newErrors=validate(next).filter(e=>!oldErrors.has(e.key));if(newErrors.length)blockers.push(...newErrors.map(e=>e.type+': '+e.id+' '+e.detail));
 return {blockers,warnings,next,changes,preview:changes.map(([i,n])=>({id:d.roots[i].id,before:render(d.roots[i]).join('\n'),after:n?render(n).join('\n'):'[incorporado]'}))};
}
function correct(d,id,path,value,reason){
 if(!reason.trim())throw Error('Justificativa obrigatória.');if(/[\r\n\x00-\x1f]/.test(value)||value.length>200)throw Error('Campo deve ter uma linha e até 200 caracteres.');
 const i=d.roots.findIndex(r=>r.id===id);if(i<0)throw Error('Registro indisponível.');const r=clone(d.roots[i]),n=get(r,path);if(!n||!['DATE','PLAC','NAME','SEX','LATI','LONG'].includes(n.tag))throw Error('Selecione um campo textual permitido.');
 if(n.tag==='DATE'&&date(value).valid!==true)throw Error('Data não reconhecida. Preserve como nota ou investigue.');
 if(['LATI','LONG'].includes(n.tag)&&(!coordinate(n.tag,value).valid||coordinate(n.tag,value).text!==value))throw Error('Coordenada deve estar no formato GEDCOM N/S ou E/W e dentro do intervalo.');
 if(n.tag==='SEX'&&!['M','F','U','X'].includes(value))throw Error('Sexo GEDCOM inválido.');
 if(n.tag==='NAME'&&value.split('/').length!==3)throw Error('Use Nome /Sobrenome/.');
 if(n.tag==='PLAC'&&placeForm(d,n)&&value.split(',').length!==n.value.split(',').length)throw Error('FORM exige preservar o número de níveis.');
 const old=n.value;set(n,value);if(n.tag==='NAME'){const [g,s]=value.split('/').map(x=>x.trim());for(const [t,v] of [['GIVN',g],['SURN',s]]){let k=one(n,t);if(k)set(k,v);else if(v)n.children.push(node(t,v));}}
 note(r,'Crivo: '+n.tag+' anterior: '+old+'. Justificativa: '+reason,d.version);return transaction(d,[[i,r]]);
}
function link(d,person,family,role,pedigree,reason){if(!reason.trim())throw Error('Justificativa obrigatória.');const m=model(d),a=m.people.get(person),f=m.families.get(family);if(!a||!f||!['CHIL','HUSB','WIFE'].includes(role))throw Error('Pessoa, família ou papel inválido.');
 const x=clone(a),y=clone(f),inv=role==='CHIL'?'FAMC':'FAMS';if(!refs(y,role).includes(person))y.children.push(node(role,person));if(!refs(x,inv).includes(family))x.children.push(node(inv,family,role==='CHIL'&&pedigree?[node('PEDI',d.version.startsWith('7')?pedigree.toUpperCase():pedigree.toLowerCase())]:[]));
 note(x,'Crivo: vínculo '+role+' '+family+'; '+reason,d.version);const next=transaction(d,[[d.roots.indexOf(a),x],[d.roots.indexOf(f),y]]),old=new Set(validate(d).map(e=>e.key)),bad=validate(next).filter(e=>!old.has(e.key));if(bad.length)throw Error(bad.map(e=>e.type+' '+e.id).join('; '));return next;}
function transfer(d,id,path,reason){
 if(!reason.trim())throw Error('Justificativa obrigatória.');const i=d.roots.findIndex(r=>r.id===id);if(i<0||!path.length)throw Error('Selecione um campo.');const r=clone(d.roots[i]),parent=get(r,path.slice(0,-1)),n=parent?.children[path.at(-1)];
 if(!n||!(['DATE','PLAC','LATI','LONG'].includes(n.tag)||P.test(n.value)&&!index(d).has(n.value)&&n.value!=='@VOID@'))throw Error('Somente datas, locais, coordenadas ou referências realmente quebradas podem ser transferidos.');
 const raw=render(n,path.length).join('\n');parent.children.splice(path.at(-1),1);note(r,'Crivo: informação transferida para nota sem descarte. '+reason+'\n'+raw,d.version);
 if(n.tag==='DATE'&&parent.tag==='DEAT'&&!parent.value&&!parent.children.length)set(parent,'Y');
 const next=transaction(d,[[i,r]]),old=new Set(validate(d).map(e=>e.key)),bad=validate(next).filter(e=>!old.has(e.key));if(bad.length)throw Error(bad.map(e=>e.type+' '+e.id).join('; '));return next;
}
// Editorial operations: immutable candidate document, explicit justification, structural safety.
const editorEvents=new Set(['BIRT','CHR','BAPM','DEAT','BURI','CREM','ADOP','BARM','BASM','BLES','CHRA','CONF','FCOM','ORDN','NATU','EMIG','IMMI','CENS','RESI','PROB','WILL','GRAD','RETI','EVEN','FACT','MARR','MARB','MARC','MARL','MARS','ENGA','ANUL','DIV','DIVF']);
const editorNameTypes=['','BIRTH','MAIDEN','MARRIED','AKA','IMMIGRANT','PROFESSIONAL','OTHER'];
const editorRoles=['GODP','WITN','CLERGY','OFFICIATOR','OTHER'];
function lineValue(v){v=String(v??'').trim();if(/[\r\n\x00-\x1f]/.test(v)||v.length>200)throw Error('Valor deve ter uma linha e até 200 caracteres.');return v;}
function editorial(d,reason,fn){
 if(!String(reason||'').trim())throw Error('Justificativa obrigatória.');
 const m=model(d),old=validate(d,m);if(old.some(e=>e.type==='ID duplicado'))throw Error('IDs duplicados: corrija a origem primeiro.');
 const changes=new Map(),edit=(id,tag)=>{const original=m.ix.get(id);if(!original||tag&&original.tag!==tag)throw Error('Registro ou tipo inválido: '+id);if(!changes.has(id))changes.set(id,clone(original));return changes.get(id);};
 const log=(r,message)=>note(r,'Crivo: '+message+'. Justificativa: '+reason,d.version);
 fn({m,edit,log,version:d.version});if(!changes.size)throw Error('Nenhuma alteração.');
 const next=transaction(d,[...changes].map(([id,r])=>[d.roots.indexOf(m.ix.get(id)),r])),parsed=parse(serialize(next));
 const oldKeys=new Set(old.map(e=>e.key)),bad=validate(parsed).filter(e=>!oldKeys.has(e.key));if(bad.length)throw Error('Alteração bloqueada: '+bad.map(e=>e.type+' '+e.id).join('; '));
 return next;
}
function editValue(parent,tag,value,{required=false}={}){
 const rows=kids(parent,tag);if(rows.length>1)throw Error('Campos '+tag+' repetidos: examine antes de editar.');
 const n=rows[0];if(!value&&!required){if(n?.children.length)throw Error('Não remover '+tag+' com subestrutura; preserve-a.');if(n)parent.children.splice(parent.children.indexOf(n),1);}
 else if(n)set(n,value);else parent.children.push(node(tag,value));
}
function editName(d,id,path,values,reason){
 return editorial(d,reason,({edit,log,version})=>{const r=edit(id,'INDI'),old=path===null?null:get(r,path);
 if(path!==null&&(!Array.isArray(path)||path.length!==1||old?.tag!=='NAME'))throw Error('Selecione um nome existente.');
 const n=old||node('NAME'),snapshot=old?render(old,1).join(' / '):'',given=lineValue(values.given),surname=lineValue(values.surname),suffix=lineValue(values.suffix),prefix=lineValue(values.prefix),nick=lineValue(values.nick),type=lineValue(values.type).toUpperCase();
 if(!given&&!surname)throw Error('Informe prenomes ou sobrenome, sem inventar componentes.');
 if([given,surname,suffix,prefix,nick].some(v=>v.includes('/')))throw Error('Não use barras nos componentes.');
 const priorType=val(n,'TYPE');if(!editorNameTypes.includes(type)&&type!==priorType.toUpperCase())throw Error('Tipo de nome não reconhecido.');
 if(version.startsWith('7')&&type==='OTHER'&&!val(one(n,'TYPE'),'PHRASE'))throw Error('Tipo OTHER exige PHRASE já registrada; preserve o tipo ou escolha outro.');
 set(n,[prefix,given,'/'+surname+'/',suffix].filter(Boolean).join(' '));
 for(const [t,v] of [['GIVN',given],['SURN',surname],['NPFX',prefix],['NSFX',suffix],['NICK',nick]])editValue(n,t,v);
 if(type!==priorType.toUpperCase())editValue(n,'TYPE',version.startsWith('7')?type:type.toLowerCase());
 if(!old)r.children.push(n);log(r,(old?'Nome anterior: '+snapshot:'Nome alternativo adicionado: '+n.value));
 });
}
function setParentage(d,id,fid,kind,status,reason){
 return editorial(d,reason,({m,edit,log,version})=>{const r=edit(id,'INDI'),f=m.families.get(fid),fc=kids(r,'FAMC').filter(n=>n.value===fid);
 if(!f||!refs(f,'CHIL').includes(id)||fc.length!==1)throw Error('Exige filiação recíproca única já registrada.');
 if(!['','BIRTH','ADOPTED','FOSTER','SEALING','SOCIOAFETIVO'].includes(kind)||!['','PROVEN','CHALLENGED','DISPROVEN'].includes(status))throw Error('Classificação inválida.');
 const n=fc[0],old=render(n,1).join(' / '),v7=version.startsWith('7');
 const oldP=one(n,'PEDI');if(oldP?.children.length&&!(oldP.value==='OTHER'&&oldP.children.every(x=>x.tag==='PHRASE'&&!x.children.length)))throw Error('PEDI contém detalhes; preserve antes de alterar.');
 if(oldP&&oldP.value==='OTHER')oldP.children=[];
 if(kind==='SOCIOAFETIVO'&&v7){editValue(n,'PEDI','OTHER');one(n,'PEDI').children.push(node('PHRASE','Socioafetivo'));editValue(n,'_CRIVO_PEDI','');}
 else{editValue(n,'PEDI',kind==='SOCIOAFETIVO'?'':v7?kind:kind.toLowerCase());editValue(n,'_CRIVO_PEDI',kind==='SOCIOAFETIVO'?'SOCIOAFETIVO':'');}
 editValue(n,'STAT',v7?status:status.toLowerCase());log(r,'Classificação da filiação '+fid+'; anterior: '+old);
 });
}
function connectFamily(d,id,fid,role,reason){
 return editorial(d,reason,({edit,log,version})=>{const r=edit(id,'INDI'),f=edit(fid,'FAM');
 if(!['CHIL','HUSB','WIFE'].includes(role))throw Error('Papel inválido.');
 const inverse=role==='CHIL'?'FAMC':'FAMS',linked=refs(r,inverse).includes(fid),reciprocal=refs(f,role).includes(id);
 if(linked&&reciprocal)throw Error('Vínculo já existente; use a classificação de filiação.');
 if(role!=='CHIL'&&refs(f,role).some(x=>x!==id))throw Error('Papel já ocupado; não substituir automaticamente.');
 if(!linked)r.children.push(node(inverse,fid,role==='CHIL'?[node('STAT',version.startsWith('7')?'CHALLENGED':'challenged')]:[]));
 if(!reciprocal)f.children.push(node(role,id));
 log(r,'Vínculo manual '+role+' '+fid+(role==='CHIL'&&!linked?' (filiação duvidosa até classificação)':''));log(f,'Vínculo manual '+role+' '+id);
 });
}
function relocateChild(d,id,from,to,reason){
 if(from===to)throw Error('Famílias iguais.');
 return editorial(d,reason,({edit,log})=>{const r=edit(id,'INDI'),a=edit(from,'FAM'),b=edit(to,'FAM'),fc=kids(r,'FAMC').filter(n=>n.value===from),ch=kids(a,'CHIL').filter(n=>n.value===id);
 if(fc.length!==1||ch.length!==1||refs(r,'FAMC').includes(to)||refs(b,'CHIL').includes(id))throw Error('Origem/destino não permitem transferência única e recíproca.');
 // Do not carry the old biological classification or family-specific evidence into the new family.
 if(ch[0].children.length||fc[0].children.some(n=>!['PEDI','STAT','_CRIVO_PEDI'].includes(n.tag)||n.children.some(x=>x.tag!=='PHRASE'||x.children.length)))throw Error('Vínculo possui evidência/subestrutura própria; preserve-o como refutado ou revise a documentação antes de transferir.');
 const old=render(fc[0],1).join(' / '),oldCh=render(ch[0],1).join(' / ');
 // refuse if other family references to original would become contradictory; preserve complete trees in notes + history
 if([...walk(r)].some(([n,p])=>n.value===from&&n!==fc[0]&&n.tag==='FAMC'))throw Error('Existe referência FAMC em outro evento: revise antes de transferir.');
 r.children.splice(r.children.indexOf(fc[0]),1);a.children.splice(a.children.indexOf(ch[0]),1);r.children.push(node('FAMC',to, [node('STAT',d.version.startsWith('7')?'CHALLENGED':'challenged')]));b.children.push(node('CHIL',id));
 log(r,'Filiação anterior removida da estrutura (preservada): '+old+'; nova família '+to+' (duvidosa)');log(a,'Filho transferido: '+oldCh+'; destino '+to);log(b,'Filho recebido '+id+' de '+from+'; vínculo duvidoso');
 });
}
function editAssociation(d,id,path,person,role,phrase,reason){
 return editorial(d,reason,({m,edit,log,version})=>{const r=edit(id,'INDI'),v7=version.startsWith('7'),existing=path===null?null:get(r,path);
 if(!m.people.has(person)||id===person)throw Error('Selecione outra pessoa existente.');
 if(existing&&(existing.tag!=='ASSO'||path.length!==1)||path!==null&&!existing)throw Error('Selecione ASSO diretamente no indivíduo.');
 const detail=lineValue(phrase),kind=lineValue(role);
 if(v7&&!editorRoles.includes(kind)||!v7&&!detail||v7&&kind==='OTHER'&&!detail)throw Error('Informe papel válido e descrição quando exigida.');
 const n=existing||node('ASSO',person),old=existing?render(existing,1).join(' / '):'novo';set(n,person);
 if(v7){const prev=one(n,'ROLE');if(prev?.children.some(x=>x.tag!=='PHRASE'||x.children.length))throw Error('ROLE contém detalhes não editáveis.');if(prev)prev.children=[];editValue(n,'ROLE',kind,{required:true});if(kind==='OTHER')one(n,'ROLE').children.push(node('PHRASE',detail));}
 else editValue(n,'RELA',detail,{required:true});
 if(!existing)r.children.push(n);log(r,'Associação documental anterior: '+old+'; agora '+person+' '+(v7?kind:detail));
 });
}
function citationTargets(r){return [...walk(r)].filter(([n,p])=>p.length===0&&['INDI','FAM'].includes(n.tag)||p.length===1&&(editorEvents.has(n.tag)||n.tag==='NAME'&&r.tag==='INDI')).map(([n,p])=>({path:p,tag:n.tag,value:n.value,date:val(n,'DATE'),place:val(n,'PLAC')}));}
function moveCitation(d,from,path,to,target,copy,reason){
 return editorial(d,reason,({m,edit,log})=>{const a=edit(from),b=edit(to);
 if(!['INDI','FAM'].includes(a.tag)||!['INDI','FAM'].includes(b.tag)||!path.length)throw Error('Citação deve pertencer a pessoa ou família.');
 const parent=get(a,path.slice(0,-1)),n=get(a,path),dest=get(b,target);
 if(n?.tag!=='SOUR'||!parent||!dest||!citationTargets(a).some(t=>t.path.join('.')===path.slice(0,-1).join('.'))||!citationTargets(b).some(t=>t.path.join('.')===target.join('.'))||!m.ix.has(n.value)||m.ix.get(n.value).tag!=='SOUR')throw Error('Citação ou contexto de destino inválido.');
 if(parent===dest)throw Error('Origem e destino iguais.');
 if(dest.children.some(c=>c.tag==='SOUR'&&bare(c)===bare(n)))throw Error('Citação idêntica já existe no destino; não duplicar.');
 const raw=render(n,path.length).join(' / ');dest.children.push(clone(n));if(!copy)parent.children.splice(parent.children.indexOf(n),1);
 log(a,'Citação '+(copy?'copiada':'transferida')+' de '+from+' para '+to+' ('+dest.tag+'); referência anterior: '+raw);if(a!==b)log(b,'Citação recebida de '+from+' ('+parent.tag+'): '+n.value);
 });
}
function consolidateEvent(d,id,keepPath,dropPath,choices,reason){
 return editorial(d,reason,({edit,log})=>{const r=edit(id),a=get(r,keepPath),b=get(r,dropPath);
 if(keepPath.length!==1||dropPath.length!==1||!a||!b||a===b||a.tag!==b.tag||!editorEvents.has(a.tag)||!['INDI','FAM'].includes(r.tag))throw Error('Selecione duas ocorrências distintas do mesmo evento.');
 if(a.value!==b.value&&a.value&&b.value)throw Error('Valores principais diferentes; não consolidar.');
 const old=render(a,1).join(' / '),discard=render(b,1).join(' / ');
 if(!a.value&&b.value)set(a,b.value);
 for(const t of ['DATE','PLAC','TYPE']){const x=kids(a,t),y=kids(b,t);if(x.length>1||y.length>1)throw Error('Campos repetidos; revise primeiro.');if(!x.length&&y.length)a.children.push(clone(y[0]));else if(x.length&&y.length&&bare(x[0])!==bare(y[0])){
 if(x[0].children.length||y[0].children.length)throw Error('Divergência em '+t+' com detalhes estruturados; não descartar subestrutura.');
 if(!['keep','other'].includes(choices[t]))throw Error('Escolha explicitamente o valor de '+t+'.');if(choices[t]==='other')set(x[0],y[0].value);
 }}
 const supported=new Set(['SOUR','NOTE','SNOTE','OBJE','ASSO','_ASSO']);
 for(const n of b.children){if(['DATE','PLAC','TYPE'].includes(n.tag)||a.children.some(x=>bare(x)===bare(n)))continue;if(!supported.has(n.tag))throw Error('Subestrutura '+n.tag+' requer revisão separada; não consolidar.');a.children.push(clone(n));}
 r.children.splice(r.children.indexOf(b),1);log(r,'Eventos consolidados '+a.tag+'; principal anterior: '+old+'; outro anterior: '+discard);
 });
}
// Group only identical textual findings. Identity, family, source and kinship cases never enter a batch.
function batchGroups(d,cases){
 const ix=index(d),groups=new Map();
 for(const c of cases){if(!['DATE','PLAC','LATI','LONG'].includes(c.field)||!Array.isArray(c.path)||c.ids.length!==1||c.merge)continue;
 const r=ix.get(c.ids[0]),n=get(r,c.path);if(!n||n.tag!==c.field||n.value!==c.originalValue)continue;
 const ambiguous=c.field==='DATE'&&[...n.value.matchAll(/(?:^|\s)(\d{1,2})[\/.-](\d{1,2})[\/.-]\d{4}(?=\s|$)/g)].some(m=>+m[1]<=12&&+m[2]<=12&&+m[1]!==+m[2]);
 const canCorrect=typeof c.proposal==='string'&&c.proposal!==n.value&&!ambiguous&&(!/[\r\n\x00-\x1f]/.test(c.proposal))&&c.proposal.length<=200&&
 (n.tag==='DATE'?date(n.value).valid===true&&date(n.value).text===c.proposal:n.tag==='PLAC'?placeProposal(d,n)===c.proposal:coordinate(n.tag,n.value).valid&&coordinate(n.tag,n.value).text===c.proposal);
 const key=JSON.stringify([c.module,c.kind,n.tag,n.value,c.proposal??null,canCorrect]);
 if(!groups.has(key))groups.set(key,{key,module:c.module,kind:c.kind,tag:n.tag,original:n.value,proposal:c.proposal,canCorrect,ambiguous,cases:[]});
 groups.get(key).cases.push(c);
 }return [...groups.values()].sort((a,b)=>b.cases.length-a.cases.length||a.original.localeCompare(b.original,'pt-BR'));
}
function batchReview(d,cases,action,reason){
 if(!String(reason||'').trim())throw Error('Justificativa obrigatória.');
 if(!['correct','separate','later','ignore'].includes(action))throw Error('Ação em grupo não permitida.');
 if(!cases.length)throw Error('Nenhuma ocorrência selecionada.');
 const groups=batchGroups(d,cases);if(groups.length!==1||groups[0].cases.length!==cases.length||new Set(cases.map(c=>c.key)).size!==cases.length)throw Error('Ocorrências diferentes, repetidas ou desatualizadas; reanalise antes de continuar.');
 const group=groups[0];if(action==='correct'&&!group.canCorrect)throw Error('Este grupo não admite correção em lote; examine campo a campo.');
 const ix=index(d),positions=new Map(d.roots.map((r,i)=>[r.id,i])),changed=new Map(),details=new Map(),oldErrors=validate(d);
 if(oldErrors.some(e=>e.type==='ID duplicado'))throw Error('IDs duplicados: corrija a origem primeiro.');
 for(const c of cases){const id=c.ids[0];if(!changed.has(id))changed.set(id,clone(ix.get(id)));const r=changed.get(id),n=get(r,c.path);
 if(n.tag!==group.tag||n.value!==group.original)throw Error('Campo alterado durante a revisão.');
 if(action==='correct')set(n,group.proposal);details.set(id,(details.get(id)||0)+1);
 }
 const status={correct:'Padronização aprovada',separate:'Preservado como registrado',later:'Investigar posteriormente',ignore:'Ocorrência ignorada'}[action];
 for(const [id,r] of changed)note(r,'Crivo: revisão em lote — '+status+'; '+group.tag+' ('+details.get(id)+' ocorrência(s)), original: '+group.original+(action==='correct'?'; novo: '+group.proposal:'')+'. Justificativa: '+reason,d.version);
 const next=transaction(d,[...changed].map(([id,r])=>[positions.get(id),r])),before=new Set(oldErrors.map(e=>e.key)),bad=validate(next).filter(e=>!before.has(e.key));if(bad.length)throw Error('Alteração bloqueada: '+bad[0].type);
 return {next,records:changed.size,occurrences:cases.length,group};
}
function recordDecision(d,id,status,reason){if(!reason.trim())throw Error('Justificativa obrigatória.');const i=d.roots.findIndex(x=>x.id===id);if(i<0)return d;const r=clone(d.roots[i]);note(r,'Crivo: '+status+' — '+reason,d.version);return transaction(d,[[i,r]]);}
function research(m,id){
 const r=m.people.get(id);if(!r)return [];const z=m.links.get(id),ev=events(r),h=[],near=[...new Set([...z.parents,...z.spouses,...z.children])];
 const where=uniq(ev.map(x=>x.place)),familyWhere=uniq(near.flatMap(x=>events(m.people.get(x)).map(e=>e.place))).filter(p=>!where.includes(p));
 const unions=z.unions.map(f=>m.families.get(f)).filter(Boolean),marriages=unions.flatMap(f=>events(f).filter(e=>e.tag==='MARR')),birth=ev.filter(e=>e.tag==='BIRT'),bapt=ev.filter(e=>['CHR','BAPM'].includes(e.tag));
 const hint=e=>[e.date,e.place].filter(Boolean).join(' · ');
 if(!birth.some(e=>e.date)){h.push('Nascimento: procurar registro civil ou batismo, conforme época e local. '+(bapt.length?'Batismo registrado: '+bapt.map(hint).join(' / ')+'; não copiar sua data como nascimento.':'Consultar assentos dos pais e irmãos.'));}
 if(!bapt.some(e=>e.date)&&birth.some(e=>e.date))h.push('Batismo: usar nascimento como ponto de partida ('+birth.map(hint).join(' / ')+'). Verificar filiação e padrinhos no assento.');
 if(!dates(r,'DEAT').length)h.push('Óbito: procurar registro civil, sepultamento e inventário, usando os últimos eventos e familiares identificados.');
 if(!z.parents.size)h.push('Filiação: confrontar nascimento/batismo, casamento e óbito; distinguir pais, padrinhos, testemunhas e declarantes.');
 if(z.spouses.size&&!marriages.some(e=>e.date))h.push('União: procurar habilitação e assento de casamento; usar filhos e cônjuges conhecidos como referência.');
 if(marriages.length)h.push('Casamentos registrados: '+marriages.map(hint).filter(Boolean).join(' / ')+'. Confrontar filiação, estado civil e variantes dos nomes.');
 if(where.length)h.push('Prioridade geográfica — eventos da própria pessoa: '+where.slice(0,6).join(' · '));
 if(familyWhere.length)h.push('Localidades de familiares (pistas, não fatos individuais): '+familyWhere.slice(0,6).join(' · '));
 const own=documentEvidence(m,r);for(const s of own.slice(0,5))h.push('Fonte própria ['+s.context+']: '+s.title+(s.page?' — '+s.page:'')+' · '+s.trace+'.');
 let count=0;const known=new Set(own.map(s=>s.id+'|'+s.page));for(const x of near){if(count>=5)break;const p=m.people.get(x);for(const s of documentEvidence(m,p)){if(count>=5)break;const k=s.id+'|'+s.page;if(known.has(k))continue;known.add(k);h.push('Fonte de familiar '+label(p)+' ('+x+'), '+s.context+': '+s.title+(s.page?' — '+s.page:'')+'. Conferir se menciona a pessoa pesquisada.');count++;}}
 if(fs(r).length)h.push('FamilySearch registrado: '+fs(r).join(' · ')+'. Conferir histórico e imagens manualmente; sem consulta de rede.');
 return h.length?h:['Revisar fontes originais, variantes e registros de parentes próximos.'];
}
// Portable, private research queue. No GEDCOM changes, no decision replay.
const ATLAS_BATCH=500;
const boundedText=(value,max)=>{const s=String(value??'').replace(/\r\n?/g,'\n').replace(/[\x00-\x08\x0b-\x0c\x0e-\x1f]/g,'').trim();const suffix='… (veja o relatório completo)';return s.length>max?s.slice(0,max-suffix.length)+suffix:s};
function atlasPerson(r){
 const singular=(a,max)=>{const v=uniq(a.map(x=>String(x||'').trim()));return {value:v.length===1&&v[0].length<=max?v[0]:'',ambiguous:v.length>1||v.some(x=>x.length>max)}};
 const at=singular(refs(r,'_ATLASID'),160),f=singular([...fs(r),...refs(r,'NOTE').map(n=>/^FamilySearch ID:\s*([A-Z0-9]+-[A-Z0-9]+)$/i.exec(n)?.[1]||'')].map(x=>x.toUpperCase()),40),book=singular(refs(r,'REFN').filter(x=>/^(?:[0-9]+(?:\.[A-Z0-9]+)*|EXT\.[0-9]+)$/.test(x)),160);
 return {id:boundedText(r.id.replace(/^@|@$/g,''),160),name:boundedText(names(r)[0],300),atlas:at.value,fs:f.value,book:book.value,ambiguous:at.ambiguous||f.ambiguous||book.ambiguous};
}
function atlasPending(cases,decisions,{module='all',includeInfo=false}={}){
 return cases.filter(c=>(!decisions[c.key]||decisions[c.key].status==='later')&&(includeInfo||c.severity!=='informativa')&&(module==='all'||c.module===module));
}
async function atlasReport(m,cases,decisions){
 if(cases.length>ATLAS_BATCH)throw Error('Selecione um lote de até '+ATLAS_BATCH+' pendências.');
 const selected=await Promise.all(cases.map(async c=>{
  const status=decisions[c.key]?.status;if(status&&status!=='later')throw Error('Uma decisão resolvida ou ignorada não pode virar pendência.');
  const direct=uniq(c.ids.filter(id=>m.people.has(id))), related=new Set(direct);
  for(const id of c.ids){const f=m.families.get(id);if(f)for(const x of [...refs(f,'HUSB'),...refs(f,'WIFE'),...refs(f,'CHIL')])if(m.people.has(x))related.add(x);}
  const references=[...related].slice(0,20).map(id=>atlasPerson(m.people.get(id)));
  const target=direct.length===1?atlasPerson(m.people.get(direct[0])):{};
  const description=[c.description,c.proposal?'Sugestão do Crivo (não aplicada): '+c.proposal:'',c.evidence?.classification?'Classificação: '+c.evidence.classification:'',c.evidence?.plus?.length?'A favor: '+c.evidence.plus.join('; '):'',c.evidence?.minus?.length?'Cautelas: '+c.evidence.minus.join('; '):'','Registros do caso: '+c.ids.join(' · '),related.size?'Pessoas relacionadas: '+[...related].slice(0,20).map(id=>label(m.people.get(id))+' ('+id+')').join(' · ')+(related.size>20?' · demais no relatório completo':''):''].filter(Boolean).join('\n');
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(c.key));
  const id='CRIVO-'+Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
  return {id,person:target,related:references,title:boundedText(c.kind,180).replace(/\n/g,' '),type:boundedText(c.module+' · '+c.kind,100),status:status==='later'?'deferred':'pending',description:boundedText(description,3400),reason:boundedText(decisions[c.key]?.reason,1800),when:boundedText(decisions[c.key]?.at,100),where:boundedText(direct.length===1?research(m,direct[0]).join('\n'):'',2000),priority:boundedText(c.severity||'A conferir',100)};
 }));
 return {format:'NTA-CRIVO-PENDENCIAS',version:1,findings:selected};
}
return {ATLAS_BATCH,atlasPending,atlasReport,MODS,parse,serialize,model,validate,audit,ancestry,commonAnc,kinship,merge,correct,transfer,link,recordDecision,batchGroups,batchReview,recordPatch,applyPatch,coordinate,catalogPlaces,catalogAnnotation,placeHierarchy,spatialSummary,distanceKm,renamePlaces,editName,setParentage,connectFamily,relocateChild,editAssociation,moveCitation,consolidateEvent,citationTargets,editorNameTypes,editorRoles,research,sourceInfo,documentEvidence,nameProfile,roleMentions,evidence,events,names,label,fs,refs,kids,val,walk,get,render,date,place,index};
})();
if(typeof module!=='undefined')module.exports=Crivo;
