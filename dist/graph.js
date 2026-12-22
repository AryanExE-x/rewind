'use strict';
/* Spacious organic neural constellation with buttery 60fps neuron birth/impulse
   animations and seamless zoom-in morphing into tactile Jellykit-dark file tiles.
   Styled natively for Jellykit's warm charcoal-espresso dark theme (#161513). */

const wideLayout=[
 [48,47,[[37.5,33,9.2],[41.5,58,7.2],[52.5,32,7.2],[45.5,24,6.6],[56.5,59.5,7.4],[58,43,7.2],[34.5,49,6.8],[48.5,65,6.4],[41.5,41.5,6.2],[51.5,51,6.0],[43.5,48.5,6.2],[48.5,37,6.0]]],
 [18.5,36,[[8.5,31,8.2],[16.5,21.5,6.8],[25.5,23.5,7.0],[25.5,41,6.6],[12.5,50,7.5],[21.5,55,5.6],[6.5,46,5.4],[16.5,38,5.4]]],
 [79.5,42,[[71.5,33.5,7.0],[81.5,24,7.4],[88.5,34,7.0],[92,51,7.0],[82.5,57,7.2],[71.5,50,5.8],[82.5,38.5,5.0],[94,30,5.2]]],
 [67.5,76,[[61.5,83,6.4],[70,90,6.2],[76.5,77.5,6.6],[68,65,5.4],[81,71,5.8],[71,78,5.4]]],
 [34,78,[[28.5,69.5,5.6],[30,89,5.4],[39.5,87.5,6.0],[41,73,5.2],[33,80,4.8]]],
 [61.5,15,[[54.5,9.5,4.6],[64,6.5,4.8],[68.5,15.5,5.2],[61.5,23,4.6]]]
];

const portraitLayout=[
 [48,45,[[33,38,11],[55,35,10],[60,47,11],[32,50,10],[46,56,9],[45,42,8]]],
 [20,28,[[9,22,8.5],[24,18,10.5],[33,26,9.5],[15,35,10],[20,27,9]]],
 [81,38,[[89,26,10.5],[74,32,9.5],[90,45,11.5],[74,47,8.5],[80,39,6.5]]],
 [69,66,[[60,61,8.5],[77,60,9.5],[83,70,7.5],[60,73,10],[69,67,7.5]]],
 [22,66,[[12,60,9.5],[14,72,10.5],[33,72,9.5],[33,61,9.5]]],
 [58,18,[[47,16,7.5],[65,13,9.5],[64,24,9.5]]]
];

const portraits=[[49.5,17.5],[6.8,39],[91.5,59],[59.5,88]];
const mobilePortraits=[[39,30],[9,42],[89,54],[49,73]];

// Zoom thresholds where glowing neurons smoothly cross-fade into crisp file tiles
const TILE_ZOOM_START=1.48;
const TILE_ZOOM_FULL=2.08;

const easeOutCubic=t=>1-Math.pow(1-t,3);
const easeOutQuint=t=>1-Math.pow(1-t,5);
const easeOutBack=t=>{
 const c1=1.70158,c3=c1+1;
 return 1+c3*Math.pow(t-1,3)+c1*Math.pow(t-1,2);
};
function rgb(col){const v=parseInt(col.slice(1),16);return [(v>>16)&255,(v>>8)&255,v&255]}
function tint(c,a){return 'rgba('+c+','+a+')'}
function curve(a,b,k){
 const dx=b.x-a.x,dy=b.y-a.y;
 return {a,b,x:(a.x+b.x)/2+dy*k,y:(a.y+b.y)/2-dx*k};
}
function along(q,t){
 const u=1-t;
 return {x:u*u*q.a.x+2*u*t*q.x+t*t*q.b.x,y:u*u*q.a.y+2*u*t*q.y+t*t*q.b.y};
}
function fileBaseName(path){
 const s=path.lastIndexOf('/');
 return s>=0?path.slice(s+1):path;
}
function fileSubdir(path){
 const parts=path.split('/');
 if(parts.length>=3)return parts[1];
 return '';
}
function fileExtBadge(path){
 if(path.endsWith('.test.ts')||path.endsWith('.spec.ts'))return 'TST';
 const dot=path.lastIndexOf('.');
 if(dot<0)return 'DOC';
 const ext=path.slice(dot+1).toUpperCase();
 return ext.slice(0,3);
}
function rectsOverlap(a,b,pad=4){
 return !(a.x+a.w+pad<b.x||b.x+b.w+pad<a.x||a.y+a.h+pad<b.y||b.y+b.h+pad<a.y);
}
function truncateText(c,text,maxW){
 if(c.measureText(text).width<=maxW)return text;
 let out=text;
 while(out.length>4&&c.measureText(out+'…').width>maxW)out=out.slice(0,-1);
 return out+'…';
}
function roundRectPath(c,x,y,w,h,r){
 const rad=Math.min(r,w/2,h/2);
 c.beginPath();
 c.moveTo(x+rad,y);
 c.arcTo(x+w,y,x+w,y+h,rad);
 c.arcTo(x+w,y+h,x,y+h,rad);
 c.arcTo(x,y+h,x,y,rad);
 c.arcTo(x,y,x+w,y,rad);
 c.closePath();
}
function strokePartial(c,q,endT,color,width){
 const steps=14,limit=Math.max(0.01,Math.min(1,endT));
 c.beginPath();
 c.moveTo(q.a.x,q.a.y);
 for(let s=1;s<=steps;s++){
   const pt=along(q,(s/steps)*limit);
   c.lineTo(pt.x,pt.y);
 }
 c.lineWidth=width;c.lineCap='round';c.strokeStyle=color;c.stroke();
}
function strokeSegment(c,q,t0,t1,color,width){
 const a=Math.max(0,t0),b=Math.min(1,t1);
 if(b<=a)return;
 const steps=10;
 c.beginPath();
 const start=along(q,a);
 c.moveTo(start.x,start.y);
 for(let s=1;s<=steps;s++){
   const pt=along(q,a+(b-a)*(s/steps));
   c.lineTo(pt.x,pt.y);
 }
 c.lineWidth=width;c.lineCap='round';c.strokeStyle=color;c.stroke();
}
function stroke(c,q,color,width){
 c.beginPath();c.moveTo(q.a.x,q.a.y);c.quadraticCurveTo(q.x,q.y,q.b.x,q.b.y);c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function dot(c,p,r,color){c.fillStyle=color;c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.fill()}
function halo(c,p,r,col,alpha){
 if(r<=0.5||alpha<=0.004)return;
 const g=c.createRadialGradient(p.x,p.y,0,p.x,p.y,r);
 g.addColorStop(0,tint(col,alpha));g.addColorStop(.32,tint(col,alpha*.42));g.addColorStop(1,tint(col,0));
 c.fillStyle=g;c.fillRect(p.x-r,p.y-r,r*2,r*2);
}
function luminous(c,p,r,col,alpha=1,haloScale=1){
 if(r>1.25)halo(c,p,r*3.0*haloScale,col,.115*alpha);
 dot(c,p,r,tint(col,alpha));
 if(r>2.35)dot(c,p,r*.48,tint('245,241,232',.48*alpha));
}
function surface(w,h,dpr){
 const cv=document.createElement('canvas');cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);
 cv.getContext('2d').scale(dpr,dpr);return cv;
}

// Draw a crisp, pixel-snapped Jellykit-dark file tile (high contrast, zero blur, analytical revision pill)
function drawFileTile(c,opts){
 const {col,isChanged,isHover,isNew,alpha,revs,name,badge}=opts;
 const x=Math.round(opts.x);
 const y=Math.round(opts.y);
 const w=Math.round(opts.w);
 const h=Math.round(opts.h);
 const r=8;
 c.save();
 c.globalAlpha=Math.max(0,Math.min(1,alpha));

 // Subtle layered drop shadow for crisp separation from connector curves
 c.shadowColor=isHover?'rgba(0,0,0,0.62)':'rgba(0,0,0,0.48)';
 c.shadowBlur=isHover?20:10;
 c.shadowOffsetY=isHover?6:3;

 // Elevated warm espresso surface gradient (brushed olive-gold for active commit changes)
 const grad=c.createLinearGradient(x,y,x,y+h);
 if(isHover){
   grad.addColorStop(0,'#32302b');
   grad.addColorStop(1,'#24221e');
 }else if(isChanged||isNew){
   grad.addColorStop(0,'#362f1f');
   grad.addColorStop(1,'#252116');
 }else{
   grad.addColorStop(0,'#252320');
   grad.addColorStop(1,'#1b1a18');
 }
 roundRectPath(c,x,y,w,h,r);
 c.fillStyle=grad;
 c.fill();

 // Clear shadow before crisp pixel-aligned strokes and typography
 c.shadowColor='transparent';
 c.shadowBlur=0;
 c.shadowOffsetY=0;

 // Subtle top hairline specular highlight for tactile depth
 c.strokeStyle=isHover?'rgba(255,255,255,0.16)':'rgba(255,255,255,0.08)';
 c.lineWidth=1;
 c.beginPath();
 c.moveTo(x+r,y+1.5);
 c.lineTo(x+w-r,y+1.5);
 c.stroke();

 // Pixel-aligned crisp card border
 roundRectPath(c,x+0.5,y+0.5,w-1,h-1,r-0.5);
 c.lineWidth=isHover?1.5:isChanged||isNew?1.25:1;
 c.strokeStyle=isHover
   ? '#f0ece3'
   : isChanged||isNew
     ? '#d9c06a'
     : 'rgba(255,255,255,0.13)';
 c.stroke();

 // Subtle folder-colored accent strip on left edge
 const barH=Math.max(12,h-16);
 roundRectPath(c,x+5,Math.round(y+(h-barH)/2),3,barH,1.5);
 c.fillStyle=isChanged||isNew?'#d9c06a':tint(col,0.95);
 c.fill();

 // Crisp extension badge chip (9.5px bold Red Hat Mono)
 const chipFont='600 9.5px "Red Hat Mono", ui-monospace, monospace';
 c.font=chipFont;
 const chipW=Math.round(c.measureText(badge).width+10);
 const chipH=20;
 const chipX=x+13;
 const chipY=Math.round(y+(h-chipH)/2);
 roundRectPath(c,chipX+0.5,chipY+0.5,chipW-1,chipH-1,4.5);
 c.fillStyle=isChanged||isNew?'rgba(217,192,106,0.20)':tint(col,0.16);
 c.fill();
 c.strokeStyle=isChanged||isNew?'rgba(217,192,106,0.42)':tint(col,0.34);
 c.lineWidth=1;
 c.stroke();
 c.textAlign='center';
 c.textBaseline='middle';
 c.fillStyle=isChanged||isNew?'#f0d884':tint(col,1);
 c.fillText(badge,Math.round(chipX+chipW/2),chipY+chipH/2+0.5);

 // Right-side analytical revision / status pill
 const rText=isNew?'new':revs>1?String(revs):'';
 let rightReserve=12;
 if(rText&&w>104){
   c.font='600 9.5px "Red Hat Mono", ui-monospace, monospace';
   const isHot=!isNew&&revs>=15;
   const pillW=Math.round(c.measureText(rText).width+(isHot?18:11));
   const pillH=18;
   const pillX=x+w-pillW-8;
   const pillY=Math.round(y+(h-pillH)/2);
   roundRectPath(c,pillX+0.5,pillY+0.5,pillW-1,pillH-1,4.5);
   c.fillStyle=isNew?'rgba(217,192,106,0.22)':isHot?tint(col,0.14):'rgba(255,255,255,0.06)';
   c.fill();
   if(isHot){
     dot(c,{x:pillX+6.5,y:pillY+pillH/2},2.2,tint(col,0.95));
   }
   c.textAlign='center';
   c.textBaseline='middle';
   c.fillStyle=isNew?'#f0d884':isHot?'#e6e2da':'rgba(194,189,179,0.88)';
   c.fillText(rText,Math.round(pillX+(isHot?4:0)+pillW/2),pillY+pillH/2+0.5);
   rightReserve=pillW+16;
 }

 // Crisp high-contrast filename in Schibsted Grotesk
 const textX=chipX+chipW+9;
 const maxNameW=Math.max(28,(x+w-rightReserve)-textX);
 c.font=`${isHover||isChanged?700:600} ${h<=32?11.5:12.5}px "Schibsted Grotesk", sans-serif`;
 c.textAlign='left';
 c.textBaseline='middle';
 c.fillStyle=isHover?'#ffffff':isChanged||isNew?'#fff6df':'#f0ece3';
 c.fillText(truncateText(c,name,maxNameW),textX,Math.round(y+h/2)+0.5);

 c.restore();
}

function relaxLeaves(leaves,minDist,iterations=4){
 const minDist2=minDist*minDist;
 const n=leaves.length;
 if(n<2)return;
 for(let iter=0;iter<iterations;iter++){
   for(let i=0;i<n;i++){
     const a=leaves[i];
     for(let j=i+1;j<n;j++){
       const b=leaves[j];
       let dx=b.x-a.x,dy=b.y-a.y;
       const d2=dx*dx+dy*dy;
       if(d2<minDist2){
         if(d2<0.001){dx=Math.cos(i*2.399);dy=Math.sin(i*2.399)}
         const d=Math.sqrt(d2)||0.001;
         const push=(minDist-d)*0.34;
         const px=(dx/d)*push,py=(dy/d)*push;
         a.x-=px;a.y-=py;
         b.x+=px;b.y+=py;
       }
     }
   }
   for(let i=0;i<n;i++){
     const p=leaves[i];
     p.x+=(p.homeX-p.x)*0.14;
     p.y+=(p.homeY-p.y)*0.14;
   }
 }
}

class Constellation{
 constructor(canvas,tags){
  this.canvas=canvas;this.dom=tags;this.scale=1;this.tx=0;this.ty=0;this.options={};
  this.ready=false;this.targets=[];this.flow=[];this.pins=[];this.recent=[];
  this.birthAnims=new Map();
  this.pulseAnims=new Map();
  this.surgeAnims=[];
  this.lastVisibleIds=null;
  this.lastCommitId=null;
 }
 tileFade(){
   if(this.scale<=TILE_ZOOM_START)return 0;
   if(this.scale>=TILE_ZOOM_FULL)return 1;
   const t=(this.scale-TILE_ZOOM_START)/(TILE_ZOOM_FULL-TILE_ZOOM_START);
   return t*t*(3-2*t);
 }
 resize(){
   const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
   if(!w||!h)return;
   this.w=w;this.h=h;this.dpr=Math.min(2,Math.max(devicePixelRatio||1,w*h<2600000?2:1.5));
   this.canvas.width=Math.round(w*this.dpr);this.canvas.height=Math.round(h*this.dpr);
   this.mobile=w<640||w/h<1.03;
   this.unit=Math.max(.7,Math.min(1.32,Math.min(w/1180,h/565)));
   this.layout();this.background();this.redraw();
 }
 load(repo){
   this.repo=repo;
   this.lastVisibleIds=null;
   this.lastCommitId=null;
   this.birthAnims.clear();
   this.pulseAnims.clear();
   this.surgeAnims=[];
   this.dom.innerHTML=repo.groups.map(group=>'<button class="tag" style="--c:'+group.color+'" data-group="'+group.g+'"'+(group.name?'':' hidden')+'>'+icon('folder',14)+esc(group.name)+'</button>').join('')+
    [0,1,2,3].map(g=>'<button class="person" style="--c:'+colors[g]+'"></button>').join('');
   this.labels=[...this.dom.querySelectorAll('.tag')];this.avatars=[...this.dom.querySelectorAll('.person')];
   this.layout();
 }
 xy(x,y){
   let w=this.w,h=this.h;
   if(this.mobile){return {x:w*x/100,y:Math.min(76,h*.125)+(h-Math.min(116,h*.22)-Math.min(76,h*.125))*(y-11)/68}}
   const areaW=Math.min(w,2.45*h), areaH=Math.min(h,w*.70);
   const compact=clamp((600-h)/160,0,1);
   if(y<34)y+=compact*(34-y)*.16;
   if(x>26&&x<48&&y>64)x+=clamp((1180-w)/220,0,1)*4.0;
   return {x:(w-areaW)/2+areaW*x/100,y:(h-areaH)/2+areaH*y/100};
 }
 layout(){
   if(!this.repo||!this.w)return;
   let seedNum=184+Math.max(0,this.repo.projectIndex)*78;
   if(this.repo.isLive){
     const key=(this.repo.project.org+'/'+this.repo.project.slug);
     for(let i=0;i<key.length;i++)seedNum=(seedNum*31+key.charCodeAt(i))>>>0;
   }
   const rand=seeded(seedNum),leg=this.mobile?portraitLayout:wideLayout;
   const unit=Math.min(this.w,(this.mobile?1:2.04)*this.h)/100;
   this.groups=leg.map(([x,y,children],g)=>{
     const root=this.xy(x,y),col=rgb(colors[g]),group={root,col,leaves:[],branches:[],g};
     for(const [bx,by,r] of children){
       const p=this.xy(bx,by);
       const branch={...p,span:r*unit*(1.05+rand()*.34),turn:rand()*6.28,sub:[],k:rand()*.38-.19};
       for(let j=0;j<6;j++){
         const angle=branch.turn+j*1.047+rand()*.30,dist=branch.span*(.30+rand()*.46);
         branch.sub.push({x:p.x+Math.cos(angle)*dist,y:p.y+Math.sin(angle)*dist*.88,k:rand()*.42-.21});
       }
       group.branches.push(branch);
     }
     const len=children.length;
     const groupFiles=this.repo.groups[g]?.files||[];
     for(const f of groupFiles){
       const i=f.k%len,branch=group.branches[i],u=Math.floor(f.k/len),sub=branch.sub[u%6];
       const r1=branch.span*(.32+rand()*.76);
       const angle=rand()*6.283;
       let ox,oy,anchor;
       if(rand()<.34){
          anchor=branch;ox=Math.cos(angle)*r1;oy=Math.sin(angle)*r1*.84;
       }else{
          anchor=sub;
          ox=(sub.x-branch.x)*.44+Math.cos(angle)*r1*.66;oy=(sub.y-branch.y)*.44+Math.sin(angle)*r1*.54;
       }
       const lx=anchor.x+ox,ly=anchor.y+oy;
       const p={
         x:lx,y:ly,homeX:lx,homeY:ly,
         r:(rand()**2*1.95+1.05)*(.80+rand()*.45),
         opacity:.52+rand()*.44,
         k:rand()*.44-.22,
         anchor,branch,f,g,
         baseName:fileBaseName(f.path),
         subdir:fileSubdir(f.path),
         badge:fileExtBadge(f.path)
       };
       group.leaves.push(p);
     }
     const minSep=(this.mobile?6.2:8.8)*Math.max(0.75,unit/8.5);
     relaxLeaves(group.leaves,minSep,g===0?5:4);
     return group;
   });
   const random=seeded(62);
   this.cables=[];
   for(const [a,b,amt] of [[0,1,14],[0,2,16],[0,3,12],[0,4,10],[0,5,8],[1,4,3],[2,3,5],[2,5,4],[3,4,3],[1,5,2]]){
     const A=this.groups[a],B=this.groups[b];
     for(let i=0;i<amt;i++){
      const p=i>3?A.branches[Math.floor(random()*A.branches.length)]:A.root;
      const q=i>2?B.branches[Math.floor(random()*B.branches.length)]:B.root;
      this.cables.push({a,b,p,q,k:(random()-.53)*(i<3?.30:.58),weight:i<2?.24:.042+random()*.078});
     }
   }
 }
 background(){
   const w=this.w,h=this.h,rand=seeded(81315);
   this.bg=surface(w,h,this.dpr);
   const c=this.bg.getContext('2d');
   c.fillStyle='#161513';c.fillRect(0,0,w,h);
   // Subtle warm espresso depth lift in center
   halo(c,{x:w*.49,y:h*.45},w*.58,'62,55,40',.22);
   // Whisper-quiet precision grid dots on dark drafting surface
   c.fillStyle='rgba(230,226,218,0.028)';
   for(let x=16;x<w;x+=36){
     for(let y=16;y<h;y+=36){
       c.fillRect(x,y,1,1);
     }
   }
   for(let i=0;i<w*h/540;i++){
      const v=rand()**3;
      const p={x:rand()*w,y:rand()*h};
      dot(c,p,.22+rand()*.55,tint(i%4===0?'230,226,218':'185,176,158',.04+v*.19));
      if(i%113===0)halo(c,p,3.0,'217,192,106',.08);
   }
 }
 project(p){return {x:(p.x-this.w/2)*this.scale+this.w/2+this.tx,y:(p.y-this.h/2)*this.scale+this.h/2+this.ty}}
 zoom(newScale,x=this.w/2,y=this.h/2){
   const k=clamp(newScale,.4,4.8)/this.scale;
   this.tx+=(x-this.w/2-this.tx)*(1-k);this.ty+=(y-this.h/2-this.ty)*(1-k);
   this.scale*=k;this.redraw();this.onzoom?.();
 }
 reset(){this.tx=this.ty=0;this.scale=1;this.redraw();this.onzoom?.()}

 set(commit,options){
   const now=performance.now();
   const prevCommitId=this.lastCommitId;
   const commitChanged=prevCommitId!==null&&prevCommitId!==commit.id;
   const stepForward=commitChanged&&commit.id>prevCommitId;
   const jumpSize=commitChanged?Math.abs(commit.id-prevCommitId):0;

   const visibleIds=new Set();
   if(this.groups){
     for(let g=0;g<this.groups.length;g++){
       const n=commit.counts[g];
       const leaves=this.groups[g].leaves;
       for(let i=0;i<n&&i<leaves.length;i++)visibleIds.add(leaves[i].f.id);
     }
   }

   if(commitChanged&&options.motion&&this.groups){
     this.changedAt=now;
     const changedSet=new Set(commit.changed.map(f=>f.id));
     const bornList=[];
     const pulseList=[];

     for(let g=0;g<this.groups.length;g++){
       if(options.hidden?.includes(g))continue;
       const group=this.groups[g];
       const n=commit.counts[g];
       for(let i=0;i<n&&i<group.leaves.length;i++){
         const p=group.leaves[i];
         const isNew=stepForward&&this.lastVisibleIds&&!this.lastVisibleIds.has(p.f.id);
         if(isNew)bornList.push({p,col:group.col,g});
         else if(changedSet.has(p.f.id))pulseList.push({p,col:group.col,g});
       }
     }

     const maxBorn=jumpSize>10?6:8;
     const maxPulse=jumpSize>10?4:6;
     bornList.slice(-maxBorn).forEach(({p,col,g},idx)=>{
       this.birthAnims.set(p.f.id,{start:now,delay:Math.min(260,idx*70),dur:1150,p,col,g,isNew:true});
     });
     pulseList.slice(0,maxPulse).forEach(({p,col,g},idx)=>{
       this.pulseAnims.set(p.f.id,{start:now,delay:Math.min(220,idx*65),dur:1050,p,col,g,isNew:false});
     });

     const touchedGroups=[...new Set(commit.changed.map(f=>f.g))].filter(g=>!options.hidden?.includes(g));
     if(touchedGroups.length>1){
       for(let i=0;i<touchedGroups.length-1&&i<3;i++){
         const ga=this.groups[touchedGroups[i]],gb=this.groups[touchedGroups[i+1]];
         if(ga&&gb){
           this.surgeAnims.push({
             q:curve(ga.root,gb.root,(i%2===0?1:-1)*.16),
             col:gb.col,start:now,delay:i*75,dur:880,a:ga.root,b:gb.root
           });
         }
       }
     }
   }

   this.lastCommitId=commit.id;
   this.lastVisibleIds=visibleIds;
   this.commit=commit;
   this.options=options;
   this.redraw();
 }

 redraw(){
   if(!this.groups||!this.bg||!this.commit)return;
   const {w,h,commit,options:o}=this, zoom=this.scale;
   const unit=this.unit*Math.sqrt(zoom);
   const now=performance.now();
   const hoveredFile=this.hover?.file||null;
   const tileFade=this.tileFade();
   const showTiles=tileFade>0.01;
   const neuronFade=1-tileFade;

   if(!this.layer||this.layer.width!==this.bg.width||this.layer.height!==this.bg.height)this.layer=surface(w,h,this.dpr);
   const c=this.layer.getContext('2d');
   c.globalCompositeOperation='source-over';
   c.drawImage(this.bg,0,0,w,h);
   c.globalCompositeOperation='lighter';

   const pr=p=>this.project(p);
   const enabled=g=>!o.hidden.includes(g)&&commit.counts[g]>0;
   this.targets=[];this.flow=[];this.pins=[];this.recent=[];
   this.tileDrawQueue=[];this.subdirDrawQueue=[];this.hoverTileItem=null;

   // Territory atmospheric halos calm down sharply in tile mode for clean readability
   const haloDamp=1-tileFade*0.78;
   const lineDamp=1-tileFade*0.42;
   for(const [g,{root,col}] of this.groups.entries()){
      if(!enabled(g))continue;
      const r=pr(root);
      halo(c,r,unit*(g===0?290:200),col,(g===0?.056:.040)*haloDamp);
   }

   // Sweeping inter-directory cables (fade down in tile mode to eliminate visual noise)
   if(o.links&&neuronFade>0.08){
     for(const {a,b,p,q,k,weight} of this.cables){
       if(!enabled(a)||!enabled(b))continue;
       const span=curve(pr(p),pr(q),k),line=c.createLinearGradient(span.a.x,span.a.y,span.b.x,span.b.y);
       const wgt=weight*Math.max(0,neuronFade-0.06);
       line.addColorStop(0,tint(this.groups[a].col,wgt));line.addColorStop(1,tint(this.groups[b].col,wgt));
       stroke(c,span,line,Math.min(1.1,.56*unit+.16));
       if(weight>.22&&neuronFade>0.35)this.flow.push({q:span,col:this.groups[b].col,idx:this.flow.length});
     }
   }

   const recent=new Set(commit.changed.map(f=>f.id));
   const tileCandidates=[];
   const branchLabels=[];

   for(const [g,group] of this.groups.entries()){
     const {root,col,leaves,branches}=group,label=this.labels[g];
     const groupName=this.repo.groups[g]?.name||'';
     label.hidden=!enabled(g)||!o.labels||!groupName;
     if(!enabled(g))continue;
     const core=pr(root);
     const n=commit.counts[g],size=g>0?.86:1;
     const densityScale=Math.max(0.62,Math.min(1,165/Math.max(100,n)));

     for(let i=0;i<Math.min(n,branches.length);i++){
        const branch=branches[i],center=pr(branch);
        const path=curve(core,center,branch.k);
        // Clean primary structural trunk (root -> branch) stays softly visible in tile mode
        stroke(c,path,tint(col,(.30*densityScale+.08)*lineDamp),showTiles?1.0:.95*unit);
        if(neuronFade>0.08)stroke(c,path,tint(col,.055*densityScale*neuronFade),2.4*unit);
        if(i%3===0&&neuronFade>0.35)this.flow.push({q:path,col,idx:this.flow.length});
        // Cross-mesh ring links fade out completely in tile mode
        if(o.links&&neuronFade>0.08){
          const next=pr(branches[(i+1)%branches.length]);
          stroke(c,curve(center,next,branch.k*.6),tint(col,.09*densityScale*neuronFade),.62*unit);
        }
        halo(c,center,36*unit,col,.052*densityScale*haloDamp);

        // Sub-cluster decorative neurons and secondary spokes fade completely away in tile mode!
        if(neuronFade>0.04){
          for(let j=0;j<6&&i+branches.length*j<n;j++){
            const sub=branch.sub[j],pt=pr(sub);
            stroke(c,curve(center,pt,sub.k),tint(col,(.26*densityScale+.05)*neuronFade),.72*unit);
            if(j%3===0)stroke(c,curve(core,pt,branch.k+.03),tint(col,.09*densityScale*neuronFade),.58*unit);
            luminous(c,pt,(2.0+j*.14)*unit*size,col,(.70*densityScale+.14)*neuronFade,.85);
          }
          luminous(c,center,(i%3===0?4.0:3.3)*unit*size,col,.88*neuronFade,.9);
          halo(c,center,11*unit,col,.14*haloDamp);
        }else{
          // Subtle crisp anchor dot at branch junction in deep tile mode
          c.globalCompositeOperation='source-over';
          dot(c,center,2.8,'#161513');
          dot(c,center,1.9,tint(col,0.65));
          c.globalCompositeOperation='lighter';
        }

        // Queue crisp subdirectory chip with total file count in that branch
        if(showTiles&&center.x>24&&center.y>24&&center.x<w-24&&center.y<h-24){
          const repLeaf=leaves[i];
          if(repLeaf&&repLeaf.subdir){
            let bCount=0;
            for(let m=i;m<n;m+=branches.length)bCount++;
            branchLabels.push({text:repLeaf.subdir,count:bCount,x:Math.round(center.x),y:Math.round(center.y-14),col});
          }
        }
     }

     for(let i=0;i<n;i++){
        const p=leaves[i],tip=pr(p),parent=pr(p.anchor),bright=recent.has(p.f.id);
        const rad=p.r*unit*size;
        if(tip.x<-180||tip.y<-56||tip.x>w+180||tip.y>h+56)continue;

        const birth=this.birthAnims.get(p.f.id);
        const isBirthing=birth&&o.motion&&(now-birth.start)<(birth.delay+birth.dur);
        const isHover=hoveredFile?.id===p.f.id;

        if(!isBirthing&&neuronFade>0.04){
          // Organic neural web & glowing neurons fade smoothly away as tiles emerge
          stroke(c,curve(parent,tip,p.k),tint(col,(.24*p.opacity+.04)*densityScale*neuronFade),.48*unit+.16);
          if(i%4===1&&o.links)stroke(c,curve(tip,pr(p.branch),-p.k),tint(col,.08*densityScale*neuronFade),.52*unit);
          if(i%8===2&&o.links)stroke(c,curve(tip,pr(leaves[i-1]),p.k),tint(col,.075*densityScale*neuronFade),.50*unit);

          luminous(c,tip,rad,col,p.opacity*(.66+.26*densityScale)*neuronFade,.82);
          if(bright){
            this.recent.push({tip,col});
            halo(c,tip,14*unit,col,.40*neuronFade);
            dot(c,tip,2.7*unit,tint('217,192,106',.95*neuronFade));
            dot(c,tip,1.4*unit,tint('245,241,232',neuronFade));
          }
        }

        const revs=p.f.changes.filter(cid=>cid<=commit.id).length;
        const isNew=p.f.born===commit.id;

        if(showTiles){
          // Priority: hovered > active changed > newly created > highest revision count (hotspots)
          const prio=isHover?1000:bright?500+revs:isNew?400:revs;
          tileCandidates.push({p,tip,col,bright,isHover,isNew,isBirthing,revs,rad,prio});
        }else{
          this.targets.push({x:tip.x,y:tip.y,rad:Math.max(rad,5.5),file:p.f,node:p,group,isTile:false});
        }
     }

     // Crisp root hub (calm architectural anchor in tile mode)
     halo(c,core,showTiles?22:30*unit,col,(showTiles?.22:.36)*haloDamp);
     halo(c,core,14*unit,col,.32*haloDamp);
     c.globalCompositeOperation='source-over';
     dot(c,core,showTiles?6.5:(g===0?7.6:5.8)*unit,'#161513');
     dot(c,core,showTiles?4.6:(g===0?5.8:4.4)*unit,tint(col,.98));
     dot(c,core,showTiles?2.0:(g===0?2.6:2.0)*unit,'#f5f1e8');
     c.globalCompositeOperation='lighter';

     const offset=this.mobile?22:30;
     label.style.left=core.x+'px';label.style.top=core.y+offset+'px';
   }

   // Subtle contributor avatars anchored on outer flanks (cleanly hide in deep tile mode to avoid overlap)
   const positions=this.mobile?mobilePortraits:portraits;
   this.shownUsers=new Set();
   const hideAvatarsForTiles=tileFade>0.38;
   this.avatars.forEach((el,g)=>{
     const person=this.actor(g);
     const minCommitForAvatar=this.repo.isLive?1:g*44;
     el.hidden=hideAvatarsForTiles||!o.people||!enabled(g)||person===null||commit.id<minCommitForAvatar||this.mobile&&g===3;
     if(el.hidden)return;
     this.shownUsers.add(person);
     const pos=positions[g],time=commit.id/75;
     const p=pr(this.xy(pos[0]+Math.sin(time+g)*1.3,pos[1]+Math.cos(time+g)*2.0));
     el.style.left=p.x+'px';el.style.top=p.y+'px';
     const pName=personName(person,this.repo);
     const uKey=(this.repo.isLive?'L:':'S:')+person;
     if(el.dataset.userKey!==uKey){
       el.dataset.userKey=uKey;el.dataset.user=person;el.dataset.tip=pName;el.setAttribute('aria-label',pName);el.innerHTML=face(person,w<970?24:30,this.repo);
     }
     const group=this.groups[g],near=group.leaves.slice(0,commit.counts[g]).map(t=>pr(t)).sort((a,b)=>Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(p.x-b.x,p.y-b.y));
     for(const ix of [2,10]){
       if(near[ix]&&neuronFade>0.12){
        const q=curve(p,near[ix],.17);
        stroke(c,q,tint(group.col,.34*neuronFade),.9*unit);
        if(neuronFade>0.35)this.flow.push({q,col:group.col,idx:this.flow.length});
       }
     }
     this.pins.push({p,person,g});
   });

   // Plan clean, spacious, non-overlapping FILE TILES when zoomed in!
   // Connectors ONLY draw to visible tiles — zero dangling lines or stray background dots!
   if(showTiles){
     const placed=[];
     // Reserve folder hub + badge rects so tiles never cover directory nodes or labels
     for(let g=0;g<this.groups.length;g++){
       if(!enabled(g))continue;
       const core=pr(this.groups[g].root);
       if(o.labels){
         const tw=this.repo.groups[g].name.length*7+52;
         placed.push({x:core.x-tw/2,y:core.y-14,w:tw,h:64});
       }else{
         placed.push({x:core.x-14,y:core.y-14,w:28,h:28});
       }
     }
     // Reserve corner HUD chrome so tiles stay clear of date/metrics, view switcher, commit card, and zoom controls
     const hudPlaced=[];
     if(!this.mobile){
       hudPlaced.push({x:0,y:0,w:Math.min(400,w*0.33),h:96}); // .summary
       hudPlaced.push({x:w-Math.min(246,w*0.21),y:0,w:Math.min(246,w*0.21),h:76}); // .views
       hudPlaced.push({x:0,y:h-186,w:Math.min(452,w*0.36),h:186}); // #commit with file chips
       hudPlaced.push({x:w-128,y:h-202,w:128,h:202}); // .map-tools
     }else{
       hudPlaced.push({x:0,y:0,w:w,h:82});
       hudPlaced.push({x:0,y:h-120,w:w,h:120});
     }
     for(const r of hudPlaced)placed.push(r);

     // Queue crisp subdirectory orientation chips (with file count!)
     if(tileFade>0.48){
       const subPlaced=[];
       c.font='600 10px "Red Hat Mono", ui-monospace, monospace';
       for(const bl of branchLabels){
         const txt=`${bl.text}/ · ${bl.count}`;
         const tw=Math.round(c.measureText(txt).width+14);
         const rect={x:Math.round(bl.x-tw/2),y:Math.round(bl.y-10),w:tw,h:20};
         if(placed.some(r=>rectsOverlap(r,rect,8))||subPlaced.some(r=>rectsOverlap(r,rect,10)))continue;
         subPlaced.push(rect);
         placed.push(rect);
         this.subdirDrawQueue.push({rect,txt,col:bl.col,alpha:Math.min(1,(tileFade-0.48)/0.42)*0.94});
       }
     }

     // Sort candidates: hovered > changed > new > high revision count (hotspots first!)
     tileCandidates.sort((a,b)=>b.prio-a.prio);
     const tileH=this.mobile?32:36;
     const pad=this.mobile?8:(zoom>2.8?10:12);
     const chipFont='600 9.5px "Red Hat Mono", ui-monospace, monospace';
     const nameFont=`600 ${tileH<=32?11.5:12.5}px "Schibsted Grotesk", sans-serif`;

     for(const item of tileCandidates){
       const {p,tip,col,bright,isHover,isNew,isBirthing,revs,rad}=item;
       if(isBirthing){
         this.targets.push({x:tip.x,y:tip.y,rad:Math.max(rad,6),file:p.f,node:p,group:this.groups[p.g],isTile:false});
         continue;
       }
       // Measure exact crisp tile width
       c.font=chipFont;
       const badgeW=Math.round(c.measureText(p.badge).width+10);
       c.font=nameFont;
       const nameW=Math.round(c.measureText(p.baseName).width);
       const isHot=!isNew&&revs>=15;
       const pillExtra=isNew?38:revs>9?(isHot?38:31):revs>1?26:0;
       const tileW=Math.min(224,Math.max(114,13+badgeW+9+nameW+14+pillExtra));
       const rect={x:Math.round(tip.x-tileW/2),y:Math.round(tip.y-tileH/2),w:tileW,h:tileH};

       if(isHover){
         this.hoverTileItem={item,rect,tileW,tileH};
         this.targets.push({x:tip.x,y:tip.y,hw:tileW/2,hh:tileH/2,rad:Math.max(rad,10),file:p.f,node:p,group:this.groups[p.g],isTile:true});
         continue;
       }

       const onScreen=rect.x+rect.w>=8&&rect.y+rect.h>=8&&rect.x<=w-8&&rect.y<=h-8;
       const fits=onScreen&&!placed.some(r=>rectsOverlap(r,rect,pad));
       if(fits){
         placed.push(rect);
         // Draw clean architectural connector curve ONLY for visible placed tiles!
         const brP=pr(p.branch);
         const hl=bright||isNew;
         c.globalCompositeOperation='source-over';
         stroke(c,curve(brP,tip,p.k*0.65),hl?tint('217,192,106',0.46*tileFade):tint(col,0.24*tileFade),hl?1.25:1.0);
         c.globalCompositeOperation='lighter';
         this.tileDrawQueue.push({
           rect,tileW,tileH,tip,
           name:p.baseName,badge:p.badge,col,
           isChanged:bright,isNew,revs,
           alpha:hoveredFile?tileFade*0.56:tileFade
         });
         this.targets.push({x:tip.x,y:tip.y,hw:tileW/2,hh:tileH/2,rad:Math.max(rad,10),file:p.f,node:p,group:this.groups[p.g],isTile:true});
       }else if(tileFade<=0.35){
         // Only show subtle fallback dots during early cross-fade — NEVER leave cluttered stray dots in tile mode
         const dotR=Math.max(2.0,Math.min(3.2,rad*0.72));
         if(bright||isNew){
           dot(c,tip,dotR+1.6,'#161513');
           dot(c,tip,dotR+0.4,tint('217,192,106',1-tileFade*2.4));
         }else{
           dot(c,tip,dotR,tint(col,0.58*(1-tileFade*2.4)));
         }
         this.targets.push({x:tip.x,y:tip.y,rad:Math.max(dotR+3,6),file:p.f,node:p,group:this.groups[p.g],isTile:false});
       }
     }
   }

   // Highlight full clean path when hovering a neuron or file tile
   if(hoveredFile&&this.hover?.node&&this.hover?.group){
     const node=this.hover.node,group=this.hover.group,col=group.col;
     const coreP=pr(group.root),brP=pr(node.branch),ancP=pr(node.anchor),tipP=pr(node);
     stroke(c,curve(coreP,brP,node.branch.k),tint(col,.88),1.9);
     if(showTiles){
       stroke(c,curve(brP,tipP,node.k*0.65),tint(col,.94),1.75);
     }else{
       if(node.anchor!==node.branch)stroke(c,curve(brP,ancP,node.anchor.k||0),tint(col,.82),1.5*unit);
       stroke(c,curve(ancP,tipP,node.k),tint(col,.95),1.55*unit);
     }
   }

   this.ready=true;
   this.frame(now);
 }

 actor(g){
    if(this.repo?.isLive){
      for(let i=this.commit.id;i>=1;i--){
        const c=this.repo.commits[i];
        if(c&&c.g===g&&!this.shownUsers.has(c.author))return c.author;
      }
      return null;
    }
    const fav=[2,1,3,4];
    if(this.commit.id===this.repo.focus)return fav[g];
    for(let i=this.commit.id;i>Math.max(0,this.commit.id-72);i--){
      const c=this.repo.commits[i];if(c&&c.g===g&&c.author<9&&!this.shownUsers.has(c.author))return c.author;
    }
    return null;
 }

 frame(time){
   if(!this.ready)return;
   const c=this.canvas.getContext('2d'),{w,h,dpr}=this;
   const pr=p=>this.project(p);
   const unit=this.unit*Math.sqrt(this.scale);
   const tileFade=this.tileFade();

   c.setTransform(dpr,0,0,dpr,0,0);
   c.globalCompositeOperation='source-over';
   c.drawImage(this.layer,0,0,w,h);

   if(this.options.motion){
     c.globalCompositeOperation='lighter';

     // 1. Calm living ambient comet pulses (drastically softened in tile mode for zero distraction)
     const pulseDamp=1-tileFade*0.86;
     if(pulseDamp>0.06){
       for(const {q,col,idx} of this.flow){
         const t=(time*.00023*(1+(idx%6)*.12)+idx*.311)%1;
         const pt=along(q,t);
         const alpha=Math.sin(t*Math.PI)*pulseDamp;
         strokeSegment(c,q,Math.max(0,t-.085),t,tint(col,.38*alpha),1.25);
         halo(c,pt,5.5,col,.30*alpha);
         dot(c,pt,1.45,tint('245,241,232',.85*alpha));
       }
     }

     // 2. Cross-directory signal surge comets
     for(let i=this.surgeAnims.length-1;i>=0;i--){
       const s=this.surgeAnims[i];
       const raw=(time-s.start-s.delay)/s.dur;
       if(raw>=1){this.surgeAnims.splice(i,1);continue}
       if(raw<0)continue;
       const t=easeOutCubic(raw);
       const fade=Math.sin(raw*Math.PI);
       const q=curve(pr(s.a),pr(s.b),.16);
       strokeSegment(c,q,Math.max(0,t-.24),t,tint(s.col,.72*fade),2.0*unit);
       const head=along(q,t);
       halo(c,head,14*unit,s.col,.58*fade);
       dot(c,head,2.4*unit,tint('245,241,232',fade));
     }

     // 3. Calm new-neuron entry animation (axon grows smoothly -> soft directory-colored bloom, ZERO ripple rings)
     let needLayerBake=false;
     const callouts=[];
     for(const [id,anim] of this.birthAnims){
       const raw=(time-anim.start-anim.delay)/anim.dur;
       if(raw>=1){
         this.birthAnims.delete(id);
         needLayerBake=true;
         continue;
       }
       if(raw<0)continue;

       const {p,col}=anim;
       const parentP=pr(p.anchor),tipP=pr(p);
       if(tileFade<0.55){
         const q=curve(parentP,tipP,p.k);
         const growT=easeOutCubic(Math.min(1,raw/0.52));
         strokePartial(c,q,growT,tint(col,.62*(1-raw*0.35)),1.15*unit);
         if(raw<0.56){
           const lead=along(q,growT);
           halo(c,lead,7.5*unit,col,.42*(1-raw*1.2));
           dot(c,lead,1.8*unit,'#f5f1e8');
         }
         if(raw>0.30){
           const bRaw=Math.min(1,(raw-0.30)/0.40);
           const scale=easeOutCubic(bRaw);
           const bloomFade=1-Math.max(0,(raw-0.36)/0.64);
           const nr=p.r*unit*(0.6+0.55*scale);
           halo(c,tipP,(10+bloomFade*10)*unit,col,.34*bloomFade);
           dot(c,tipP,nr,tint(col,.92));
           dot(c,tipP,Math.max(1.0,nr*.46),tint('245,241,232',.88));
         }
         if(tileFade<0.25&&raw>0.22&&raw<0.94){
           const ca=Math.sin(((raw-0.22)/0.72)*Math.PI);
           callouts.push({tip:tipP,text:p.baseName,col,isNew:true,alpha:Math.min(1,ca*1.35)});
         }
       }
     }
     if(needLayerBake&&!this._baking){
       this._baking=true;
       this.redraw();
       this._baking=false;
       return;
     }

     // 4. Calm modified-neuron glow impulse (soft directory-colored path pulse, ZERO yellow ripple rings)
     for(const [id,anim] of this.pulseAnims){
       const raw=(time-anim.start-anim.delay)/anim.dur;
       if(raw>=1){this.pulseAnims.delete(id);continue}
       if(raw<0)continue;

       const {p,col,g}=anim;
       const group=this.groups[g];
       if(!group||tileFade>=0.55)continue;
       const coreP=pr(group.root),brP=pr(p.branch),ancP=pr(p.anchor),tipP=pr(p);

       if(raw<0.45){
         const t1=easeOutCubic(Math.min(1,raw/0.38));
         const q1=curve(coreP,brP,p.branch.k);
         strokeSegment(c,q1,Math.max(0,t1-.32),t1,tint(col,.55*(1-raw)),1.35*unit);
         halo(c,along(q1,t1),6.5*unit,col,.34*(1-raw));
       }
       if(raw>0.24&&raw<0.68){
         const t2=easeOutCubic(Math.min(1,(raw-0.24)/0.34));
         const q2=curve(ancP,tipP,p.k);
         strokeSegment(c,q2,Math.max(0,t2-.38),t2,tint(col,.66*(1-raw*.5)),1.25*unit);
         halo(c,along(q2,t2),7*unit,col,.36*(1-raw*.4));
       }
       if(raw>0.48){
         const fRaw=(raw-0.48)/0.52;
         const fade=Math.sin(fRaw*Math.PI);
         halo(c,tipP,12*unit,col,.34*fade);
         dot(c,tipP,(2.1+0.9*fade)*unit,tint('245,241,232',.85*fade));
       }
       if(tileFade<0.25&&raw>0.30&&raw<0.92&&callouts.length<2){
         const ca=Math.sin(((raw-0.30)/0.62)*Math.PI);
         callouts.push({tip:tipP,text:p.baseName,col,isNew:false,alpha:Math.min(1,ca*1.2)});
       }
     }

     c.globalCompositeOperation='source-over';

     // Draw up to 2 quiet non-overlapping floating filename labels during calm playback at normal zoom
     if(callouts.length&&tileFade<0.25){
       const cPlaced=[];
       if(this.labels){
         for(const el of this.labels){
           if(el.hidden)continue;
           const lx=parseFloat(el.style.left),ly=parseFloat(el.style.top);
           if(!Number.isNaN(lx))cPlaced.push({x:lx-54,y:ly-18,w:108,h:36});
         }
       }
       cPlaced.push({x:0,y:0,w:Math.min(390,w*0.32),h:92});
       cPlaced.push({x:0,y:h-186,w:Math.min(452,w*0.36),h:186});
       let shown=0;
       for(const co of callouts){
         if(shown>=2)break;
         const prefix=co.isNew?'+ ':'';
         const labelTxt=prefix+co.text;
         c.font='600 10.5px "Schibsted Grotesk", sans-serif';
         const tw=Math.round(c.measureText(labelTxt).width+22);
         const th=22;
         const rx=Math.round(co.tip.x-tw/2);
         const ry=Math.round(co.tip.y-th-10);
         if(rx<8||ry<8||rx+tw>w-8||ry+th>h-8)continue;
         const rect={x:rx,y:ry,w:tw,h:th};
         if(cPlaced.some(r=>rectsOverlap(r,rect,8)))continue;
         cPlaced.push(rect);
         shown++;
         c.save();
         c.globalAlpha=co.alpha*0.95;
         roundRectPath(c,rx+0.5,ry+0.5,tw-1,th-1,6);
         c.fillStyle='rgba(22,21,19,0.92)';
         c.fill();
         c.strokeStyle=co.isNew?tint(co.col,0.68):'rgba(255,255,255,0.16)';
         c.lineWidth=1;
         c.stroke();
         dot(c,{x:rx+9,y:ry+th/2},2.6,tint(co.col,0.95));
         c.textAlign='left';c.textBaseline='middle';
         c.fillStyle=co.isNew?'#f5f1e8':'#d8d3c8';
         c.fillText(labelTxt,rx+15,ry+th/2+0.5);
         c.restore();
       }
     }
   }

   // Draw crisp pixel-snapped subdirectory chips & file tiles ON TOP of canvas layer & ambient motion
   if(tileFade>0.01){
     c.globalCompositeOperation='source-over';
     if(this.subdirDrawQueue?.length){
       c.font='600 10px "Red Hat Mono", ui-monospace, monospace';
       for(const s of this.subdirDrawQueue){
         const {rect,txt,col,alpha}=s;
         c.save();
         c.globalAlpha=alpha;
         roundRectPath(c,rect.x+0.5,rect.y+0.5,rect.w-1,rect.h-1,5);
         c.fillStyle='rgba(20,19,17,0.92)';
         c.fill();
         c.strokeStyle=tint(col,0.34);
         c.lineWidth=1;
         c.stroke();
         c.textAlign='center';c.textBaseline='middle';
         c.fillStyle=tint(col,0.96);
         c.fillText(txt,Math.round(rect.x+rect.w/2),Math.round(rect.y+rect.h/2)+0.5);
         c.restore();
       }
     }
     if(this.tileDrawQueue?.length){
       const ms=0.90+0.10*tileFade;
       for(const td of this.tileDrawQueue){
         const mw=td.tileW*ms,mh=td.tileH*ms;
         drawFileTile(c,{
           x:td.tip.x-mw/2,y:td.tip.y-mh/2,w:mw,h:mh,
           name:td.name,badge:td.badge,col:td.col,
           isChanged:td.isChanged,isHover:false,isNew:td.isNew,
           alpha:td.alpha,revs:td.revs
         });
       }
     }
     if(this.hoverTileItem){
       const {item,rect,tileW,tileH}=this.hoverTileItem;
       drawFileTile(c,{
         x:rect.x,y:rect.y,w:tileW,h:tileH,
         name:item.p.baseName,badge:item.p.badge,col:item.col,
         isChanged:item.bright,isHover:true,isNew:item.isNew,
         alpha:1,revs:item.revs
       });
     }
   }

   // Crisp dual-ring reticle only when hovering a neuron dot (tiles already highlight themselves)
   if(this.hover&&!this.hover.isTile){
     const {x,y}=this.hover;
     c.beginPath();c.arc(x,y,8.5,0,Math.PI*2);c.strokeStyle='#e6e2da';c.lineWidth=1.45;c.stroke();
     c.beginPath();c.arc(x,y,12.5,0,Math.PI*2);c.strokeStyle='rgba(230,226,218,0.28)';c.lineWidth=1.0;c.stroke();
   }
 }

 nearest(x,y){
   // Check visible file tiles first (exact hit test over full rounded card area)
   for(let i=this.targets.length-1;i>=0;i--){
     const p=this.targets[i];
     if(p.isTile&&Math.abs(x-p.x)<=p.hw&&Math.abs(y-p.y)<=p.hh){
       return p;
     }
   }
   // Then check circular neuron dots
   let min=11,pick=null;
   for(const p of this.targets){
     if(p.isTile)continue;
     const distance=(p.x-x)**2+(p.y-y)**2;
     if(distance<min*min){min=Math.sqrt(distance);pick=p}
   }
   return pick;
 }
}
