import { photosForPerson, renderPhotoLinks } from "./fotos-acervo.js";
import { gruposFamilia } from "./layout-familia.js";
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
const pessoaLink=p=>{const a=make('a',p.name,'profile-person-link');a.href='#pessoa/'+encodeURIComponent(p.id);return a};
const get=(db,id)=>id==null?null:db.pessoas[id];
function meta(p){
  return [p.birthYear?'n. '+p.birthYear:null,p.deathYear?'f. '+p.deathYear:null,p.birthPlace||p.place].filter(Boolean).join(' · ');
}
function relative(p){
  const li=make('li');li.dataset.sex=p.sex||'U';li.append(pessoaLink(p));
  const subtitle=meta(p);if(subtitle)li.append(make('span',' — '+subtitle,'profile-meta'));
  return li;
}
function listPeople(section,people,empty='Nenhum vínculo registrado.'){
  if(!people.length){section.append(make('p',empty,'profile-empty'));return}
  const ul=make('ul',null,'profile-relatives');for(const p of people)ul.append(relative(p));section.append(ul);
}
function ancestry(p,db){
  const frame=make('div',null,'profile-pedigree-scroll'),grid=make('div',null,'profile-pedigree');
  grid.setAttribute('role','group');grid.setAttribute('aria-label','Ascendência até os avós');
  const parents=[get(db,p.fatherId),get(db,p.motherId)];
  const gparents=parents.flatMap(a=>[get(db,a?.fatherId),get(db,a?.motherId)]);
  const nodes=[...gparents,...parents,p];
  const labels=['Avô paterno','Avó paterna','Avô materno','Avó materna','Pai','Mãe','Pessoa em foco'];
  nodes.forEach((ancestor,i)=>{
    const card=make('div',null,'pedigree-card pedigree-'+i);
    card.dataset.sex=ancestor?.sex||'U';
    card.append(make('small',labels[i]));
    if(ancestor){card.append(i===6?make('strong',ancestor.name):pessoaLink(ancestor));const years=[ancestor.birthYear,ancestor.deathYear].filter(Boolean).join(' – ');if(years)card.append(make('small',years))}
    else card.append(make('span','Não registrado','profile-empty'));
    if(i===6)card.classList.add('pedigree-root');
    if(!ancestor)card.classList.add('pedigree-unknown');
    grid.append(card);
  });
  // Unir as posições das duas gerações; os campos vazios são explícitos.
  for(let i=0;i<3;i++)grid.append(make('div',null,'pedigree-join pedigree-join-'+i));
  frame.append(grid);return frame;
}
export function renderProfileSections(box,p,db,treeHref){
  const nav=make('nav',null,'profile-jump');nav.setAttribute('aria-label','Seções da ficha');
  const body=make('div',null,'profile-content'),sections=[];
  function section(title,id){
    const el=make('section',null,'profile-section');el.id='perfil-'+id;
    el.append(make('h2',title));body.append(el);sections.push([title,el]);return el;
  }
  const pais=section('Pais','pais');
  listPeople(pais,[get(db,p.fatherId),get(db,p.motherId)].filter(Boolean));
  const familias=section('Casamentos e filhos','familias'),groups=gruposFamilia(p,db.pessoas);
  if(!groups.length)familias.append(make('p','Nenhum casamento ou filho registrado.','profile-empty'));
  for(const g of groups){
    const block=make('article',null,'profile-union');
    const partner=get(db,g.partner);
    const title=make('h3',null,'profile-union-title');
    if(partner){title.append(make('span',g.registered?'Cônjuge: ':'Outro progenitor: '),pessoaLink(partner))}
    else title.textContent=g.uncertain?'Filiação a confirmar':'Outro progenitor não registrado';
    block.append(title);
    if(partner&&meta(partner))block.append(make('p',meta(partner),'profile-meta'));
    block.append(make('p',g.kids.length+(g.kids.length===1?' filho registrado':' filhos registrados'),'profile-count'));
    listPeople(block,g.kids.map(id=>get(db,id)).filter(Boolean),'Sem filhos registrados neste núcleo.');
    familias.append(block);
  }
  const siblings=section('Irmãos e irmãs','irmaos'),ids=new Set();
  for(const parent of [get(db,p.fatherId),get(db,p.motherId)].filter(Boolean))for(const id of parent.childrenIds||[])if(id!==p.id)ids.add(id);
  listPeople(siblings,[...ids].map(id=>get(db,id)).filter(Boolean));
  const timeline=section('Cronologia','cronologia'),events=[];
  if(p.dataNascimento||p.birthYear){
    let date=p.birthYear;
    if(p.dataNascimento){let parsed=new Date(p.dataNascimento+'T12:00:00');if(!Number.isNaN(+parsed))date=parsed.toLocaleDateString('pt-BR',{dateStyle:'long'})}
    events.push(['Nascimento',date,p.birthPlace||p.place]);
  }
  if(p.deathYear)events.push(['Falecimento',p.deathYear,p.deathPlace||null]);
  if(events.length){const ul=make('ul',null,'profile-relatives');for(const [kind,date,place] of events){const li=make('li');li.append(make('strong',kind+': '),make('span',[date,place].filter(Boolean).join(' · ')));ul.append(li)}timeline.append(ul)}
  else timeline.append(make('p','Nenhum evento datado registrado.','profile-empty'));
  const photos=!p.restrita?photosForPerson(p.id):[];
  if(photos.length){const gallery=section('Fotografias','fotografias');gallery.append(renderPhotoLinks(photos));}
  const notes=section('Histórias e memórias','notas');
  const memoriaIds=new Set(['0','I1.1','I0018','I0022','I0016','I0020','I0012','I0033','I0196','I0006']);
  const stories=!p.restrita?[...document.querySelectorAll('#memorias .memory-entry[data-person-ids]')].filter(a=>a.dataset.personIds.split(' ').includes(p.id)):[];
  for(const story of stories){const article=make('article',null,'profile-memory-article');article.append(make('h3',story.querySelector('h2').textContent));const detail=story.querySelector('details').cloneNode(true);detail.open=true;detail.querySelector('summary')?.remove();article.append(detail);notes.append(article)}
  if(!p.restrita&&memoriaIds.has(p.id)){const a=make('a','Consultar seleção histórica de Maria Avelina de Sousa');a.href='livro/maria-avelina.html';notes.append(a)}else if(!stories.length)notes.append(make('p','Nenhuma história individual vinculada nesta ficha.','profile-empty'));
  const sources=section('Fontes e registros','fontes');
  sources.append(make('p',p.fonteNascimento||'Nenhuma referência documental individual cadastrada nesta ficha.','profile-meta'));
  if(p.id==='0'){const a=make('a','Registro de batismo de 1840 — manuscrito');a.href='images/reinaldo.webp';sources.append(a)}
  const citation=make('p','Endogamia Barbalhense. '+p.name+' (ID '+p.id+'). Consulta em '+new Date().toLocaleDateString('pt-BR')+'. '+location.origin+location.pathname+'#pessoa/'+encodeURIComponent(p.id),'profile-meta');sources.append(citation);
  const copy=make('button','Copiar referência');copy.type='button';copy.onclick=async()=>{try{await navigator.clipboard.writeText(citation.textContent);copy.textContent='Referência copiada'}catch{copy.textContent='Selecione e copie o texto acima'}};sources.append(copy);
  const contribute=make('a','Sugerir correção ou enviar fonte');contribute.href='#colabore';const contribution=make('p');contribution.append(contribute);if(!p.restrita){const email=make('a','Enviar correção desta ficha por e-mail');email.href='mailto:sinatro@msn.com?subject='+encodeURIComponent('Correção de ficha '+p.id)+'&body='+encodeURIComponent('Ficha: '+p.name+' (ID '+p.id+')\nReferência: '+location.href+'\nCorreção sugerida:\nFonte:\n');contribution.append(document.createTextNode(' · '),email)}sources.append(contribution);
  const tree=section('Árvore genealógica · até os avós','ascendencia');tree.append(ancestry(p,db));
  const full=make('a','Explorar a árvore completa','profile-tree-link');full.href=treeHref;tree.append(full);
  for(const [label,el] of sections){const b=make('button',label);b.type='button';b.onclick=()=>el.scrollIntoView({behavior:'smooth',block:'start'});nav.append(b)}
  box.append(nav,body);
}
