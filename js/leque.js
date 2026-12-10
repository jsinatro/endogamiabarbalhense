import { pedigree } from './linhagem.js';
import { sector, polar, lineage, fitLabel, fitsSector } from './leque-geometria.js?v=2';
import {avatar,personCard,createTrail,publicPerson} from '../familiasousa/assets/explorador.js?v=1';
import {normal} from '../familiasousa/assets/catalogo.js';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;};
const svgEl=(tag,attrs={},text)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(text!=null)e.textContent=text;return e;};
const dates=p=>p&&!p.restrita&& (p.birthYear||p.deathYear)?(p.birthYear||'?')+' – '+(p.deathYear||'?'):'';
const name=p=>p?.restrita?'Pessoa protegida':p?.name||'Não registrado';
export function createFan(db,{onRoot,profileHref}){
  const host=$('leque-grafico'), workspace=$('fan-workspace'), ctx=document.createElement('canvas').getContext('2d');
  const measure=(s,size)=>{if(!ctx)return s.length*size*.64;ctx.font='600 '+size+'px Arial, sans-serif';return ctx.measureText(s).width;};
  const trail=createTrail();
  let root='0',rows=[],bySosa=new Map(),groups=new Map(),seen=new Map(),selected=1,svg,base,view,scale=1,expanded=false;
  const publicId=id=>id!=null&&db.pessoas[id]&&!db.pessoas[id].restrita?String(id):'0';
  const rowPerson=row=>row?.id!=null?db.pessoas[row.id]:null;
  function relation(n){if(n===1)return 'Pessoa em foco';if(n===2)return 'Pai';if(n===3)return 'Mãe';const g=Math.floor(Math.log2(n));return (g===2?(n%2?'Avó':'Avô'):g===3?(n%2?'Bisavó':'Bisavô'):g===4?(n%2?'Trisavó':'Trisavô'):g+'ª geração de antepassados')+' '+(lineage(n)[1]===2?'do lado do pai':'do lado da mãe');}
  function apply(){if(!svg||!view)return;svg.setAttribute('viewBox',[view.x,view.y,view.w,view.h].join(' '));$('fan-zoom-level').textContent=Math.round(scale*100)+'%';}
  function fit(){if(!base)return;view={...base};scale=1;apply();}
  function world(x,y){const m=svg?.getScreenCTM();if(!m)return null;const p=svg.createSVGPoint();p.x=x;p.y=y;return p.matrixTransform(m.inverse());}
  function zoom(f,x,y){if(!svg||!view)return;const r=svg.getBoundingClientRect(),p=world(x??r.left+r.width/2,y??r.top+r.height/2);if(!p)return;const next=Math.max(.7,Math.min(8,scale*f)),k=scale/next;view={x:p.x-(p.x-view.x)*k,y:p.y-(p.y-view.y)*k,w:view.w*k,h:view.h*k};scale=next;apply();}
  function pan(dx,dy){if(!view||!svg)return;const m=svg.getScreenCTM();if(!m||!m.a||!m.d)return;view.x-=dx/m.a;view.y-=dy/m.d;apply();}
  function setExpanded(v){expanded=v;workspace.classList.toggle('fan-expanded',v);document.body.classList.toggle('fan-open',v);$('fan-full').setAttribute('aria-pressed',String(v));$('fan-full').textContent=v?'Sair da tela cheia':'Tela cheia';requestAnimationFrame(fit);}
  function select(n,focus=false){
    if(!bySosa.has(n))return;selected=n;const row=bySosa.get(n),p=rowPerson(row),path=lineage(n),matches=p&&!p.restrita?rows.filter(r=>r.id===p.id).map(r=>r.sosa):[];
    const mode=$('fan-color').value,branch=$('fan-branch').value;
    for(const [k,g] of groups){const r=bySosa.get(k),q=rowPerson(r),isRepeat=q&&!q.restrita&&(seen.get(q.id)||0)>1;
      g.classList.toggle('fan-selected',k===n);g.classList.toggle('fan-path',n!==1&&path.includes(k));g.classList.toggle('fan-match',k!==n&&matches.includes(k));g.classList.toggle('fan-repeat',mode==='repeat'&&!!isRepeat);
      g.classList.toggle('fan-dim',k!==1&&branch!=='all'&&lineage(k)[1]!==+branch&&!path.includes(k)&&!matches.includes(k));
      g.setAttribute('aria-pressed',String(k===n));
    }
    $('fan-selection-title').textContent=row.cycle?'Ciclo a revisar':name(p);
    $('fan-selection-meta').textContent=[relation(n),dates(p),publicPerson(p)&&p.place?p.place:''].filter(Boolean).join(' · ');
    $('fan-avatar').replaceChildren(avatar(p));
    const relatives=$('fan-relatives');relatives.replaceChildren();
    if(p){relatives.append(el('h3','Pais desta pessoa'));for(const [key,role,k] of [['fatherId','Pai',n*2],['motherId','Mãe',n*2+1]]){const q=db.pessoas[p[key]];relatives.append(personCard(q,role,()=>{if(bySosa.has(k))select(k,true);else if(publicPerson(q))onRoot(q.id);},{detail:false}));}}
    $('fan-clear').hidden=n===1;
    const route=$('fan-lineage');route.replaceChildren();
    for(const [i,k] of path.entries()){if(i)route.append(el('span','↑','fan-arrow'));const r=bySosa.get(k),q=rowPerson(r),b=el('button',name(q));b.type='button';b.onclick=()=>select(k);route.append(b);}
    const repeats=$('fan-repeats');repeats.replaceChildren();
    if(matches.length>1){repeats.append(el('strong','Este ancestral aparece '+matches.length+' vezes na árvore.'));for(const k of matches){const b=el('button','Sosa '+k);b.type='button';b.onclick=()=>select(k,true);repeats.append(b);}}
    repeats.hidden=matches.length<2;
    $('fan-root-selected').hidden=!publicPerson(p)||p.id===root;$('fan-root-selected').disabled=!publicPerson(p)||p.id===root;
    $('fan-root-selected').onclick=()=>{if(publicPerson(p))onRoot(p.id);};
    const a=$('fan-profile');a.hidden=!p||p.restrita;if(p&&!p.restrita)a.href=profileHref(p.id);
    if(focus){const g=groups.get(n);if(g){g.focus({preventScroll:true});const s=row.g?sector(row.g,row.index):null;const center=s?polar((s.ri+s.ro)/2,s.mid):[0,0];if(scale<2){scale=2;view={w:base.w/2,h:base.h/2,x:center[0]-base.w/4,y:center[1]-base.h/4};}else{view.x=center[0]-view.w/2;view.y=center[1]-view.h/2;}apply();}}
  }
  function label(g,fit){const {center,rot,size,lines,date}=fit;const text=svgEl('g',{transform:'translate('+center.join(' ')+') rotate('+rot+')',class:'fan-label','pointer-events':'none'});const lh=size*1.17,total=lines.length*lh+(date?size*.95:0);lines.forEach((s,i)=>text.append(svgEl('text',{x:0,y:-total/2+lh*(i+.5),'font-size':size,'dominant-baseline':'central','text-anchor':'middle','font-weight':600},s)));if(date)text.append(svgEl('text',{x:0,y:total/2-size*.43,'font-size':size*.78,'dominant-baseline':'central','text-anchor':'middle',class:'fan-date'},date));g.append(text);}
  function render(preserveView=false){
    const previous=preserveView&&view?{...view}:null,previousScale=scale;
    const depth=+$('prof-leque').value;$('fan-less').disabled=depth<=2;$('fan-more').disabled=depth>=7;rows=pedigree(db.pessoas,root,depth).map(r=>({...r,sosa:2**r.g+r.index}));bySosa=new Map(rows.map(r=>[r.sosa,r]));groups=new Map();seen=new Map();
    for(const r of rows){const p=rowPerson(r);if(p&&!p.restrita)seen.set(p.id,(seen.get(p.id)||0)+1);}
    const R=92+depth*124; base={x:-R-16,y:-R-44,w:2*R+32,h:R+150};svg=svgEl('svg',{role:'group','aria-label':'Árvore em leque de '+name(db.pessoas[root]),preserveAspectRatio:'xMidYMid meet'});
    svg.append(svgEl('text',{x:-R*.52,y:-R-22,class:'fan-branch-label','text-anchor':'middle','font-size':20},'LADO DO PAI'),svgEl('text',{x:R*.52,y:-R-22,class:'fan-branch-label','text-anchor':'middle','font-size':20},'LADO DA MÃE'));
    const mode=$('fan-color').value;
    for(const r of rows.filter(r=>r.g>0)){
      const p=rowPerson(r),s=sector(r.g,r.index),labelName=r.cycle?'Ciclo a revisar':name(p),cls='fan-sector '+(!p?'fan-empty':p.restrita?'fan-private':mode==='branch'?(lineage(r.sosa)[1]===2?'fan-paternal':'fan-maternal'):p.sex==='F'?'fan-female':p.sex==='M'?'fan-male':'fan-neutral');
      const g=svgEl('g',{class:cls,role:'button',tabindex:0,'data-sosa':r.sosa,'aria-label':labelName+' · '+relation(r.sosa)+' · Sosa '+r.sosa});g.append(svgEl('title',{},labelName+' · '+relation(r.sosa)+' · Sosa '+r.sosa+(dates(p)?' · '+dates(p):'')),svgEl('path',{d:s.d,class:'fan-shape'}));
      if(p){const f=fitLabel(s,labelName,dates(p),measure);if(f)label(g,f);else{const center=polar((s.ri+s.ro)/2,s.mid),rot=s.mid<-90?s.mid+180:s.mid,txt=String(r.sosa),size=12;if(fitsSector(s,center,rot,measure(txt,size)+2,size+2))label(g,{center,rot,size,lines:[txt],date:''});}}
      groups.set(r.sosa,g);svg.append(g);
    }
    const p=db.pessoas[root],g=svgEl('g',{class:'fan-sector fan-root',role:'button',tabindex:0,'data-sosa':1,'aria-label':name(p)+' · Pessoa em foco'});g.append(svgEl('title',{},name(p)),svgEl('circle',{cx:0,cy:0,r:92,class:'fan-shape'}));
    const words=name(p).split(/\s+/),lines=[];for(const word of words){const last=lines.at(-1);if(last&&measure(last+' '+word,17)<144)lines[lines.length-1]+=' '+word;else lines.push(word);}
    const short=lines.length>3?[lines[0],lines[1],lines.slice(2).join(' ')]:lines;
    const rootSize=Math.max(10,Math.min(17,144/Math.max(...short.map(s=>measure(s,17)))*17));
    label(g,{center:[0,0],rot:0,size:rootSize,lines:short,date:dates(p)});groups.set(1,g);svg.append(g);
    host.replaceChildren(svg);$('fan-tooltip').hidden=true;updateFind();if(previous){view=previous;scale=previousScale;apply();}else fit();select(bySosa.has(selected)?selected:1);
    const legend=$('fan-legend');legend.replaceChildren();for(const [cls,txt] of (mode==='branch'?[['fan-paternal','Paterno'],['fan-maternal','Materno']]:[['fan-male','Masculino'],['fan-female','Feminino']]).concat([['fan-private','Protegido'],['fan-empty','Não registrado']])){const item=el('span');item.append(el('i',null,cls),document.createTextNode(txt));legend.append(item);}
    $('tree-classic-link').href='./familiasousa/?ego='+encodeURIComponent(root);
    const ancestors=rows.filter(r=>r.g&&r.id!=null),pub=ancestors.filter(r=>!rowPerson(r).restrita),unique=new Set(pub.map(r=>r.id));
    $('leque-resumo').textContent=ancestors.length+' de '+(2**(depth+1)-2)+' posições registradas · '+unique.size+' antepassados públicos distintos · '+[...seen.values()].filter(v=>v>1).length+' ancestrais públicos repetidos';
    const list=$('leque-lista');list.replaceChildren();for(let gen=1;gen<=depth;gen++){const d=el('details'),group=rows.filter(r=>r.g===gen),ul=el('ul');d.append(el('summary',gen+'ª geração · '+group.filter(r=>r.id!=null).length+'/'+group.length+' registradas'),ul);for(const r of group){const p=rowPerson(r),li=el('li'),b=el('button','Sosa '+r.sosa+' · '+(r.cycle?'Ciclo a revisar':name(p))+(dates(p)?' · '+dates(p):''));b.type='button';b.onclick=()=>{select(r.sosa,true);workspace.scrollIntoView({block:'start'});};li.append(b);ul.append(li);}list.append(d);}
  }
  function updateFind(){const out=$('fan-find-results'),q=normal($('fan-find').value);out.replaceChildren();if(!q)return;const hits=rows.filter(r=>publicPerson(rowPerson(r))&&normal(rowPerson(r).name).includes(q));out.append(el('p',hits.length+' posição(ões) encontrada(s)'));for(const r of hits.slice(0,30)){const b=el('button',name(rowPerson(r))+' · '+relation(r.sosa));b.type='button';b.onclick=()=>select(r.sosa,true);out.append(b);}}
  $('fan-find').oninput=updateFind;
  function setBranch(value){$('fan-branch').value=value;for(const b of workspace.querySelectorAll('[data-fan-branch]'))b.setAttribute('aria-pressed',String(b.dataset.fanBranch===value));select(1);}
  for(const b of workspace.querySelectorAll('[data-fan-branch]'))b.onclick=()=>setBranch(b.dataset.fanBranch);
  function changeDepth(delta){const next=Math.max(2,Math.min(7,+$('prof-leque').value+delta));$('prof-leque').value=String(next);render();}
  $('fan-more').onclick=()=>changeDepth(1);$('fan-less').onclick=()=>changeDepth(-1);
  $('fan-back').onclick=()=>{const id=trail.back();if(id!=null)onRoot(id);};$('fan-forward').onclick=()=>{const id=trail.forward();if(id!=null)onRoot(id);};
  let points=new Map(),down=null,moved=0;
  const tooltip=$('fan-tooltip');
  host.addEventListener('pointerover',e=>{if(e.pointerType!=='mouse'||points.size)return;const node=e.target.closest('[data-sosa]');if(!node){tooltip.hidden=true;return;}const n=+node.dataset.sosa,p=rowPerson(bySosa.get(n));tooltip.replaceChildren(el('strong',name(p)),el('small',[relation(n),dates(p)].filter(Boolean).join(' · ')));tooltip.hidden=false;});
  host.addEventListener('pointermove',e=>{if(tooltip.hidden)return;const r=host.parentElement.getBoundingClientRect();tooltip.style.left=Math.max(8,Math.min(r.width-tooltip.offsetWidth-8,e.clientX-r.left+12))+'px';tooltip.style.top=Math.max(8,e.clientY-r.top-60)+'px';});
  host.addEventListener('pointerleave',()=>tooltip.hidden=true);
  host.addEventListener('dblclick',e=>{const node=e.target.closest('[data-sosa]');if(node){const p=rowPerson(bySosa.get(+node.dataset.sosa));if(publicPerson(p)&&p.id!==root)onRoot(p.id);}});
  host.addEventListener('pointerdown',e=>{if(e.button!==0&&e.pointerType==='mouse')return;tooltip.hidden=true;points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(points.size===1){down=e.target.closest('[data-sosa]');moved=0;}else{down=null;moved=99;}host.setPointerCapture(e.pointerId);});
  host.addEventListener('pointermove',e=>{const prev=points.get(e.pointerId);if(!prev)return;const before=[...points.values()];points.set(e.pointerId,{x:e.clientX,y:e.clientY});const after=[...points.values()];if(points.size===2){const d=a=>Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y),mid=a=>[(a[0].x+a[1].x)/2,(a[0].y+a[1].y)/2];const a=mid(before),b=mid(after);pan(b[0]-a[0],b[1]-a[1]);if(d(before)>0)zoom(d(after)/d(before),...b);}else if(points.size===1){const dx=e.clientX-prev.x,dy=e.clientY-prev.y;moved+=Math.hypot(dx,dy);if(moved>5)pan(dx,dy);}});
  function end(e){if(!points.has(e.pointerId))return;points.delete(e.pointerId);if(e.type==='pointerup'&&down&&moved<6)select(+down.dataset.sosa);if(!points.size)down=null;}
  for(const type of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(type,end);
  host.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey&&!expanded)return;e.preventDefault();zoom(Math.exp(-e.deltaY*.003),e.clientX,e.clientY);},{passive:false});
  host.addEventListener('keydown',e=>{const n=e.target.closest('[data-sosa]');if(n&&['Enter',' '].includes(e.key)){e.preventDefault();select(+n.dataset.sosa);return;}const d={ArrowLeft:[60,0],ArrowRight:[-60,0],ArrowUp:[0,60],ArrowDown:[0,-60]}[e.key];if(d){e.preventDefault();pan(...d);}else if(['+','=','-','0'].includes(e.key)){e.preventDefault();e.key==='0'?fit():zoom(e.key==='-'?1/1.3:1.3);}});
  $('fan-in').onclick=()=>zoom(1.35);$('fan-out').onclick=()=>zoom(1/1.35);$('fan-fit').onclick=fit;$('fan-full').onclick=()=>setExpanded(!expanded);$('fan-clear').onclick=()=>select(1);
  $('prof-leque').onchange=()=>render();$('fan-color').onchange=()=>render(true);$('fan-branch').onchange=()=>setBranch($('fan-branch').value);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&expanded)setExpanded(false);});
  window.addEventListener('hashchange',()=>{if(expanded&&!location.hash.startsWith('#leque'))setExpanded(false);});
  return {setRoot(id){root=publicId(id);trail.visit(root);$('fan-back').disabled=!trail.canBack;$('fan-forward').disabled=!trail.canForward;selected=1;$('nome-leque').value=name(db.pessoas[root]);$('fan-find').value='';$('fan-branch').value='all';for(const b of workspace.querySelectorAll('[data-fan-branch]'))b.setAttribute('aria-pressed',String(b.dataset.fanBranch==='all'));render();},get root(){return root;}};
}
