/* Navegação do portal. Não controla o motor genealógico. */
(()=>{
  const body=document.body, header=document.querySelector('.eb-header'), mobile=document.querySelector('.eb-mobile-nav');
  if(!header||!mobile)return;
  // Um único service worker para todas as páginas, sem alternar a URL de registro.
  if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('./sw.js',document.baseURI),{updateViaCache:'none'}).catch(()=>{});
  const more=mobile.querySelector('details'), chrome=[header,mobile];
  // Blog em toda a navegação, inclusive páginas editoriais geradas anteriormente.
  const blogHref=new URL('blog/',new URL('./',document.baseURI)).href;
  const makeBlogLink=()=>{const a=document.createElement('a');a.href=blogHref;a.innerHTML="<svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M4 4h13a2 2 0 0 1 2 2v14H6a2 2 0 0 1-2-2zM4 17h15M8 8h7M8 12h7\"/></svg><span>Blog</span>";return a};
  const isBlogLink=a=>a.href===blogHref;
  const desktop=header.querySelector('.eb-nav'),sheet=more?.querySelector('.eb-more-sheet');
  if(desktop&&!Array.from(desktop.querySelectorAll('a')).some(isBlogLink)){const a=makeBlogLink(),before=Array.from(desktop.querySelectorAll('a')).find(x=>x.hash==='#colabore');desktop.insertBefore(a,before?.closest('.eb-participate')||before||null)}
  if(sheet&&!Array.from(sheet.querySelectorAll('a')).some(isBlogLink)){const book=Array.from(sheet.querySelectorAll('a')).find(a=>a.pathname.endsWith('/livro-2/'));const link=makeBlogLink();sheet.insertBefore(link,book||null);if(book)book.querySelector('span').textContent='Minha árvore genealógica'}
  const footerLinks=document.querySelector('.eb-footer-actions');
  if(footerLinks&&!Array.from(footerLinks.querySelectorAll('a')).some(isBlogLink)){const book=Array.from(footerLinks.querySelectorAll('a')).find(a=>a.pathname.endsWith('/livro-2/')),link=document.createElement('a');link.href=blogHref;link.textContent='Blog →';footerLinks.insertBefore(link,book||null);if(book)book.textContent='Minha árvore genealógica →'}

  // O NTA é um projeto independente, não uma opção de colaboração do Endogamia.
  const ntaHref=new URL('/nta/',location.origin).href;
  const isNtaLink=a=>{try{const u=new URL(a.href,location.href);return u.origin===location.origin&&u.pathname.replace(/\/+$/,'')==='/nta'}catch{return false}};
  const makeNtaLink=(mobile=false)=>{
    const a=document.createElement('a');a.className='eb-independent-project';a.href=ntaHref;
    a.setAttribute('aria-label','Abrir as ferramentas independentes do Núcleo de Tecnologia Ancestral');
    a.title='Projeto independente: Núcleo de Tecnologia Ancestral';
    a.innerHTML='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z"/></svg><span>'+(mobile?'Ferramentas NTA':'NTA')+'</span>';
    return a;
  };
  for(const container of [desktop,sheet])if(container)container.querySelectorAll('a').forEach(a=>{if(isNtaLink(a))a.remove()});
  if(desktop){const a=makeNtaLink(),participate=desktop.querySelector('.eb-participate');desktop.insertBefore(a,participate||null)}
  if(sheet){const a=makeNtaLink(true),participate=sheet.querySelector('.eb-participate');sheet.insertBefore(a,participate||null)}

  // Um único menu de participação, inclusive em páginas editoriais antigas.
  const participationHTML="<details class=\"eb-participate\"><summary><svg viewBox=\"0 0 24 24\" width=\"17\" height=\"17\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.75\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M12 21s-8-4.8-8-11a4.5 4.5 0 0 1 8-2.7A4.5 4.5 0 0 1 20 10c0 6.2-8 11-8 11Z\"/></svg><span>Participe</span><svg class=\"eb-participate-chevron\" viewBox=\"0 0 24 24\" width=\"14\" height=\"14\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"m6 9 6 6 6-6\"/></svg></summary><div class=\"eb-participate-menu\"><a href=\"/#colabore\">Colabore com a pesquisa</a><a href=\"/#site-da-familia\">Seu site de família</a><a href=\"/#apoio-projeto\">Apoie o projeto</a></div></details>";
  for(const container of [desktop,sheet]){
    if(!container||container.querySelector('.eb-participate'))continue;
    const old=[...container.querySelectorAll('a')].find(a=>a.hash==='#colabore');
    if(old)old.outerHTML=participationHTML;else container.insertAdjacentHTML('beforeend',participationHTML);
  }
  // Substitui automaticamente qualquer chevron Unicode antigo (<span class="eb-participate-chevron">⌄</span>) por SVG.
  document.querySelectorAll('span.eb-participate-chevron').forEach(el=>{el.outerHTML='<svg class="eb-participate-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>'});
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
  const home=body.classList.contains('memorial-home'), gallery=body.classList.contains('memorial-gallery');
  const views=home?Array.from(document.querySelectorAll('main#inicio > section')):[];
  const keys=new Set(views.map(v=>v.dataset.view||v.id));
  const route=()=>keys.has(location.hash.slice(1))?location.hash.slice(1):'inicio';
  let current='';
  function select(key,reset){
    if(home){
      for(const v of views)v.hidden=(v.dataset.view||v.id)!==key;
      body.classList.add('eb-route-active');
      body.dataset.portalView=key;
      for(const a of document.querySelectorAll('.family-tabs a'))a.toggleAttribute('aria-current',a.hash==='#'+key);
    }
    const label=home?(['familias','ramos','descendencia'].includes(key)?'Famílias':({'meu-ramo':'Meu ramo',parentesco:'Parentesco',colabore:'Colabore com a pesquisa','site-da-familia':'Seu site de família'}[key]||'Início')):gallery?'Galeria':body.classList.contains('memorial-acervo')?'Árvore':body.classList.contains('eb-blog')?'Blog':'';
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
      const key=u.hash.slice(1)||'inicio';if(!keys.has(key))return;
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
  if(share)share.addEventListener('click',async()=>{const url=new URL('./',document.baseURI).href;try{if(navigator.share){await navigator.share({title:'Endogamia Barbalhense',text:'Conheça a história da nossa família.',url});return}await navigator.clipboard.writeText(url);feedback.textContent='Link copiado para compartilhar.'}catch(e){if(e.name!=='AbortError')feedback.textContent='Copie o endereço do portal para compartilhar.'}});
})();