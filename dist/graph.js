'use strict';
/* Tree layout in scene coordinates. The hubs are directories, their leaves
   are files. Stable positions keep a file in place across the replay. */
const wideLayout=[
 [47.5,48.5,[[39,35,8],[42,56,6],[51.3,34,6],[46.2,26,6],[54,60,6.5],[54.8,44,6],[37,50,5.5],[47.8,62,5],[42,43,5],[50,52,4.5],[44,48,5],[48,39,5]]],
 [24,36,[[15,33,7.3],[22,24,5.8],[29.8,26.4,6.5],[30,40,6],[19,49,7],[27,53,4.5],[10,48,4.5],[21,38,4.4]]],
 [74,42,[[67,35,6.2],[76,25,6.7],[82.2,35,6.3],[86,50,6.3],[77,55,6.5],[67,49,5],[77,38,4],[89.5,31,4.6]]],
 [63.5,73,[[58,80,5.6],[66,88,5.3],[72,75.6,5.8],[64,63,4.5],[76.6,69,4.8],[67,75,4.6]]],
 [38.8,75,[[34,67,4.8],[35.8,86,4.7],[44,84.8,5.2],[45,71,4.5],[37.8,77,3.8]]],
 [59,19.5,[[53,13,3.7],[61,8.5,3.8],[65,19,4.4],[58.7,27,3.6]]]
];
const portraitLayout=[
 [48,45,[[34,39,10],[54,36,9],[59,47,10],[33,49,9],[46,54,8],[45,42,7]]],
 [22,31,[[11,26,8],[25,21,10],[34,28,9],[17,37,10],[22,29,9]]],
 [79,39,[[86,28,10],[72,33,9],[88,45,11],[72,47,8],[78,40,6]]],
 [68,64,[[60,59,8],[76,58,9],[81,68,7],[60,71,10],[68,65,7]]],
 [24,63,[[14,57,9],[16,69,10],[34,69,9],[34,58,9]]],
 [57,21,[[47,19,7],[63,16,9],[62,27,9]]]
];
const portraits=[[51.5,23],[14.4,43],[81.2,57.5],[55.6,82]];
const mobilePortraits=[[41,32],[11,42],[86,54],[49,71]];
const mix=(a,b,p)=>a+(b-a)*p;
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
function stroke(c,q,color,width){
 c.beginPath();c.moveTo(q.a.x,q.a.y);c.quadraticCurveTo(q.x,q.y,q.b.x,q.b.y);c.lineWidth=width;c.strokeStyle=color;c.stroke();
}
function dot(c,p,r,color){c.fillStyle=color;c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.fill()}
function halo(c,p,r,col,alpha){
 const g=c.createRadialGradient(p.x,p.y,0,p.x,p.y,r);
 g.addColorStop(0,tint(col,alpha));g.addColorStop(.29,tint(col,alpha*.48));g.addColorStop(1,tint(col,0));
 c.fillStyle=g;c.fillRect(p.x-r,p.y-r,r*2,r*2);
}
function luminous(c,p,r,col,alpha=1){
 if(r>1.4)halo(c,p,r*3.5,col,.22*alpha);
 dot(c,p,r,tint(col,alpha));
 if(r>2.65)dot(c,p,r*.62,tint('216,235,255',.36*alpha));
}
function surface(w,h,dpr){
 const cv=document.createElement('canvas');cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr);
 cv.getContext('2d').scale(dpr,dpr);return cv;
}
class Constellation{
 constructor(canvas,tags){
  this.canvas=canvas;this.dom=tags;this.scale=1;this.tx=0;this.ty=0;this.options={};
  this.ready=false;this.targets=[];this.flow=[];this.portraitImage=new Image();this.portraitImage.src='./assets/contributors.webp';
 }
 resize(){
   const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
   if(!w||!h)return;
   this.w=w;this.h=h;this.dpr=Math.min(devicePixelRatio||1,2);
   this.canvas.width=Math.round(w*this.dpr);this.canvas.height=Math.round(h*this.dpr);
   this.mobile=w<640||w/h<1.03;
   this.unit=Math.max(.7,Math.min(1.35,Math.min(w/1150,h/555)));
   this.layout();this.background();this.redraw();
 }
 load(repo){
   this.repo=repo;
   this.dom.innerHTML=repo.groups.map(group=>'<button class="tag" style="--c:'+group.color+'" data-group="'+group.g+'">'+icon('folder',15)+group.name+'</button>').join('')+
    [0,1,2,3].map(g=>'<button class="person" style="--c:'+colors[g]+'"></button>').join('');
   this.labels=[...this.dom.querySelectorAll('.tag')];this.avatars=[...this.dom.querySelectorAll('.person')];
   this.layout();
 }
 xy(x,y){
   let w=this.w,h=this.h;
   if(this.mobile){return {x:w*x/100,y:Math.min(72,h*.12)+(h-Math.min(109,h*.21)-Math.min(72,h*.12))*(y-11)/66}}
   const areaW=Math.min(w,2.5*h), areaH=Math.min(h,w*.72);
   const compact=clamp((590-h)/160,0,1);
   if(y<35)y+=compact*(35-y)*.15;
   if(x>31&&x<51&&y>60)x+=clamp((1180-w)/210,0,1)*3.5;
   return {x:(w-areaW)/2+areaW*x/100,y:(h-areaH)/2+areaH*y/100};
 }
 layout(){
   if(!this.repo||!this.w)return;
   const rand=seeded(184+this.repo.projectIndex*78),leg=this.mobile?portraitLayout:wideLayout;
   const unit=Math.min(this.w,(this.mobile?1:2.06)*this.h)/100;
   this.groups=leg.map(([x,y,children],g)=>{
     const root=this.xy(x,y),col=rgb(colors[g]),group={root,col,leaves:[],branches:[]};
     for(const [bx,by,r] of children){
       const p=this.xy(bx,by);
       const branch={...p,span:r*unit*(.87+rand()*.35),turn:rand()*6.28,sub:[],k:rand()*.4-.2};
       for(let j=0;j<6;j++){
         const angle=branch.turn+j*1.047+rand()*.34,dist=branch.span*(.24+rand()*.44);
         branch.sub.push({x:p.x+Math.cos(angle)*dist,y:p.y+Math.sin(angle)*dist*.85,k:rand()*.44-.22});
       }
       group.branches.push(branch);
     }
     const len=children.length;
     for(const f of this.repo.groups[g].files){
       const i=f.k%len,branch=group.branches[i],u=Math.floor(f.k/len),sub=branch.sub[u%6];
       const r1=branch.span*(.24+rand()*.68);
       const angle=rand()*6.283;
       let ox,oy,anchor;
       if(rand()<.37){
          anchor=branch;ox=Math.cos(angle)*r1;oy=Math.sin(angle)*r1*.81;
       }else{
          anchor=sub;const k=u%6;
          ox=(sub.x-branch.x)*.38+Math.cos(angle)*r1*.58;oy=(sub.y-branch.y)*.38+Math.sin(angle)*r1*.46;
       }
       const p={x:anchor.x+ox,y:anchor.y+oy,r:(rand()**2*2.25+1.12)*(.78+rand()*.52),opacity:.56+rand()*.44,k:rand()*.46-.23,anchor,branch,f};
       group.leaves.push(p);
     }
     return group;
   });
   const random=seeded(62);
   this.cables=[];
   for(const [a,b,amt] of [[0,1,20],[0,2,23],[0,3,17],[0,4,13],[0,5,10],[1,4,4],[2,3,7],[2,5,5],[3,4,4],[1,5,3]]){
     const A=this.groups[a],B=this.groups[b];
     for(let i=0;i<amt;i++){
      const p=i>4?A.branches[Math.floor(random()*A.branches.length)]:A.root;
      const q=i>2?B.branches[Math.floor(random()*B.branches.length)]:B.root;
      this.cables.push({a,b,p,q,k:(random()-.53)*(i<4?.32:.64),weight:i<2?.33:.06+random()*.124});
     }
   }
 }
 background(){
   const w=this.w,h=this.h,rand=seeded(81315);
   this.bg=surface(w,h,this.dpr);
   const c=this.bg.getContext('2d');
   c.fillStyle='#06080e';c.fillRect(0,0,w,h);
   halo(c,{x:w*.49,y:h*.45},w*.59,'18,36,74',.24);
   for(let i=0;i<w*h/340;i++){
      const v=rand()**3;
      const p={x:rand()*w,y:rand()*h};
      dot(c,p,.23+rand()*.7,tint(i%4===0?'180,206,255':'103,148,232',.09+v*.51));
      if(i%67===0)halo(c,p,4,'112,163,255',.16);
   }
 }
 project(p){return {x:(p.x-this.w/2)*this.scale+this.w/2+this.tx,y:(p.y-this.h/2)*this.scale+this.h/2+this.ty}}
 zoom(newScale,x=this.w/2,y=this.h/2){
   const k=clamp(newScale,.4,4.5)/this.scale;
   this.tx+=(x-this.w/2-this.tx)*(1-k);this.ty+=(y-this.h/2-this.ty)*(1-k);
   this.scale*=k;this.redraw();
 }
 reset(){this.tx=this.ty=0;this.scale=1;this.redraw()}
 set(commit,options){
   if(this.commit&&this.commit.id!==commit.id)this.changedAt=performance.now();
   this.commit=commit;this.options=options;this.redraw();
 }
 redraw(){
   if(!this.groups||!this.bg||!this.commit)return;
   const {w,h,commit,options:o}=this, zoom=this.scale;
   const unit=this.unit*Math.sqrt(zoom);
   
   if(!this.layer||this.layer.width!==this.bg.width||this.layer.height!==this.bg.height)this.layer=surface(w,h,this.dpr);
   const c=this.layer.getContext('2d');
   c.globalCompositeOperation='source-over';c.drawImage(this.bg,0,0,w,h);c.globalCompositeOperation='lighter';
   const pr=p=>this.project(p);
   const enabled=g=>!o.hidden.includes(g)&&commit.counts[g]>0;
   this.targets=[];this.flow=[];this.pins=[];this.recent=[];
   for(const [g,{root,col}] of this.groups.entries()){
      if(!enabled(g))continue;
      const r=pr(root);
      halo(c,r,unit*(g===0?314:217),col,g===0?.117:.073);
   }
   if(o.links){
     for(const {a,b,p,q,k,weight} of this.cables){
       if(!enabled(a)||!enabled(b))continue;
       const span=curve(pr(p),pr(q),k),line=c.createLinearGradient(span.a.x,span.a.y,span.b.x,span.b.y);
       line.addColorStop(0,tint(this.groups[a].col,weight));line.addColorStop(1,tint(this.groups[b].col,weight));
       stroke(c,span,line,Math.min(1.4,.72*unit+.25));
       if(weight>.32)this.flow.push({q:span,col:this.groups[b].col,idx:this.flow.length});
     }
   }
   for(const [g,group] of this.groups.entries()){
     const {root,col,leaves,branches}=group,label=this.labels[g];
     label.hidden=!enabled(g)||!o.labels;
     if(!enabled(g))continue;
     const core=pr(root);
     const n=commit.counts[g],size=g>0?.86:1;
     for(let i=0;i<Math.min(n,branches.length);i++){
        const branch=branches[i],center=pr(branch);
        const path=curve(core,center,branch.k);
        stroke(c,path,tint(col,.52),1.15*unit);stroke(c,path,tint(col,.115),3.1*unit);
        if(i%3===0)this.flow.push({q:path,col,idx:this.flow.length});
        if(o.links){
          const next=pr(branches[(i+1)%branches.length]);
          stroke(c,curve(center,next,branch.k*.6),tint(col,.145),.75*unit);
        }
        halo(c,center,58*unit,col,.109);
        for(let j=0;j<6&&i+branches.length*j<n;j++){
          const sub=branch.sub[j],pt=pr(sub);
          stroke(c,curve(center,pt,sub.k),tint(col,.45),.85*unit);
          if(j%2===0)stroke(c,curve(core,pt,branch.k+.03),tint(col,.18),.75*unit);
          luminous(c,pt,(2.5+j*.22)*unit*size,col,.88);
        }
        luminous(c,center,(i%3===0?5.3:4.5)*unit*size,col);
        halo(c,center,16*unit,col,.31);
     }
     const recent=new Set(commit.changed.map(f=>f.id));
     for(let i=0;i<n;i++){
        const p=leaves[i],tip=pr(p),parent=pr(p.anchor),bright=recent.has(p.f.id);
        const rad=p.r*unit*size;
        if(tip.x<-40||tip.y<-40||tip.x>w+40||tip.y>h+40)continue;
        stroke(c,curve(parent,tip,p.k),tint(col,.4*p.opacity+.09),.55*unit+.22);
        if(i%3===1&&o.links)stroke(c,curve(tip,pr(p.branch),-p.k),tint(col,.16),.66*unit);
        if(i%6===2&&o.links)stroke(c,curve(tip,pr(leaves[i-1]),p.k),tint(col,.13),.65*unit);
        luminous(c,tip,rad,col,p.opacity);
        if(i%2===0){
          // Faint dust softens the edge of each cluster without adding extra file markers.
          const radius=(8+i%32)*unit;
          dot(c,{x:tip.x+Math.cos(i*6.94)*radius,y:tip.y+Math.sin(i*4.33)*radius},.64*unit,tint(col,.38));
        }
        if(bright){this.recent.push({tip,col});halo(c,tip,17*unit,col,.58);dot(c,tip,2.7*unit,'#fff')}
        this.targets.push({...tip,rad,file:p.f});
     }
     halo(c,core,41*unit,col,.65);halo(c,core,20*unit,col,.55);
     dot(c,core,(g===0?8:5.8)*unit,tint(col,1));dot(c,core,(g===0?5.5:3.6)*unit,'#f2f7ff');
     const offset=this.mobile?20:26;
     label.style.left=core.x+'px';label.style.top=core.y+offset+'px';
   }
   const positions=this.mobile?mobilePortraits:portraits;
   this.shownUsers=new Set();
   this.avatars.forEach((el,g)=>{
     const person=this.actor(g);
     el.hidden=!o.people||!enabled(g)||person===null||commit.id<g*44||this.mobile&&g===3;
     if(el.hidden)return;
     this.shownUsers.add(person);
     const pos=positions[g],time=commit.id/75;
     const p=pr(this.xy(pos[0]+Math.sin(time+g)*1.6,pos[1]+Math.cos(time+g)*2.4));
     el.style.left=p.x+'px';el.style.top=p.y+'px';
     if(el.dataset.user!==String(person)){
       el.dataset.user=person;el.dataset.tip=people[person];el.setAttribute('aria-label',people[person]);el.innerHTML=face(person,w<970?24:30);
     }
     const group=this.groups[g],near=group.leaves.slice(0,commit.counts[g]).map(t=>pr(t)).sort((a,b)=>Math.hypot(p.x-a.x,p.y-a.y)-Math.hypot(p.x-b.x,p.y-b.y));
     for(const ix of [2,9,23]){
       if(near[ix]){
        const q=curve(p,near[ix],.17);
        stroke(c,q,tint(group.col,.52),1.05*unit);this.flow.push({q,col:group.col,idx:this.flow.length});
       }
     }
     this.pins.push({p,person,g});
   });
   this.ready=true;this.frame(performance.now());
 }
 actor(g){
    const fav=[2,1,3,4];
    if(this.commit.id===this.repo.focus)return fav[g];
    for(let i=this.commit.id;i>Math.max(0,this.commit.id-72);i--){
      const c=this.repo.commits[i];if(c.g===g&&c.author<9&&!this.shownUsers.has(c.author))return c.author;
    }
    return null;
 }
 frame(time){
   if(!this.ready)return;
   const c=this.canvas.getContext('2d'),{w,h,dpr}=this;
   c.setTransform(dpr,0,0,dpr,0,0);c.globalCompositeOperation='source-over';c.drawImage(this.layer,0,0,w,h);
   if(this.options.motion){
     c.globalCompositeOperation='lighter';
     const age=(time-this.changedAt)/530;
     if(age>=0&&age<1)for(const {tip,col} of this.recent){
        c.strokeStyle=tint(col,(1-age)*.78);c.lineWidth=1.4;
        c.beginPath();c.arc(tip.x,tip.y,(4+age*17)*this.unit,0,Math.PI*2);c.stroke();
        halo(c,tip,22*this.unit,col,.42*(1-age));
     }
     for(const {q,col,idx} of this.flow){
       const t=(time*.00027*(1+(idx%6)*.15)+idx*.311)%1,pt=along(q,t);
       const alpha=Math.sin(t*Math.PI);
       const prior=along(q,Math.max(0,t-.085));c.beginPath();c.moveTo(prior.x,prior.y);c.lineTo(pt.x,pt.y);c.strokeStyle=tint(col,.51*alpha);c.lineWidth=1.45;c.stroke();
       halo(c,pt,7,col,.48*alpha);dot(c,pt,1.65,tint('183,225,255',alpha));
     }
     c.globalCompositeOperation='source-over';
   }
   if(this.hover){
     const {x,y}=this.hover;c.beginPath();c.arc(x,y,8,0,Math.PI*2);c.strokeStyle='white';c.lineWidth=1.25;c.stroke();
   }
 }
 nearest(x,y){
   let min=10,pick=null;
   for(const p of this.targets){
     const distance=(p.x-x)**2+(p.y-y)**2;
     if(distance<min*min){min=Math.sqrt(distance);pick=p}
   }
   return pick;
 }
}
