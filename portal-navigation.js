/* Navegação do portal. Não controla o motor genealógico. */
(()=>{
  const body=document.body, header=document.querySelector('.eb-header'), mobile=document.querySelector('.eb-mobile-nav');
  if(!header||!mobile)return;
  // Um único service worker para todas as páginas, sem alternar a URL de registro.
  if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{});
  const more=mobile.querySelector('details'), chrome=[header,mobile];
  const onDossies=location.pathname.startsWith('/dossies/');
  if(!onDossies){
    if(!document.querySelector('link[rel="manifest"]')){const l=document.createElement('link');l.rel='manifest';l.href='/manifest.webmanifest';document.head.append(l)}
    // "Meu ramo" virou "Encontre seu ramo"; o endereço antigo continua valendo.
    for(const a of document.querySelectorAll('a[href$="#meu-ramo"]')){const s=a.querySelector('span');if(s&&s.textContent.trim()==='Meu ramo')s.textContent='Encontre seu ramo'}
    for(const a of document.querySelectorAll('.eb-footer-actions a')){try{if(new URL(a.href,location.href).pathname.replace(/\/+$/,'')==='/nta')a.textContent='Ferramentas NTA — projeto irmão →'}catch{}}
    // Apoio: só a chave e o botão de copiar, sem valores nem pedido.
    if(!document.querySelector('.eb-support')){const about=document.querySelector('.eb-footer-about');if(about){const d=document.createElement('details');d.className='eb-support';d.id='apoio-projeto';d.innerHTML='<summary>☕ Gostou? Apoie o projeto.</summary><div class="eb-support-body"><p>Cada ficha deste acervo nasceu de horas folheando livro paroquial, conferindo termo e desfazendo homônimo. Tudo fica aberto para quem procura a própria história — sem cadastro, sem paywall, sem pressa. Se o Endogamia Barbalhense te ajudou a encontrar um antepassado ou a entender de onde você veio, você pode retribuir apoiando o projeto pelo Pix <code class="eb-support-key">aojotronasi@gmail.com</code>. É um gesto livre, no seu tempo e do seu tamanho. E se não der, use do mesmo jeito: o acervo é para ser usado.</p></div>';about.append(d)}}
    const supportBody=document.querySelector('.eb-support-body');
    if(supportBody&&!supportBody.querySelector('[data-copy-pix]')){
      const key='aojotronasi@gmail.com';
      const extra=document.createElement('div');
      extra.innerHTML='<p><button type="button" class="eb-copy-pix" data-copy-pix>Copiar chave Pix</button> <span role="status" data-pix-feedback></span></p>';
      supportBody.append(extra);
      extra.querySelector('[data-copy-pix]').addEventListener('click',async()=>{
        const fb=extra.querySelector('[data-pix-feedback]');
        try{await navigator.clipboard.writeText(key);fb.textContent='Chave copiada. Obrigado!'}
        catch{fb.textContent='Copie a chave: '+key}
      });
    }
    // Como citar na página da pessoa, com o ID visível.
    const personMatch=location.pathname.match(/^\/pessoas\/([^/]+)\/$/);
    const ld=document.querySelector('script[type="application/ld+json"]');
    if(personMatch&&ld){
      try{
        const data=JSON.parse(ld.textContent);
        if(data['@type']==='Person'){
          fetch('/data/pessoas-slugs.json').then(r=>r.ok?r.json():null).then(map=>{
            const id=map?Object.keys(map).find(k=>map[k]===personMatch[1]):null;
            const main=document.querySelector('main.seo-main')||document.querySelector('main');
            const lede=main?.querySelector('.seo-lede');
            if(!main||main.querySelector('[data-cite-person]'))return;
            const years=[data.birthDate,data.deathDate].map(v=>String(v||'').slice(0,4)).filter(Boolean).join('–');
            const box=document.createElement('p');box.className='eb-cite-box';
            if(id)box.append(Object.assign(document.createElement('span'),{textContent:'ID '+id+' · '}));
            const btn=document.createElement('button');btn.type='button';btn.className='eb-copy-pix';btn.dataset.citePerson='';btn.textContent='Como citar';
            const fb=document.createElement('span');fb.setAttribute('role','status');
            btn.addEventListener('click',async()=>{
              const today=new Date().toLocaleDateString('pt-BR',{day:'numeric',month:'long',year:'numeric'});
              const cite=data.name+(years?' ('+years+')':'')+'. Endogamia Barbalhense. '+location.origin+location.pathname+' Acesso em '+today+'.'+(id?' ID '+id+'.':'');
              try{await navigator.clipboard.writeText(cite);fb.textContent=' Citação copiada.'}
              catch{fb.textContent=' '+cite}
            });
            box.append(btn,fb);
            if(lede)lede.after(box);else main.prepend(box);
          }).catch(()=>{});
        }
      }catch{}
    }
  }

  // Blog em toda a navegação, inclusive páginas editoriais geradas anteriormente.
  const blogHref=new URL('/blog/',location.origin).href;
  const makeBlogLink=()=>{const a=document.createElement('a');a.href=blogHref;a.innerHTML="<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 4h13a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2zM4 17h15M8 8h7M8 12h7\"/></svg><span>Blog</span>";return a};
  const isBlogLink=a=>a.href===blogHref;
  const desktop=header.querySelector('.eb-nav'),sheet=more?.querySelector('.eb-more-sheet');
  if(desktop&&!Array.from(desktop.querySelectorAll('a')).some(isBlogLink)){const a=makeBlogLink(),before=Array.from(desktop.querySelectorAll('a')).find(x=>x.hash==='#colabore');desktop.insertBefore(a,before?.closest('.eb-participate')||before||null)}
  if(sheet&&!Array.from(sheet.querySelectorAll('a')).some(isBlogLink)){const book=Array.from(sheet.querySelectorAll('a')).find(a=>a.pathname.endsWith('/livro-2/'));const link=makeBlogLink();sheet.insertBefore(link,book||null);if(book)book.querySelector('span').textContent='Minha árvore genealógica'}
  const footerLinks=document.querySelector('.eb-footer-actions');
  if(footerLinks&&!Array.from(footerLinks.querySelectorAll('a')).some(isBlogLink)){const book=Array.from(footerLinks.querySelectorAll('a')).find(a=>a.pathname.endsWith('/livro-2/')),link=document.createElement('a');link.href=blogHref;link.textContent='Blog →';footerLinks.insertBefore(link,book||null);if(book)book.textContent='Minha árvore genealógica →'}
  const dossiersHref=new URL('/dossies/',location.origin).href;
  if(footerLinks&&!Array.from(footerLinks.querySelectorAll('a')).some(a=>a.href===dossiersHref)){const link=document.createElement('a');link.href=dossiersHref;link.textContent='Dossiês & Sites';footerLinks.insertBefore(link,footerLinks.querySelector('a'))}

  // O NTA é um projeto independente, não uma opção de colaboração do Endogamia.
  const ntaHref=new URL('/nta/',location.origin).href;
  const isNtaLink=a=>{try{const u=new URL(a.href,location.href);return u.origin===location.origin&&u.pathname.replace(/\/+$/,'')==='/nta'}catch{return false}};
  const makeNtaLink=(mobile=false)=>{
    const a=document.createElement('a');a.className='eb-independent-project';a.href=ntaHref;
    a.setAttribute('aria-label','Abrir as ferramentas do NTA, projeto irmão do Endogamia Barbalhense');
    a.title='Projeto irmão: Núcleo de Tecnologia Ancestral';
    a.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z"/></svg><span>'+'Ferramentas NTA — projeto irmão'+'</span>';
    return a;
  };
  for(const container of [desktop,sheet])if(container)container.querySelectorAll('a').forEach(a=>{if(isNtaLink(a))a.remove()});
  for(const container of [desktop,sheet]){if(!container)continue;const menu=container.querySelector('.eb-participate-menu');const a=makeNtaLink(container===sheet);if(menu)menu.append(a);else container.append(a)}

  // Um único menu de participação, inclusive em páginas editoriais antigas.
  const participationHTML="<details class=\"eb-participate\"><summary><svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 21s-8-4.8-8-11a4.5 4.5 0 0 1 8-2.7A4.5 4.5 0 0 1 20 10c0 6.2-8 11-8 11Z\"/></svg><span>Participe</span><svg class=\"eb-participate-chevron\" viewBox=\"0 0 24 24\" width=\"14\" height=\"14\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m6 9 6 6 6-6\"/></svg></summary><div class=\"eb-participate-menu\"><a href=\"/#colabore\">Colabore com a pesquisa</a><a href=\"/dossies/\">Dossiês &amp; Sites Familiares</a><a href=\"/#apoio-projeto\">Apoie o projeto</a></div></details>";
  for(const container of [desktop,sheet]){
    if(!container||container.querySelector('.eb-participate'))continue;
    const old=[...container.querySelectorAll('a')].find(a=>a.hash==='#colabore');
    if(old)old.outerHTML=participationHTML;else container.insertAdjacentHTML('beforeend',participationHTML);
  }
  const participation=[...document.querySelectorAll('.eb-participate')];
  for(const panel of participation){
    panel.addEventListener('toggle',()=>{if(panel.open){show();for(const other of participation)if(other!==panel)other.open=false}});
    panel.addEventListener('click',e=>{if(e.target.closest('a'))panel.open=false});
  }
  document.addEventListener('click',e=>{for(const panel of participation)if(panel.open&&!panel.contains(e.target))panel.open=false});
  document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;const panel=participation.find(p=>p.open);if(panel){e.stopImmediatePropagation();panel.open=false;panel.querySelector('summary').focus()}});
  // Atualiza os rótulos dos endereços antigos em todas as páginas já geradas.
  for(const a of document.querySelectorAll('a[href]')){
    if(!a.pathname.endsWith('/livro-2/'))continue;
    const span=a.querySelector('span:last-child'),label=span||a;
    const t=label.textContent.trim();
    if(/^livro(?: genealógico)?(?: →)?$/i.test(t))label.textContent=t==='Livro'?'Ascendência':'Minha árvore genealógica'+(t.endsWith('→')?' →':'');
  }
  const show=()=>body.classList.remove('eb-nav-hidden');
  // Rodapé em fluxo natural: aparece ao rolar até o final, sem cliques.
  const footer=document.querySelector('footer.eb-site-footer');
  function focusFooter(){
    if(!['#sobre','#contato','#apoio-projeto'].includes(location.hash))return;
    const item=document.querySelector(location.hash);
    if(item instanceof HTMLDetailsElement)item.open=true;
    requestAnimationFrame(()=>item?.scrollIntoView({block:'start',behavior:'instant'}));
  }
  // Evita que o atalho flutuante cubra os próprios contatos do rodapé.
  if(footer&&'IntersectionObserver' in window){
    new IntersectionObserver(([entry])=>body.classList.toggle('eb-footer-visible',entry.isIntersecting),{threshold:0.1}).observe(footer);
  }

  let last=Math.max(0,window.scrollY), travel=0, direction=0, scheduled=false;
  function onScroll(){
    scheduled=false;
    const y=Math.max(0,window.scrollY), d=y-last;last=y;
    if(y<32 || more.open || participation.some(p=>p.open) || chrome.some(el=>el.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')) || document.querySelector('dialog[open]')){show();travel=0;return}
    if(!d)return;
    if(Math.sign(d)!==direction){direction=Math.sign(d);travel=0}
    travel+=Math.abs(d);
    if(travel>=18){body.classList.toggle('eb-nav-hidden',direction>0);travel=0}
  }
  window.addEventListener('scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(onScroll)}},{passive:true});
  chrome.forEach(el=>el.addEventListener('focusin',show));
  const reveal=document.createElement('button');reveal.className='eb-nav-reveal';reveal.type='button';reveal.textContent='Menu';reveal.setAttribute('aria-label','Mostrar navegação');reveal.onclick=()=>{show();(matchMedia('(max-width:760px)').matches?mobile:header).querySelector('a')?.focus({preventScroll:true})};body.append(reveal);
  more.addEventListener('toggle',()=>{if(more.open)show();else for(const panel of participation)if(more.contains(panel))panel.open=false});
  document.addEventListener('click',e=>{if(more.open&&(!mobile.contains(e.target)||e.target.closest('a')))more.open=false});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&more.open){more.open=false;more.querySelector('summary').focus()}});
  const home=body.classList.contains('memorial-home'), gallery=body.classList.contains('memorial-gallery'), authorBranch=body.classList.contains('eb-author-branch');
  const views=home?Array.from(document.querySelectorAll('main#inicio > section')):[];
  const keys=new Set(views.map(v=>v.dataset.view||v.id));
  const aliases={'encontre-seu-ramo':'meu-ramo','raizes':'meu-ramo'};
  const route=()=>{const h=aliases[location.hash.slice(1)]||location.hash.slice(1);return keys.has(h)?h:'inicio'};
  let current='';
  function select(key,reset){
    if(home){
      for(const v of views)v.hidden=(v.dataset.view||v.id)!==key;
      body.classList.add('eb-route-active');
      body.dataset.portalView=key;
      for(const a of document.querySelectorAll('.family-tabs a'))a.toggleAttribute('aria-current',a.hash==='#'+key);
    }
    const label=home?(['familias','ramos','descendencia'].includes(key)?'Famílias':({'meu-ramo':'Encontre seu ramo',parentesco:'Parentesco',colabore:'Colabore com a pesquisa'}[key]||'Início')):authorBranch?'Ramo do Autor':gallery?'Galeria':body.classList.contains('memorial-acervo')?'Árvore':body.classList.contains('eb-blog')?'Blog':'';
    for(const a of document.querySelectorAll('.eb-nav a,.eb-mobile-nav a')){
      if(a.textContent.trim()===label||a.hash==='#apoio-projeto'&&location.hash==='#apoio-projeto')a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    more.classList.toggle('eb-current',!!more.querySelector('a[aria-current]'));
    for(const panel of participation)panel.classList.toggle('eb-current',!!panel.querySelector('a[aria-current]'));
    if(reset){show();more.open=false;window.scrollTo({top:0,behavior:'instant'});last=0;travel=0}
    current=key;
  }
  if(home){
    if('scrollRestoration' in history)history.scrollRestoration='manual';
    select(route(),true);
    focusFooter();
    document.addEventListener('click',e=>{
      const a=e.target.closest('a[href]');if(!a||e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||a.target||a.hasAttribute('download'))return;
      const u=new URL(a.href),base=new URL('./',location.href);
      if(u.origin!==base.origin||![base.pathname,base.pathname+'index.html'].includes(u.pathname)||u.search!==''&&u.search!==location.search)return;
      const key=aliases[u.hash.slice(1)]||u.hash.slice(1)||'inicio';if(!keys.has(key))return;
      e.preventDefault();
      if(key!==current||location.hash!==u.hash)history.pushState(null,'',u.pathname+u.search+u.hash);
      select(key,true);
    });
    const sync=()=>{if(route()!==current)select(route(),true);focusFooter()};
    window.addEventListener('popstate',sync);window.addEventListener('hashchange',sync);
    const rail=document.querySelector('.triptych-photos');
    document.querySelectorAll('[data-cover-step]').forEach(b=>b.addEventListener('click',()=>{
      const step=rail.querySelector('figure').getBoundingClientRect().width+10;
      rail.scrollBy({left:step*Number(b.dataset.coverStep),behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
    }));
  }else{
    select('',false);
    focusFooter();
    window.addEventListener('hashchange',focusFooter);
    window.addEventListener('popstate',focusFooter);
  }
  const share=document.querySelector('.eb-site-footer #share-site'), feedback=document.querySelector('#site-share-feedback');
  if(share)share.addEventListener('click',async()=>{const url=new URL('/',location.origin).href;try{if(navigator.share){await navigator.share({title:'Endogamia Barbalhense',text:'Conheça a história da nossa família.',url});return}await navigator.clipboard.writeText(url);feedback.textContent='Link copiado para compartilhar.'}catch(e){if(e.name!=='AbortError')feedback.textContent='Copie o endereço do portal para compartilhar.'}});
})();

