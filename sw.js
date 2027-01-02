/* Cache offline da edição pública. Páginas e recursos de navegação sempre
   consultam a versão publicada primeiro, evitando misturar revisões. */
const CACHE='endogamia-barbalhense-oficial-v62';
const urls=['./','./index.html','./manifest.webmanifest','./acervo.html','./404.html','./analytics-consent.css?v=1','./analytics-consent.js?v=2','./analytics-frame.html?v=2','./analytics-frame.js?v=2','./arvore.html','./arvore.html?v=18','./atlas-logo.svg','./atlas-visitante.css?v=2','./portal-v9.js?v=24','./portal-editorial.css?v=2','./portal-navigation.css?v=8','./portal-navigation.js?v=9','./data/catalogo-publico.json','./data/pessoas-slugs.json','./biografias.md','./tema-v9.css?v=15','./galeria.js?v=15','./galeria.js?v=16','./galeria/indice.json','./galeria.html','./blog/','./blog/blog.css?v=1','./blog/blog.js?v=1','./galeria-pagina.js?v=21','./galeria-social.css?v=1','./images/brasao-sousa-transparente.webp','./images/whatsapp.png','./galeria/GDLM-86C--mestre-sousa-procissao.webp','./galeria/G6MD-VQH--josefa-alves.webp','./galeria/GDWY-DGN--maria-ana-de-jesus.webp','./galeria/sem-id--frei-murilo.webp','./galeria/sem-id--raimundo-francisco-viardo.webp','./galeria/KLGC-Z4Q--antonio-reinaldo.webp','./galeria/capa/frei-murilo-capa.webp','./galeria/capa/raimundo-francisco-viardo-capa.webp','./galeria/capa/antonio-reinaldo-capa.webp'];
// O núcleo é obrigatório; fotos e páginas adicionais não bloqueiam a atualização.
const core=new Set(['./','./index.html','./manifest.webmanifest','./arvore.html?v=18','./atlas-visitante.css?v=2','./tema-v9.css?v=15','./portal-editorial.css?v=2','./portal-navigation.css?v=8','./portal-navigation.js?v=9','./portal-v9.js?v=24','./galeria.js?v=16','./genealogy-dates.js?v=1','./data/catalogo-publico.json','./images/brasao-sousa-transparente.webp','./analytics-consent.css?v=1','./analytics-consent.js?v=2']);
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    const request=url=>new Request(new URL(url,self.registration.scope),{cache:'reload'});
    await cache.addAll([...core].map(request));
    const optional=urls.filter(url=>!core.has(url));
    for(let i=0;i<optional.length;i+=5){
      await Promise.allSettled(optional.slice(i,i+5).map(url=>cache.add(request(url))));
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('endogamia-barbalhense-oficial-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
  // As ferramentas NTA têm sua própria política de cache. Não capturar suas rotas.
  const ntaPath=new URL('nta/',self.registration.scope).pathname;
  if(url.pathname===ntaPath.slice(0,-1)||url.pathname.startsWith(ntaPath))return;
  const page=req.mode==='navigate'||/\.html$/.test(url.pathname)||url.pathname.endsWith('/');
  const asset=/\.(?:js|css|webp|png|jpe?g|svg|avif|woff2?)$/i.test(url.pathname);
  event.respondWith((async()=>{
    // Uma falha do Cache Storage não deve impedir a navegação online.
    const cache=await caches.open(CACHE).catch(()=>null);
    const saved=cache?await cache.match(req).catch(()=>undefined):undefined;
    const controller=new AbortController();
    // Limita a espera por recursos já armazenados em conexões instáveis.
    const timer=saved&&asset?setTimeout(()=>controller.abort(),4500):null;
    try{
      const response=await fetch(new Request(req,{cache:page?'reload':asset?'no-cache':req.cache,signal:controller.signal}));
      if(response.ok){
        if(cache){try{await cache.put(req,response.clone())}catch(_){}}
        return response;
      }
      // Uma resposta definitiva deve também invalidar a cópia offline anterior.
      // Preservamos apenas a exceção de compatibilidade para CSS/JS em 404.
      const legacyAsset=/\.(?:js|css)$/i.test(url.pathname)&&response.status===404;
      if(cache&&(response.status===410||(response.status===404&&!legacyAsset))){
        try{
          for(const key of await cache.keys(req,{ignoreSearch:true}))await cache.delete(key);
        }catch(_){}
      }
      if(saved&&(response.status>=500||response.status===429||legacyAsset))return saved;
      return response;
    }catch(error){
      return saved||Response.error();
    }finally{if(timer!==null)clearTimeout(timer)}
  })());
});
