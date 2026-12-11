/* Navegação do portal. Não controla o motor genealógico. */
(()=>{
  const body=document.body, header=document.querySelector('.eb-header'), mobile=document.querySelector('.eb-mobile-nav');
  if(!header||!mobile)return;
  // Um único service worker para todas as páginas, sem alternar a URL de registro.
  if('serviceWorker' in navigator)navigator.serviceWorker.register(new URL('./sw.js',document.baseURI),{updateViaCache:'none'}).catch(()=>{});
  const more=mobile.querySelector('details'), chrome=[header,mobile];
  const show=()=>body.classList.remove('eb-nav-hidden');
  // Rodapé em fluxo natural: aparece ao rolar até o final, sem cliques.
  const footer=document.querySelector('footer.eb-site-footer');
  function focusFooter(){
    if(!['#sobre','#contato'].includes(location.hash))return;
    requestAnimationFrame(()=>document.querySelector(location.hash)?.scrollIntoView({block:'start',behavior:'instant'}));
  }
  // Evita que o atalho flutuante cubra os próprios contatos do rodapé.
  if(footer&&'IntersectionObserver' in window){
    new IntersectionObserver(([entry])=>body.classList.toggle('eb-footer-visible',entry.isIntersecting),{threshold:0.1}).observe(footer);
  }

  let last=Math.max(0,window.scrollY), travel=0, direction=0, scheduled=false;
  function onScroll(){
    scheduled=false;
    const y=Math.max(0,window.scrollY), d=y-last;last=y;
    if(y<32 || more.open || chrome.some(el=>el.contains(document.activeElement)&&document.activeElement.matches(':focus-visible')) || document.querySelector('dialog[open]')){show();travel=0;return}
    if(!d)return;
    if(Math.sign(d)!==direction){direction=Math.sign(d);travel=0}
    travel+=Math.abs(d);
    if(travel>=18){body.classList.toggle('eb-nav-hidden',direction>0);travel=0}
  }
  window.addEventListener('scroll',()=>{if(!scheduled){scheduled=true;requestAnimationFrame(onScroll)}},{passive:true});
  chrome.forEach(el=>el.addEventListener('focusin',show));
  const reveal=document.createElement('button');reveal.className='eb-nav-reveal';reveal.type='button';reveal.textContent='Menu';reveal.setAttribute('aria-label','Mostrar navegação');reveal.onclick=()=>{show();(matchMedia('(max-width:760px)').matches?mobile:header).querySelector('a')?.focus({preventScroll:true})};body.append(reveal);
  more.addEventListener('toggle',()=>{if(more.open)show()});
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
    const label=home?(['familias','ramos','descendencia'].includes(key)?'Famílias':({'meu-ramo':'Meu ramo',parentesco:'Parentesco',colabore:'Colabore'}[key]||'Início')):gallery?'Galeria':body.classList.contains('memorial-acervo')?'Árvore':'';
    for(const a of document.querySelectorAll('.eb-nav a,.eb-mobile-nav a')){
      if(a.textContent.trim()===label)a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    more.classList.toggle('eb-current',!!more.querySelector('a[aria-current]'));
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
