// Catálogo público de fotografias fornecidas pelo acervo familiar.
// IDs são registros do catálogo oficial, não resultados de reconhecimento facial.
const person=(id,name)=>({id,name});
const portrait=(id,title,personId,description='')=>({id,title,description,portrait:personId,people:[person(personId,title)]});
export const fotosAcervo=[
  portrait('ana-sousa-lima','Ana de Sousa Lima','I0227','No início dos anos 1980.'),
  portrait('antonio-milton','Antônio Milton de Sousa','I0224'),
  portrait('antonio-reinaldo','Antônio Reinaldo Alves de Sousa','I0122'),
  {id:'didi-mariana-pai-joao-vo-carmo',title:'Didi, Mariana, Pai João e Vó do Carmo',people:[person('I0347','Didi (Raimundo Pereira dos Santos)'),person('I0099','Mariana de Sousa Lima'),person('I0012','Pai João (João de Sousa Lima)'),person('I0033','Vó do Carmo (Maria do Carmo de Sousa)')]},
  portrait('frei-murilo','Frei Murilo Antônio Severino de Sousa','I0084'),
  portrait('maria-ferreira-viardo','Maria Ferreira Viardo','I0555'),
  {id:'mestre-sousa-geraldo',title:'Mestre Sousa e Tio Geraldo',people:[person('I0196','Mestre Sousa (Severo de Sousa Lima)'),person('I0178','Tio Geraldo (Gerônimo Severino de Sousa)')]},
  {id:'mestre-sousa-procissao',title:'Mestre Sousa e familiares na procissão',description:'Demais participantes da legenda original aguardam confirmação dos vínculos individuais.',people:[person('I0196','Mestre Sousa (Severo de Sousa Lima)')]},
  portrait('monsenhor-silvano','Monsenhor Francisco Silvano de Sousa','I0115'),
  portrait('raimundo-francisco-viardo','Raimundo Francisco Viardo','I0234'),
  portrait('vicente-sousa-lima','Vicente de Sousa Lima','I0343'),
];
const byPhoto=new Map(fotosAcervo.map(photo=>[photo.id,photo]));
const byPerson=new Map();
for(const photo of fotosAcervo)for(const {id} of photo.people){
  if(!byPerson.has(id))byPerson.set(id,[]);
  byPerson.get(id).push(photo);
}
export const photoById=id=>byPhoto.get(id);
export const photosForPerson=id=>byPerson.get(String(id))||[];
export const photoForPerson=id=>photosForPerson(id).find(p=>p.portrait===String(id));
export const photoURL=photo=>new URL('../../galeria/acervo/'+photo.id+'.webp',import.meta.url).href;
export function renderPhotoLinks(photos,galleryBase='#fotos/'){
  const grid=document.createElement('div');grid.className='acervo-photos';
  for(const photo of photos){
    const a=document.createElement('a');a.className='acervo-photo';a.href=galleryBase+photo.id;
    const img=document.createElement('img');img.src=photoURL(photo);img.alt=photo.title;img.loading='lazy';
    const caption=document.createElement('span');caption.textContent=photo.title;
    a.append(img,caption);grid.append(a);
  }
  return grid;
}
