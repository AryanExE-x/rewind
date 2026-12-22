'use strict';
const params=new URLSearchParams(location.search);
const param=(key,max)=>clamp(Math.floor(Number(params.get(key)))||0,0,max);
const startProject=param('repo',projects.length-1);
let repo=buildHistory(startProject,param('branch',projects[startProject].branches.length-1));
let id=param('commit',repo.total)||repo.focus, playing=false, speed=1, period=0, start=1, end=repo.total, view='graph';
let options={people:true,labels:true,links:true,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,hidden:[],loop:false};
let menuName='', panel='', expanded=new Set(), noticeTimer=0, exportJob=null;
const graph=new Constellation($('#space'),$('#tags')),modal=$('#modal'),drawer=$('#drawer'),menu=$('#menu'),timeline=$('#timeline');
function syncZoomUI(){
 const zr=$('#zoomReadout'),zh=$('#zoomHint');
 const pct=Math.round(graph.scale*100);
 const tilesMode=graph.tileFade()>0.15;
 if(zr){
   zr.dataset.mode=tilesMode?'tiles':'graph';
   const val=zr.querySelector('.zr-val');
   if(val)val.textContent=pct+'%';
   zr.setAttribute('aria-label',tilesMode?`Tile view at ${pct}%, click to reset`:`Zoom ${pct}%, click to reset`);
 }
 if(zh)zh.classList.toggle('is-hidden',graph.scale>1.14||view!=='graph');
}
graph.onzoom=syncZoomUI;
const curr=()=>repo.commits[id], byId=i=>repo.commits[i],currentBranch=()=>repo.project.branches[repo.branch];
function openRepo(r,b=0){
 pause();closePanel();repo=buildHistory(r,b);id=repo.focus;period=0;start=1;end=repo.total;
 options.hidden=[];expanded.clear();view='graph';
 graph.commit=null;graph.load(repo);graph.reset();initialize();renderView();
}
function initialize(){
 const project=repo.project;
 $('#repo').innerHTML=`${icon('github',21)}<span class="org">${project.org}</span><span class="slash">/</span><span class="slug">${project.slug}</span>${icon('down')}`;
 $('#branch').innerHTML=icon('branch',16)+currentBranch()+icon('down');
 $('#profile').innerHTML=face(0,34);
 $('.speed').innerHTML=speed+'x'+icon('down');
 $('#range').innerHTML=icon('calendar',16)+'<span>All time</span>'+icon('down');
 graph.load(repo);graph.resize();redraw();
}
function redraw(){
 const c=curr();
 $('#date').innerHTML=dateText(c.day)+icon('down');
 $('#numbers').innerHTML=`<button data-action="history">${icon('commit',17)}<b>${num(c.id)}</b> commit${c.id===1?"":"s"}</button><button data-view="tree">${icon('file',15)}<b>${num(c.fileCount)}</b> file${c.fileCount===1?"":"s"}</button><button data-action="people">${icon('people',16)}<b>${c.userCount}</b> contributor${c.userCount===1?"":"s"}</button>`;
 const fileChips=c.changed.slice(0,3).map(f=>{
   const name=f.path.split('/').pop(),isNew=f.born===c.id;
   return `<button class="cf-chip ${isNew?'is-new':''}" data-file="${f.id}" data-tip="${f.path}"><i style="background:${colors[f.g]}"></i><span>${isNew?'+ ':''}${name}</span></button>`;
 }).join('')+(c.changed.length>3?`<button class="cf-more" data-detail="${id}">+${c.changed.length-3}</button>`:'');
 $('#commit').innerHTML=`<div class="commit-top"><button class="author" data-user="${c.author}">${face(c.author,27)}${people[c.author]}</button><span class="fill"></span><button class="sha" data-copy="${c.sha}" data-tip="Copy commit hash">${c.sha}${icon('copy',14)}</button></div>
 <button class="message" data-detail="${id}" title="${c.title}">${c.title}</button>
 <div class="commit-files">${fileChips}</div>
 <div class="commit-foot"><button data-detail="${id}">${c.changed.length} file${c.changed.length!==1?'s':''} changed</button>${diffText(c)}<span class="fill"></span><button class="explain" data-detail="${id}">Summary ${icon('right',13)}</button></div>`;
 $('#counter').innerHTML=`${icon('commit',19)}<strong><span class="countlabel">Commit </span>${num(id)}</strong> / ${num(repo.total)}`;
 $('[data-action="prev"]').disabled=id<=start;$('[data-action="next"]').disabled=id>=end;
 $('#filters').classList.toggle('filtered',!!options.hidden.length||!options.people||!options.labels||!options.links);
 graph.hover=null;
 $('#empty').hidden=view==='tree'||c.counts.some((n,g)=>n&&!options.hidden.includes(g));
 if(view==='tree')renderTree();else graph.set(c,options);
 syncZoomUI();
 paintTimeline();
}
function diffText(c){return `<span class="add">+${num(c.additions)}</span><span class="del">−${num(c.deletions)}</span>`}
function rangeBounds(){return [byId(start).day,byId(end).day]}
function fraction(i){
 const [a,b]=rangeBounds(),d=byId(i).day;
 if(i===start)return 0;if(i===end)return 1;
 return (d-a+.5)/(b-a+1);
}
function paintTimeline(){
 const cvs=$('#bars'),r=Math.min(2,devicePixelRatio),w=cvs.clientWidth,h=cvs.clientHeight;
 const [a,b]=rangeBounds(),days=b-a+1,ratio=fraction(id);
 cvs.width=Math.round(w*r);cvs.height=Math.round(h*r);
 const ctx=cvs.getContext('2d');ctx.scale(r,r);
 const n=Math.min(days*2,Math.floor(w/4.6)),vals=[];
 for(let i=0;i<n;i++){
   const low=Math.floor(i*days/n)+a,high=Math.max(low+1,Math.floor((i+1)*days/n)+a);
   vals.push(repo.daily.slice(low,high).reduce((s,d)=>s+d,0)/(high-low));
 }
 const max=Math.max(1,...vals);
 for(let i=0;i<n;i++){
   const x=Math.round(i*w/n),bar=Math.max(2,Math.round((vals[i]/max)*(.9*h-3)+3));
   ctx.fillStyle=x<w*ratio?'#8ea2ff':'#2f2d29';
   ctx.beginPath();ctx.roundRect(x,h-bar,Math.max(1.5,Math.round((i+1)*w/n)-x-1.6),bar,1.5);ctx.fill();
 }
 $('#cursor').style.left=ratio*100+'%';
 $('#flags').innerHTML=repo.marks.filter(m=>m.id>=start&&m.id<=end).map(m=>`<button style="left:${fraction(m.id)*100}%" class="${m.id<=id?'past':''}" data-goto="${m.id}" data-tip="${m.name} · ${dateText(byId(m.id).day,true)}" aria-label="${m.name}"></button>`).join('');
 const ticks=[];
 if(period===0){
   for(let m=0;m<12;m+=w<500?2:1){
     const offset=(Date.UTC(2024,m,1)-epoch)/day/366;
     const title=asDate(m*31).toLocaleDateString('en-US',{month:'short',timeZone:'UTC'})+(m===0&&w>390?' 2024':'');
     ticks.push('<span style="position:absolute;left:'+offset*100+'%">'+title+'</span>');
   }
 }
 else{
   const count=w<520?4:8;
   for(let i=0;i<count;i++)ticks.push(asDate(a+Math.round(i*(b-a)/(count-1))).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}))
 }
 $('#ticks').innerHTML=period===0?ticks.join(''):ticks.map(t=>'<span>'+t+'</span>').join('');
 timeline.setAttribute('aria-valuenow',id);timeline.setAttribute('aria-valuemin',start);timeline.setAttribute('aria-valuemax',end);
 timeline.setAttribute('aria-valuetext','Commit '+id+' · '+dateText(curr().day));
}
function setPeriod(n){
 period=n;start=1;end=repo.total;
 if(n){
   const a=clamp(curr().day-Math.floor(n/2),0,366-n);
   while(start<end&&byId(start).day<a)start++;
   while(end>start&&byId(end).day>=a+n)end--;
 }
 $('#range').innerHTML=icon('calendar',16)+'<span>'+(n?n+' days':'All time')+'</span>'+icon('down');
 redraw();
}
function seek(i,manual=true){
 if(manual)pause();
 id=clamp(Math.round(i),1,repo.total);
 if(id<start||id>end)setPeriod(0);else redraw();
}
function playLabel(){
 const name=playing?'Pause':'Play';$('#play').innerHTML=icon(playing?'pause':'play');
 $('#play').setAttribute('aria-label',name);$('#play').dataset.tip=name+' (Space)';
}
let last=0,elapsed=0;
function pause(){if(playing){playing=false;playLabel()}}
function togglePlay(){
 if(playing){pause();return}
 closePanel();hideTip();
 if(id===end)seek(start);
 playing=true;playLabel();last=performance.now();elapsed=0;
}
let rendered=0;
function tick(t){
 if(!document.hidden&&!modal.open){
   if(playing){
    elapsed+=Math.min(t-last,250)*speed;last=t;
    const stepMs=1350;
    if(elapsed>=stepMs){
      const inc=Math.floor(elapsed/stepMs);
      elapsed%=stepMs;seek(Math.min(end,id+inc),false);
      if(id===end){if(options.loop)seek(start,false);else pause()}
    }
   }
   if(view==='graph'&&!scrubbing){
     if(panDirty){panDirty=false;graph.redraw();rendered=t}
     else if(options.motion){graph.frame(t);rendered=t}
   }
 }
 requestAnimationFrame(tick);
}
function renderView(){
 $('#stage').classList.toggle('tree-mode',view==='tree');
 $$('.views [data-view]').forEach(b=>{b.classList.toggle('selected',b.dataset.view===view);b.setAttribute('aria-pressed',b.dataset.view===view)});
 $('#tree').hidden=view!=='tree';
 if(view==='graph')graph.resize();
 redraw();
}
function renderTree(){
 let html='<div class="treeHead"><span>File or folder</span><span>Last contributor</span><span>Last change</span></div>';
 for(const group of repo.groups){
    const g=group.g,n=curr().counts[g];if(!n)continue;
    const files=group.files.slice(0,n),recent=f=>f.changes.findLast(i=>i<=id),change=byId(Math.max(...files.map(recent)));
    const contributor=c=>`<span class="row">${face(c.author,22)} ${people[c.author]}</span><span class="muted">${dateText(c.day,true)}</span>`;
    html+=`<button class="treeRow" data-expand="${g}" aria-expanded="${expanded.has(g)}"><span class="row">${icon(expanded.has(g)?'down':'right')}<span style="color:${group.color}">${icon('folder',17)}</span> ${group.name} <span class="muted">${n} files</span></span>${contributor(change)}</button>`;
    if(expanded.has(g)){
      for(const f of files.sort((a,b)=>a.path.localeCompare(b.path))){
        const c=byId(recent(f));
        html+=`<button class="treeRow ${c.id===id?'active':''}" data-file="${f.id}"><span class="row" style="padding-left:25px">${icon('file',16)}<span>${f.path.slice(group.name.length+1)}</span></span>${contributor(c)}</button>`;
      }
    }
 }
 $('#tree').innerHTML=html;
}
initialize();requestAnimationFrame(tick);
if(!navigator.platform.includes('Mac'))$('#search kbd').textContent='Ctrl';
new ResizeObserver(()=>{if(view==='graph')graph.resize();paintTimeline()}).observe($('#stage'));


function showTip(text,x,y,side=false){
 const tip=$('#tip');tip.textContent=text;tip.hidden=false;
 tip.style.left=clamp(x-(side?0:tip.offsetWidth/2),7,innerWidth-tip.offsetWidth-7)+'px';
 tip.style.top=clamp(y-(side?tip.offsetHeight/2:tip.offsetHeight+9),7,innerHeight-tip.offsetHeight-7)+'px';
}
function hideTip(){$('#tip').hidden=true}
function notice(text){
 const n=$('#notice');n.textContent=text;n.hidden=false;
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.hidden=true,2400);
}
async function copy(value){
 try{await navigator.clipboard.writeText(value)}
 catch{
  const input=document.createElement('textarea');input.value=value;(modal.open?modal:document.body).append(input);input.select();
  const ok=document.execCommand('copy');input.remove();
  if(!ok){if($('#link'))$('#link').select();return}
 }
 if(modal.open&&$('#copyLink')){$('#copyLink').innerHTML=icon('check')+' Copied';return}
 notice('Copied to clipboard');
}
function closeMenu(){
 if(menuName)document.querySelector('[data-menu="'+menuName+'"]')?.setAttribute('aria-expanded','false');
 menuName='';menu.hidden=true;
}
function toggleSetting(key,label,state=options[key]){
 return `<label class="toggle">${label}<input data-setting="${key}" type="checkbox" ${state?'checked':''}></label>`;
}
const smallTitle=s=>`<div class="smalltitle">${s}</div>`;
const option=(attr,value,label,active=false)=>`<button class="option ${active?'active':''}" data-${attr}="${value}">${label}${active?icon('check',16):''}</button>`;
function showMenu(button){
 const name=button.dataset.menu;
 if(menuName===name)return closeMenu();
 closeMenu();menuName=name;
 button.setAttribute('aria-expanded','true');
 const menus={
  repo:()=>smallTitle('Sample repositories')+projects.map((r,i)=>option('repo',i,icon('github')+r.org+' / '+r.slug,i===repo.projectIndex)).join('')+'<hr>'+option('action','about',icon('help')+'About sample data'),
  branch:()=>smallTitle('Switch branch')+repo.project.branches.map((b,i)=>option('branch',i,icon('branch',16)+b,repo.branch===i)).join(''),
  profile:()=>`<div class="item">${face(0,36)}<span>Demo profile<small>Rewind workspace</small></span></div><hr>`+option('action','settings',icon('settings')+'Settings')+option('action','help',icon('help')+'Help & shortcuts'),
  speed:()=>smallTitle('Playback speed')+[.25,.5,1,2,5,10].map(s=>option('speed',s,s+'x',s===speed)).join(''),
  range:()=>smallTitle('Timeline range')+[0,90,30,7].map(n=>option('period',n,n?n+' days':'All time',period===n)).join(''),
  milestones:()=>smallTitle('Milestones')+repo.marks.map(m=>option('goto',m.id,icon('flag',16)+`<span>${m.name}<span class="detail">${dateText(byId(m.id).day,true)}</span></span>`,m.id===id)).join(''),
  filters:()=>smallTitle('Show on graph')+toggleSetting('labels','Folder labels')+toggleSetting('people','Contributors')+toggleSetting('links','Dependency links')+'<hr>'+smallTitle('Folders')+
   repo.groups.map(g=>toggleSetting('g'+g.g,`<span class="row"><span style="color:${g.color}">${icon('folder',16)}</span>${g.name}</span>`,!options.hidden.includes(g.g))).join('')
 };
 menu.innerHTML=menus[name]();
 menu.hidden=false;const r=button.getBoundingClientRect();
 const alignRight=r.x>innerWidth*.52,down=r.top<innerHeight/2;
 menu.style.top=clamp(down?r.bottom+8:r.top-menu.offsetHeight-8,8,innerHeight-menu.offsetHeight-8)+'px';
 menu.style.left=clamp(alignRight?r.right-menu.offsetWidth:r.left,9,innerWidth-menu.offsetWidth-9)+'px';
}
function closePanel(){
 drawer.hidden=true;panel='';drawer.innerHTML='';
 $$('#rail button').forEach(b=>b.classList.toggle('current',b.dataset.action==='replay'));
}
function side(key,title,glyph,html){
 pause();closeMenu();hideTip();panel=key;
 drawer.innerHTML=`<div class="drawerHead">${icon(glyph,20)}${title}<button class="close" data-action="closePanel" aria-label="Close panel">${icon('close',20)}</button></div><div class="content">${html}</div>`;
 drawer.hidden=false;
 $$('#rail button').forEach(b=>b.classList.toggle('current',b.dataset.action===key));
}
function dialogBox(title,glyph,html){
 pause();closeMenu();hideTip();
 modal.innerHTML=`<div class="modalHead">${icon(glyph,20)}${title}<button class="close" data-action="dismiss" aria-label="Close dialog">${icon('close',20)}</button></div><div class="content">${html}</div>`;
 if(!modal.open)modal.showModal();
 modal.querySelector('input:not([type=checkbox])')?.focus();
}
function commitItem(c){
 return `<button class="item ${c.id===id?'active':''}" data-detail="${c.id}">${face(c.author,30)}<span>${c.title}<small>${c.sha} · ${people[c.author]} · ${dateText(c.day,true)}</small></span>${icon('right')}</button>`;
}
function fileItem(f,status=''){
 return `<button class="item" data-file="${f.id}"><span style="color:${colors[f.g]}">${icon('file',16)}</span><span>${f.path}</span>${status?'<span class="fill"></span><span class="muted">'+status+'</span>':icon('right')}</button>`;
}
function detail(n){
 const c=byId(n);if(!c)return;
 side('history','Commit details','commit',`<div class="row"><button data-user="${c.author}">${face(c.author,30)}${people[c.author]}</button><span class="fill"></span><button class="sha" data-copy="${c.sha}">${c.sha} ${icon('copy',14)}</button></div>
 <div style="margin:19px 0 6px"><h2>${c.title}</h2></div><span class="muted">${dateText(c.day)} · Commit ${num(c.id)}</span>
 ${n!==id?`<button class="box primary wide" data-goto="${n}">View in replay</button>`:''}
 <div class="note"><div class="row">${icon('commit',15)} Commit summary</div><p>${c.desc}</p></div>
 <div class="row"><h3>${c.changed.length} files changed</h3><span class="fill"></span>${diffText(c)}</div><hr>
 ${c.changed.map(f=>fileItem(f,f.born===n?'Added':'Modified')).join('')}
 <button data-action="history" class="box wide">All commits</button>`);
}
function fileDetails(idx){
 const file=repo.files[idx],list=file.changes.filter(i=>i<=id);
 const future=file.born>id;
 side('file','File history','file',`<h2>${file.path.split('/').pop()}</h2><div class="detail">${file.path}</div><hr><div class="stat"><span>Created</span>${dateText(byId(file.born).day,true)}</div>
 <div class="stat"><span>Changes through ${dateText(curr().day,true)}</span>${list.length}</div>
 <button class="box wide" data-goto="${file.born}">Show first appearance</button>
 ${future?'<p>This file appears later in the replay.</p>':smallTitle('Revision history')+list.reverse().map(i=>commitItem(byId(i))).join('')}`);
}
function openFolder(g,initialFilter=''){
 const n=curr().counts[g],group=repo.groups[g];
 side('folder',group.name,'folder',`<div class="row"><h3>${num(n)} files</h3><span class="fill"></span><button class="box" data-isolate="${g}">${options.hidden.length===5&&!options.hidden.includes(g)?'Show all folders':'Isolate folder'}</button></div><hr><input id="fileFilter" type="search" placeholder="Filter files…" aria-label="Filter files"><div id="folderFiles"></div>`);
 const input=$('#fileFilter'),list=group.files.slice(0,n).sort((a,b)=>a.path.localeCompare(b.path));
 input.value=initialFilter;
 input.oninput=()=>$('#folderFiles').innerHTML=list.filter(f=>f.path.toLowerCase().includes(input.value.toLowerCase())).map(f=>fileItem(f)).join('')||'<p>No matching files.</p>';input.oninput();
}
function historyPanel(){
 side('history','Commit history','history',`<input type="search" id="historyFilter" placeholder="Search all ${num(repo.total)} commits…" aria-label="Search commits"><div id="historyList"></div>`);
 const input=$('#historyFilter'),box=$('#historyList');
 let count=0,found=[];
 function nextPage(){
    const slice=found.slice(count,count+40);count+=slice.length;
    $('#more')?.remove();box.insertAdjacentHTML('beforeend',slice.map(commitItem).join('')+(count<found.length?'<button id="more" class="box wide">Show more</button>':''));
    if($('#more'))$('#more').onclick=nextPage;
 }
 input.oninput=()=>{
    const q=input.value.trim().toLowerCase();
    found=repo.commits.slice(1,q?undefined:id+1).reverse().filter(c=>matchCommit(c,q));count=0;
    box.innerHTML=found.length?smallTitle(q?num(found.length)+' matches':'Through '+dateText(curr().day,true)):'<p>No matching commits.</p>';
    nextPage();
 };input.oninput();
}
function matchCommit(c,q){
 return (c.sha+' '+c.title+' '+people[c.author]+' '+c.id).toLowerCase().includes(q)
}
function userDetails(u){
 const all=repo.commits.slice(1,id+1).filter(c=>c.author===u),sums=sumCommits(all);
 side('people','Contributor','people',`<div class="row">${face(u,52)}<span><h2>${people[u]}</h2><span class="detail">${num(all.length)} commits through ${dateText(curr().day,true)}</span></span></div>
 <div class="stat"><span>Lines changed</span><span class="fill"></span>${diffText(sums)}</div><hr>
 <button class="box wide" data-action="people">All contributors</button>${smallTitle('Recent activity')}${all.reverse().map(commitItem).join('')||'<p>No activity at this point in the replay.</p>'}`);
}
function contributors(){
 const totals=people.map((name,i)=>({name,i,count:0}));
 for(let i=1;i<=id;i++)totals[byId(i).author].count++;
 totals.sort((a,b)=>b.count-a.count);
 side('people','Contributors','people',`<h3>${curr().userCount} contributors</h3><span class="detail">Through ${dateText(curr().day,true)}</span><hr>`+totals.filter(a=>a.count).map(a=>`<button class="item" data-user="${a.i}">${face(a.i,36)}<span>${a.name}<small>${a.count} commits</small></span><span class="fill"></span><span class="muted">${Math.round(a.count/id*1000)/10}%</span>${icon('right')}</button>`).join(''));
}
function sumCommits(list){return list.reduce((s,c)=>({additions:s.additions+c.additions,deletions:s.deletions+c.deletions}),{additions:0,deletions:0})}
function compare(){
 const to=Math.max(id,2),from=Math.max(1,to-100);
 side('compare','Compare versions','compare',`<h3>Compare two commits</h3><span class="detail">Choose commit numbers from 1 to ${num(repo.total)}.</span>
 <form id="compareForm"><div class="row"><span class="fill"><label for="from">Base commit</label><input type="number" id="from" min="1" max="${repo.total-1}" value="${from}" required></span>
 <span class="fill"><label for="to">Target commit</label><input type="number" id="to" min="2" max="${repo.total}" value="${to}" required></span></div>
 <button class="box primary wide">Compare changes</button></form><div id="comparison"></div>`);
 const run=e=>{
  e?.preventDefault();const a=+$('#from').value,b=+$('#to').value,out=$('#comparison');
  if(a>=b){out.innerHTML='<p>Choose a target after the base commit.</p>';return}
  const list=repo.commits.slice(a+1,b+1),files=[...new Set(list.flatMap(c=>c.changed))],sums=sumCommits(list);
  out.innerHTML=`<hr><div class="row"><button class="sha" data-goto="${a}">${byId(a).sha}</button> to <button class="sha" data-goto="${b}">${byId(b).sha}</button><span class="fill"></span>${diffText(sums)}</div><div class="stat">${num(b-a)} commits · ${files.length} files changed</div>${files.map(f=>fileItem(f,f.born>a?'Added':'Modified')).join('')}`;
 };
 $('#compareForm').onsubmit=run;run();
}
function insights(){
 const list=repo.commits.slice(1,id+1),sums=sumCommits(list),c=curr();
 const counts={};for(const f of repo.files)if(f.born<=id){
   const lang={mdx:'MDX',ts:'TypeScript',tsx:'TSX',js:'JavaScript'}[f.path.split('.').pop()];
   counts[lang]=(counts[lang]||0)+1;
 }
 const meter=(s,v,col)=>`<div class="stat"><span>${s}</span><span class="muted">${num(v)} files · ${Math.round(100*v/c.fileCount)}%</span></div><div class="meter"><span style="background:${col};width:${v/c.fileCount*100}%"></span></div>`;
 side('stats','Repository insights','bars',`<h2>${repo.project.org} / ${repo.project.slug}</h2><span class="detail">Through ${dateText(c.day,true)} · ${currentBranch()}</span><hr><div class="stat">${num(id)} commits<span class="fill"></span>${diffText(sums)}</div>
 ${smallTitle('Files by directory')}${repo.groups.map(g=>meter(g.name,c.counts[g.g],g.color)).join('')}<hr>
 ${smallTitle('Languages')}${Object.entries(counts).map(([lang,n],i)=>meter(lang,n,colors[i])).join('')}<hr><button data-action="compare" class="box wide">Compare versions</button>`);
}
function searchAll(){
 dialogBox('Search repository','search','<input id="query" type="search" aria-label="Search repository" placeholder="Files, commits, authors or hashes…" autocomplete="off"><div id="results"></div>');
 const input=$('#query'),out=$('#results');
 input.oninput=()=>{
   const q=input.value.toLowerCase().trim();
   if(!q){out.innerHTML=smallTitle('Recent commits')+repo.commits.slice(Math.max(1,id-4),id+1).reverse().map(commitItem).join('');return}
   const matches=repo.files.filter(f=>f.path.includes(q)),cs=repo.commits.slice(1).reverse().filter(c=>matchCommit(c,q));
   out.innerHTML=(matches.length?smallTitle('Files · '+num(matches.length))+matches.slice(0,12).map(f=>fileItem(f)).join(''):'')+(cs.length?smallTitle('Commits · '+num(cs.length))+cs.slice(0,30).map(commitItem).join(''):'')||'<p>No matches. Try a folder name or commit number.</p>';
 };
 input.oninput();input.onkeydown=e=>{if(e.key==='Enter')out.querySelector('button')?.click()};
}
function jump(mode){
 const isDate=mode==='date';
 dialogBox(isDate?'Jump to date':'Jump to commit',isDate?'calendar':'commit',`<form id="jumpForm"><p>${isDate?'Choose a day in the 2024 replay.':'Choose a commit from 1 to '+num(repo.total)+'.'}</p><input aria-label="${isDate?'Date':'Commit number'}" id="target" ${isDate?'type="date" min="2024-01-01" max="2024-12-31" value="'+asDate(curr().day).toISOString().slice(0,10)+'"':'type="number" min="1" max="'+repo.total+'" value="'+id+'"'} required><button class="box primary wide">Jump to ${isDate?'date':'commit'}</button></form>`);
 $('#jumpForm').onsubmit=e=>{
  e.preventDefault();const v=$('#target').value;closePanel();modal.close();
  seek(isDate?repo.commits.findLast(c=>c&&c.day<=(Date.parse(v)-epoch)/day).id:+v);
 };
}
function share(){
 const link=new URL(location.href);link.search='';link.hash='';
 for(const [k,v] of Object.entries({repo:repo.projectIndex,branch:repo.branch,commit:id}))link.searchParams.set(k,v);
 dialogBox('Share replay','share',`<p>Open ${repo.project.org}/${repo.project.slug} at commit ${curr().sha} on ${currentBranch()}.</p>
 <input id="link" readonly aria-label="Replay link"><p class="muted">${location.protocol==='file:'?'This link opens the local copy on this device.':'Only people who already have access can open this link.'}</p>
 <button class="box primary wide" data-action="copyLink" id="copyLink">${icon('copy',16)} Copy link</button>`);
 $('#link').value=link.href;$('#link').select();
}
function settings(){
 dialogBox('Replay settings','settings',toggleSetting('motion','Animate connections')+toggleSetting('loop','Loop playback')+'<hr>'+toggleSetting('people','Show contributors')+toggleSetting('labels','Show folder names')+toggleSetting('links','Show dependency links')+'<button class="box wide" data-action="reset">Reset display settings</button>');
}
function help(){
 dialogBox('Using Rewind','help',`<h2>Every codebase has a story.</h2><p>Press play or drag along the timeline. Each dot is a file, and each color is a folder. Select a file, folder or contributor to see its history.</p>
 <p>Scroll to zoom and drag the map to pan. Select a diamond on the timeline to jump to a milestone.</p><hr>${[['Play or pause','Space'],['Step one commit','← / →'],['Search','Ctrl / ⌘ K'],['Zoom in or out','+ / −'],['Fit graph','0'],['Focus mode','F'],['Close panel','Esc']].map(([label,key])=>`<div class="row" style="margin-top:11px">${label}<span class="fill"></span><kbd>${key}</kbd></div>`).join('')}<button class="box wide" data-action="about">About sample data</button>`);
}
function about(){
 dialogBox('About this preview','github','<p>Rewind uses simulated 2024 repository histories. The sample commits, contributors, dependency links and explanations illustrate the product experience.</p><p>Switch repositories in the top bar to compare different projects. Everything runs locally in this browser.</p><button data-action="dismiss" class="box primary wide">Got it</button>');
}

function downloadBlob(blob,suffix){
 const a=document.createElement('a');a.download='rewind-'+repo.project.slug+'-'+suffix;a.href=URL.createObjectURL(blob);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),12000);
}
function exportChoices(){
 const canFilm=typeof MediaRecorder!=='undefined'&&HTMLCanvasElement.prototype.captureStream&&MediaRecorder.isTypeSupported('video/webm');
 dialogBox('Export replay','download',`<p>${repo.project.org}/${repo.project.slug} · ${currentBranch()}</p>
 <button class="item" data-action="snapshot">${icon('image',22)}<span>Graph snapshot<small>PNG · Current commit and folder labels</small></span>${icon('right')}</button>
 <button class="item" data-action="film" ${canFilm?'':'disabled'}>${icon('movie',22)}<span>Project story<small>${canFilm?'WebM · 15-second timeline with milestones':'Video export requires a browser with WebM recording'}</small></span>${icon('right')}</button>
 <button class="item" data-action="csv">${icon('file',22)}<span>Commit history<small>CSV · ${num(end-start+1)} commits in this range</small></span>${icon('right')}</button>`);
}
function csv(){
 const rows=['commit,hash,date,contributor,message,files,additions,deletions'];
 for(const c of repo.commits.slice(start,end+1))rows.push([c.id,c.sha,asDate(c.day).toISOString().slice(0,10),people[c.author],'"'+c.title+'"',c.changed.length,c.additions,c.deletions].join(','));
 downloadBlob(new Blob([rows.join('\n')],{type:'text/csv'}),'history.csv');modal.close();
}
// Draw a separate frame so exporting never moves the user's playhead.
function makeStudio(){
 const frame=surface(1280,720,1),ctx=frame.getContext('2d');
 const scene=new Constellation(document.createElement('canvas'),document.createElement('div'));
 scene.w=1280;scene.h=584;scene.mobile=false;scene.unit=1.07;scene.dpr=1;scene.canvas.width=1280;scene.canvas.height=584;
 scene.load(repo);scene.background();
 function draw(c,title,progress){
   scene.set(c,{...options,hidden:[],labels:true,people:true,links:true,motion:true});
   ctx.fillStyle='#161513';ctx.fillRect(0,0,1280,720);
   ctx.drawImage(scene.canvas,0,0);
   ctx.font='700 13px "Schibsted Grotesk", sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
   for(const g of repo.groups){
    if(!c.counts[g.g])continue;
    const p=scene.groups[g.g].root,x=p.x,y=p.y+26,hw=ctx.measureText(g.name).width/2+13;
    ctx.beginPath();ctx.roundRect(x-hw,y-13,hw*2,26,6);ctx.fillStyle='#1e1d1b';ctx.fill();ctx.strokeStyle=g.color;ctx.lineWidth=1.4;ctx.stroke();ctx.fillStyle='#e6e2da';ctx.fillText(g.name,x,y);
   }
   const photo=graph.portraitImage;
   if(photo.complete&&photo.naturalWidth)for(const {p,person,g} of scene.pins){
      const v=photo.naturalWidth/3;
      ctx.save();ctx.beginPath();ctx.arc(p.x,p.y,17,0,Math.PI*2);ctx.fillStyle='#161513';ctx.fill();ctx.strokeStyle=colors[g];ctx.lineWidth=3;ctx.stroke();ctx.clip();ctx.drawImage(photo,person%3*v,Math.floor((person%9)/3)*v,v,v,p.x-15,p.y-15,30,30);ctx.restore();
   }
   ctx.textAlign='left';ctx.font='800 22px "Schibsted Grotesk", sans-serif';ctx.fillStyle='#e6e2da';ctx.fillText(repo.project.org+' / '+repo.project.slug,34,34);
   ctx.font='500 15px "Schibsted Grotesk", sans-serif';ctx.fillStyle='#9a958b';ctx.fillText(currentBranch()+'   ·   Sample replay',34,64);
   ctx.fillStyle='#121110';ctx.fillRect(0,584,1280,136);ctx.fillStyle='rgba(255,255,255,0.09)';ctx.fillRect(0,584,1280,1);ctx.fillStyle='#d9c06a';ctx.fillRect(0,584,1280*progress,3);
   ctx.font='800 28px "Schibsted Grotesk", sans-serif';ctx.fillStyle='#e6e2da';ctx.fillText(title,34,637);
   ctx.font='500 15px "Red Hat Mono", monospace';ctx.fillStyle='#9a958b';ctx.fillText(dateText(c.day)+'  ·  '+num(c.id)+' commits  ·  '+num(c.fileCount)+' files  ·  '+c.userCount+' contributors',34,680);
   ctx.textAlign='right';ctx.font='800 22px "Schibsted Grotesk", sans-serif';ctx.fillStyle='#d9c06a';ctx.fillText('REWIND',1246,659);
 }
 return {frame,draw};
}
function snapshot(){
 const {frame,draw}=makeStudio();draw(curr(),curr().title,id/repo.total);
 frame.toBlob(blob=>{if(blob)downloadBlob(blob,curr().sha+'.png');else notice('Snapshot unavailable in this browser')});
 modal.close();
}
function film(){
 const {frame,draw}=makeStudio(),chunks=[];
 dialogBox('Creating project story','movie','<div id="videoFrame"></div><p id="recordStatus">Recording your 15-second replay…</p><progress value="0" max="1"></progress><button class="box wide" data-action="dismiss">Cancel</button>');
 $('#videoFrame').append(frame);frame.style.cssText='width:100%;border-radius:8px';
 const stream=frame.captureStream(24);
 let recorder;
 try{recorder=new MediaRecorder(stream,{mimeType:'video/webm',videoBitsPerSecond:5500000})}
 catch{modal.close();stream.getTracks().forEach(t=>t.stop());notice('Video recording is unavailable');return}
 const job={cancelled:false,recorder};exportJob=job;
 recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 recorder.onstop=()=>{
   stream.getTracks().forEach(t=>t.stop());
   if(job.cancelled)return;
   exportJob=null;
   if(!chunks.length){modal.close();notice('The recording could not be saved');return}
   const blob=new Blob(chunks,{type:'video/webm'});
   $('#recordStatus').textContent='Your story is ready.';
   modal.querySelector('progress').remove();
   const btn=modal.querySelector('.wide');btn.textContent='Download WebM';btn.classList.add('primary');btn.removeAttribute('data-action');
   btn.onclick=()=>{downloadBlob(blob,'story.webm');modal.close()};
 };
 const t0=performance.now();let lastDraw=-1000;
 function step(t){
   if(job.cancelled)return;
   const v=clamp((t-t0)/15000,0,1);
   if(t-lastDraw>57||v===1){
     const pos=clamp(v*1.1-.03,0,1),c=byId(start+Math.round((end-start)*pos));
     const mark=repo.marks.findLast(m=>m.id>=start&&m.id<=c.id);
     const title=pos===1?'The latest chapter':mark?mark.name:start===1?'The first commit':byId(start).title;
     draw(c,title,pos);lastDraw=t;modal.querySelector('progress').value=v;
   }
   if(v===1){recorder.stop()}else requestAnimationFrame(step);
 }
 recorder.start();step(t0);
}
modal.addEventListener('close',()=>{
 if(exportJob){exportJob.cancelled=true;if(exportJob.recorder.state!=='inactive')exportJob.recorder.stop();exportJob=null}
});
function focusMode(){
 const flag=$('#app').classList.toggle('focus');
 $('#full').innerHTML=icon(flag?'exit':'full');$('#full').dataset.tip=flag?'Exit focus (F)':'Focus mode (F)';
 $('#full').setAttribute('aria-label',flag?'Exit focus':'Focus mode');
}
function go(i){closePanel();hideTip();seek(i)}
const commands={
 clearFilter:()=>{options.hidden=[];redraw()},
 home:()=>{openRepo(0);if($('#app').classList.contains('focus'))focusMode()},
 replay:()=>{closePanel();view='graph';renderView();graph.reset()},
 play:togglePlay,prev:()=>go(Math.max(start,id-1)),next:()=>go(Math.min(end,id+1)),
 in:()=>graph.zoom(graph.scale*1.22),out:()=>graph.zoom(graph.scale/1.22),fit:()=>graph.reset(),full:focusMode,
 closePanel,history:historyPanel,people:contributors,compare,stats:insights,help,settings,about,search:searchAll,
 date:()=>jump('date'),jump:()=>jump('commit'),share,copyLink:()=>copy($('#link').value),dismiss:()=>modal.close(),export:exportChoices,snapshot,csv,film,
 reset:()=>{options={people:true,labels:true,links:true,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,hidden:[],loop:false};graph.reset();redraw();modal.close();notice('Display settings reset')}
};
document.addEventListener('pointerdown',e=>{
 if(!menu.hidden&&!menu.contains(e.target)&&!e.target.closest('[data-menu]'))closeMenu();
});
document.addEventListener('click',e=>{
 const button=e.target.closest('button');
 if(e.target===modal){
  const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close();
 }
 if(!button){if(!menu.contains(e.target))closeMenu();return}
 hideTip();
 const d=button.dataset;
 if(d.menu){showMenu(button);return}
 closeMenu();
 if(button.closest('#results'))modal.close();
 if(d.action){
   if(button.closest('#rail')&&d.action===panel){closePanel();return}
   if((button.closest('#rail')||button.closest('#top'))&&!button.closest('#menu'))closePanel();
   commands[d.action]?.();return;
 }
 if('view'in d){closePanel();view=d.view;renderView();return}
 if('repo'in d){openRepo(+d.repo);return}
 if('branch'in d){openRepo(repo.projectIndex,+d.branch);return}
 if('speed'in d){speed=+d.speed;$('.speed').innerHTML=speed+'x'+icon('down');return}
 if('period'in d){setPeriod(+d.period);return}
 if('goto'in d){go(+d.goto);return}
 if('detail'in d){detail(+d.detail);return}
 if('group'in d){openFolder(+d.group);return}
 if('user'in d){userDetails(+d.user);return}
 if('copy'in d){copy(d.copy);return}
 if('file'in d){fileDetails(+d.file);return}
 if('expand'in d){const g=+d.expand;if(expanded.has(g))expanded.delete(g);else expanded.add(g);renderTree();return}
 if('isolate'in d){
   options.hidden=options.hidden.length===5&&!options.hidden.includes(+d.isolate)?[]:repo.groups.map(g=>g.g).filter(g=>g!==+d.isolate);
   closePanel();graph.reset();redraw();
 }
});
document.addEventListener('change',e=>{
 const el=e.target,setting=el.dataset.setting;
 if(!setting)return;
 if(setting[0]==='g'){
  const g=+setting[1];
  if(el.checked)options.hidden=options.hidden.filter(v=>v!==g);
  else if(options.hidden.length===5){el.checked=true;notice('Keep one folder visible');return}
  else options.hidden.push(g);
 }else options[setting]=el.checked;
 redraw();
});
document.addEventListener('pointerover',e=>{
 const b=e.target.closest('[data-tip]');if(!b||menuName||e.pointerType==='touch')return;
 const r=b.getBoundingClientRect();
 if(b.closest('#rail')&&innerWidth>740)showTip(b.dataset.tip,r.right+10,r.top+r.height/2,true);
 else if(b.closest('#top'))showTip(b.dataset.tip,r.left+r.width/2,r.bottom+48);
 else showTip(b.dataset.tip,r.left+r.width/2,r.top);
});
document.addEventListener('pointerout',e=>{if(e.target.closest('[data-tip]'))hideTip()});
window.addEventListener('resize',()=>{closeMenu();hideTip()});
document.addEventListener('keydown',e=>{
 if(modal.open)return;
 if(e.key==='Escape'){
  if(menuName)closeMenu();else if(panel)closePanel();else if($('#app').classList.contains('focus'))focusMode();return;
 }
 if(e.target.matches('input,textarea,select'))return;
 const key=e.key.toLowerCase();
 if((e.metaKey||e.ctrlKey)&&key==='k'){e.preventDefault();searchAll();return}
 if(e.metaKey||e.ctrlKey||e.altKey)return;
 const map={' ':'play',arrowleft:'prev',arrowright:'next','+':'in','=':'in','-':'out','0':'fit',f:'full','?':'help','/':'search'};
 if(map[key]){e.preventDefault();closeMenu();hideTip();commands[map[key]]()}
 if(e.target===timeline){if(key==='home')go(start);if(key==='end')go(end)}
});
const space=$('#space'),pointers=new Map();
let drag=null,pinch=0,panFrame=0,panDirty=false;
function endDrag(){
 pointers.clear();drag=null;pinch=0;space.classList.remove('drag');
}
function schedulePan(){
 if(options.motion&&view==='graph'){panDirty=true;return}
 if(panFrame)return;
 panFrame=requestAnimationFrame(()=>{panFrame=0;graph.redraw()});
}
function local(e){const r=space.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top}}
function distance(){const [a,b]=[...pointers.values()];return Math.hypot(a.x-b.x,a.y-b.y)}
space.addEventListener('wheel',e=>{
 e.preventDefault();hideTip();graph.hover=null;const p=local(e);
 graph.zoom(graph.scale*Math.exp(-clamp(e.deltaY*.0013,-.38,.38)),p.x,p.y);
},{passive:false});
space.onpointerdown=e=>{
 if(e.button!==0)return;
 hideTip();closeMenu();graph.hover=null;
 try{space.setPointerCapture(e.pointerId)}catch{}
 const p=local(e);pointers.set(e.pointerId,p);
 if(pointers.size===2){pinch=distance();drag=null;return}
 drag={...p,tx:graph.tx,ty:graph.ty,moved:false};space.classList.add('drag');
};
space.onpointermove=e=>{
 const p=local(e);
 if(pointers.has(e.pointerId))pointers.set(e.pointerId,p);
 if(pointers.size>=2){const d=distance();if(pinch>0)graph.zoom(graph.scale*d/pinch);pinch=d;return}
 if(drag){
   const dx=p.x-drag.x,dy=p.y-drag.y;
   if(Math.hypot(dx,dy)>4)drag.moved=true;
   if(drag.moved){graph.tx=drag.tx+dx;graph.ty=drag.ty+dy;schedulePan()}
   return;
 }
 if(e.pointerType==='touch'||menuName)return;
 const target=graph.nearest(p.x,p.y);
 const prevId=graph.hover?.file?.id??-1;
 graph.hover=target;space.style.cursor=target?'pointer':'grab';
 if(target){
   const revs=target.file.changes.filter(cid=>cid<=id).length;
   const status=target.file.born===id?'new':revs>0?`${revs} rev${revs===1?'':'s'}`:'';
   showTip(target.isTile&&status?`${target.file.path} · ${status}`:target.file.path,e.clientX,e.clientY-8);
 }else hideTip();
 const nextId=target?.file?.id??-1;
 if(prevId!==nextId)graph.redraw();
 else if(!options.motion)graph.frame(performance.now());
};
space.onpointerleave=()=>{const had=!!graph.hover;graph.hover=null;hideTip();if(had)graph.redraw();else if(!options.motion)graph.frame(performance.now())};
space.onpointercancel=space.onpointerup=e=>{
 pointers.delete(e.pointerId);if(!pointers.size)space.classList.remove('drag');
 if(drag&&!drag.moved&&e.type==='pointerup'){
  const t=graph.nearest(drag.x,drag.y);if(t)fileDetails(t.file.id);else closePanel();
 }
 drag=null;pinch=0;
};
space.addEventListener('lostpointercapture',e=>{
 pointers.delete(e.pointerId);if(!pointers.size)endDrag();
});
window.addEventListener('blur',endDrag);
let scrubbing=false,pendingScrub=0,scrubFrame=0;
function timeAt(e){
 const rect=timeline.getBoundingClientRect(),[a,b]=rangeBounds(),p=clamp((e.clientX-rect.left)/rect.width,0,1),d=a+(b-a+1)*p;
 let i=start;
 while(i<end&&byId(i).day<Math.floor(d))i++;
 let j=i;while(j<end&&byId(j+1).day===byId(i).day)j++;
 return clamp(i+Math.floor((d-Math.floor(d))*(j-i+1)),start,end);
}
function scrub(e){
 const next=timeAt(e);
 if(scrubbing){
   pendingScrub=next;
   if(!scrubFrame)scrubFrame=requestAnimationFrame(()=>{
     if(id!==pendingScrub)seek(pendingScrub);
     scrubFrame=0;
   });
 }
 showTip(dateText(byId(next).day,true)+' · '+num(next),e.clientX,timeline.getBoundingClientRect().top+2);
}
timeline.onpointerdown=e=>{
 if(e.target.closest('button'))return;
 closeMenu();pause();closePanel();scrubbing=true;timeline.setPointerCapture(e.pointerId);scrub(e);
};
timeline.onpointermove=e=>{if(scrubbing||!e.target.closest('button')&&e.pointerType!=='touch')scrub(e)};
timeline.onpointerup=timeline.onpointercancel=()=>{scrubbing=false;hideTip()};
timeline.onpointerleave=()=>{if(!scrubbing)hideTip()};

