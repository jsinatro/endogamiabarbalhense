// Geometria independente do DOM: cada posição Sosa ocupa um setor exclusivo.
export const RAD=Math.PI/180;
export const polar=(r,a)=>[r*Math.cos(a*RAD),r*Math.sin(a*RAD)];
export function sector(g,index,rootRadius=92,step=124){
  const a=-180+180*index/2**g,b=-180+180*(index+1)/2**g,mid=(a+b)/2,ri=rootRadius+(g-1)*step,ro=ri+step;
  const p=(r,t)=>polar(r,t).join(' ');
  return {a,b,mid,ri,ro,d:'M '+p(ri,a)+' L '+p(ro,a)+' A '+ro+' '+ro+' 0 0 1 '+p(ro,b)+' L '+p(ri,b)+' A '+ri+' '+ri+' 0 0 0 '+p(ri,a)+' Z'};
}
export function lineage(sosa){const path=[];for(let n=sosa;n>=1;n=Math.floor(n/2))path.unshift(n);return path;}
export function fitsSector(s,center,rotation,w,h,pad=3){
  const c=Math.cos(rotation*RAD),t=Math.sin(rotation*RAD);
  // Amostra toda a borda, inclusive o ponto médio mais próximo do arco interno.
  for(let i=0;i<=8;i++)for(const [x,y] of [[-w/2+i*w/8,-h/2],[-w/2+i*w/8,h/2],[-w/2,-h/2+i*h/8],[w/2,-h/2+i*h/8]]){
    const X=center[0]+x*c-y*t,Y=center[1]+x*t+y*c,r=Math.hypot(X,Y);
    let a=Math.atan2(Y,X)/RAD;if(a>0)a-=360;
    if(r<s.ri+pad||r>s.ro-pad||a<s.a+pad/r/RAD||a>s.b-pad/r/RAD)return false;
  }
  return true;
}
function wrap(name,width,measure,size){
  const out=[];for(const word of name.trim().split(/\s+/)){if(!word)continue;if(measure(word,size)>width)return null;const last=out.at(-1);if(last&&measure(last+' '+word,size)<=width)out[out.length-1]+=' '+word;else out.push(word);}return out;
}
export function fitLabel(s,name,dates,measure){
  const center=polar((s.ri+s.ro)/2,s.mid),radial=s.mid<-90?s.mid+180:s.mid,tangent=s.mid+90;
  const arc=(s.b-s.a)*RAD*(s.ri+s.ro)/2;
  const orientations=arc>150?[tangent,radial]:[radial,tangent];
  const words=name.trim().split(/\s+/),short=words.length>2?[words[0],...words.slice(1,-1).map(w=>w[0]+'.'),words.at(-1)].join(' '):name;
  const compact=words.length>1?[words[0]+' '+words.at(-1),words[0][0]+'. '+words.at(-1),words[0]]:[name];
  for(const candidate of [...new Set([name,short,...compact])])for(const size of [19,17,15,13,11])for(const rot of orientations){
    for(const width of [210,170,135,110,90,70,50,35]){
      const lines=wrap(candidate,width,measure,size);if(!lines||lines.length>3)continue;
      for(const date of dates?[dates,'']:['']){
        const w=Math.max(...lines.map(x=>measure(x,size)),date?measure(date,size*.78):0),h=lines.length*size*1.17+(date?size*.95:0);
        if(fitsSector(s,center,rot,w+2,h+2))return {center,rot,size,lines,date,w:w+2,h:h+2};
      }
    }
  }
  // Se o setor é pequeno demais, usar somente o Sosa; nome completo fica no inspetor.
  return null;
}
