import {gruposFamilia} from './layout-familia.js?v=20261209-15';
import {photoForPerson,photoURL} from './fotos-acervo.js';
export const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
export const publicPerson=p=>!!p&&!p.restrita&&!p.isLiving;
export const personName=p=>!p?'Não registrado':publicPerson(p)?p.name:'Pessoa protegida';
export const life=p=>publicPerson(p)?(p.birthYear||p.deathYear)?(p.birthYear||'?')+' – '+(p.deathYear||'?'):'Datas não registradas':p?'Registro protegido':'';
export function avatar(p,allowPhotos=true){
 const a=el('span',null,'fx-avatar '+(publicPerson(p)?p.sex==='F'?'fx-female':p.sex==='M'?'fx-male':'fx-neutral':'fx-neutral'));
 const photo=allowPhotos&&publicPerson(p)?photoForPerson(p.id):null;
 if(photo){const img=el('img');img.src=photoURL(photo);img.alt='';img.loading='lazy';a.append(img);}
 else if(publicPerson(p)){const parts=p.name.trim().split(/\s+/);a.textContent=(parts[0]?.[0]||'')+(parts.length>1?parts.at(-1)[0]:'');a.setAttribute('aria-hidden','true');}
 else{a.textContent=p?'—':'?';a.setAttribute('aria-hidden','true');}
 return a;
}
export function personCard(p,role,activate,{allowPhotos=true,selected=false,detail=true}={}){
 const b=el(publicPerson(p)&&activate&&!selected?'button':'div',null,'fx-person'+(selected?' fx-selected':''));
 if(b.tagName==='BUTTON'){b.type='button';b.onclick=activate;b.setAttribute('aria-label',role+': '+personName(p)+'. Explorar família');}
 const info=el('span',null,'fx-person-info');info.append(el('span',role,'fx-role'),el('strong',personName(p),'fx-name'));
 if(detail)info.append(el('small',life(p),'fx-life'));
 b.append(avatar(p,allowPhotos),info);
 if(b.tagName==='BUTTON')b.append(el('span','›','fx-chevron'));
 return b;
}
export function familyModel(db,id){
 const p=db.pessoas[id];if(!p)return null;
 const get=k=>k==null?null:db.pessoas[k]||null;
 const father=get(p.fatherId),mother=get(p.motherId),siblings=new Set();
 for(const parent of [father,mother])if(parent)for(const k of parent.childrenIds||[]){const q=get(k);if(q&&q.id!==p.id&&(q.fatherId===parent.id||q.motherId===parent.id))siblings.add(q.id);}
 const order=(a,b)=>(a.birthYear||9999)-(b.birthYear||9999)||personName(a).localeCompare(personName(b),'pt-BR');
 return {p,father,mother,siblings:[...siblings].map(get).sort(order),groups:gruposFamilia(p,db.pessoas).map(g=>({...g,person:get(g.partner),children:g.kids.map(get).filter(Boolean).sort(order)}))};
}
export function createTrail(limit=40){
 let items=[],index=-1;
 return {visit(id){if(items[index]===id)return;items=items.slice(0,index+1);items.push(id);if(items.length>limit)items.shift();index=items.length-1;},back(){if(index>0)return items[--index];},forward(){if(index<items.length-1)return items[++index];},get canBack(){return index>0;},get canForward(){return index<items.length-1;},get recent(){return items.slice(Math.max(0,index-4),index+1);},reset(){items=[];index=-1;}};
}
export function createFamilyExplorer(host,{onNavigate,onGraph}){
 const trail=createTrail();let lastDb=null;
 const btn=(label,fn,cls)=>{const b=el('button',label,cls);b.type='button';b.onclick=fn;return b;};
 const link=(label,href,cls)=>{const a=el('a',label,cls);a.href=href;return a;};
 function render(db,id,local=false){
  const m=familyModel(db,id);if(!m)return;
  if(lastDb!==db){trail.reset();lastDb=db;}trail.visit(id);
  const {p,father,mother,siblings,groups}=m;
  const go=q=>()=>onNavigate(q.id);
  const card=(q,role,selected=false)=>personCard(q,role,q?go(q):null,{allowPhotos:!local,selected});
  const nav=el('div',null,'fx-history');const back=btn('← Voltar',()=>{const k=trail.back();if(k!=null)onNavigate(k);}),next=btn('Avançar →',()=>{const k=trail.forward();if(k!=null)onNavigate(k);});back.disabled=!trail.canBack;next.disabled=!trail.canForward;nav.append(back,next);
  const crumbs=el('div',null,'fx-crumbs');for(const k of trail.recent){const q=db.pessoas[k];if(!publicPerson(q))continue;if(crumbs.childNodes.length)crumbs.append(el('span','›'));const b=btn(personName(q),go(q));if(k===id)b.setAttribute('aria-current','page');crumbs.append(b);}nav.append(crumbs);
  const layout=el('div',null,'fx-layout'),tree=el('div',null,'fx-tree'),side=el('aside',null,'fx-side');
  const parents=el('div',null,'fx-level');parents.append(el('h2','Pais','fx-level-title'));const pair=el('div',null,'fx-parents');pair.append(card(father,'Pai'),card(mother,'Mãe'));parents.append(pair);tree.append(parents,el('div',null,'fx-connector'));
  const center=el('div',null,'fx-center');center.append(card(p,'Pessoa em foco',true));tree.append(center);
  const down=el('div',null,'fx-level fx-unions');down.append(el('h2','Cônjuges e filhos','fx-level-title'));
  if(!groups.length)down.append(el('p','Não há cônjuges ou filhos registrados nesta ficha.','fx-empty'));
  for(const g of groups){
    const box=el('div',null,'fx-union'+(g.uncertain?' fx-uncertain':'')),heading=el('div',null,'fx-union-heading');
    heading.append(el('span',g.uncertain?'Filiação a confirmar':g.person?(g.registered?'União registrada':'Progenitores registrados'):'Outro progenitor não informado','fx-role'),el('span',g.children.length+' '+(g.children.length===1?'filho':'filhos'),'fx-count'));box.append(heading);
    if(g.person){const couple=el('div',null,'fx-couple');couple.append(card(p,'Pessoa em foco',true),el('span','＋','fx-plus'),card(g.person,g.registered?'Cônjuge':'Outro progenitor'));box.append(couple);}
    if(g.children.length){box.append(el('div',null,'fx-connector'));const kids=el('div',null,'fx-children');for(const q of g.children)kids.append(card(q,g.uncertain?'Vínculo a confirmar':q.sex==='F'?'Filha':q.sex==='M'?'Filho':'Filho(a)'));box.append(kids);}
    else box.append(el('p','Sem filhos registrados neste núcleo.','fx-empty'));down.append(box);
  }
  tree.append(el('div',null,'fx-connector'),down);
  const hero=el('div',null,'fx-summary');hero.append(avatar(p,!local),el('span','Pessoa em foco','fx-role'),el('h2',personName(p)),el('p',life(p),'fx-life'));
  if(publicPerson(p)&&p.place)hero.append(el('p',p.place,'fx-place'));
  const stats=el('div',null,'fx-stats');for(const [n,t] of [[groups.reduce((n,g)=>n+g.children.length,0),'Filhos registrados'],[siblings.length,'Irmãos registrados'],[groups.filter(g=>g.registered).length,'Uniões registradas']]){const s=el('div');s.append(el('strong',String(n)),el('small',t));stats.append(s);}hero.append(stats);
  if(!local&&publicPerson(p))hero.append(link('Ver biografia e documentos','../#pessoa/'+encodeURIComponent(p.id),'fx-primary'),link('Ver antepassados em leque','../#leque/'+encodeURIComponent(p.id),'fx-secondary'));
  hero.append(btn('Ver árvore de várias gerações',onGraph,'fx-secondary'));side.append(hero);
  const sib=el('div',null,'fx-siblings');sib.append(el('h2','Irmãos','fx-level-title'));if(!siblings.length)sib.append(el('p','Nenhum irmão identificado pelos pais registrados.','fx-empty'));for(const q of siblings){const full=father&&mother&&q.fatherId===father.id&&q.motherId===mother.id;sib.append(card(q,full?(q.sex==='F'?'Irmã':'Irmão'):'Irmão(ã) por um dos pais registrados'));}side.append(sib);
  if(!local)side.append(link('Sou da família. Como encontro minhas raízes?','../#raizes','fx-roots'));
  layout.append(tree,side);host.replaceChildren(nav,layout);
 }
 return {render};
}
