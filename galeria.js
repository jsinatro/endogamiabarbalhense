/* Galeria local do memorial; apenas IDs confirmados do catálogo público. */
async function readGallery(){
 try{const r=await fetch('./galeria/indice.json',{cache:'no-store'});if(!r.ok)return [];const data=await r.json();return (Array.isArray(data)?data:[]).filter(x=>x&&typeof x.file==='string'&&/^[^/\\]+\.(?:webp|jpe?g|png|avif)$/i.test(x.file)&&Array.isArray(x.ids)&&typeof x.title==='string');}catch{return []}
}
function galleryImage(g){return './galeria/'+encodeURIComponent(g.file)}
function galleryIds(g,db,resolve=id=>String(id)){return [...new Set(g.ids.map(resolve))].filter(id=>Object.hasOwn(db,id))}
function galleryBioIds(text){const ids=[];let id=null,body=[];const flush=()=>{if(id!==null&&body.join('\n').trim())ids.push(id)};for(const line of text.replace(/^\uFEFF/,'').replace(/<!--[\s\S]*?-->/g,'').split(/\r?\n/)){const m=line.match(/^##[ \t]+ID:[ \t]*(\S+)[ \t]*$/i);if(m){flush();id=m[1];body=[]}else if(id!==null)body.push(line)}flush();return [...new Set(ids)]}
