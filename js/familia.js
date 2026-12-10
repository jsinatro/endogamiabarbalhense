import { caminhosAscendentes, pedigree } from './linhagem.js';
import { carregar, autocomplete, normal } from '../familiasousa/assets/catalogo.js';
import { renderProfileSections } from "../familiasousa/assets/perfil-familia.js?v=20261210-3";
import { fotosAcervo, photoById, photoForPerson, photoURL } from "../familiasousa/assets/fotos-acervo.js";
import { gruposFamilia } from "../familiasousa/assets/layout-familia.js";

const $ = id => document.getElementById(id);
const make = (tag, text, cls) => {
  const el = document.createElement(tag);
  if (text != null) el.textContent = text;
  if (cls) el.className = cls;
  return el;
};
const link = (label, href, cls) => {
  const a = make('a', label, cls); a.href = href; return a;
};
const ficha = id => '#pessoa/' + encodeURIComponent(id);
const nf = n => n.toLocaleString('pt-BR');
const meses = Array.from({length:12}, (_,i)=>new Intl.DateTimeFormat('pt-BR',{month:'long'}).format(new Date(2000,i,1)));
const generacoes = ['Filhos','Netos','Bisnetos','Trinetos','Tetranetos'];
const porNome = (a,b) => a.name.localeCompare(b.name,'pt-BR');
const sobrenomes = [
  {id:'alves-de-sousa', nome:'Sousa', busca:'Sousa', tipo:'Família central · Alves de Sousa'},
  {id:'saraiva', nome:'Saraiva', busca:'Saraiva', tipo:'Família prioritária'},
  {id:'viardo', nome:'Viardo', busca:'Viardo', tipo:'Família prioritária'},
  {id:'vidal-de-lima', nome:'Vidal de Lima', busca:'Vidal de Lima', tipo:'Família prioritária'},
  {id:'silva-caldas', nome:'Caldas', busca:'Caldas', tipo:'Família prioritária'},
  {id:'vieira-cavalcante',nome:'Vieira Cavalcante',busca:'Vieira Cavalcante',tipo:'Família prioritária'},
  {id:'goncalves',nome:'Gonçalves',busca:'Gonçalves',tipo:'Família prioritária'},
  {id:'lima',nome:'Lima',busca:'Lima',tipo:'Família prioritária'},
  {id:'melo',nome:'Melo',busca:'Melo',tipo:'Família prioritária'}
];
let db, lista, descendentes, grupos, eventos, worker, selecionados=[null,null], foto=0;
let fichasSobrenome = new Map();
let syncFanRoute = null;
const navGroup={pessoa:'familias',pessoas:'familias',ramos:'familias',parentesco:'familias',raizes:'familias',leque:'tree',historia:'memorias',documentos:'ferramentas',numeros:'ferramentas',sobre:'colabore',contato:'colabore'};
function markNav(id){const target=navGroup[id]||id;for(const a of document.querySelectorAll('.site-nav a')){const active=target==='tree'?a.getAttribute('href').startsWith('./familiasousa/'):a.hash==='#'+target;if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}}
const op = (select, value, text) => select.add(new Option(text,value));
function painel(id) {
  const cards = make('div',null,'cards'); $(id).append(cards); return cards;
}
function resumo(p) {
  const pais=[p.fatherId,p.motherId].map(id=>db.pessoas[id]?.name).filter(Boolean);
  return [p.birthYear,p.place?.split(',')[0],pais.length?'Pais: '+pais.join(' e '):''].filter(Boolean).join(' · ');
}
function linha(p, detalhe=resumo(p)) {
  const a=link('',ficha(p.id),'linha');
  const info=make('span');info.append(make('strong',p.name));
  if(detalhe)info.append(make('small',detalhe));
  const mark=make('span','→','arrow');mark.ariaHidden='true';a.append(info,mark);return a;
}
function paginar(dest,items,fn,empty='Nenhum registro encontrado.') {
  dest.replaceChildren();
  if(!items.length){dest.append(make('p',empty));return;}
  const msg=make('p',nf(items.length)+' registro(s)','count'), rows=make('div'), more=make('button','Mostrar mais');
  dest.append(msg,rows,more);let n=0;
  function add(){const page=items.slice(n,n+24);rows.append(...page.map(fn));n+=page.length;more.hidden=n>=items.length;
    msg.textContent=nf(n)+' de '+nf(items.length)+' registro(s)';}
  more.onclick=add;add();
}
function camadas(start,blocked=[]) {
  const vistos=new Set(blocked), levels=[];
  let ids=[...new Set(start)].filter(k=>db.pessoas[k]&&!vistos.has(k));
  while(ids.length){
    ids.forEach(k=>vistos.add(k));levels.push(ids);
    ids=[...new Set(ids.flatMap(k=>db.pessoas[k].childrenIds))].filter(k=>db.pessoas[k]&&!vistos.has(k));
  }
  return levels;
}
function familiares(p) {
  const pais=[p.fatherId,p.motherId].filter(k=>k!=null&&db.pessoas[k]);
  const irmaos=new Set(pais.flatMap(k=>db.pessoas[k].childrenIds));irmaos.delete(p.id);
  return [['Pais',pais],['Irmãos e irmãs',[...irmaos]],['Companheiros e companheiras',p.spouseIds],...gruposFamilia(p,db.pessoas).map(g=>['Filhos e filhas · '+(g.partner?db.pessoas[g.partner].name:g.uncertain?'Filiação a confirmar':'Outro progenitor não informado'),g.kids])];
}
function perfil(id){
  const box=$('ficha');box.replaceChildren();const p=db.pessoas[id];
  if(!p){box.append(make('h1','Pessoa não encontrada'));return;}
  box.dataset.sex = p.sex || 'U';
  const heading=make('header',null,'person-heading');
  const photo=!p.restrita&&photoForPerson(id);
  const portrait=photo?make('img',null,'person-mark person-photo'):make('span',p.name.trim().charAt(0).toLocaleUpperCase('pt-BR'),'person-mark');
  if(photo){portrait.src=photoURL(photo);portrait.alt=photo.title;}else portrait.setAttribute('aria-hidden','true');
  const intro=make('div',null,'person-intro');
  const gender=p.sex==='M'?'Masculino':p.sex==='F'?'Feminino':'';
  const status=p.isLiving?'Registrada como pessoa viva':'Ficha familiar';
  intro.append(make('p',[status,gender,'ID '+p.id].filter(Boolean).join(' · '),'person-eyebrow'),make('h1',p.name));
  heading.append(portrait,intro);box.append(heading);
  if(p.restrita)box.append(make('p','O nome e as datas desta pessoa não aparecem na versão pública. Os vínculos familiares permanecem na árvore.'));
  const dates=[];
  if(p.dataNascimento) dates.push('Nascimento · '+new Intl.DateTimeFormat('pt-BR',{dateStyle:'long'}).format(new Date(p.dataNascimento+'T12:00:00')));
  else if(p.birthYear) dates.push('Nascimento · '+p.birthYear);
  if(p.deathYear) dates.push('Falecimento · '+p.deathYear);
  const life=make('div',null,'person-life');
  for(const item of dates)life.append(make('span',item));
  if(p.place||p.birthPlace)life.append(make('span',[p.place||p.birthPlace].filter(Boolean).join('')));
  if(life.childElementCount)box.append(life);
  const sosa=db.sosa.get(id);
  if(sosa)box.append(make('p','Número Sosa-Stradonitz · '+sosa.join(', '),'person-sosa'));
  const actions=make('div',null,'person-actions');const btn=make('button','Comparar parentesco');
  btn.onclick=()=>{choose(0,p);resetComparison(1);location.hash='parentesco';};
  actions.append(link('Ver na árvore','./familiasousa/?ego='+encodeURIComponent(id),'btn primary'),btn);
  if ('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window) {
    const ler=make('button','Ouvir esta ficha');
    ler.onclick=()=>{
      if(ler.getAttribute('aria-pressed')==='true'){speechSynthesis.cancel();ler.setAttribute('aria-pressed','false');ler.textContent='Ouvir a ficha';return;}
      speechSynthesis.cancel();
      const relacoes=familiares(p).flatMap(([label,ids])=>{
        const nomes=ids.map(k=>db.pessoas[k]?.name).filter(Boolean);
        return nomes.length?[label+': '+nomes.join(', ')]:[];
      });
      const voz=new SpeechSynthesisUtterance([p.name,...datas,...relacoes].join('. '));voz.lang='pt-BR';voz.rate=.93;
      voz.onend=voz.onerror=()=>{ler.textContent='Ouvir a ficha';ler.setAttribute('aria-pressed','false');};
      ler.textContent='Parar leitura';ler.setAttribute('aria-pressed','true');speechSynthesis.speak(voz);
    };actions.append(ler);
  }
  box.append(actions);
  renderProfileSections(box,p,db,'./familiasousa/?ego='+encodeURIComponent(id));
}
function pintarPessoas(){
 const q=$('diretorio').value.trim(),de=+$('filtro-de').value,ate=+$('filtro-ate').value,local=normal($('filtro-local').value),parente=normal($('filtro-parente').value);
 const candidatos=q?db.buscar(q,lista.length).sort(porNome):lista;
 const filtered=candidatos.filter(p=>!p.restrita&&(!de||p.birthYear>=de)&&(!ate||(p.birthYear&&p.birthYear<=ate))&&(!local||normal([p.place,p.birthPlace,p.deathPlace].join(' ')).includes(local))&&(!parente||[p.fatherId,p.motherId,...p.spouseIds].some(id=>db.pessoas[id]&&!db.pessoas[id].restrita&&normal(db.pessoas[id].name).includes(parente))));
 paginar($('lista-pessoas'),filtered,p=>linha(p));
}
function indexarSobrenomes(){
  fichasSobrenome = new Map(sobrenomes.map(item=>[
    item.id,
    lista.filter(p=>!p.restrita&&(' '+normal(p.name).replace(/[^\p{L}\p{N}]+/gu,' ')+' ').includes(' '+normal(item.busca)+' ')).sort(porNome)
  ]));
}
function cartoesSobrenome(destino){
  destino.replaceChildren();
  for(const item of sobrenomes){
    const fichas=fichasSobrenome.get(item.id)||[];
    const a=link('',`#familias/${item.id}`,'surname-card');
    a.append(make('small',item.tipo),make('strong',item.nome),make('span',nf(fichas.length)+' fichas no cadastro'),make('span','Explorar →','surname-arrow'));
    if(!fichas.length){a.removeAttribute('href');a.setAttribute('aria-disabled','true');}
    destino.append(a);
  }
}
function pintarFamilias(id=null){
  const list=$('lista-sobrenomes'),detail=$('detalhe-sobrenome');
  cartoesSobrenome(list);
  const item=sobrenomes.find(x=>x.id===id);
  detail.hidden=!item;list.hidden=!!item;
  $('texto-familias').hidden=!!item;
  if(!item){$('titulo-familias').textContent='Famílias e sobrenomes';return;}
  const fichas=fichasSobrenome.get(item.id)||[];
  $('titulo-familias').textContent='Sobrenomes no arquivo';
  $('nome-sobrenome').textContent=item.nome;
  $('contagem-sobrenome').textContent=nf(fichas.length)+' fichas com este sobrenome. Confira datas, lugares e relações para reconhecer cada pessoa.';
  paginar($('pessoas-sobrenome'),fichas,p=>linha(p,[p.birthYear,p.place?.split(',')[0]].filter(Boolean).join(' · ')),'Ainda não há fichas visíveis para este sobrenome.');
}
function pintarRamo(){
  const ids=grupos.get($('ramo').value)||[];
  const levels=camadas(ids,['0']);$('geracao').replaceChildren();
  levels.forEach((level,i)=>op($('geracao'),i,(generacoes[i]||((i+1)+'ª geração'))+' · '+level.length));
  const show=()=>paginar($('membros'),(levels[+$('geracao').value]||[]).map(k=>db.pessoas[k]).sort(porNome),p=>linha(p));
  $('geracao').onchange=show;show();
}
let anoCalendario=new Date().getFullYear(), datasCalendario=[];
const tiposCalendario={nascimento:'Nascimento',casamento:'Casamento',falecimento:'Falecimento',cidade:'Barbalha'};
const datasCidade=[
 {tipo:'cidade',date:'1846-08-17',titulo:'Emancipação política de Barbalha',descricao:'Aniversário do município: desmembramento do Crato e elevação à vila.',fonte:'https://barbalha.ce.gov.br/omunicipio.php'},
 {tipo:'cidade',date:'1838-08-30',titulo:'Criação do distrito de Barbalha',descricao:'Fundação do distrito, pela Lei provincial nº 130.',fonte:'https://barbalha.ce.gov.br/omunicipio.php'},
 {tipo:'cidade',date:'1876-08-30',titulo:'Barbalha elevada à categoria de cidade',descricao:'Elevação pela Lei provincial nº 1740.',fonte:'https://barbalha.ce.gov.br/omunicipio.php'},
 {tipo:'cidade',date:'06-13',titulo:'Dia de Santo Antônio',descricao:'Padroeiro de Barbalha e feriado municipal.',fonte:'https://barbalha.cdlce.com.br/calendario-de-feriados-no-comercio-de-barbalha/'},
 {tipo:'cidade',date:'12-08',titulo:'Dia de Nossa Senhora da Conceição',descricao:'Feriado municipal.',fonte:'https://barbalha.cdlce.com.br/calendario-de-feriados-no-comercio-de-barbalha/'}
];
const diaEvento=e=>Number(e.date.slice(-2));
const mesEvento=e=>Number(e.date.slice(-5,-3));
const publico=id=>db.pessoas[id]&&!db.pessoas[id].restrita&&db.pessoas[id].isLiving!==true;
function nomeEvento(e){return e.tipo==='cidade'?e.titulo:db.pessoas[e.id].name;}
async function carregarCalendario(){
  const registros=[{"tipo":"casamento","id":"I0011","partnerId":"I0015","date":"1931-11-08"}];
  const validos=registros.filter(e=>['nascimento','casamento','falecimento'].includes(e.tipo)&&/^\d{4}-\d{2}-\d{2}$/.test(e.date)&&publico(e.id)&&(e.tipo!=='casamento'||(publico(e.partnerId)&&e.id!==e.partnerId)));
  const nascimentos=new Set(validos.filter(e=>e.tipo==='nascimento').map(e=>e.id));
  for(const p of lista)if(publico(p.id)&&p.dataNascimento&&!nascimentos.has(p.id))validos.push({tipo:'nascimento',id:p.id,date:p.dataNascimento});
  datasCalendario=[...validos,...datasCidade];
}
function registroCalendario(e){
  const row=make('article',null,'cal-item');row.dataset.tipo=e.tipo;
  const dia=make('b',String(diaEvento(e)).padStart(2,'0'),'day');dia.setAttribute('aria-label',diaEvento(e)+' de '+meses[mesEvento(e)-1]);
  const info=make('div',null,'cal-content'), cat=make('span',null,'cal-category'), dot=make('i',null,'cal-dot');dot.setAttribute('aria-hidden','true');cat.append(dot,document.createTextNode(tiposCalendario[e.tipo]));
  const title=make('strong'),desc=make('small');
  if(e.tipo==='cidade'){
    title.textContent=e.titulo;desc.textContent=e.descricao+' ';
    const fonte=link('Fonte',e.fonte);fonte.target='_blank';fonte.rel='noopener noreferrer';desc.append(fonte);
  }else{
    title.append(link(db.pessoas[e.id].name,ficha(e.id)));
    if(e.tipo==='casamento')title.append(document.createTextNode(' e '),link(db.pessoas[e.partnerId].name,ficha(e.partnerId)));
    desc.textContent=tiposCalendario[e.tipo]+' em '+diaEvento(e)+' de '+meses[mesEvento(e)-1]+' de '+e.date.slice(0,4);
  }
  if(e.tipo==='cidade'&&e.date.length===10)desc.prepend(document.createTextNode(e.date.slice(0,4)+' · '));
  info.append(cat,title,desc);row.append(dia,info);return row;
}
function pintarCalendario(dia=null){
  const mes=+$('mes').value,tipo=$('tipo-calendario').value;
  const rows=datasCalendario.filter(e=>mesEvento(e)===mes&&(!tipo||e.tipo===tipo))
    .sort((a,b)=>diaEvento(a)-diaEvento(b)||(b.tipo==='cidade')-(a.tipo==='cidade')||nomeEvento(a).localeCompare(nomeEvento(b),'pt-BR'));
  const grade=$('grade');grade.replaceChildren();
  $('mes-atual').textContent=meses[mes-1]+' de '+anoCalendario;
  for(const txt of ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'])grade.append(make('span',txt,'semana'));
  for(let i=0;i<new Date(anoCalendario,mes-1,1).getDay();i++)grade.append(make('span'));
  const ultima=new Date(anoCalendario,mes,0).getDate();
  for(let i=1;i<=ultima;i++){
    const doDia=rows.filter(e=>diaEvento(e)===i);
    if(doDia.length){const b=make('button',String(i));b.setAttribute('aria-label',i+' de '+meses[mes-1]+', '+doDia.length+' evento(s)');b.setAttribute('aria-pressed',String(i===dia));
      const dots=make('span',null,'cal-dots');dots.setAttribute('aria-hidden','true');
      for(const t of new Set(doDia.map(e=>e.tipo))){const dot=make('i',null,'cal-dot');dot.dataset.tipo=t;dots.append(dot);}b.append(dots);
      b.onclick=()=>{pintarCalendario(dia===i?null:i);$('grade').querySelector('[aria-label^="'+i+' de "]')?.focus();};grade.append(b);}
    else grade.append(make('span',String(i),'sem-data'));
  }
  $('cal-selecao').textContent=dia?'Eventos de '+dia+' de '+meses[mes-1]+' · clique novamente no dia para ver o mês inteiro.':'Eventos de '+meses[mes-1]+' · selecione um dia para filtrar.';
  paginar($('aniversarios'),dia?rows.filter(e=>diaEvento(e)===dia):rows,registroCalendario,'Nenhum evento com dia e mês documentados para esta seleção.');
}
function pintarEventos(){
  const tipo=$('tipo-evento').value,periodo=$('periodo').value;
  paginar($('eventos'),eventos.filter(e=>(!tipo||e.tipo===tipo)&&(!periodo||String(Math.floor(e.ano/10)*10)===periodo)),
    e=>linha(db.pessoas[e.id],[e.rotulo||e.tipo,e.data?e.data.split('-').reverse().join('/'):e.ano].join(' · ')));
}
function pintarEstat(){
  const tudo=$('grupo').value==='todas',ps=tudo?lista:descendentes.flat().map(k=>db.pessoas[k]);
  const box=$('estatisticas');box.replaceChildren();
  const idades=ps.filter(p=>p.birthYear&&p.deathYear&&p.deathYear>=p.birthYear);
  const cards=painel('estatisticas');
  for(const [n,label] of [[nf(ps.length),'Pessoas distintas'],[nf(ps.filter(p=>p.isLiving).length),'Registros protegidos'],[idades.length?Math.round(idades.reduce((s,p)=>s+p.deathYear-p.birthYear,0)/idades.length)+' anos':'—','Idade média ao falecer']]){
    const c=make('div',null,'stat');c.append(make('strong',n),make('span',label));cards.append(c);}
  box.append(make('p','Idade estimada pela diferença entre os anos de nascimento e óbito em '+nf(idades.length)+' fichas.','count'));
  const counts=new Map(), places=new Map();
  for(const p of ps){if(p.birthYear){const c=Math.ceil(p.birthYear/100);counts.set(c,(counts.get(c)||0)+1);}
    if(p.place){const l=p.place.split(',')[0].trim();places.set(l,(places.get(l)||0)+1);}}
  function barras(title,pairs){box.append(make('h2',title));if(!pairs.length){box.append(make('p','Sem dados registrados.'));return;}
    const max=Math.max(...pairs.map(x=>x[1]));for(const [label,n] of pairs){const row=make('div',null,'barra');const meter=make('meter');meter.min=0;meter.max=max;meter.value=n;meter.setAttribute('aria-label',label);row.append(make('span',label),meter,make('b',nf(n)));box.append(row);}}
  barras('Nascimentos por século',[...counts].sort((a,b)=>a[0]-b[0]).map(([k,v])=>['Século '+k,v]));
  barras('Localidades mais registradas',[...places].sort((a,b)=>b[1]-a[1]).slice(0,8));
  if(!tudo)barras('Descendentes por geração',descendentes.map((l,i)=>[generacoes[i]||((i+1)+'ª geração'),l.length]));
}
function choose(i,p){selecionados[i]=p.id;$(i?'nome-b':'nome-a').value=p.name;$('calcular').disabled=selecionados.some(v=>v==null);}
function limparCalculo(){worker?.terminate();worker=null;$('resultado').replaceChildren();$('mais-caminhos').hidden=true;}
function resetComparison(i){limparCalculo();selecionados[i]=null;$(i?'nome-b':'nome-a').value='';$('calcular').disabled=true;}
function comparar(e){
  e.preventDefault();limparCalculo();const box=$('resultado'),status=make('p','Procurando os caminhos registrados…');box.append(status);
  worker=new Worker(new URL('../familiasousa/assets/parentesco.js',import.meta.url),{type:'module'});let count=0;
  worker.onerror=()=>{status.textContent='A comparação foi interrompida. Você pode tentar novamente.';$('mais-caminhos').hidden=true;};
  worker.onmessage=({data})=>{for(const r of data.rows){count++;const d=make('details');d.open=count===1;d.append(make('summary',r.titulo));const ol=make('ol');for(const k of r.ids){const li=make('li');li.append(link(db.pessoas[k].name,ficha(k)));ol.append(li);}d.append(ol);box.append(d);}
    status.textContent=count?db.pessoas[selecionados[0]].name+' e '+db.pessoas[selecionados[1]].name+' · '+nf(count)+' caminho(s) '+(data.done?'encontrado(s).':'exibido(s).'):'Nenhum vínculo encontrado no cadastro.';
    $('mais-caminhos').hidden=data.done;if(data.done){worker.terminate();worker=null;}};
  worker.postMessage({pessoas:db.pessoas,a:selecionados[0],b:selecionados[1]});
}
const fotos=fotosAcervo.map(p=>p.id);
const visor=$('foto-ampliada'),grande=$('foto-grande');
const original=link('Abrir original ↗','#'), reconhecer=link('Reconheceu alguém?','#'), enviar=link('Compartilhar','#');
for(const a of [original,reconhecer,enviar]){a.target='_blank';a.rel='noopener'}
const acoes=make('div',null,'foto-acoes');acoes.append(reconhecer,enviar,original);const vinculados=make('div',null,'foto-vinculos');visor.append(vinculados,acoes);
$('legenda').setAttribute('aria-live','polite');
function mostrarFoto(i){
  foto=(i+fotos.length)%fotos.length;
  const n=fotos[foto],url=new URL(location.href);
  url.hash='fotos/'+n;
  const entry=photoById(n);
  grande.src=original.href=photoURL(entry);
  original.textContent='Abrir fotografia ↗';
  grande.alt=entry.title;
  $('legenda').textContent=entry.title+'  ·  '+(foto+1)+' de '+fotos.length;
  vinculados.replaceChildren();
  if(entry){
    if(entry.description)vinculados.append(make('p',entry.description));
    vinculados.append(make('strong','Pessoas identificadas'));
    for(const person of entry.people){
      if(db?.pessoas[person.id]?.restrita)continue;
      const row=make('div',null,'foto-pessoa');
      row.append(link(person.name,ficha(person.id)),link('Ver na árvore','./familiasousa/?ego='+encodeURIComponent(person.id)));
      vinculados.append(row);
    }
  }
  if(location.hash.startsWith('#fotos'))history.replaceState(null,'','#fotos/'+n);
  atualizarCompartilhamento();
  reconhecer.href=$('contato-wa').href.split('?')[0]+'?text='+encodeURIComponent('Olá! Reconheci alguém na foto '+n+' da Galeria de fotos. '+url.href+' — ');
  enviar.href='https://wa.me/?text='+encodeURIComponent('Você reconhece alguém nesta foto de família? '+url.href);
  if(!visor.open)visor.showModal();
  visor.scrollTop=0;
}
let inicioToque;
grande.addEventListener('touchstart',e=>{inicioToque=e.touches.length===1?e.touches[0]:null},{passive:true});
grande.addEventListener('touchend',e=>{
 if(!inicioToque)return;
 const dx=e.changedTouches[0].clientX-inicioToque.clientX,dy=e.changedTouches[0].clientY-inicioToque.clientY;
 inicioToque=null;
 if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.6)mostrarFoto(foto-Math.sign(dx));
},{passive:true});
visor.addEventListener('keydown',e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();mostrarFoto(foto+(e.key==='ArrowRight'?1:-1))}});
visor.addEventListener('close',()=>{if(location.hash.startsWith('#fotos/'))history.replaceState(null,'','#fotos');atualizarCompartilhamento()});
function decodificar(s){try{return decodeURIComponent(s)}catch{return s}}
function rota(foco=false){
  if (foco && "speechSynthesis" in window) speechSynthesis.cancel();
  let [raw,id]=location.hash.slice(1).split('/');
  // Endereços antigos da biblioteca continuam funcionando.
  if(raw==='biblioteca'){raw='memorias';id=undefined;history.replaceState(null,'','#memorias');}
  if(raw==='contato'){
    const footer=$('contato');
    markNav('contato');
    if(foco)footer.focus({preventScroll:true});
    requestAnimationFrame(()=>footer.scrollIntoView({block:'start',behavior:foco&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'}));
    return;
  }
  const section=[...document.querySelectorAll('main>section')].find(s=>s.id===raw)||$('inicio');
  for(const s of document.querySelectorAll('main>section'))s.hidden=s!==section;
  if(section.id==='fotos' && fotos.includes(id))mostrarFoto(fotos.indexOf(id));
  else if(visor.open)visor.close();
  markNav(section.id);
  if(section.id==='leque' && syncFanRoute)syncFanRoute(id?decodificar(id):null);
  if(db && section.id==='pessoa')perfil(decodificar(id||'0'));
  if(db && section.id==='familias')pintarFamilias(id||null);
  const pessoaTitulo=section.id==='pessoa'&&db?db.pessoas[decodificar(id||'0')]:null;
  const titulo=pessoaTitulo&&!pessoaTitulo.restrita?pessoaTitulo.name+(pessoaTitulo.birthYear||pessoaTitulo.deathYear?' ('+(pessoaTitulo.birthYear||'?')+'–'+(pessoaTitulo.deathYear||'?')+')':''):section.id==='inicio'?'Genealogia e memória familiar':section.querySelector('h1')?.textContent||'Ficha genealógica';
  document.title=titulo+' · Endogamia Barbalhense';
  atualizarCompartilhamento();
  window.scrollTo(0,0);if(foco)$('principal').focus({preventScroll:true});
}
function atualizarCompartilhamento(){
  const a=$('share-whatsapp');
  if(!a)return;
  const url=location.href;
  a.href='https://wa.me/?text='+encodeURIComponent(document.title+' — '+url);
}
for(const [i,n] of fotos.entries()){
 const b=make('button'),img=make('img');
 const entry=photoById(n);
 img.src=photoURL(entry);
 img.loading='lazy';img.alt=entry.title;
 b.append(img);
 if(entry){b.setAttribute('aria-label','Ampliar: '+entry.title);b.append(make('span',entry.title,'gallery-caption'));}
 b.onclick=()=>mostrarFoto(i);$('album').append(b);
}
const totalFotos=$('total-fotos');if(totalFotos)totalFotos.textContent=fotos.length+' fotos';
$('filtro-fotos').oninput=()=>{const q=normal($('filtro-fotos').value);let n=0;[...$('album').children].forEach((b,i)=>{const p=photoById(fotos[i]);b.hidden=!!q&&!normal([p.title,p.description,...p.people.map(x=>x.name)].join(' ')).includes(q);if(!b.hidden)n++});totalFotos.textContent=n+' de '+fotos.length+' fotos';};
$('anterior').onclick=()=>mostrarFoto(foto-1);$('seguinte').onclick=()=>mostrarFoto(foto+1);$('fechar-foto').onclick=()=>$('foto-ampliada').close();
function tamanho(grande){document.documentElement.classList.toggle('grande',grande);$('letra').setAttribute('aria-pressed',String(grande));try{localStorage.setItem('eb-fonte',grande?'1':'0');}catch{}}
try{tamanho(localStorage.getItem('eb-fonte')==='1');}catch{}
$('letra').onclick=()=>tamanho(!document.documentElement.classList.contains('grande'));
const navMore = $('nav-more');
document.querySelector('.site-nav')?.addEventListener('click', e => {
  if (e.target.closest('a') && navMore) navMore.open = false;
});
document.addEventListener('click', e => {
  if (navMore?.open && !navMore.contains(e.target)) navMore.open = false;
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && navMore?.open) {
    navMore.open = false;
    navMore.querySelector('summary')?.focus();
  }
});
window.addEventListener('hashchange', () => {
  if (navMore) navMore.open = false;
  rota(true);
});
rota();
try{
  db=await carregar();lista=[...db.lista].sort(porNome);
  indexarSobrenomes();cartoesSobrenome($('sobrenomes-home'));
  const raiz=db.pessoas['0'];descendentes=camadas(raiz.childrenIds,['0']);grupos=new Map();
  for(const g of gruposFamilia(raiz,db.pessoas))if(g.kids.length)grupos.set(g.partner??(g.uncertain?'@unconfirmed':''),g.kids);
  for(const [id,ids] of grupos)op($('ramo'),id,(db.pessoas[id]?.name||(id==='@unconfirmed'?'Filiação a confirmar':'Outro progenitor não informado'))+' · '+ids.length+(ids.length===1?' filho':' filhos'));
  $('descricao-ramos').textContent='A partir dos '+raiz.childrenIds.length+' filhos de Reinaldo Alves de Sousa, o cadastro chega a '+descendentes.flat().length+' descendentes distintos. Escolha uma família e depois uma geração.';
  $('ramo').onchange=pintarRamo;pintarRamo();$('diretorio').oninput=pintarPessoas;for(const id of ['filtro-de','filtro-ate','filtro-local','filtro-parente'])$(id).oninput=pintarPessoas;$('limpar-filtros').onclick=()=>{for(const id of ['filtro-de','filtro-ate','filtro-local','filtro-parente'])$(id).value='';pintarPessoas()};pintarPessoas();
  let raizEscolhida=null;
  $('nome-raizes').disabled=false;
  $('nome-raizes').addEventListener('input',()=>{raizEscolhida=null;$('calcular-raizes').disabled=true;$('raizes-resultado').replaceChildren()});
  autocomplete($('nome-raizes'),$('hits-raizes'),()=>db,id=>{raizEscolhida=id;$('nome-raizes').value=db.pessoas[id].name;$('calcular-raizes').disabled=false});
  $('form-raizes').onsubmit=e=>{
    e.preventDefault();const out=$('raizes-resultado');out.replaceChildren();if(raizEscolhida==null)return;
    const {paths,limited}=caminhosAscendentes(db.pessoas,raizEscolhida);
    if(!paths.length){out.append(make('p','Nenhum caminho de ascendência encontrado nos limites da pesquisa.'));if(limited)out.append(make('p','Pesquisa limitada a 16 gerações e 50 mil etapas.'));return}
    out.append(make('h2',paths.length+' caminho(s) de ascendência até Reinaldo'));
    for(const path of paths){const grau=+$('grau-raizes').value+path.length-1,d=make('details',null,'acervo-note');d.open=path===paths[0];d.append(make('summary',grau+' gerações entre você e Reinaldo (vínculo inicial informado)'));const ol=make('ol');ol.append(make('li','Você · '+$('grau-raizes').selectedOptions[0].text+' como ponto de partida'));for(const id of path){const li=make('li');li.append(link(db.pessoas[id].name,ficha(id)));ol.append(li)}d.append(ol);out.append(d)}
    if(limited)out.append(make('p','Exibição limitada a 30 caminhos, 16 gerações e 50 mil etapas. Outros caminhos podem existir.'));
  };
  let fanRoot='0';
  const publicFanId=id=>id!=null&&db.pessoas[id]&&!db.pessoas[id].restrita?id:'0';
  function setFanRoot(id,writeHash=false){fanRoot=publicFanId(id);$('nome-leque').value=db.pessoas[fanRoot].name;renderFan();if(writeHash){const hash='#leque/'+encodeURIComponent(fanRoot);if(location.hash!==hash)history.replaceState(null,'',hash);}}
  syncFanRoute=id=>setFanRoot(id??fanRoot);
  const svgEl=(tag,attrs,text)=>{const e=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(text!=null)e.textContent=text;return e};
  function renderFan(){
    const depth=+$('prof-leque').value,rows=pedigree(db.pessoas,fanRoot,depth),root=db.pessoas[fanRoot],seen=new Map();
    for(const row of rows)if(row.id!=null)seen.set(row.id,(seen.get(row.id)||0)+1);
    const svg=svgEl('svg',{viewBox:'0 0 900 550',role:'group','aria-label':'Árvore em leque de '+root.name});
    const cx=450,cy=475,r0=46,step=400/(depth+0.5),start=-170,end=-10;
    const point=(r,a)=>[cx+r*Math.cos(a*Math.PI/180),cy+r*Math.sin(a*Math.PI/180)];
    svg.append(svgEl('circle',{cx,cy,r:r0,fill:'var(--card)',stroke:'var(--action)','stroke-width':2}),svgEl('text',{x:cx,y:cy-4,'text-anchor':'middle','font-size':12,fill:'var(--ink)'},root.name.split(' ').slice(0,2).join(' ')),svgEl('text',{x:cx,y:cy+12,'text-anchor':'middle','font-size':10,fill:'var(--muted)'},root.birthYear||''));
    const list=$('leque-lista');list.replaceChildren();
    for(let g=1;g<=depth;g++){
      const group=rows.filter(x=>x.g===g),ul=make('ul');list.append(make('h3',g+'ª geração ascendente'),ul);
      for(const row of group){
        const p=row.id==null?null:db.pessoas[row.id],a=start+(end-start)*row.index/2**g,b=start+(end-start)*(row.index+1)/2**g,mid=(a+b)/2,ri=r0+(g-1)*step,ro=r0+g*step;
        const [x1,y1]=point(ri,a),[x2,y2]=point(ro,a),[x3,y3]=point(ro,b),[x4,y4]=point(ri,b);
        const repeated=p&&(seen.get(p.id)||0)>1,fill=!p?'var(--paper)':p.restrita?'var(--line)':p.sex==='F'?'#a86d88':p.sex==='M'?'#527d9b':'#7b8b81';
        const sector=svgEl('path',{d:'M '+x1+' '+y1+' L '+x2+' '+y2+' A '+ro+' '+ro+' 0 0 1 '+x3+' '+y3+' L '+x4+' '+y4+' A '+ri+' '+ri+' 0 0 0 '+x1+' '+y1+' Z',fill,'fill-opacity':p?.restrita?0.65:p?0.25:1,stroke:repeated?'#b7791f':'var(--line)','stroke-width':repeated?2:1});
        const label=p?p.name:row.cycle?'Ciclo a revisar':'Não registrado';sector.append(svgEl('title',{},label+(repeated?' · ancestral repetido':'')));
        if(p&&!p.restrita){const aEl=svgEl('a',{href:ficha(p.id),'aria-label':label});aEl.append(sector);svg.append(aEl)}else svg.append(sector);
        const [tx,ty]=point((ri+ro)/2,mid),arc=(b-a)*Math.PI/180*(ri+ro)/2;
        if(p&&arc>17){const limit=Math.max(5,Math.floor(step/5)),short=p.name.length>limit?p.name.slice(0,limit-1)+'…':p.name;let rot=mid;if(rot<-90)rot+=180;svg.append(svgEl('text',{x:tx,y:ty,transform:'rotate('+rot+' '+tx+' '+ty+')','text-anchor':'middle','dominant-baseline':'middle','font-size':Math.min(11,arc*.55),fill:'var(--ink)','pointer-events':'none'},short))}
        const li=make('li');if(p&&!p.restrita)li.append(link(p.name,ficha(p.id)));else li.textContent=label;if(repeated)li.append(document.createTextNode(' · ancestral repetido'));ul.append(li);
      }
    }
    $('tree-classic-link').href='./familiasousa/?ego='+encodeURIComponent(fanRoot);$('leque-grafico').replaceChildren(svg);$('leque-resumo').textContent=root.name+' · '+rows.filter(r=>r.g>0&&r.id!=null).length+' posições conhecidas · '+[...seen.values()].filter(n=>n>1).length+' ancestrais repetidos.';
  }
  $('nome-leque').disabled=false;autocomplete($('nome-leque'),$('hits-leque'),()=>db,id=>setFanRoot(id,true));
  $('prof-leque').onchange=renderFan;$('leque-reinaldo').onclick=()=>setFanRoot('0',true);
  const [fanRoute,fanId]=location.hash.slice(1).split('/');setFanRoot(fanRoute==='leque'&&fanId?decodificar(fanId):'0');
  $('busca-inicio').disabled=false;autocomplete($('busca-inicio'),$('hits-inicio'),()=>db,id=>location.hash=ficha(id));
  ['a','b'].forEach((k,i)=>{const input=$('nome-'+k);input.oninput=()=>{selecionados[i]=null;$('calcular').disabled=true;limparCalculo();};autocomplete(input,$('hits-'+k),()=>db,id=>{limparCalculo();choose(i,db.pessoas[id]);});});
  $('comparar').onsubmit=comparar;$('mais-caminhos').onclick=()=>{if(worker){$('mais-caminhos').hidden=true;worker.postMessage({next:true});}};
  meses.forEach((m,i)=>op($('mes'),i+1,m));$('mes').value=new Date().getMonth()+1;$('mes').onchange=$('tipo-calendario').onchange=()=>pintarCalendario();await carregarCalendario();pintarCalendario();
  function moverMes(delta){const d=new Date(anoCalendario,+$('mes').value-1+delta,1);anoCalendario=d.getFullYear();$('mes').value=d.getMonth()+1;pintarCalendario();}
  $('mes-antes').onclick=()=>moverMes(-1);$('mes-depois').onclick=()=>moverMes(1);
  eventos=[];for(const p of lista){if(p.birthYear)eventos.push({id:p.id,ano:p.birthYear,tipo:'Nascimento',data:p.dataNascimento});if(p.deathYear)eventos.push({id:p.id,ano:p.deathYear,tipo:'Falecimento'});}
  eventos.push({id:'0',ano:1840,tipo:'Batismo',data:'1840-07-19'});
  const severino=lista.filter(p=>p.name==='Severino Saraiva de Sousa'&&p.birthYear===1911);
  if(severino.length===1)eventos.push({id:severino[0].id,ano:1931,tipo:'Casamento',rotulo:'Casamento com Maria de Sousa Lima',data:'1931-11-08'});
  eventos.sort((a,b)=>a.ano-b.ano||(a.data||'').localeCompare(b.data||''));op($('periodo'),'','Todos os períodos');
  for(const d of new Set(eventos.map(e=>Math.floor(e.ano/10)*10)))op($('periodo'),d,d+' a '+(d+9));
  $('periodo').onchange=$('tipo-evento').onchange=pintarEventos;pintarEventos();$('grupo').onchange=pintarEstat;pintarEstat();
  $('status').hidden=true;rota();
}catch(e){$('status').textContent='O cadastro não carregou. Atualize a página para tentar de novo.';console.error(e);}

let partida=0;
function jogar(){
  const versao=++partida,mesa=$('pares'),mensagem=$('jogo-status');let primeira=null,bloqueada=false,total=0;
  const cartas=[...fotos.slice(0,3),...fotos.slice(0,3)];
  for(let i=cartas.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[cartas[i],cartas[j]]=[cartas[j],cartas[i]];}
  mesa.replaceChildren();mensagem.textContent='Escolha a primeira carta.';
  cartas.forEach((n,i)=>{
    const b=make('button');const img=make('img');img.src=photoURL(photoById(n));img.alt=photoById(n).title;
    const cobrir=()=>{b.replaceChildren(make('span',String(i+1)));b.setAttribute('aria-label','Virar carta '+(i+1));};
    cobrir();b.onclick=()=>{
      if(bloqueada||b.disabled||primeira?.b===b)return;
      b.replaceChildren(img);b.setAttribute('aria-label','Carta '+(i+1)+', '+photoById(n).title);
      if(!primeira){primeira={n,b,cobrir};mensagem.textContent='Agora escolha outra carta.';return;}
      const outra=primeira;primeira=null;
      if(outra.n===n){outra.b.disabled=b.disabled=true;total++;mensagem.textContent=total===3?'Você encontrou os três pares!':'Um par encontrado! Escolha mais duas cartas.';}
      else{mensagem.textContent='As fotos são diferentes. Tente outro par.';bloqueada=true;setTimeout(()=>{if(partida!==versao)return;outra.cobrir();cobrir();bloqueada=false;},1500);}
    };mesa.append(b);
  });
}
$('jogo').addEventListener('toggle',()=>{if($('jogo').open&&!partida)jogar();});$('reiniciar').onclick=jogar;

