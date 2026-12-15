'use strict';
/* PDF A4 nativo, sem biblioteca externa, sem impressão do navegador ou rede.
   Fontes padrão PDF com WinAnsi; o usuário pode usar a prévia HTML para Unicode fora dessa codificação. */
const AtlasReportsPDF=(()=>{
 const W=595.28,H=841.89,M=41,R=W-M,B=55,T=H-102,CW=R-M;
 const ink='#24322e',green='#2d645c',muted='#596861',bord='#cdd6d0',pale='#f5f7f4',white='#ffffff';
 const encMap=new Map([...Array.from({length:256},(_,i)=>[String.fromCharCode(i),i]),...Object.entries({'€':128,'‚':130,'ƒ':131,'„':132,'…':133,'†':134,'‡':135,'ˆ':136,'‰':137,'Š':138,'‹':139,'Œ':140,'Ž':142,'‘':145,'’':146,'“':147,'”':148,'•':149,'–':150,'—':151,'˜':152,'™':153,'š':154,'›':155,'œ':156,'ž':158,'Ÿ':159})]);
 function bytes(s){return Uint8Array.from(s,c=>c.charCodeAt(0))}
 function cps(s){return [...String(s??'').normalize('NFC').replace(/[\t\r\n]+/g,' ')].map(c=>{const v=encMap.get(c);if(v===undefined)throw Error('O nome ou texto contém caracteres que o PDF nativo não suporta. Use a prévia HTML para imprimir sem perder caracteres.');return v})}
 function literal(s){return '('+cps(s).map(v=>v===40||v===41||v===92?'\\'+String.fromCharCode(v):v<32||v>126?'\\'+v.toString(8).padStart(3,'0'):String.fromCharCode(v)).join('')+')'}
 const f=n=>Number(n.toFixed(2)),col=h=>[1,3,5].map(i=>f(parseInt(h.slice(i,i+2),16)/255)).join(' ');
 const fonts={regular:'F1',bold:'F2',display:'F3'};
 function create(m,brand,opts={}){
  if(!brand?.logo||!brand.widths)throw Error('Identidade visual do PDF indisponível.');
  const generated=opts.generated||new Date().toLocaleDateString('pt-BR'),root=m.root.name,title=m.type==='intake'?(root?'Em busca das raízes de '+root:'Em busca das suas raízes'):m.type==='gift'?'Raízes de '+root:({'profile':'Ficha genealógica','ancestors':'Árvore de ascendência','descendants':'Árvore de descendência','audit':'Caderno de revisão genealógica'})[m.type]||'História familiar';
  const pages=[];let p,y,chapter;
  const codes=new Map(m.persons.map((p,i)=>[p.id,'R'+String(i+1).padStart(3,'0')]));
  const code=p=>codes.get(p.id)||'';
  const width=(s,size,font='regular')=>cps(s).reduce((a,v)=>a+(brand.widths[font][v]||500)*size/1000,0);
  function wrap(s,w,size=10.5,font='regular'){
   const out=[];let line='';for(let word of String(s??'').split(/\s+/).filter(Boolean)){
    if(line&&width(line+' '+word,size,font)<=w){line+=' '+word;continue}
    if(line){out.push(line);line=''}
    while(width(word,size,font)>w&&word.length>1){let n=1;while(n<word.length&&width(word.slice(0,n+1),size,font)<=w)n++;out.push(word.slice(0,n));word=word.slice(n)}
    line=word;
   }if(line)out.push(line);return out.length?out:[''];
  }
  function cmd(s){p.commands.push(s)}
  function text(x,t,s,size=10.5,font='regular',color=ink){cmd('BT /'+fonts[font]+' '+f(size)+' Tf '+col(color)+' rg 1 0 0 1 '+f(x)+' '+f(t)+' Tm '+literal(s)+' Tj ET')}
  function right(x,t,s,size=9,font='regular',color=muted){text(x-width(s,size,font),t,s,size,font,color)}
  function line(x,t,x2,t2,color=bord,weight=.65){cmd(col(color)+' RG '+f(weight)+' w '+f(x)+' '+f(t)+' m '+f(x2)+' '+f(t2)+' l S')}
  function rect(x,t,w,h,fill=white,stroke=bord){cmd(col(fill)+' rg '+col(stroke)+' RG .6 w '+[x,t,w,h].map(f).join(' ')+' re B')}
  function block(s,x=M,top=y,w=CW,size=10.5,font='regular',color=ink,leading=size*1.34){for(const a of wrap(s,w,size,font)){text(x,top,a,size,font,color);top-=leading}return top}
  function newPage(next){chapter=next;p={commands:[],fields:[],chapter};pages.push(p);y=T}
  function ensure(h,next=chapter){if(y-h<B)newPage(next)}
  function heading(s,sub=''){const lines=wrap(s,CW,23,'display');ensure(lines.length*27+24);for(const a of lines){text(M,y,a,23,'display',green);y-=27}if(sub)y=block(sub,M,y,CW,10,'regular',muted)-5;y-=7}
  function smallTitle(s){ensure(31);y=block(s,M,y,CW,13,'bold',green)-6}
  function para(s,size=10.5){const ls=wrap(s,CW,size);for(const a of ls){ensure(size*1.5);text(M,y,a,size);y-=size*1.34}y-=7}
  function event(e){return e?.length?e.map(x=>[x.date,x.place].filter(Boolean).join(' · ')||'Registrado').join(' / '):'Não informado'}
  function life(p){const yr=e=>(e||[]).flatMap(x=>x.date?.match(/\b\d{4}\b/g)||[]).join('/'),birth=yr(p.birth),death=yr(p.death)||yr(p.burial);return birth||death?(birth||'?')+' - '+(death||(p.dead?'?':'sem óbito')):p.dead?'Falecimento registrado':'Sem óbito registrado'}
  function compactDate(value){
   const months=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
   const lookup={january:'jan',february:'fev',march:'mar',april:'abr',may:'mai',june:'jun',july:'jul',august:'ago',september:'set',october:'out',november:'nov',december:'dez',feb:'fev',apr:'abr',aug:'ago',sep:'set',oct:'out',dec:'dez'};
   return String(value||'').replace(/\b(\d{1,2})(?:\s+de)?\s+([a-zç]+)(?:\s+de)?\s+(\d{4})\b/gi,(original,d,m,a)=>{
    const month=m.toLowerCase(),i=months.indexOf(lookup[month]||month.slice(0,3));
    return i>=0&&+d>=1&&+d<=31?d.padStart(2,'0')+'/'+String(i+1).padStart(2,'0')+'/'+a:original;
   });
  }
  function cardData(p,w){
   const lines=wrap(p.name,w-16,10.4,'bold').map(s=>({s,size:10.4,font:'bold',color:ink,leading:12.4}));
   const add=(s)=>wrap(s,w-16,9.2).forEach(a=>lines.push({s:a,size:9.2,font:'regular',color:muted,leading:11.2}));
   const events=(label,items,missing)=>{
    if(!items?.length){add(label+': '+missing);return}
    for(const e of items){
     add(label+': '+(compactDate(e.date)||'data não informada'));
     add(e.place||'Local não informado');
    }
   };
   events('Nasc.',p.birth,'não informado');
   events('Óbito',p.death,p.dead?'data não informada':'sem registro');
   if(!p.death?.length&&p.burial?.length)events('Sep.',p.burial,'não informado');
   return lines;
  }
  function treePanel(layout,caption,up){
   const rows=layout.layers,gap=10,unit=(CW+gap)/layout.slots;
   const nodeWidth=(z,j)=>Math.min(j===0?240:232,z.span*unit-gap);
   const heights=rows.map((r,j)=>Math.max(56,...r.map(z=>{const w=nodeWidth(z,j);return 15+cardData(z.p,w).reduce((n,l)=>n+l.leading,0)+12})));
   const head=wrap(caption,CW,15,'bold').length*18+14,total=head+heights.reduce((a,b)=>a+b,0)+(rows.length-1)*24+10,section=up?'Ascendência':'Descendência';
   if(total>H-160)throw Error('Nome ou árvore muito extensa para uma página A4; reduza o recorte ou use a prévia HTML.');
   ensure(total,section);y=block(caption,M,y,CW,15,'bold',green)-6;
   const boxes=[],order=rows.map((_,j)=>j);if(up)order.reverse();
   for(const j of order){
    boxes[j]=rows[j].map(z=>{const w=nodeWidth(z,j),center=M+(z.start+z.span/2)*unit-gap/2;return {...z,x:center-w/2,t:y-heights[j],w,h:heights[j]}});
    y-=heights[j]+24;
   }
   // Desenha ligações entre gerações depois que todas as coordenadas foram calculadas.
   for(let j=1;j<boxes.length;j++)for(const b of boxes[j]){
    const a=boxes[j-1][b.parent];if(!a)continue;
    const ax=a.x+a.w/2,bx=b.x+b.w/2,ay=up?a.t+a.h:a.t,by=up?b.t:b.t+b.h,mid=(ay+by)/2;
    line(ax,ay,ax,mid);line(ax,mid,bx,mid);line(bx,mid,bx,by);
   }
   for(const j of order)for(const b of boxes[j]){rect(b.x,b.t,b.w,b.h,j===0?pale:white);let ty=b.t+b.h-14;for(const l of cardData(b.p,b.w)){text(b.x+8,ty,l.s,l.size,l.font,l.color);ty-=l.leading}text(b.x+8,b.t+7,code(b.p),7.5,'regular',muted)}
   y+=8;
   const special=rows.flat().filter(z=>z.via&&!/Filiação registrada; natureza não especificada/.test(z.via));
   for(const z of special){const short=z.via.split(' · ').at(-1);const ls=wrap(code(z.p)+' · '+short,CW,9);for(const a of ls){ensure(13,section);text(M,y,a,9,'regular',muted);y-=12}}
   y-=6;
  }
  function panel(panel,index){
   const rows=panel.columns.map(a=>a.slice());while(rows.length>1&&!rows.at(-1).length)rows.pop();
   const slots=2**(rows.length-1),layers=rows.map((r,j)=>r.map(z=>({...z,start:z.slot*slots/2**j,span:slots/2**j,parent:j?rows[j-1].findIndex(x=>x.slot===Math.floor(z.slot/2)):-1})));
   treePanel({slots,layers},index?'Ramo de '+rows[0][0].p.name:'Pais e avós',true);
  }
  function group(name,marriages,children,section){
   const titleLines=wrap(name,CW,12,'bold'),mar=marriages?.length?wrap('Casamento: '+marriages.join(' / '),CW,9.5):[];
   const childRows=children.length?children.map(z=>({lines:wrap(z.p.name+' ('+code(z.p)+')'+(z.via&&!/Filiação registrada; natureza não especificada/.test(z.via)?' · '+z.via:''),CW-122,10.3),years:life(z.p)})):[{lines:['Sem filhos incluídos neste recorte.'],years:''}];
   let pos=0;while(pos<childRows.length){
    const need=titleLines.length*15+mar.length*13+35+Math.max(childRows[pos].lines.length*13,wrap(childRows[pos].years,112,9).length*11,13);if(need>H-160)throw Error('Grupo familiar muito extenso para o PDF nativo; use a prévia HTML.');ensure(need,section);
    line(M,y+7,R,y+7);y-=7;for(const s of titleLines){text(M,y,s,12,'bold');y-=15}if(pos) {text(M,y,'Continuação',9,'regular',muted);y-=13}
    else for(const s of mar){text(M,y,s,9.5,'regular',muted);y-=13}
    y-=3;
    while(pos<childRows.length){
     const a=childRows[pos],yh=Math.max(a.lines.length*13,wrap(a.years,112,9).length*11)+3;if(y-yh<B)break;
     let ty=y;for(const s of a.lines){text(M+7,ty,s,10.3);ty-=13}block(a.years,R-112,y,112,9,'regular',muted,11);y-=yh;pos++;
    }
    y-=12;if(pos<childRows.length)newPage(section);
   }
  }
  function table(){
   newPage('Índice de pessoas');heading('Pessoas do recorte','Use a referência R001, R002... ao enviar uma correção.');
   const widths=[169,172,CW-341],xs=[M,M+169,M+341];
   function th(){rect(M,y-24,CW,24,pale,pale);['Pessoa / referência','Nascimento','Falecimento / sepultamento'].forEach((s,i)=>text(xs[i]+5,y-15,s,9,'bold',green));y-=34}
   th();
   for(const a of m.persons){
    const cells=[wrap(a.name,widths[0]-12,10.4,'bold'),wrap(event(a.birth),widths[1]-12,10.2),wrap(a.death.length?event(a.death):a.burial.length?event(a.burial):a.dead?'Falecimento registrado':'Sem óbito registrado',widths[2]-12,10.2)];
    cells[0].push(code(a));const h=Math.max(...cells.map(c=>c.length))*13+9;
    if(h>H-185)throw Error('Registro documental extenso para o PDF nativo; use a prévia HTML.');
    if(y-h<B){newPage('Índice de pessoas');heading('Pessoas do recorte · continuação');th()}
    cells.forEach((ls,j)=>ls.forEach((s,i)=>text(xs[j]+5,y-i*13,s,j===0&&i===ls.length-1?8:10.2,j===0&&i<ls.length-1?'bold':'regular',j===0&&i===ls.length-1?muted:ink)));
    y-=h;line(M,y+5,R,y+5);
   }
  }
  function field(label,name,x,top,w,h,flags=0){
   text(x,top,label,9.5,'bold',green);const bottom=top-8-h;rect(x,bottom,w,h,white,bord);p.fields.push({name,x,y:bottom,w,h,flags});return bottom;
  }
  function formPage(second){
   newPage('Colaboração familiar');heading(second?'Novos familiares':'Correções e complementos','Preencha no leitor de PDF ou imprima e escreva à mão.');
   para('Salve uma cópia do PDF preenchido e devolva pelo mesmo canal. Se preferir papel, devolva apenas estas páginas. Envie documentos e fotografias separadamente.',10.5);
   para('Álbum de '+root+' · '+generated,10);
   if(!second){
    field('Seu nome (opcional)','colaborador',M,y,CW*.58-7,24);field('Contato (opcional)','contato',M+CW*.58,y,CW*.42,24);y-=51;
    for(let i=1;i<=2;i++){
     smallTitle('Correção '+i);field('Pessoa / referência no índice','c'+i+'_pessoa',M,y,CW,25);y-=49;
     field('Informação correta (nome, data, local ou parentesco)','c'+i+'_correcao',M,y,CW,52,4096);y-=76;
     field('Fonte ou como você soube (documento, familiar, lembrança)','c'+i+'_fonte',M,y,CW,30,4096);y-=56;
    }
   }else{
    for(let i=1;i<=2;i++){
     smallTitle('Novo familiar '+i);field('Nome completo','n'+i+'_nome',M,y,CW,24);y-=46;
     field('Parentesco e nome da pessoa já conhecida','n'+i+'_vinculo',M,y,CW,30,4096);y-=52;
     field('Nascimento (data e local)','n'+i+'_nascimento',M,y,CW/2-6,33,4096);field('Falecimento (se conhecido)','n'+i+'_falecimento',M+CW/2+6,y,CW/2-6,33,4096);y-=55;
     field('Pais, cônjuge, filhos ou fonte','n'+i+'_outros',M,y,CW,43,4096);y-=66;
    }
   }
   ensure(25,'Colaboração familiar');para('Inclua apenas dados de terceiros que esteja autorizado(a) a compartilhar. A publicação de informações é uma decisão separada da revisão privada.',9.5);
  }
  function intake(){
   const half=CW/2-6,gap=10,quarter=(CW-3*gap)/4;
   newPage('Suas raízes');heading(title,'Pesquisa de parentesco · colaboração familiar');
   para('Obrigada por entrar em contato com o Endogamia Barbalhense! Ainda não identificamos como sua família se conecta ao nosso acervo. Vamos descobrir essa história juntos.');
   para('Preencha apenas o que souber. Não é necessário conhecer todas as datas. Deixe em branco o que for desconhecido; apelidos e locais aproximados também ajudam.');
   smallTitle('Sua árvore de ascendência');
   const top=y-8,grandY=top-14,parentsY=grandY-85,selfY=parentsY-85;
   const xs=Array.from({length:4},(_,i)=>M+i*(quarter+gap)),px=[M,M+half+12],sw=CW*.70,sx=M+(CW-sw)/2;
   const grandLabels=['Avô paterno','Avó paterna','Avô materno','Avó materna'],grandIds=['avo_paterno','ava_paterna','avo_materno','ava_materna'];
   // Ascendência ascendente: avós acima, pais no meio e colaborador abaixo.
   const connect=(x1,y1,x2,y2)=>{const mid=(y1+y2)/2;line(x1,y1,x1,mid);line(x1,mid,x2,mid);line(x2,mid,x2,y2)};
   for(let i=0;i<4;i++)connect(xs[i]+quarter/2,grandY-8-46,px[Math.floor(i/2)]+half/2,parentsY+8);
   for(let i=0;i<2;i++)connect(px[i]+half/2,parentsY-8-46,sx+sw/2,selfY+8);
   for(let i=0;i<4;i++)field(grandLabels[i],grandIds[i]+'_nome',xs[i],grandY,quarter,46,4096);
   field('Pai','pai_nome',px[0],parentsY,half,46,4096);field('Mãe','mae_nome',px[1],parentsY,half,46,4096);
   field('Você · nome completo','proprio_nome',sx,selfY,sw,36,4096);
   y=selfY-64;
   field('Seu ano ou data de nascimento (opcional)','proprio_nascimento',M,y,half,28);field('Cidade / estado onde nasceu','proprio_local',M+half+12,y,half,28);y-=55;
   para('Você pode preencher no próprio PDF ou imprimir. Ao terminar, salve uma cópia e devolva pelo mesmo canal. As próximas páginas ajudam a detalhar os nomes acima.',10);

   newPage('Datas e lugares');heading('Conhecendo sua família','Complementos sobre os pais e avós da primeira página.');
   para('Para cada pessoa, informe o que souber. Se não lembrar o dia ou ano exato, anote uma época aproximada. Deixe o falecimento em branco quando não se aplicar ou for desconhecido.',10.5);
   const labels=['Pai','Mãe','Avô paterno','Avó paterna','Avô materno','Avó materna'],ids=['pai','mae',...grandIds];
   for(let i=0;i<labels.length;i++){
    smallTitle(labels[i]);
    field('Nascimento (data e local)',ids[i]+'_nascimento',M,y,half,42,4096);
    field('Falecimento (data e local, se houver)',ids[i]+'_falecimento',M+half+12,y,half,42,4096);
    y-=71;
   }

   newPage('Pistas de parentesco');heading('O que mais você lembra?','Cada pequena informação pode ajudar a encontrar a família.');
   para('Sobrenomes, apelidos, cidades, sítios, povoados, nomes de tios, bisavós e outros parentes podem revelar uma ligação. Se reconhecer alguém no site, escreva o nome ou link.');
   field('Outros familiares: nome, parentesco e lugar onde viveram','outros_parentes',M,y,CW,92,4096);y-=119;
   field('Onde sua família vivia? (cidade, bairro, sítio ou comunidade)','lugares',M,y,CW,58,4096);y-=83;
   field('Histórias, apelidos, casamentos ou possíveis parentes em Barbalha','historias',M,y,CW,78,4096);y-=102;
   field('Documentos, fotografias ou IDs FamilySearch que você conhece','fontes',M,y,CW,54,4096);y-=76;
   field('Contato para retorno (opcional)','contato',M,y,CW,25);y-=52;
   para('Envie fotografias e documentos separadamente, caso queira. Compartilhe somente informações que esteja autorizado(a) a fornecer. Os dados recebidos serão usados para pesquisa e conferência; informações de pessoas vivas não serão publicadas no site.',9.5);
  }
  if(m.type==='intake')intake();else{
  newPage('Apresentação');heading(title,m.type==='gift'?'História familiar · edição para conferência':root);
  if(m.type==='gift')para('Um presente para você, em agradecimento pela colaboração com a memória das famílias de Barbalha. Confira os dados e ajude-nos a completar esta história.');
  para(m.persons.length+' pessoas no recorte'+(['gift','ancestors','descendants'].includes(m.type)?' · até '+m.depth+' gerações':'')+' · '+generated,10);
  if(['gift','profile'].includes(m.type)){smallTitle('Dados de '+root);para('Nascimento: '+event(m.root.birth));para('Falecimento: '+(m.root.dead?event(m.root.death.length?m.root.death:m.root.burial):'Sem óbito registrado'));if(m.type==='profile'){para('Sepultamento: '+event(m.root.burial));para('Sexo registrado: '+(m.root.sex||'Não informado'));}}
  m.ancestry.forEach((panelData,i)=>{panel(panelData,i);if(i===0&&m.type==='gift'){
    if(m.intro){smallTitle('Sua ligação familiar');para(m.intro)}
    if(m.form!==false){smallTitle('Como colaborar');para('No final do álbum estão as páginas para corrigir registros ou acrescentar parentes. Você pode preenchê-las no próprio PDF, salvar uma cópia e devolvê-la pelo mesmo canal.');}
   }});
  if(m.ancestry.length){ensure(42,'Ascendência');para('Na ascendência, pais e avós ficam acima da pessoa de referência. Datas parciais e locais desconhecidos permanecem como registrados; dia e mês não são estimados. Lacunas indicam pessoas não identificadas ou não incluídas.',9.5)}
  if(m.descendants.length){
   newPage('Descendência');heading('Ramos de descendência','O indivíduo aparece acima; filhos e netos ficam nas gerações abaixo.');
   if(m.descendantLayout?.length)m.descendantLayout.forEach((d,i)=>treePanel(d,(i?'Ramo de ':'Descendência de ')+d.layers[0][0].p.name+(d.part?' · continuação':''),false));
   else for(const d of m.descendants)group('Geração '+(d.level+1)+' · '+d.p.name,[],d.children,'Descendência');
   para('Famílias extensas continuam em outros painéis, mantendo as referências das pessoas.',9.5);
  }
  if(m.families.length){newPage('Grupos familiares');heading('Grupos familiares','Pais, cônjuges e filhos registrados neste recorte.');for(const g of m.families)group(g.parents.map(a=>a.name+' ('+code(a)+')').join(' e ')||'Grupo familiar',g.marriages,g.children,'Grupos familiares')}
  if(m.type==='gift')table();
  if(m.reviewed||m.warnings.length||m.hidden||m.type==='gift'||m.type==='profile'){
   ensure(110,'Conferência');heading('Para conferir','As informações refletem os registros consultados; não constituem prova documental.');
   if(m.reviewed&&!m.alerts.length)para('Nenhum alerta automático incluído para esta pessoa. Isso não comprova que todos os dados estejam corretos.');
   for(const a of m.alerts){smallTitle(a.type+(a.level?' · '+a.level:''));para(a.desc||'')}
   for(const s of m.warnings)para(s);
   if(m.hidden)para('Há pessoas omitidas por privacidade; os vínculos não foram reconstruídos artificialmente.');
   para('A falta de registro de falecimento não comprova que a pessoa esteja viva. Verifique as informações antes de enviar correções.',10);
  }
  if(m.form!==false){formPage(false);formPage(true);}
  }
  // PDF object table / byte offsets, fonts, image and blank interactive text fields.
  const objs=[null],add=b=>{objs.push(b);return objs.length-1},set=(id,b)=>{objs[id]=b},catalog=add(''),pagesObj=add(''),acro=add('');
  const stream=(dict,raw)=>{const a=typeof raw==='string'?bytes(raw):raw,pre=bytes('<< '+dict+' /Length '+a.length+' >>\nstream\n'),post=bytes('\nendstream'),out=new Uint8Array(pre.length+a.length+post.length);out.set(pre);out.set(a,pre.length);out.set(post,pre.length+a.length);return out};
  const decode=b64=>typeof atob==='function'?bytes(atob(b64)):new Uint8Array(Buffer.from(b64,'base64'));
  const fs=['regular','bold','display'].map(key=>{
   const d=brand.fontData[key],raw=decode(d.data),file=add(stream('/Length1 '+raw.length,raw)),descriptor=add('<< /Type /FontDescriptor /FontName /'+d.name+' /Flags '+d.flags+' /FontBBox ['+d.bbox.join(' ')+'] /ItalicAngle 0 /Ascent '+d.ascent+' /Descent '+d.descent+' /CapHeight '+d.capHeight+' /StemV '+(key==='bold'?120:80)+' /FontFile2 '+file+' 0 R >>');
   return add('<< /Type /Font /Subtype /TrueType /BaseFont /'+d.name+' /Encoding /WinAnsiEncoding /FirstChar 32 /LastChar 255 /Widths ['+brand.widths[key].slice(32).join(' ')+'] /FontDescriptor '+descriptor+' 0 R >>');
  });
  const raw=typeof atob==='function'?bytes(atob(brand.logo)):new Uint8Array(Buffer.from(brand.logo,'base64'));
  const logo=add(stream('/Type /XObject /Subtype /Image /Width '+brand.width+' /Height '+brand.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode',raw));
  const fields=[],pageIds=[];
  pages.forEach((page,i)=>{
   p=page;
   cmd('q 32 0 0 32 '+M+' '+f(H-67)+' cm /Logo Do Q');
   text(M+41,H-48,'ENDOGAMIA BARBALHENSE',11,'bold',green);text(M+41,H-62,'História e memória familiar',8.5,'regular',muted);
   right(R,H-48,page.chapter,9,'bold',muted);line(M,H-78,R,H-78);
   line(M,41,R,41);text(M,27,m.include?'USO FAMILIAR PRIVADO':'RECORTE DE FALECIDOS',8,'bold',green);text(M,15,'endogamiabarbalhense.com.br',8,'regular',muted);
   right(R,27,(i+1)+' / '+pages.length,9,'bold',green);
   const pageId=add(''),content=add(stream('',page.commands.join('\n'))),annots=[];
   for(const q of page.fields){
    const ap=add(stream('/Type /XObject /Subtype /Form /BBox [0 0 '+f(q.w)+' '+f(q.h)+'] /Resources << >>',col(white)+' rg '+col(bord)+' RG .6 w 0 0 '+f(q.w)+' '+f(q.h)+' re B'));
    const id=add('<< /Type /Annot /Subtype /Widget /FT /Tx /T '+literal(q.name)+' /V () /DV () /F 4 /Ff '+q.flags+' /P '+pageId+' 0 R /Rect ['+[q.x,q.y,q.x+q.w,q.y+q.h].map(f).join(' ')+'] /DA (/Helv 10 Tf 0 g) /MK << /BG [1 1 1] /BC [0.8 0.84 0.81] >> /BS << /W 0.6 /S /S >> /AP << /N '+ap+' 0 R >> >>');
    annots.push(id);fields.push(id);
   }
   set(pageId,'<< /Type /Page /Parent '+pagesObj+' 0 R /MediaBox [0 0 '+W+' '+H+'] /Resources << /Font << /F1 '+fs[0]+' 0 R /F2 '+fs[1]+' 0 R /F3 '+fs[2]+' 0 R >> /XObject << /Logo '+logo+' 0 R >> >> /Contents '+content+' 0 R'+(annots.length?' /Annots ['+annots.map(x=>x+' 0 R').join(' ')+']':'')+' >>');pageIds.push(pageId);
  });
  set(pagesObj,'<< /Type /Pages /Count '+pageIds.length+' /Kids ['+pageIds.map(x=>x+' 0 R').join(' ')+'] >>');
  set(acro,'<< /Fields ['+fields.map(x=>x+' 0 R').join(' ')+'] /DR << /Font << /Helv '+fs[0]+' 0 R >> >> /DA (/Helv 10 Tf 0 g) /NeedAppearances false >>');
  set(catalog,'<< /Type /Catalog /Pages '+pagesObj+' 0 R'+(fields.length?' /AcroForm '+acro+' 0 R':'')+' >>');
  const info=add('<< /Title '+literal(title)+' /Author (Endogamia Barbalhense) >>'),chunks=[],offsets=[0];let count=0;
  const push=v=>{const a=typeof v==='string'?bytes(v):v;chunks.push(a);count+=a.length};
  push('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n');for(let i=1;i<objs.length;i++){offsets[i]=count;push(i+' 0 obj\n');push(objs[i]);push('\nendobj\n')}
  const xref=count;push('xref\n0 '+objs.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+objs.length+' /Root '+catalog+' 0 R /Info '+info+' 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
  const result=new Uint8Array(count);let at=0;for(const a of chunks){result.set(a,at);at+=a.length}return result;
 }
 function createIntake(name,brand,opts={}){return create({type:'intake',root:{name:String(name??'').trim()},persons:[],include:true},brand,opts)}
 return {create,createIntake};
})();
if(typeof module!=='undefined')module.exports=AtlasReportsPDF;
