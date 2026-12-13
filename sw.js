/* Cache offline da edição pública. Páginas e recursos de navegação sempre
   consultam a versão publicada primeiro, evitando misturar revisões. */
const CACHE='endogamia-barbalhense-oficial-v36';
const urls=['./','./index.html','./acervo.html','./404.html','./analytics-consent.css?v=1','./analytics-consent.js?v=1','./analytics-frame.html?v=1','./analytics-frame.js?v=1','./arvore.html','./arvore.html?v=18','./atlas-logo.svg','./atlas-visitante.css?v=1','./portal-v9.js?v=20','./portal-editorial.css?v=2','./portal-navigation.css?v=7','./portal-navigation.js?v=5','./data/catalogo-publico.json','./biografias.md','./tema-v9.css?v=15','./galeria.js?v=15','./galeria/indice.json','./galeria.html','./blog/','./blog/blog.css?v=1','./blog/blog.js?v=1','./galeria-pagina.js?v=18','./galeria-social.css?v=1','./images/brasao-sousa-transparente.webp','./images/whatsapp.png','./galeria/GDLM-86C--mestre-sousa-procissao.webp','./galeria/G6MD-VQH--josefa-alves.webp','./galeria/GDWY-DGN--maria-ana-de-jesus.webp','./galeria/sem-id--frei-murilo.webp','./galeria/sem-id--raimundo-francisco-viardo.webp','./galeria/KLGC-Z4Q--antonio-reinaldo.webp','./galeria/capa/frei-murilo-capa.webp','./galeria/capa/raimundo-francisco-viardo-capa.webp','./galeria/capa/antonio-reinaldo-capa.webp'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(urls.map(url=>new Request(new URL(url,self.registration.scope),{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('endogamia-barbalhense-oficial-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=='GET'||!url.href.startsWith(self.registration.scope))return;
  const page=req.mode==='navigate'||/\.html$/.test(url.pathname)||url.pathname.endsWith('/');
  const shell=page||/\.(?:js|css)$/.test(url.pathname);
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    try{
      const response=await fetch(shell?new Request(req,{cache:'reload'}):req);
      if(response.ok){try{await cache.put(req,response.clone())}catch(_){}}
      return response;
    }catch(error){
      const saved=await cache.match(req)|| (page?await cache.match(req,{ignoreSearch:true}):undefined);
      return saved||Response.error();
    }
  })());
});

