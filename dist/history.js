'use strict';
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), num=n=>n.toLocaleString('en-US');
const esc=s=>String(s??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const safeHttps=url=>{if(typeof url!=='string'||!url)return '';try{const u=new URL(url);return u.protocol==='https:'?u.href:''}catch{return ''}};
function initialsOf(name){
  const parts=String(name||'?').trim().split(/\s+/).filter(Boolean);
  if(!parts.length)return '?';
  if(parts.length===1)return parts[0].slice(0,2).toUpperCase();
  return (parts[0][0]+parts[parts.length-1][0]).toUpperCase();
}
function seeded(seed){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
}
const people=['Aarav Mehta','Mia Chen','Alex Morgan','Marcus Ellis','Sofia Ruiz','Rohan Sen','Nina James','Max Turner','Kai Lee','Olivia Green','Sam Martin','Ben Allen','Noah Shah','Aria Mills','Adi Joshi','Frank Hu','Ana Costa','Eric Flynn','Zoe Yang','Will Jordan','Tia Das','Finn Williams','Ada Grant','Vik Batra','Jo Kim','Joel White','Nico Blake','Tim Khan'];
const projects=[
 {org:'vercel',slug:'next.js',branches:['main','canary','feature/edge'],folders:['packages','examples','test','docs','scripts','bench'],seed:31,focus:1284,total:1826,headline:'Optimize server component rendering',explanation:'The server now reuses rendered components when their inputs stay the same. This cuts down on duplicate work between requests and helps pages respond faster.',marks:['First stable build','App Router update','Edge runtime','Server Actions','Next.js 15 RC','Performance release']},
 {org:'rewind',slug:'dashboard',branches:['main','develop'],folders:['src','components','api','docs','assets','tests'],seed:72,focus:758,total:1236,headline:'Add smooth playback between commits',explanation:'The player now interpolates the graph between commits. New files fade in and contributors move to the folders they changed.',marks:['First prototype','GitHub import','Graph playback','File explorer','Public beta','Rewind 1.0']},
 {org:'studio',slug:'relay',branches:['main','staging'],folders:['app','ui','server','content','tools','sdk'],seed:88,focus:509,total:875,headline:'Sync context across workspaces',explanation:'Context is now stored per workspace and retrieved when a new conversation begins. This lets collaborators pick up where the previous session ended.',marks:['First prototype','Context engine','Team spaces','New editor','API launch','Relay 1.0']}
];
const colors=['#8ea2ff','#b9a3f2','#5fd99a','#d9c06a','#f08a7e','#6ec9d6'];
const groupSizes=[374,216,209,160,118,83];
const subtitles=[
 ['next','router','server','compiler','client','cache','build','image','auth','runtime','shared','config','middleware','dev','render','telemetry','navigation','font','plugins','utils'],
 ['with-mdx','with-redux','with-typescript','with-tailwind','hello-world','with-sass','with-i18n','with-auth','with-cache','blog-starter','with-forms','with-styles','playground'],
 ['integration','e2e','development','unit','production','app-dir','fixtures','routing','browser','server','cache','server-actions','navigation','errors'],
 ['app','pages','getting-started','api-reference','configuration','deployment','routing','optimization','migration','images'],
 ['ci','bundles','release','helpers','setup','build','lint','testing','deploy'],
 ['core','startup','routes','fixtures','traces','compiler','server']
];
const filenames=['index','config','app','router','render','page','layout','routes','styles','utils','loader','client','options','server','settings','helpers','errors','middleware','types','constants','api','module','parser','context','actions','env','store','plugins','cache','paths','request','response','headers','redirects','search','params','images','fonts','navigation','links','init','exports','hooks','events','form','handler','state','auth','fallback','stream'];
function pathFor(g,k){
  const sub=subtitles[g], name=filenames[Math.floor(k/sub.length)%filenames.length];
  const ext=g===3?'.mdx':g===2?'.test.ts':g===4?'.js':g===1?'.tsx':'.ts';
  return sub[k%sub.length]+'/'+name+ext;
}
const actions=[
 ['Refactor','The implementation now separates setup from the main execution path. This makes it easier to reuse and test each part independently.'],
 ['Improve','Shared helpers replace repeated work and keep the output consistent across environments.'],
 ['Add support for','The change covers an additional configuration and connects it to the existing workflow. It also checks for missing input before processing.'],
 ['Fix','The update handles an edge case where empty results would interrupt the next operation. Existing behavior is preserved for valid inputs.'],
 ['Update','The implementation has been brought in line with the current interfaces. Related call sites now use the same conventions.'],
 ['Simplify','The change removes redundant checks and moves the remaining logic into a single reusable function.']
];
const subjects=[
 ['server component caching','layout rendering','image loader options','route prefetching','dynamic imports','request handling','streaming responses','asset compilation','client navigation','edge middleware'],
 ['the blog starter','the auth example','CSS module examples','the starter template','sample app navigation','the TypeScript demo'],
 ['integration test fixtures','navigation tests','production build coverage','server action tests','routing test isolation','browser test setup'],
 ['the routing guide','deployment instructions','configuration docs','the upgrade guide','API reference links','installation steps'],
 ['release automation','the build pipeline','artifact validation','CI error handling','local dev scripts'],
 ['build benchmarks','startup measurements','performance traces','route timing reports','benchmark fixtures']
];
const day=86400000, epoch=Date.UTC(2024,0,1);
const repoEpoch=r=>typeof r?.epoch==='number'?r.epoch:epoch;
const repoDaySpan=r=>typeof r?.daySpan==='number'?Math.max(1,r.daySpan):366;
const asDate=(d,targetRepo)=>new Date(repoEpoch(targetRepo)+d*day);
const dateText=(d,short=false,targetRepo)=>asDate(d,targetRepo).toLocaleDateString('en-US',{month:short?'short':'long',day:'numeric',year:'numeric',timeZone:'UTC'});

// A day boundary takes a little extra space without inserting empty commit slots.
const compactStep=4.8;
function buildTimelineScale(repo,start,end){
 const {commits}=repo,dayGap=.35;
 const positions=[],values=[],dates=[];
 let slots=0;
 for(let i=start;i<=end;){
   const d=commits[i].day;
   let next=i+1;
   while(next<=end&&commits[next].day===d)next++;
   if(i>start)slots+=dayGap;
   dates.push({day:d,left:i===start?0:slots-dayGap/2,center:slots+(next-i)/2});
   for(let j=i;j<next;j++){
     positions.push(slots+.5);
     values.push(commits[j].additions+commits[j].deletions);
     slots++;
   }
   i=next;
 }
 // All renderers and pointer input use the same normalized coordinates.
 for(const date of dates){date.left/=slots;date.center/=slots}
 const position=i=>positions[i-start]/slots;
 function commitAt(p){
   let lo=start,hi=end;
   while(lo<hi){
     const mid=(lo+hi)>>1;
     if(p<(position(mid)+position(mid+1))/2)hi=mid;
     else lo=mid+1;
   }
   return lo;
 }
 function layout(available,requestedStep=compactStep){
   const maxStep=available/slots,minStep=Math.min(3,maxStep*.6);
   const step=clamp(requestedStep,minStep,maxStep);
   const width=step===maxStep?available:slots*step;
   const barWidth=Math.min(step*.68,2+step/3);
   return {step,maxStep,width,barWidth};
 }
 return {values,dates,position,commitAt,layout};
}

function personOf(id,targetRepo){
  if(targetRepo?.isLive&&Array.isArray(targetRepo.people)){
    const p=targetRepo.people[id];
    if(p)return {name:p.name||p.login||'Contributor',login:p.login||'',avatarUrl:safeHttps(p.avatarUrl),htmlUrl:safeHttps(p.htmlUrl),isLive:true};
  }
  const name=people[id]||'Contributor';
  return {name,login:'',avatarUrl:'',htmlUrl:'',isLive:false};
}
function personName(id,targetRepo){return personOf(id,targetRepo).name}
function buildHistory(projectIndex=0,branch=0){
 const project=projects[projectIndex], rand=seeded(project.seed*1000+branch*459);
 const total=Math.round(project.total*[1,.83,.61][branch]), focus=branch?Math.round(total*.68):project.focus;
 const peaks=Array.from({length:366},(_,d)=>Math.pow(rand(),1.1)*(.48+.26*Math.sin(d/7)+.22*Math.cos(d/3.5)+.2*Math.sin(d/17))+rand()*.34+.05);
 const days=[0];
 function fill(from,to,n){
   const weights=peaks.slice(from,to+1),sum=weights.reduce((v,i)=>v+i);
   let cum=0,used=0;
   weights.forEach((v,i)=>{cum+=v;while(used<Math.round(cum*n/sum)){days.push(i+from);used++}});
 }
 fill(0,260,focus-1);days[1]=0;days.push(261);fill(262,365,total-focus);days[total]=365;
 const marks=[.082,.248,.416,.591,.79,.934].map((pct,i)=>({id:Math.round(total*pct),name:project.marks[i]}));
 const files=[],groups=project.folders.map((name,g)=>({name,g,color:colors[g],files:[]}));
 const start=[1,14,6,30,53,92].map(t=>Math.ceil(t*total/1826));
 const commits=[null],scale=Math.pow(total/1826,.73);
 for(const group of groups){
   const g=group.g, n=Math.round(groupSizes[g]*scale);
   for(let k=0;k<n;k++){
     const born=k===0?start[g]:Math.min(total,start[g]+Math.floor((total-start[g])*Math.pow((k+rand())/n,1.2)));
     const f={g,k,born,path:group.name+'/'+pathFor(g,k),changes:[],id:files.length};
     group.files.push(f);files.push(f);
   }
 }
 const bornOn=Array.from({length:total+1},()=>[]);
 files.forEach(f=>bornOn[f.born].push(f));
 const counts=[0,0,0,0,0,0], users=new Set();
 const daily=Array(366).fill(0);
 for(let id=1;id<=total;id++){
   const created=bornOn[id];created.forEach(f=>counts[f.g]++);
   let g=created[0]?.g??Math.floor(rand()**1.8*6);if(!counts[g]||id===focus)g=0;
   const changed=[...created], target=id===focus?7:Math.min(15,1+Math.floor(rand()**2*12));
   for(let t=0;t<40&&changed.length<target;t++){
     const cg=t===0||rand()<.86?g:Math.floor(rand()*6);
     const f=groups[cg].files[Math.floor(rand()*counts[cg])];
     if(f&&f.born<=id&&!changed.includes(f))changed.push(f);
   }
   changed.forEach(f=>f.changes.push(id));
   const a=Math.floor(rand()*actions.length);
   let title=actions[a][0]+' '+subjects[g][Math.floor(rand()*subjects[g].length)],desc=actions[a][1];
   const mark=marks.find(m=>m.id===id);
   if(id===1){title='Initialize '+project.slug+' repository';desc='The first commit creates the project structure and sets up the files needed to start development.'}
   if(mark){title=mark.name;desc='This milestone brings the preceding changes together. Explore the files below or compare versions to see which parts of the project grew.'}
   if(id===focus){title=project.headline;desc=project.explanation}
   const author=id===focus?2:Math.floor(rand()**2.6*Math.min(28,1+Math.ceil(id/12)));
   users.add(author);daily[days[id]]++;
   const additions=id===focus?142:Math.ceil(rand()**1.5*310);
   const deletions=id===focus?38:Math.floor(rand()**2*142);
   const sha=id===focus&&!branch&&!projectIndex?'8f3a2c1':Math.floor(rand()*0xfffffff).toString(16).padStart(7,'0');
   commits.push({id,sha,title,desc,g,author,changed,additions,deletions,day:days[id],counts:counts.slice(),fileCount:counts.reduce((a,b)=>a+b),userCount:users.size});
 }
 return {project,branch,total,focus,marks,groups,files,commits,daily,projectIndex};
}
function face(id,size=32,targetRepo){
  if(targetRepo?.isLive){
    const p=personOf(id,targetRepo);
    if(p.avatarUrl){
      return '<img class="face live-face" src="'+esc(p.avatarUrl)+'" alt="" loading="lazy" referrerpolicy="no-referrer" style="--size:'+size+'px;width:'+size+'px;height:'+size+'px">';
    }
    return '<span class="face initials" aria-hidden="true" style="--size:'+size+'px">'+esc(initialsOf(p.name))+'</span>';
  }
  const palette=['#8ea2ff','#b9a3f2','#5fd99a','#d9c06a','#f08a7e','#6ec9d6'];
  const c=palette[Math.abs(id)%palette.length];
  return '<span class="face initials" aria-hidden="true" style="--size:'+size+'px;color:'+c+';background:'+c+'22;box-shadow:inset 0 0 0 1px '+c+'55">'+esc(initialsOf(people[id]))+'</span>';
}
function avatarBadge(user,size=32){
  const url=safeHttps(user?.avatarUrl);
  if(url){
    return '<img class="face live-face" src="'+esc(url)+'" alt="" loading="lazy" referrerpolicy="no-referrer" style="--size:'+size+'px;width:'+size+'px;height:'+size+'px">';
  }
  return '<span class="face initials" aria-hidden="true" style="--size:'+size+'px">'+esc(initialsOf(user?.name||user?.login||'GH'))+'</span>';
}
