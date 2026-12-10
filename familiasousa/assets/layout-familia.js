// Layout por núcleos familiares. Identidades de registro e de cartão são distintas:
// uma pessoa pode aparecer em dois núcleos sem perder sua identidade genealógica.
export const CARD_W = 220, CARD_H = 88;
const GAP = 38, Y = 174, SLOT = CARD_W + GAP, LIMIT = 1600;
export function gruposFamilia(p, ind) {
  const groups = new Map();
  const valid = id => id != null && !!ind[id] && id !== p.id;
  for (const id of p.spouseIds || []) if (valid(id)) groups.set(id, {partner:id, kids:[], registered:true});
  for (const id of new Set(p.childrenIds || [])) {
    if (!valid(id)) continue;
    const c = ind[id];
    const confirmed = c.fatherId === p.id || c.motherId === p.id;
    let other = c.fatherId === p.id ? c.motherId : c.fatherId;
    if (!confirmed || !valid(other)) other = null;
    const key = confirmed ? other ?? '@unknown' : '@unconfirmed';
    if (!groups.has(key)) groups.set(key, {partner:other, kids:[], registered:false, uncertain:!confirmed});
    groups.get(key).kids.push(id);
  }
  return [...groups.values()];
}

export function layoutFamilia(ind, rootId, depth, ancestorDepth = depth) {
  const nodes = [], edges = [], occurrences = new Map(), expanded = new Set();
  let count = 0, capped = false;
  const add = (id, role, x, y, hidden=0, note='') => {
    const p = ind[id];
    const occurrence = (occurrences.get(id)||0)+1;
    occurrences.set(id, occurrence);
    const n = {...p, role, key:'n'+nodes.length, x,y,hidden,note, repeated:occurrence>1};
    nodes.push(n);
    return n;
  };
  // Compactar folhas primeiro e reservar largura independente para cada união.
  function plan(id, d, branch) {
    count++;
    if (branch.has(id) || expanded.has(id) || count >= LIMIT) {
      capped ||= count >= LIMIT;
      return {id, d, width:SLOT, groups:[], repeat:true};
    }
    expanded.add(id);
    const path = new Set(branch).add(id), groups = [];
    if (d < depth) {
      for (const g of gruposFamilia(ind[id],ind)) {
        const children = [];
        for (const cid of g.kids) {
          if (count >= LIMIT) {capped=true; break;}
          children.push(plan(cid,d+1,path));
        }
        const min = g.partner ? 2*SLOT : SLOT;
        groups.push({...g, children, width:Math.max(min,children.reduce((s,c)=>s+c.width,0)), hidden:g.kids.length-children.length});
      }
    }
    return {id,d,groups,width:Math.max(SLOT,groups.reduce((s,g)=>s+g.width,0))};
  }
  const root = plan(rootId,0,new Set());
  function place(p,left) {
    const y = p.d*Y;
    const role = p.d===0?'ego':'descendant';
    if (!p.groups.length) return add(p.id,role,left+p.width/2,y,
      (ind[p.id].childrenIds||[]).length,p.repeat?'Já aparece em outro ramo':'');
    let start=left, primary;
    for (const g of p.groups) {
      const center=start+g.width/2;
      const a=add(p.id,primary?'repeat':role,center-(g.partner?SLOT/2:0),y,g.hidden,primary?'Mesma pessoa · outro núcleo':'');
      if (!primary) primary=a;
      const b=g.partner?add(g.partner,'spouse',center+SLOT/2,y):null;
      const label=g.uncertain?'Filiação a confirmar':b?(g.registered?'Casal registrado':'Progenitores registrados'):'Outro progenitor não informado';
      if (b || g.children.length) {
        const kidsWidth=g.children.reduce((s,c)=>s+c.width,0);
        let childLeft=center-kidsWidth/2;
        const children=[];
        for(const child of g.children){children.push(place(child,childLeft));childLeft+=child.width;}
        edges.push({type:'family',from:a.key,to:b?.key,children:children.map(c=>c.key),label,uncertain:g.uncertain});
      }
      start+=g.width;
    }
    return primary;
  }
  const ego=place(root,0);
  // Ascendência: os dois progenitores convergem no mesmo ponto de filiação.
  function anc(id,d,branch) {
    const p=ind[id];
    if (d>ancestorDepth || branch.has(id)) return null;
    const path=new Set(branch).add(id);
    const parents=[p.fatherId,p.motherId].filter((k,i,a)=>k!=null && ind[k] && a.indexOf(k)===i && !path.has(k));
    const children=d<ancestorDepth?parents.map(k=>anc(k,d+1,path)).filter(Boolean):[];
    return {id,d,parents:children,width:Math.max(SLOT,children.reduce((s,c)=>s+c.width,0))};
  }
  const rootPerson=ind[rootId], rootParents=[rootPerson.fatherId,rootPerson.motherId]
    .filter((k,i,a)=>k!=null&&ind[k]&&k!==rootId&&a.indexOf(k)===i).map(k=>anc(k,1,new Set([rootId]))).filter(Boolean);
  function placeAnc(p,left) {
    const a=add(p.id,'ancestor',left+p.width/2,-p.d*Y,p.d===ancestorDepth?[ind[p.id].fatherId,ind[p.id].motherId].filter(k=>k!=null&&ind[k]).length:0);
    connectParents(p.parents,left,a);
    return a;
  }
  function connectParents(parents,left,child) {
    if(!parents.length)return;
    let pos=left;
    const pp=parents.map(p=>{const a=placeAnc(p,pos);pos+=p.width;return a});
    edges.push({type:'family',from:pp[0].key,to:pp[1]?.key,children:[child.key],label:pp.length===2?'Progenitores registrados':'Outro progenitor não informado'});
  }
  const width=rootParents.reduce((s,p)=>s+p.width,0);
  connectParents(rootParents,ego.x-width/2,ego);
  // A raiz mantém coordenada (0,0), usada pelos controles de navegação.
  const origin=ego.x;
  for (const n of nodes) n.x-=origin;
  return {nodes,edges,info:{capped,shownDescDepth:depth,shownAncDepth:ancestorDepth}};
}
