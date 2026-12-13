/* Filtros locais e compartilhamento. Nenhum termo de busca é enviado ao Analytics. */
(()=>{
  const normal=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const controls=document.querySelector('.blog-controls');
  if(controls){
    const input=controls.querySelector('#blog-search'),buttons=[...controls.querySelectorAll('[data-blog-filter]')],cards=[...document.querySelectorAll('[data-blog-card]')],count=controls.querySelector('.blog-count'),empty=document.querySelector('.blog-empty'),heading=document.querySelector('.blog-section-heading');
    let category='';
    function filter(){
      const query=normal(input.value).split(/\s+/).filter(Boolean);
      for(const card of cards)card.hidden=!!category&&card.dataset.category!==category||!query.every(word=>normal(card.textContent).includes(word));
      const visible=cards.filter(c=>!c.hidden).length;
      count.textContent=visible===1?'1 artigo encontrado':visible+' artigos encontrados';
      empty.hidden=visible!==0;
      heading.hidden=!cards.some(c=>c.classList.contains('blog-card')&&!c.hidden);
    }
    buttons.forEach(b=>b.addEventListener('click',()=>{category=b.dataset.blogFilter;buttons.forEach(x=>x.setAttribute('aria-pressed',String(x===b)));filter()}));
    input.addEventListener('input',filter);controls.hidden=false;filter();
  }
  const canonical=document.querySelector('link[rel=canonical]')?.href||location.href;
  const title=document.querySelector('.blog-article h1')?.textContent||document.title;
  async function copy(feedback){
    try{await navigator.clipboard.writeText(canonical);feedback.textContent='Link copiado.'}catch{feedback.textContent='Copie o endereço na barra do navegador.'}
  }
  for(const group of document.querySelectorAll('.blog-share')){
    const feedback=group.querySelector('[data-blog-feedback]');
    group.querySelector('[data-blog-share]').addEventListener('click',async()=>{if(navigator.share){try{await navigator.share({title,url:canonical});return}catch(e){if(e.name==='AbortError')return}}await copy(feedback)});
    group.querySelector('[data-blog-copy]').addEventListener('click',()=>copy(feedback));
  }
})();
