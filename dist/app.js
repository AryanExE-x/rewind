'use strict';
const params=new URLSearchParams(location.search);
const param=(key,max)=>clamp(Math.floor(Number(params.get(key)))||0,0,max);
const startProject=param('repo',projects.length-1);
let repo=buildHistory(startProject,param('branch',projects[startProject].branches.length-1));
let id=param('commit',repo.total)||repo.focus, playing=false, speed=1, period=0, start=1, end=repo.total, view='graph';
let options={people:true,labels:true,links:true,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,hidden:[],loop:false};
let menuName='', panel='', expanded=new Set(), noticeTimer=0, exportJob=null;

// Real GitHub OAuth & repository state
const LIVE_COMMIT_LIMIT=40;
let auth={checked:false,configured:false,connected:false,user:null,callbackUrl:''};
let userRepos=[], reposLoaded=false, reposLoading=false, reposError='';
let liveMeta=null; // {owner, slug} when viewing a live GitHub repo
const fileContentCache=new Map();
const commitDiffCache=new Map();
let oauthPopup=null, oauthPollTimer=0, oauthConnecting=false, oauthError='', oauthFallbackUrl='';
const SESSION_KEY='rewind_gh_sid';
function getStoredSid(){
 try{const v=sessionStorage.getItem(SESSION_KEY)||'';return /^[a-f0-9]{64}$/.test(v)?v:''}catch{return ''}
}
function setStoredSid(sid){
 try{
   if(sid&&/^[a-f0-9]{64}$/.test(sid))sessionStorage.setItem(SESSION_KEY,sid);
   else sessionStorage.removeItem(SESSION_KEY);
 }catch{}
}
function apiFetch(url,opts={}){
 const headers={...(opts.headers||{})};
 const sid=getStoredSid();
 if(sid)headers['Authorization']='Bearer '+sid;
 return fetch(url,{credentials:'include',...opts,headers});
}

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
const curr=()=>repo.commits[id]||repo.commits[1], byId=i=>repo.commits[i],currentBranch=()=>repo.project.branches[repo.branch]||'main';
const activeGroupIds=()=>repo.groups.filter(g=>g.name).map(g=>g.g);
const fDate=(d,short=false)=>dateText(d,short,repo);
const fAsDate=d=>asDate(d,repo);
const pName=i=>personName(i,repo);
const pFace=(i,size)=>face(i,size,repo);

function relativeTime(iso){
 if(!iso)return '';
 const diff=Date.now()-Date.parse(iso);
 if(!Number.isFinite(diff)||diff<0)return '';
 const mins=Math.floor(diff/60000);
 if(mins<1)return 'just now';
 if(mins<60)return mins+'m ago';
 const hrs=Math.floor(mins/60);
 if(hrs<24)return hrs+'h ago';
 const days=Math.floor(hrs/24);
 if(days<30)return days+'d ago';
 const mos=Math.floor(days/30);
 if(mos<12)return mos+'mo ago';
 return Math.floor(mos/12)+'y ago';
}
function formatBytes(n){
 if(n<1024)return n+' B';
 if(n<1024*1024)return (n/1024).toFixed(1)+' KB';
 return (n/(1024*1024)).toFixed(1)+' MB';
}
function parseRepoInput(raw){
 let s=String(raw||'').trim();
 if(!s)return null;
 s=s.replace(/^https?:\/\/(?:www\.)?github\.com\//i,'').replace(/\.git$/i,'').replace(/^\/+|\/+$/g,'');
 const parts=s.split('/').filter(Boolean);
 if(parts.length<2)return null;
 const owner=parts[0],slug=parts[1];
 if(!/^[A-Za-z0-9._-]+$/.test(owner)||!/^[A-Za-z0-9._-]+$/.test(slug))return null;
 return {owner,slug};
}
function setStageLoading(show,title='Loading repository…',sub='Fetching commits and file tree from GitHub'){
 const el=$('#loading');
 if(!el)return;
 el.hidden=!show;
 if(show){
   $('#loadingTitle').textContent=title;
   $('#loadingSub').textContent=sub;
 }
}
function renderAuthHeader(){
 const btn=$('#authBtn'), prof=$('#profile');
 if(!btn||!prof)return;
 if(auth.connected&&auth.user){
   btn.hidden=true;
   prof.hidden=false;
   prof.innerHTML=avatarBadge(auth.user,32);
   prof.setAttribute('aria-label',auth.user.login||'GitHub account');
   prof.dataset.tip='@'+auth.user.login;
 }else{
   btn.hidden=false;
   prof.hidden=true;
   btn.innerHTML=`${icon('github',16)}<span>Sign in</span>`;
 }
}

function openRepo(r,b=0){
 pause();closePanel();liveMeta=null;
 repo=buildHistory(r,b);id=repo.focus;period=0;start=1;end=repo.total;
 options.hidden=[];expanded.clear();view='graph';
 graph.commit=null;graph.load(repo);graph.reset();initialize();renderView();
}
async function loadLiveRepo(owner,slug,branch=''){
 pause();closePanel();closeMenu();if(modal.open)modal.close();
 setStageLoading(true,`Loading ${owner}/${slug}`,branch?`Branch: ${branch} · Reading commit history`:'Fetching latest commits and file changes from GitHub');
 try{
   const qs=new URLSearchParams({limit:String(LIVE_COMMIT_LIMIT)});
   if(branch)qs.set('branch',branch);
   const resp=await apiFetch(`/api/github/repos/${encodeURIComponent(owner)}/${encodeURIComponent(slug)}/history?${qs.toString()}`);
   const data=await resp.json().catch(()=>({}));
   if(!resp.ok){
     if(resp.status===401){auth.connected=false;auth.user=null;reposLoaded=false;userRepos=[];renderAuthHeader()}
     notice(data.error||'Could not load repository from GitHub');
     return;
   }
   liveMeta={owner:data.project.org,slug:data.project.slug};
   repo=data;
   id=repo.focus;period=0;start=1;end=Math.max(1,repo.total);
   options.hidden=[];expanded.clear();view='graph';
   graph.commit=null;graph.load(repo);graph.reset();initialize();renderView();
   const nextUrl=new URL(location.href);
   nextUrl.search='';
   nextUrl.searchParams.set('gh',`${liveMeta.owner}/${liveMeta.slug}`);
   if(currentBranch())nextUrl.searchParams.set('branch',currentBranch());
   history.replaceState(null,'',nextUrl.pathname+nextUrl.search);
   notice(`Loaded ${repo.total} commits from ${liveMeta.owner}/${liveMeta.slug}`);
 }catch{
   notice('Network error while loading repository');
 }finally{
   setStageLoading(false);
 }
}

const timelineArea=$('#timelineArea');
let timelineScale,timelineWidth=0,timelineStep=compactStep;
function rangeLabel(n){
 if(n)return n+' days';
 return repo.isLive&&repo.total>=LIVE_COMMIT_LIMIT?'Latest '+num(repo.total)+' commits':'All time';
}
function updateTimelineRange(){
 timelineScale=buildTimelineScale(repo,start,end);
 timelineWidth=0;
 if(start===end)pause();
 $('#play').disabled=start===end;
 const label=rangeLabel(period);
 $('#range').innerHTML=icon('calendar',16)+'<span>'+label+'</span>'+icon('down');
 $('#range').setAttribute('aria-label','Timeline range, '+label);
}
function initialize(){
 const project=repo.project;
 const liveBadge=project.isLive?'<span class="live-pill">'+(project.private?icon('lock',11):'')+'Live</span>':'';
 $('#repo').innerHTML=`${icon('github',21)}<span class="org">${esc(project.org)}</span><span class="slash">/</span><span class="slug">${esc(project.slug)}</span>${liveBadge}${icon('down')}`;
 $('#branch').innerHTML=icon('branch',16)+esc(currentBranch())+icon('down');
 renderAuthHeader();
 $('.speed').innerHTML=speed+'x'+icon('down');
 timelineStep=compactStep;
 updateTimelineRange();
 graph.load(repo);graph.resize();redraw();
}
function redraw(){
 const c=curr();if(!c)return;
 $('#date').innerHTML=fDate(c.day)+icon('down');
 $('#numbers').innerHTML=`<button data-action="history">${icon('commit',17)}<b>${num(c.id)}</b> commit${c.id===1?"":"s"}</button><button data-view="tree">${icon('file',15)}<b>${num(c.fileCount)}</b> file${c.fileCount===1?"":"s"}</button><button data-action="people">${icon('people',16)}<b>${c.userCount}</b> contributor${c.userCount===1?"":"s"}</button>`;
 const fileChips=c.changed.slice(0,3).map(f=>{
   const name=f.path.split('/').pop(),isNew=f.born===c.id;
   return `<button class="cf-chip ${isNew?'is-new':''}" data-file="${f.id}" data-tip="${esc(f.path)}"><i style="background:${colors[f.g]}"></i><span>${isNew?'+ ':''}${esc(name)}</span></button>`;
 }).join('')+(c.changed.length>3?`<button class="cf-more" data-detail="${id}">+${c.changed.length-3}</button>`:'');
 $('#commit').innerHTML=`<div class="commit-top"><button class="author" data-user="${c.author}">${pFace(c.author,27)}${esc(pName(c.author))}</button><span class="fill"></span><button class="sha" data-copy="${esc(c.sha)}" data-tip="Copy commit hash">${esc(c.sha)}${icon('copy',14)}</button></div>
 <button class="message" data-detail="${id}" title="${esc(c.title)}">${esc(c.title)}</button>
 <div class="commit-files">${fileChips||'<span class="muted">No files changed in this commit</span>'}</div>
 <div class="commit-foot"><button data-detail="${id}">${c.changed.length} file${c.changed.length!==1?'s':''} changed</button>${diffText(c)}<span class="fill"></span><button class="explain" data-detail="${id}">Summary ${icon('right',13)}</button></div>`;
 $('#counter').innerHTML=`${icon('commit',19)}<strong><span class="countlabel">Commit </span>${num(id)}</strong> / ${num(repo.total)}`;
 $('[data-action="prev"]').disabled=id<=start;$('[data-action="next"]').disabled=id>=end;
 $('#filters').classList.toggle('filtered',!!options.hidden.length||!options.people||!options.labels||!options.links);
 graph.hover=null;
 $('#empty').hidden=view==='tree'||c.fileCount===0||c.counts.some((n,g)=>n&&!options.hidden.includes(g));
 if(view==='tree')renderTree();else graph.set(c,options);
 syncZoomUI();
 paintTimeline();
}
function diffText(c){return `<span class="add">+${num(c.additions)}</span><span class="del">−${num(c.deletions)}</span>`}
function drawTimelineLabels(w){
 const {dates,position}=timelineScale;
 const rows=[];
 $('#flags').innerHTML=repo.marks.filter(m=>m.id>=start&&m.id<=end).map(m=>{
   const x=position(m.id)*w;
   let row=0;
   while(row<rows.length&&x-rows[row]<15)row++;
   rows[row]=x;
   return `<button style="left:${x}px;--lift:${row*14}px" data-goto="${m.id}" data-tip="${esc(m.name)} · ${fDate(byId(m.id).day,true)}" aria-label="${esc(m.name)}"></button>`;
 }).join('');
 const monthly=!repo.isLive&&!period;
 const year=fAsDate(dates[0].day).getUTCFullYear()!==fAsDate(dates.at(-1).day).getUTCFullYear();
 const format=new Intl.DateTimeFormat('en-US',{month:'short',day:monthly?undefined:'numeric',year:year?'2-digit':undefined,timeZone:'UTC'});
 const labels=monthly?dates.filter((d,i)=>!i||fAsDate(d.day).getUTCMonth()!==fAsDate(dates[i-1].day).getUTCMonth()):dates;
 // Check label edges after clamping them to the track, including at fractional zoom.
 const ctx=$('#bars').getContext('2d'),style=getComputedStyle($('#ticks'));
 ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
 const candidates=labels.map(d=>{
   const text=format.format(fAsDate(d.day));
   const width=Math.ceil(ctx.measureText(text).width);
   const x=monthly?d.left*w:d.center*w-width/2;
   const left=clamp(x,0,Math.max(0,w-width));
   return {text,left,right:left+width};
 });
 const ticks=[];
 let right=-Infinity;
 for(const label of candidates){
   if(label.left<right+10)continue;
   if(ticks.length&&label!==candidates.at(-1)&&label.right+10>candidates.at(-1).left)continue;
   ticks.push(`<span style="left:${label.left}px">${esc(label.text)}</span>`);
   right=label.right;
 }
 $('#ticks').innerHTML=ticks.join('');
}
function paintTimeline(){
 const cvs=$('#bars'),r=Math.min(2,devicePixelRatio),h=cvs.clientHeight;
 const {width:w,barWidth}=timelineScale.layout(timelineArea.clientWidth,timelineStep);
 if(!w||!h)return;
 const {values,dates,position}=timelineScale;
 if(w!==timelineWidth){
   timelineWidth=w;
   timeline.style.width=w+'px';
   drawTimelineLabels(w);
 }
 cvs.width=Math.round(w*r);cvs.height=Math.round(h*r);
 const ctx=cvs.getContext('2d');ctx.scale(cvs.width/w,cvs.height/h);
 if(dates.length<=w/60){
   ctx.fillStyle='rgba(255,255,255,.09)';
   for(const date of dates.slice(1))ctx.fillRect(Math.round(date.left*w),0,1,h);
 }
 const max=Math.max(1,...values);
 for(let i=0;i<values.length;i++){
   const x=position(start+i)*w-barWidth/2;
   // Compress large diffs so a single import doesn't flatten the other commits.
   const bar=Math.round(Math.sqrt(values[i]/max)*(.9*h-3)+3);
   ctx.fillStyle=start+i<=id?'#8ea2ff':'#2f2d29';
   ctx.beginPath();ctx.roundRect(x,h-bar,barWidth,bar,Math.min(3,barWidth/2));ctx.fill();
 }
 $('#cursor').style.left=position(id)*100+'%';
 for(const flag of $('#flags').children)flag.classList.toggle('past',+flag.dataset.goto<=id);
 timeline.setAttribute('aria-valuenow',id);timeline.setAttribute('aria-valuemin',start);timeline.setAttribute('aria-valuemax',end);
 timeline.setAttribute('aria-valuetext','Commit '+id+' · '+fDate(curr().day));
}
function setPeriod(n){
 period=n;start=1;end=repo.total;
 if(n&&repo.total>1){
   const span=repoDaySpan(repo);
   const a=clamp(curr().day-Math.floor(n/2),0,Math.max(0,span-n));
   while(start<end&&byId(start).day<a)start++;
   while(end>start&&byId(end).day>=a+n)end--;
 }
 updateTimelineRange();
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
 if(start===end)return;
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
    const g=group.g,n=curr().counts[g];if(!n||!group.name)continue;
    const files=group.files.slice(0,n),recent=f=>f.changes.findLast(i=>i<=id)||f.born,change=byId(Math.max(...files.map(recent)));
    const contributor=c=>`<span class="row">${pFace(c.author,22)} ${esc(pName(c.author))}</span><span class="muted">${esc(fDate(c.day,true))}</span>`;
    html+=`<button class="treeRow" data-expand="${g}" aria-expanded="${expanded.has(g)}"><span class="row">${icon(expanded.has(g)?'down':'right')}<span style="color:${group.color}">${icon('folder',17)}</span> ${esc(group.name)} <span class="muted">${n} file${n===1?'':'s'}</span></span>${contributor(change)}</button>`;
    if(expanded.has(g)){
      for(const f of files.slice().sort((a,b)=>a.path.localeCompare(b.path))){
        const c=byId(recent(f));
        const prefix=group.name==='(root)'||group.name==='other'?'':group.name+'/';
        const label=prefix&&f.path.startsWith(prefix)?f.path.slice(prefix.length):f.path;
        html+=`<button class="treeRow ${c.id===id?'active':''}" data-file="${f.id}"><span class="row" style="padding-left:25px">${icon('file',16)}<span>${esc(label)}</span></span>${contributor(c)}</button>`;
      }
    }
 }
 if(!repo.files.length)html+='<p style="padding:18px;color:var(--ink-3)">No file changes recorded in the loaded commits.</p>';
 $('#tree').innerHTML=html;
}

// --- GitHub OAuth & Repository APIs ---
async function checkAuthStatus(){
 try{
   const resp=await apiFetch('/api/auth/status');
   if(!resp.ok)return;
   const data=await resp.json();
   if(!data.connected&&getStoredSid())setStoredSid('');
   auth={checked:true,configured:Boolean(data.configured),connected:Boolean(data.connected),user:data.user||null,callbackUrl:data.callbackUrl||''};
   renderAuthHeader();
   if(auth.connected&&!reposLoaded)fetchUserRepos(false);
 }catch{
   // Offline or transient error
 }
}
async function fetchUserRepos(force=false){
 if(reposLoading)return;
 if(reposLoaded&&!force)return;
 reposLoading=true;reposError='';
 try{
   const resp=await apiFetch('/api/github/repos');
   const data=await resp.json().catch(()=>({}));
   if(!resp.ok){
     if(resp.status===401){auth.connected=false;auth.user=null;userRepos=[];reposLoaded=false;renderAuthHeader()}
     reposError=data.error||'Could not load your repositories.';
     return;
   }
   userRepos=Array.isArray(data.repos)?data.repos:[];
   reposLoaded=true;
 }catch{
   reposError='Network error while fetching repositories.';
 }finally{
   reposLoading=false;
   if(modal.open&&$('#ghRepoList'))renderRepoBrowserList();
 }
}
function stopOAuthPolling(){
 if(oauthPollTimer){clearInterval(oauthPollTimer);oauthPollTimer=0}
}
function closeOAuthPopup(){
 try{if(oauthPopup&&!oauthPopup.closed)oauthPopup.close()}catch{}
 oauthPopup=null;
}
function openSignInDialog(){
 pause();closeMenu();hideTip();
 if(auth.connected){openRepoBrowser();return}

 const errHtml=oauthError?`<div class="si-alert" role="alert">${esc(oauthError)}</div>`:'';
 const safeAuthUrl=oauthFallbackUrl?safeHttps(oauthFallbackUrl):'';
 const btnHtml=oauthConnecting
   ? `<button class="si-github is-busy" type="button" disabled><span class="sl-spinner sl-spinner-dark"></span><span>Waiting for GitHub…</span></button>
      <div class="si-wait-row">
        <span>${safeAuthUrl?`Finish authorizing in GitHub or <a class="si-inline-link" href="${esc(safeAuthUrl)}" target="_self">continue in this tab</a>.`:'Complete authorization in the GitHub window.'}</span>
        <button class="plain si-cancel" type="button" data-action="cancelOAuth">Cancel</button>
      </div>`
   : safeAuthUrl
     ? `<a class="si-github df-open" href="${esc(safeAuthUrl)}" target="_self">${icon('github',18)}<span>Continue with GitHub</span>${icon('external',14)}</a>
        <div class="si-wait-row">
          <span>Popup blocked — click above to sign in directly.</span>
          <button class="plain si-cancel" type="button" data-action="cancelOAuth">Reset</button>
        </div>`
     : `<button class="si-github" type="button" data-action="startGitHubOAuth">${icon('github',18)}<span>Continue with GitHub</span></button>`;

 modal.className='modal-signin';
 modal.innerHTML=`<button class="close si-close" data-action="dismiss" aria-label="Close sign in">${icon('close',18)}</button>
 <div id="signinModalBody" class="si-body">
   <div class="si-brand">
     <span class="brand-mark si-mark"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12.2 6.4 5.8 12l6.4 5.6V6.4Zm6.4 0-6.4 5.6 6.4 5.6V6.4Z" fill="#161513"/></svg></span>
     <span>Rewind</span>
   </div>
   <h2 class="si-title">Sign in to explore your code</h2>
   <p class="si-sub">Connect your GitHub account to replay your repositories, inspect commit diffs, and browse source files in one timeline.</p>
   <div class="si-perms">
     <div class="si-perm"><span class="si-perm-ic">${icon('people',15)}</span><div><strong>Profile identity</strong><span>Username, display name, and avatar</span></div></div>
     <div class="si-perm"><span class="si-perm-ic">${icon('folder',15)}</span><div><strong>Repositories</strong><span>Load public and private repo histories and code</span></div></div>
     <div class="si-perm"><span class="si-perm-ic">${icon('lock',15)}</span><div><strong>Read-only in Rewind</strong><span>Rewind never pushes, edits, or deletes anything</span></div></div>
   </div>
   ${errHtml}
   ${btnHtml}
   <div class="si-divider"><span>or try without signing in</span></div>
   <form id="siPublicForm" class="rb-form">
     <input id="siPublicInput" type="text" placeholder="owner/repo" autocomplete="off">
     <button class="box" type="submit">Explore</button>
   </form>
   <p class="si-foot">Tokens stay encrypted on the server and are never exposed to your browser.</p>
 </div>`;
 if(!modal.open)modal.showModal();
 $('#siPublicForm')?.addEventListener('submit',e=>{
   e.preventDefault();
   const parsed=parseRepoInput($('#siPublicInput').value);
   if(!parsed){notice('Enter a valid repository like owner/repo');return}
   loadLiveRepo(parsed.owner,parsed.slug,'');
 });
}
function cancelOAuth(){
 stopOAuthPolling();
 closeOAuthPopup();
 oauthConnecting=false;oauthError='';oauthFallbackUrl='';
 if(modal.open&&$('#signinModalBody'))openSignInDialog();
}
function connectGitHub(){
 oauthError='';oauthFallbackUrl='';
 openSignInDialog();
}
window.addEventListener('message',async event=>{
 if(event.origin!==window.location.origin)return;
 const msg=event.data;
 if(!msg||typeof msg!=='object')return;
 if(msg.type==='OAUTH_AUTH_SUCCESS'){
   stopOAuthPolling();
   closeOAuthPopup();
   oauthConnecting=false;oauthError='';oauthFallbackUrl='';
   await checkAuthStatus();
   if(auth.connected){
     if(modal.open)modal.close();
     notice('Signed in as @'+auth.user.login);
     await fetchUserRepos(true);
     openRepoBrowser();
   }else{
     oauthError='GitHub authorized, but your browser blocked the session cookie. Open this app directly in a tab and try again.';
     openSignInDialog();
   }
 }else if(msg.type==='OAUTH_AUTH_ERROR'){
   stopOAuthPolling();
   closeOAuthPopup();
   oauthConnecting=false;oauthFallbackUrl='';
   oauthError=String(msg.error||'GitHub authorization failed. Please try again.');
   if(modal.open&&$('#signinModalBody'))openSignInDialog();
   else notice(oauthError);
 }
});
async function startGitHubOAuth(){
 closeMenu();hideTip();oauthError='';oauthFallbackUrl='';
 if(auth.checked&&!auth.configured){
   showOAuthSetupDialog(auth.callbackUrl||location.origin+'/auth/callback');
   return;
 }
 oauthConnecting=true;
 openSignInDialog();
 try{
   const resp=await apiFetch('/api/auth/url');
   const data=await resp.json().catch(()=>({}));
   if(!resp.ok||!data.url){
     oauthConnecting=false;
     if(data.configured===false){
       showOAuthSetupDialog(data.callbackUrl||auth.callbackUrl||location.origin+'/auth/callback');
       return;
     }
     oauthError=data.error||'Could not start GitHub sign-in.';
     openSignInDialog();
     return;
   }
   const safeUrl=safeHttps(data.url);
   if(!safeUrl){
     oauthConnecting=false;
     oauthError='Invalid authorization URL received from server.';
     openSignInDialog();
     return;
   }
   oauthFallbackUrl=safeUrl;
   const w=560,h=720,left=Math.max(0,Math.round(window.screenX+(window.outerWidth-w)/2)),top=Math.max(0,Math.round(window.screenY+(window.outerHeight-h)/2));
   const popup=window.open(safeUrl,'rewind_github_oauth',`width=${w},height=${h},left=${left},top=${top},menubar=no,toolbar=no,status=no,resizable=yes,scrollbars=yes`);
   if(!popup||popup.closed){
     // Popup was blocked: show a direct link button so the user can redirect in one click
     oauthConnecting=false;
     openSignInDialog();
     return;
   }
   oauthPopup=popup;
   openSignInDialog();
   stopOAuthPolling();
   oauthPollTimer=window.setInterval(async()=>{
     if(!oauthPopup||oauthPopup.closed){
       stopOAuthPolling();
       oauthPopup=null;
       if(oauthConnecting){
         oauthConnecting=false;
         await checkAuthStatus();
         if(auth.connected){
           oauthFallbackUrl='';
           if(modal.open)modal.close();
           notice('Signed in as @'+auth.user.login);
           await fetchUserRepos(true);
           openRepoBrowser();
         }else if(modal.open&&$('#signinModalBody')){
           openSignInDialog();
         }
       }
     }
   },600);
 }catch{
   oauthConnecting=false;
   oauthError='Could not reach the authentication server. Please try again.';
   openSignInDialog();
 }
}
async function signOutGitHub(){
 closeMenu();closePanel();
 try{
   const resp=await apiFetch('/api/auth/logout',{method:'POST'});
   if(!resp.ok){notice('Could not sign out right now.');return}
 }catch{
   notice('Network error while signing out.');return;
 }
 setStoredSid('');
 auth={...auth,connected:false,user:null};
 userRepos=[];reposLoaded=false;reposError='';
 fileContentCache.clear();commitDiffCache.clear();
 renderAuthHeader();
 if(repo.isLive&&repo.project.private){
   openRepo(0);
 }
 notice('Signed out of GitHub');
}
function showOAuthSetupDialog(cbUrl){
 const safeCb=esc(cbUrl);
 dialogBox('Connect GitHub OAuth','github',`<p>To let users sign in with their GitHub account and browse private or public repositories, add a GitHub OAuth App to this workspace:</p>
 <div class="setup-steps">
  <div class="setup-step"><strong>1. Register an OAuth App</strong><span>Open GitHub Settings → Developer settings → OAuth Apps → New OAuth App.</span></div>
  <div class="setup-step"><strong>2. Set the callback URL</strong>
    <div class="setup-copy"><code id="cbUrlText">${safeCb}</code><button class="box" data-copy="${safeCb}">Copy</button></div>
  </div>
  <div class="setup-step"><strong>3. Save credentials in Settings → Secrets</strong><span>Add <code>GITHUB_CLIENT_ID</code> and <code>GITHUB_CLIENT_SECRET</code>, then restart the app.</span></div>
 </div>
 <p class="muted" style="margin-top:14px">You can still explore any public GitHub repository right now from the repository switcher.</p>
 <div class="row" style="margin-top:12px"><button class="box" data-action="repoBrowser">Browse public repo</button><span class="fill"></span><button class="box primary" data-action="dismiss">Done</button></div>`,'modal-wide');
}
function renderRepoBrowserList(){
 const listEl=$('#ghRepoList');
 if(!listEl)return;
 if(reposLoading){
   listEl.innerHTML='<div class="rb-empty"><span class="sl-spinner"></span><span>Loading your GitHub repositories…</span></div>';
   return;
 }
 if(reposError){
   listEl.innerHTML=`<div class="rb-empty"><span>${esc(reposError)}</span><button class="box" data-action="refreshRepos">${icon('refresh',14)} Retry</button></div>`;
   return;
 }
 const q=($('#rbSearch')?.value||'').trim().toLowerCase();
 const filtered=userRepos.filter(r=>!q||(r.fullName+' '+r.description+' '+r.language).toLowerCase().includes(q));
 if(!filtered.length){
   listEl.innerHTML=`<div class="rb-empty">${userRepos.length?'No repositories match your search.':'No repositories found on this GitHub account.'}</div>`;
   return;
 }
 listEl.innerHTML=filtered.slice(0,60).map(r=>{
   const isCurr=liveMeta&&liveMeta.owner.toLowerCase()===r.owner.toLowerCase()&&liveMeta.slug.toLowerCase()===r.name.toLowerCase();
   return `<button class="item rb-item ${isCurr?'active':''}" data-live-repo="${esc(r.fullName)}" data-live-branch="${esc(r.defaultBranch)}">
     <span class="rb-icon">${r.private?icon('lock',15):icon('github',16)}</span>
     <span class="rb-main">
       <span class="rb-name"><b>${esc(r.owner)}</b><span class="slash">/</span>${esc(r.name)}${r.private?'<span class="rb-badge">Private</span>':''}</span>
       ${r.description?`<small>${esc(r.description)}</small>`:''}
       <span class="rb-meta">${r.language?`<span>${esc(r.language)}</span>`:''}<span>${esc(r.defaultBranch)}</span>${r.updatedAt?`<span>Updated ${esc(relativeTime(r.updatedAt))}</span>`:''}</span>
     </span>
     ${icon('right',14)}
   </button>`;
 }).join('');
}
function openRepoBrowser(){
 const signedInSection=auth.connected
   ? `<div class="rb-head">${smallTitle('Your GitHub repositories · @'+esc(auth.user?.login||''))}<button class="plain rb-refresh" data-action="refreshRepos" data-tip="Refresh repositories">${icon('refresh',14)} Refresh</button></div>
      <input id="rbSearch" type="search" placeholder="Filter your repositories…" autocomplete="off">
      <div id="ghRepoList" class="rb-list"></div>`
   : `<div class="note gh-cta-note"><div class="row">${icon('github',16)} Connect your GitHub account</div><p>Sign in with GitHub to browse your public and private repositories, inspect real commits, and explore your source code.</p><button class="box primary wide" data-action="connectGitHub">${icon('github',16)} Sign in with GitHub</button></div>`;
 const sampleHtml=projects.map((p,i)=>option('repo',i,icon('github',16)+esc(p.org+' / '+p.slug),!repo.isLive&&i===repo.projectIndex)).join('');
 dialogBox('Repositories','github',`${signedInSection}
 <hr>
 ${smallTitle('Open any public repository')}
 <form id="publicRepoForm" class="rb-form"><input id="publicRepoInput" type="text" placeholder="owner/repo or https://github.com/owner/repo" autocomplete="off"><button class="box primary" type="submit">Load</button></form>
 <hr>
 ${smallTitle('Sample previews')}
 <div class="rb-samples">${sampleHtml}</div>`,'modal-wide');
 if(auth.connected){
   $('#rbSearch')?.addEventListener('input',renderRepoBrowserList);
   if(!reposLoaded)fetchUserRepos(false);
   renderRepoBrowserList();
 }
 $('#publicRepoForm').onsubmit=e=>{
   e.preventDefault();
   const parsed=parseRepoInput($('#publicRepoInput').value);
   if(!parsed){notice('Enter a valid repository like owner/repo');return}
   loadLiveRepo(parsed.owner,parsed.slug,'');
 };
}

initialize();
requestAnimationFrame(tick);
if(!navigator.platform.includes('Mac'))$('#search kbd').textContent='Ctrl';
new ResizeObserver(()=>{if(view==='graph')graph.resize()}).observe($('#stage'));
new ResizeObserver(paintTimeline).observe(timelineArea);
checkAuthStatus().then(()=>{
 const ghParam=params.get('gh');
 if(ghParam){
   const parsed=parseRepoInput(ghParam);
   if(parsed)loadLiveRepo(parsed.owner,parsed.slug,params.get('branch')||'');
 }
});


function showTip(text,x,y,side=false){
 const tip=$('#tip');tip.textContent=text;tip.hidden=false;
 tip.style.left=clamp(x-(side?0:tip.offsetWidth/2),7,innerWidth-tip.offsetWidth-7)+'px';
 tip.style.top=clamp(y-(side?tip.offsetHeight/2:tip.offsetHeight+9),7,innerHeight-tip.offsetHeight-7)+'px';
}
function hideTip(){$('#tip').hidden=true}
function notice(text){
 const n=$('#notice');n.textContent=text;n.hidden=false;
 clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>n.hidden=true,2800);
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
const option=(attr,value,label,active=false)=>`<button class="option ${active?'active':''}" data-${attr}="${esc(value)}">${label}${active?icon('check',16):''}</button>`;
function showMenu(button){
 const name=button.dataset.menu;
 if(menuName===name)return closeMenu();
 closeMenu();menuName=name;
 button.setAttribute('aria-expanded','true');
 const menus={
  repo:()=>{
    let html='';
    if(auth.connected){
      html+=smallTitle('Your repositories');
      if(userRepos.length){
        html+=userRepos.slice(0,5).map(r=>`<button class="option ${liveMeta&&liveMeta.owner===r.owner&&liveMeta.slug===r.name?'active':''}" data-live-repo="${esc(r.fullName)}" data-live-branch="${esc(r.defaultBranch)}">${r.private?icon('lock',14):icon('github',15)}<span>${esc(r.owner+' / '+r.name)}</span></button>`).join('');
      }else{
        html+=`<div class="menu-hint">${reposLoading?'Loading repositories…':'Open browser to load repos'}</div>`;
      }
      html+=option('action','repoBrowser',icon('search',15)+'Browse all repositories…')+'<hr>';
    }else{
      html+=option('action','connectGitHub',icon('github',16)+'Sign in with GitHub…')+option('action','repoBrowser',icon('globe',15)+'Open public repository…')+'<hr>';
    }
    html+=smallTitle('Sample previews')+projects.map((r,i)=>option('repo',i,icon('github',15)+esc(r.org+' / '+r.slug),!repo.isLive&&i===repo.projectIndex)).join('')+'<hr>'+option('action','about',icon('help')+'About Rewind');
    return html;
  },
  branch:()=>smallTitle('Switch branch')+repo.project.branches.map((b,i)=>option('branch',i,icon('branch',16)+esc(b),repo.branch===i)).join(''),
  profile:()=>{
    if(!auth.connected||!auth.user)return '';
    const profileLink=safeHttps(auth.user.htmlUrl);
    return `<div class="item profile-item">${avatarBadge(auth.user,36)}<span>${esc(auth.user.name)}<small>@${esc(auth.user.login)}</small></span></div><hr>`+
      option('action','repoBrowser',icon('github',16)+'My repositories')+
      (profileLink?`<a class="option menu-link" href="${esc(profileLink)}" target="_blank" rel="noopener noreferrer">${icon('external',15)}Open GitHub profile</a>`:'')+
      option('action','settings',icon('settings',16)+'Settings')+
      option('action','help',icon('help',16)+'Help & shortcuts')+'<hr>'+
      option('action','signOut',icon('logout',15)+'Sign out');
  },
  speed:()=>smallTitle('Playback speed')+[.25,.5,1,2,5,10].map(s=>option('speed',s,s+'x',s===speed)).join(''),
  range:()=>smallTitle(repo.isLive?num(repo.total)+' loaded commit'+(repo.total===1?'':'s'):'Timeline range')+[0,90,30,7].map(n=>option('period',n,rangeLabel(n),period===n)).join(''),
  milestones:()=>smallTitle('Milestones')+repo.marks.map(m=>option('goto',m.id,icon('flag',16)+`<span>${esc(m.name)}<span class="detail">${esc(fDate(byId(m.id).day,true))}</span></span>`,m.id===id)).join(''),
  filters:()=>smallTitle('Show on graph')+toggleSetting('labels','Folder labels')+toggleSetting('people','Contributors')+toggleSetting('links','Dependency links')+'<hr>'+smallTitle('Folders')+
   repo.groups.filter(g=>g.name).map(g=>toggleSetting('g'+g.g,`<span class="row"><span style="color:${g.color}">${icon('folder',16)}</span>${esc(g.name)}</span>`,!options.hidden.includes(g.g))).join('')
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
 drawer.innerHTML=`<div class="drawerHead">${icon(glyph,20)}<span>${esc(title)}</span><button class="close" data-action="closePanel" aria-label="Close panel">${icon('close',20)}</button></div><div class="content">${html}</div>`;
 drawer.hidden=false;
 $$('#rail button').forEach(b=>b.classList.toggle('current',b.dataset.action===key));
}
function dialogBox(title,glyph,html,extraClass=''){
 pause();closeMenu();hideTip();
 modal.className=extraClass||'';
 modal.innerHTML=`<div class="modalHead">${icon(glyph,20)}<span>${esc(title)}</span><button class="close" data-action="dismiss" aria-label="Close dialog">${icon('close',20)}</button></div><div class="content">${html}</div>`;
 if(!modal.open)modal.showModal();
 modal.querySelector('input:not([type=checkbox])')?.focus();
}
function commitItem(c){
 return `<button class="item ${c.id===id?'active':''}" data-detail="${c.id}">${pFace(c.author,30)}<span>${esc(c.title)}<small>${esc(c.sha)} · ${esc(pName(c.author))} · ${esc(fDate(c.day,true))}</small></span>${icon('right')}</button>`;
}
function fileItem(f,status=''){
 return `<button class="item" data-file="${f.id}"><span style="color:${colors[f.g]}">${icon('file',16)}</span><span>${esc(f.path)}</span>${status?'<span class="fill"></span><span class="muted">'+esc(status)+'</span>':icon('right')}</button>`;
}
function renderPatchLines(patch){
 return String(patch||'').split('\n').map(line=>{
   let cls='dl-ctx';
   if(line.startsWith('@@'))cls='dl-hunk';
   else if(line.startsWith('+'))cls='dl-add';
   else if(line.startsWith('-'))cls='dl-del';
   return `<span class="dl ${cls}">${esc(line||' ')}</span>`;
 }).join('');
}
function renderCodeLines(content){
 const lines=String(content||'').split('\n');
 return lines.map((line,idx)=>`<div class="cl"><span class="cl-no">${idx+1}</span><span class="cl-txt">${esc(line||' ')}</span></div>`).join('');
}
async function loadLiveCommitDiff(sha,container){
 if(!liveMeta||!sha)return;
 const key=`${liveMeta.owner}/${liveMeta.slug}:${sha}`;
 let data=commitDiffCache.get(key);
 if(!data){
   container.innerHTML='<div class="rb-empty"><span class="sl-spinner"></span><span>Loading diff from GitHub…</span></div>';
   try{
     const resp=await apiFetch(`/api/github/repos/${encodeURIComponent(liveMeta.owner)}/${encodeURIComponent(liveMeta.slug)}/commit/${encodeURIComponent(sha)}`);
     const body=await resp.json().catch(()=>({}));
     if(!resp.ok){container.innerHTML=`<p class="muted">${esc(body.error||'Could not load diff.')}</p>`;return}
     data=body;
     commitDiffCache.set(key,data);
   }catch{
     container.innerHTML='<p class="muted">Network error loading commit diff.</p>';
     return;
   }
 }
 if(!data.files.length){container.innerHTML='<p class="muted">No patch data available for this commit.</p>';return}
 container.innerHTML=data.files.map(f=>`<div class="diff-card">
   <div class="diff-head"><span class="diff-path">${esc(f.filename)}</span><span class="diff-stats"><span class="add">+${num(f.additions)}</span><span class="del">−${num(f.deletions)}</span></span></div>
   ${f.patch?`<pre class="diff-code">${renderPatchLines(f.patch)}</pre>`:`<div class="diff-empty">${esc(f.status==='removed'?'File removed':'Binary or large file — no inline preview')}</div>`}
 </div>`).join('');
}
function detail(n){
 const c=byId(n);if(!c)return;
 const extUrl=repo.isLive?safeHttps(c.htmlUrl):'';
 side('history','Commit details','commit',`<div class="row"><button data-user="${c.author}">${pFace(c.author,30)}${esc(pName(c.author))}</button><span class="fill"></span><button class="sha" data-copy="${esc(c.sha)}">${esc(c.sha)} ${icon('copy',14)}</button></div>
 <div style="margin:19px 0 6px"><h2>${esc(c.title)}</h2></div><span class="muted">${esc(fDate(c.day))} · Commit ${num(c.id)}</span>
 ${n!==id?`<button class="box primary wide" data-goto="${n}">View in replay</button>`:''}
 <div class="note"><div class="row">${icon('commit',15)} Commit summary</div><p>${esc(c.desc)}</p></div>
 <div class="row"><h3>${c.changed.length} file${c.changed.length===1?'':'s'} changed</h3><span class="fill"></span>${diffText(c)}</div>
 ${repo.isLive&&c.fullSha?`<div class="row" style="margin-top:10px;gap:8px"><button class="box primary" style="flex:1" data-diff="${esc(c.fullSha)}">${icon('code',15)} View diff</button>${extUrl?`<a class="box ext-btn" href="${esc(extUrl)}" target="_blank" rel="noopener noreferrer">${icon('external',14)} GitHub</a>`:''}</div><div id="commitDiffArea"></div>`:''}
 <hr>
 ${c.changed.map(f=>fileItem(f,f.born===n?'Added':'Modified')).join('')}
 <button data-action="history" class="box wide">All commits</button>`);
}
async function loadLiveFileCode(filePath,ref,container,allowModalBtn=true){
 if(!liveMeta)return null;
 const key=`${liveMeta.owner}/${liveMeta.slug}:${ref}:${filePath}`;
 let data=fileContentCache.get(key);
 if(!data){
   container.innerHTML='<div class="rb-empty"><span class="sl-spinner"></span><span>Fetching source code…</span></div>';
   try{
     const qs=new URLSearchParams({path:filePath});
     if(ref)qs.set('ref',ref);
     const resp=await apiFetch(`/api/github/repos/${encodeURIComponent(liveMeta.owner)}/${encodeURIComponent(liveMeta.slug)}/file?${qs.toString()}`);
     const body=await resp.json().catch(()=>({}));
     if(!resp.ok){
       container.innerHTML=`<p class="muted">${esc(body.error||'Could not load file from GitHub.')}</p>`;
       return null;
     }
     data=body;
     fileContentCache.set(key,data);
   }catch{
     container.innerHTML='<p class="muted">Network error fetching file.</p>';
     return null;
   }
 }
 const ghLink=safeHttps(data.htmlUrl);
 if(data.tooLarge){
   container.innerHTML=`<div class="note"><div class="row">${icon('file',15)} File too large for inline preview (${formatBytes(data.size)})</div>${ghLink?`<p><a class="ext-link" href="${esc(ghLink)}" target="_blank" rel="noopener noreferrer">Open on GitHub ${icon('external',13)}</a></p>`:''}</div>`;
   return data;
 }
 if(data.binary){
   container.innerHTML=`<div class="note"><div class="row">${icon('image',15)} Binary file (${formatBytes(data.size)})</div><p>Rewind cannot display binary contents inline.</p>${ghLink?`<a class="ext-link" href="${esc(ghLink)}" target="_blank" rel="noopener noreferrer">View on GitHub ${icon('external',13)}</a>`:''}</div>`;
   return data;
 }
 const actions=`<div class="code-toolbar"><span class="muted">${formatBytes(data.size)} · ${num(data.content.split('\n').length)} lines</span><span class="fill"></span><button class="plain code-act" id="copyCodeBtn">${icon('copy',13)} Copy</button>${allowModalBtn?`<button class="plain code-act" id="expandCodeBtn">${icon('full',13)} Expand</button>`:''}${ghLink?`<a class="plain code-act" href="${esc(ghLink)}" target="_blank" rel="noopener noreferrer">${icon('external',13)}</a>`:''}</div>`;
 container.innerHTML=`${actions}<div class="code-scroll"><div class="code-lines">${renderCodeLines(data.content)}</div></div>`;
 $('#copyCodeBtn')?.addEventListener('click',()=>copy(data.content));
 if(allowModalBtn){
   $('#expandCodeBtn')?.addEventListener('click',()=>openFullCodeModal(filePath,ref,data));
 }
 return data;
}
function openFullCodeModal(filePath,ref,data){
 const ghLink=safeHttps(data?.htmlUrl);
 dialogBox(filePath,'code',`<div class="code-toolbar"><span class="muted">${esc(liveMeta?.owner+'/'+liveMeta?.slug)} · ${esc(ref||'HEAD')} · ${formatBytes(data.size)}</span><span class="fill"></span><button class="box" id="modalCopyCode">${icon('copy',14)} Copy</button>${ghLink?`<a class="box ext-btn" href="${esc(ghLink)}" target="_blank" rel="noopener noreferrer">${icon('external',14)} GitHub</a>`:''}</div>
 <div class="code-scroll code-scroll-lg"><div class="code-lines">${renderCodeLines(data.content)}</div></div>`,'modal-code');
 $('#modalCopyCode')?.addEventListener('click',()=>copy(data.content));
}
function fileDetails(idx,tab='history'){
 const file=repo.files[idx];if(!file)return;
 const list=file.changes.filter(i=>i<=id);
 const future=file.born>id;
 const tabsHtml=repo.isLive
   ? `<div class="drawer-tabs"><button class="${tab==='history'?'active':''}" data-file-tab="history" data-file-idx="${idx}">${icon('history',14)} History</button><button class="${tab==='code'?'active':''}" data-file-tab="code" data-file-idx="${idx}">${icon('code',14)} Source code</button></div>`
   : '';
 const bodyHtml=tab==='code'&&repo.isLive
   ? `<div id="liveCodeArea"></div>`
   : `<div class="stat"><span>Created</span>${esc(fDate(byId(file.born).day,true))}</div>
      <div class="stat"><span>Changes through ${esc(fDate(curr().day,true))}</span>${list.length}</div>
      <button class="box wide" data-goto="${file.born}">Show first appearance</button>
      ${repo.isLive?`<button class="box primary wide" data-file-tab="code" data-file-idx="${idx}">${icon('code',15)} Explore source code</button>`:''}
      ${future?'<p>This file appears later in the replay.</p>':smallTitle('Revision history')+list.slice().reverse().map(i=>commitItem(byId(i))).join('')}`;
 side('file','File inspector','file',`<h2>${esc(file.path.split('/').pop())}</h2><div class="detail">${esc(file.path)}</div>${tabsHtml}<hr>${bodyHtml}`);
 if(tab==='code'&&repo.isLive){
   const ref=curr().fullSha||currentBranch();
   loadLiveFileCode(file.path,ref,$('#liveCodeArea'),true);
 }
}
function openFolder(g,initialFilter=''){
 const n=curr().counts[g],group=repo.groups[g];if(!group)return;
 const visCount=activeGroupIds().length;
 side('folder',group.name||'Files','folder',`<div class="row"><h3>${num(n)} files</h3><span class="fill"></span><button class="box" data-isolate="${g}">${options.hidden.length===Math.max(0,visCount-1)&&!options.hidden.includes(g)?'Show all folders':'Isolate folder'}</button></div><hr><input id="fileFilter" type="search" placeholder="Filter files…" aria-label="Filter files"><div id="folderFiles"></div>`);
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
    box.innerHTML=found.length?smallTitle(q?num(found.length)+' matches':'Through '+esc(fDate(curr().day,true))):'<p>No matching commits.</p>';
    nextPage();
 };input.oninput();
}
function matchCommit(c,q){
 return (c.sha+' '+c.title+' '+pName(c.author)+' '+c.id).toLowerCase().includes(q);
}
function userDetails(u){
 const all=repo.commits.slice(1,id+1).filter(c=>c.author===u),sums=sumCommits(all);
 const info=personOf(u,repo);
 const ghUrl=safeHttps(info.htmlUrl);
 side('people','Contributor','people',`<div class="row">${pFace(u,52)}<span><h2>${esc(info.name)}</h2><span class="detail">${info.login?'@'+esc(info.login)+' · ':''}${num(all.length)} commit${all.length===1?'':'s'} through ${esc(fDate(curr().day,true))}</span></span></div>
 <div class="stat"><span>Lines changed</span><span class="fill"></span>${diffText(sums)}</div>
 ${ghUrl?`<a class="box wide ext-btn" href="${esc(ghUrl)}" target="_blank" rel="noopener noreferrer">${icon('external',14)} View GitHub profile</a>`:''}
 <hr>
 <button class="box wide" data-action="people">All contributors</button>${smallTitle('Recent activity')}${all.slice().reverse().map(commitItem).join('')||'<p>No activity at this point in the replay.</p>'}`);
}
function contributors(){
 const map=new Map();
 for(let i=1;i<=id;i++){
   const c=byId(i);
   const prev=map.get(c.author)||{i:c.author,name:pName(c.author),count:0};
   prev.count++;
   map.set(c.author,prev);
 }
 const totals=[...map.values()].sort((a,b)=>b.count-a.count);
 side('people','Contributors','people',`<h3>${curr().userCount} contributor${curr().userCount===1?'':'s'}</h3><span class="detail">Through ${esc(fDate(curr().day,true))}</span><hr>`+totals.map(a=>`<button class="item" data-user="${a.i}">${pFace(a.i,36)}<span>${esc(a.name)}<small>${a.count} commit${a.count===1?'':'s'}</small></span><span class="fill"></span><span class="muted">${Math.round(a.count/id*1000)/10}%</span>${icon('right')}</button>`).join(''));
}
function sumCommits(list){return list.reduce((s,c)=>({additions:s.additions+c.additions,deletions:s.deletions+c.deletions}),{additions:0,deletions:0})}
function compare(){
 if(repo.total<2){
   side('compare','Compare versions','compare','<p>This repository only has 1 loaded commit, so there are no earlier revisions to compare yet.</p>');
   return;
 }
 const to=Math.max(id,2),from=Math.max(1,to-Math.min(100,to-1));
 side('compare','Compare versions','compare',`<h3>Compare two commits</h3><span class="detail">Choose commit numbers from 1 to ${num(repo.total)}.</span>
 <form id="compareForm"><div class="row"><span class="fill"><label for="from">Base commit</label><input type="number" id="from" min="1" max="${repo.total-1}" value="${from}" required></span>
 <span class="fill"><label for="to">Target commit</label><input type="number" id="to" min="2" max="${repo.total}" value="${to}" required></span></div>
 <button class="box primary wide">Compare changes</button></form><div id="comparison"></div>`);
 const run=e=>{
  e?.preventDefault();const a=+$('#from').value,b=+$('#to').value,out=$('#comparison');
  if(a>=b){out.innerHTML='<p>Choose a target after the base commit.</p>';return}
  const list=repo.commits.slice(a+1,b+1),files=[...new Set(list.flatMap(c=>c.changed))],sums=sumCommits(list);
  out.innerHTML=`<hr><div class="row"><button class="sha" data-goto="${a}">${esc(byId(a).sha)}</button> to <button class="sha" data-goto="${b}">${esc(byId(b).sha)}</button><span class="fill"></span>${diffText(sums)}</div><div class="stat">${num(b-a)} commit${b-a===1?'':'s'} · ${files.length} file${files.length===1?'':'s'} changed</div>${files.map(f=>fileItem(f,f.born>a?'Added':'Modified')).join('')}`;
 };
 $('#compareForm').onsubmit=run;run();
}
function insights(){
 const list=repo.commits.slice(1,id+1),sums=sumCommits(list),c=curr();
 const extMap={mdx:'MDX',md:'Markdown',ts:'TypeScript',tsx:'TSX',js:'JavaScript',jsx:'JSX',mjs:'JavaScript',cjs:'JavaScript',py:'Python',go:'Go',rs:'Rust',java:'Java',rb:'Ruby',css:'CSS',scss:'SCSS',html:'HTML',json:'JSON',yml:'YAML',yaml:'YAML',sh:'Shell',sql:'SQL',swift:'Swift',kt:'Kotlin'};
 const counts={};
 for(const f of repo.files)if(f.born<=id){
   const ext=(f.path.split('.').pop()||'').toLowerCase();
   const lang=extMap[ext]||(ext&&ext.length<=5?ext.toUpperCase():'Other');
   counts[lang]=(counts[lang]||0)+1;
 }
 const denom=Math.max(1,c.fileCount);
 const meter=(s,v,col)=>`<div class="stat"><span>${esc(s)}</span><span class="muted">${num(v)} file${v===1?'':'s'} · ${Math.round(100*v/denom)}%</span></div><div class="meter"><span style="background:${col};width:${v/denom*100}%"></span></div>`;
 const langs=Object.entries(counts).sort((a,b)=>b[1]-a[1]).slice(0,8);
 side('stats','Repository insights','bars',`<h2>${esc(repo.project.org)} / ${esc(repo.project.slug)}</h2><span class="detail">Through ${esc(fDate(c.day,true))} · ${esc(currentBranch())}${repo.isLive?' · Live':''}</span><hr><div class="stat">${num(id)} commit${id===1?'':'s'}<span class="fill"></span>${diffText(sums)}</div>
 ${smallTitle('Files by directory')}${repo.groups.filter(g=>g.name&&c.counts[g.g]>0).map(g=>meter(g.name,c.counts[g.g],g.color)).join('')||'<p class="muted">No files yet.</p>'}<hr>
 ${smallTitle('Languages')}${langs.map(([lang,n],i)=>meter(lang,n,colors[i%colors.length])).join('')||'<p class="muted">No files yet.</p>'}<hr><button data-action="compare" class="box wide">Compare versions</button>`);
}
function searchAll(){
 dialogBox('Search repository','search','<input id="query" type="search" aria-label="Search repository" placeholder="Files, commits, authors or hashes…" autocomplete="off"><div id="results"></div>');
 const input=$('#query'),out=$('#results');
 input.oninput=()=>{
   const q=input.value.toLowerCase().trim();
   if(!q){out.innerHTML=smallTitle('Recent commits')+repo.commits.slice(Math.max(1,id-4),id+1).reverse().map(commitItem).join('');return}
   const matches=repo.files.filter(f=>f.path.toLowerCase().includes(q)),cs=repo.commits.slice(1).reverse().filter(c=>matchCommit(c,q));
   out.innerHTML=(matches.length?smallTitle('Files · '+num(matches.length))+matches.slice(0,12).map(f=>fileItem(f)).join(''):'')+(cs.length?smallTitle('Commits · '+num(cs.length))+cs.slice(0,30).map(commitItem).join(''):'')||'<p>No matches. Try a folder name or commit number.</p>';
 };
 input.oninput();input.onkeydown=e=>{if(e.key==='Enter')out.querySelector('button')?.click()};
}
function jump(mode){
 const isDate=mode==='date';
 const minD=fAsDate(0).toISOString().slice(0,10),maxD=fAsDate(repoDaySpan(repo)-1).toISOString().slice(0,10);
 dialogBox(isDate?'Jump to date':'Jump to commit',isDate?'calendar':'commit',`<form id="jumpForm"><p>${isDate?'Choose a date between '+minD+' and '+maxD+'.':'Choose a commit from 1 to '+num(repo.total)+'.'}</p><input aria-label="${isDate?'Date':'Commit number'}" id="target" ${isDate?'type="date" min="'+minD+'" max="'+maxD+'" value="'+fAsDate(curr().day).toISOString().slice(0,10)+'"':'type="number" min="1" max="'+repo.total+'" value="'+id+'"'} required><button class="box primary wide">Jump to ${isDate?'date':'commit'}</button></form>`);
 $('#jumpForm').onsubmit=e=>{
  e.preventDefault();const v=$('#target').value;closePanel();modal.close();
  if(isDate){
    const targetDay=(Date.parse(v)-repoEpoch(repo))/day;
    const found=repo.commits.findLast(c=>c&&c.day<=targetDay);
    seek(found?found.id:1);
  }else seek(+v);
 };
}
function share(){
 const link=new URL(location.href);link.search='';link.hash='';
 if(repo.isLive&&liveMeta){
   link.searchParams.set('gh',`${liveMeta.owner}/${liveMeta.slug}`);
   link.searchParams.set('branch',currentBranch());
 }else{
   for(const [k,v] of Object.entries({repo:repo.projectIndex,branch:repo.branch,commit:id}))link.searchParams.set(k,v);
 }
 dialogBox('Share replay','share',`<p>Open ${esc(repo.project.org+'/'+repo.project.slug)} at commit ${esc(curr().sha)} on ${esc(currentBranch())}.</p>
 <input id="link" readonly aria-label="Replay link"><p class="muted">${repo.project.private?'Only authenticated users with GitHub access to this private repo can open it.':'Anyone with this link can open this replay.'}</p>
 <button class="box primary wide" data-action="copyLink" id="copyLink">${icon('copy',16)} Copy link</button>`);
 $('#link').value=link.href;$('#link').select();
}
function settings(){
 dialogBox('Replay settings','settings',toggleSetting('motion','Animate connections')+toggleSetting('loop','Loop playback')+'<hr>'+toggleSetting('people','Show contributors')+toggleSetting('labels','Show folder names')+toggleSetting('links','Show dependency links')+'<button class="box wide" data-action="reset">Reset display settings</button>');
}
function help(){
 dialogBox('Using Rewind','help',`<h2>Every codebase has a story.</h2><p>Sign in with GitHub to replay your own repositories and read real source code, or explore sample histories.</p>
 <p>Each timeline bar represents one commit. Taller bars mean more lines changed. Scroll up over the timeline to widen the bars, or down to bring them closer together.</p>
 <p>Scroll to zoom into crisp file tiles. Click any file to inspect its revision history and source code, or press play to watch commits arrive.</p><hr>${[['Play or pause','Space'],['Step one commit','← / →'],['Search','Ctrl / ⌘ K'],['Zoom in or out','+ / −'],['Fit graph','0'],['Focus mode','F'],['Close panel','Esc']].map(([label,key])=>`<div class="row" style="margin-top:11px">${label}<span class="fill"></span><kbd>${key}</kbd></div>`).join('')}<button class="box wide" data-action="about">About Rewind</button>`);
}
function about(){
 dialogBox('About Rewind','github',`<p>Rewind turns GitHub commit histories into an interactive map you can replay commit by commit.</p><p>Connect your GitHub account to browse your public and private repositories, view real commit diffs, and explore source code securely. Access tokens stay on the server and are never exposed to your browser.</p><button data-action="dismiss" class="box primary wide">Got it</button>`);
}

function downloadBlob(blob,suffix){
 const a=document.createElement('a');a.download='rewind-'+repo.project.slug.replace(/[^A-Za-z0-9._-]/g,'-')+'-'+suffix;a.href=URL.createObjectURL(blob);document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),12000);
}
function exportChoices(){
 const canFilm=typeof MediaRecorder!=='undefined'&&HTMLCanvasElement.prototype.captureStream&&MediaRecorder.isTypeSupported('video/webm');
 dialogBox('Export replay','download',`<p>${esc(repo.project.org+'/'+repo.project.slug)} · ${esc(currentBranch())}</p>
 <button class="item" data-action="snapshot">${icon('image',22)}<span>Graph snapshot<small>PNG · Current commit and folder labels</small></span>${icon('right')}</button>
 <button class="item" data-action="film" ${canFilm?'':'disabled'}>${icon('movie',22)}<span>Project story<small>${canFilm?'WebM · 15-second timeline with milestones':'Video export requires a browser with WebM recording'}</small></span>${icon('right')}</button>
 <button class="item" data-action="csv">${icon('file',22)}<span>Commit history<small>CSV · ${num(end-start+1)} commits in this range</small></span>${icon('right')}</button>`);
}
function csv(){
 const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
 const rows=['commit,hash,date,contributor,message,files,additions,deletions'];
 for(const c of repo.commits.slice(start,end+1))rows.push([c.id,c.sha,fAsDate(c.day).toISOString().slice(0,10),q(pName(c.author)),q(c.title),c.changed.length,c.additions,c.deletions].join(','));
 downloadBlob(new Blob([rows.join('\n')],{type:'text/csv'}),'history.csv');modal.close();
}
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
    if(!g.name||!c.counts[g.g])continue;
    const p=scene.groups[g.g].root,x=p.x,y=p.y+26,hw=ctx.measureText(g.name).width/2+13;
    ctx.beginPath();ctx.roundRect(x-hw,y-13,hw*2,26,6);ctx.fillStyle='#1e1d1b';ctx.fill();ctx.strokeStyle=g.color;ctx.lineWidth=1.4;ctx.stroke();ctx.fillStyle='#e6e2da';ctx.fillText(g.name,x,y);
   }
   const photo=graph.portraitImage;
   if(!repo.isLive&&photo?.complete&&photo.naturalWidth)for(const {p,person,g} of scene.pins){
      const v=photo.naturalWidth/3;
      ctx.save();ctx.beginPath();ctx.arc(p.x,p.y,17,0,Math.PI*2);ctx.fillStyle='#161513';ctx.fill();ctx.strokeStyle=colors[g];ctx.lineWidth=3;ctx.stroke();ctx.clip();ctx.drawImage(photo,person%3*v,Math.floor((person%9)/3)*v,v,v,p.x-15,p.y-15,30,30);ctx.restore();
   }
   ctx.textAlign='left';ctx.font='800 22px "Schibsted Grotesk", sans-serif';ctx.fillStyle='#e6e2da';ctx.fillText(repo.project.org+' / '+repo.project.slug,34,34);
   ctx.font='500 15px "Schibsted Grotesk", sans-serif';ctx.fillStyle='#9a958b';ctx.fillText(currentBranch()+'   ·   '+(repo.isLive?'GitHub history':'Sample replay'),34,64);
   ctx.fillStyle='#121110';ctx.fillRect(0,584,1280,136);ctx.fillStyle='rgba(255,255,255,0.09)';ctx.fillRect(0,584,1280,1);ctx.fillStyle='#d9c06a';ctx.fillRect(0,584,1280*progress,3);
   ctx.font='800 28px "Schibsted Grotesk", sans-serif';ctx.fillStyle='#e6e2da';ctx.fillText(title,34,637);
   ctx.font='500 15px "Red Hat Mono", monospace';ctx.fillStyle='#9a958b';ctx.fillText(fDate(c.day)+'  ·  '+num(c.id)+' commits  ·  '+num(c.fileCount)+' files  ·  '+c.userCount+' contributors',34,680);
   ctx.textAlign='right';ctx.font='800 22px "Schibsted Grotesk", sans-serif';ctx.fillStyle='#d9c06a';ctx.fillText('REWIND',1246,659);
 }
 return {frame,draw};
}
function snapshot(){
 const {frame,draw}=makeStudio();draw(curr(),curr().title,id/Math.max(1,repo.total));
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
 connectGitHub,startGitHubOAuth,cancelOAuth,signOut:signOutGitHub,repoBrowser:openRepoBrowser,refreshRepos:()=>fetchUserRepos(true),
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
 if('liveRepo'in d){
   const parsed=parseRepoInput(d.liveRepo);
   if(parsed)loadLiveRepo(parsed.owner,parsed.slug,d.liveBranch||'');
   return;
 }
 if('fileTab'in d){fileDetails(+d.fileIdx,d.fileTab);return}
 if('diff'in d){const area=$('#commitDiffArea');if(area)loadLiveCommitDiff(d.diff,area);return}
 if('view'in d){closePanel();view=d.view;renderView();return}
 if('repo'in d){if(modal.open)modal.close();openRepo(+d.repo);return}
 if('branch'in d){
   const idx=+d.branch;
   if(repo.isLive&&liveMeta){loadLiveRepo(liveMeta.owner,liveMeta.slug,repo.project.branches[idx]||'')}
   else openRepo(repo.projectIndex,idx);
   return;
 }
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
   const ids=activeGroupIds();
   const iso=+d.isolate;
   options.hidden=options.hidden.length===Math.max(0,ids.length-1)&&!options.hidden.includes(iso)?[]:ids.filter(g=>g!==iso);
   closePanel();graph.reset();redraw();
 }
});
document.addEventListener('change',e=>{
 const el=e.target,setting=el.dataset.setting;
 if(!setting)return;
 if(setting[0]==='g'){
  const g=+setting[1];
  const ids=activeGroupIds();
  if(el.checked)options.hidden=options.hidden.filter(v=>v!==g);
  else if(options.hidden.length>=Math.max(0,ids.length-1)){el.checked=true;notice('Keep one folder visible');return}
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
let scrubbing=false,pendingScrub=0,scrubFrame=0,timelineFrame=0;
// Listen on the entire row so shrinking the track doesn't move it out of reach.
timelineArea.addEventListener('wheel',e=>{
 if(!e.deltaY||e.ctrlKey||e.metaKey||scrubbing)return;
 e.preventDefault();
 hideTip();
 const available=timelineArea.clientWidth;
 const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?available:1);
 const {step}=timelineScale.layout(available,timelineStep);
 const next=timelineScale.layout(available,step*Math.exp(-delta*.0025));
 // Once fully expanded, keep fitting the window as its size changes.
 timelineStep=next.step===next.maxStep?Infinity:next.step;
 if(!timelineFrame)timelineFrame=requestAnimationFrame(()=>{timelineFrame=0;paintTimeline()});
},{passive:false});
function timeAt(e){
 const rect=timeline.getBoundingClientRect();
 return timelineScale.commitAt(clamp((e.clientX-rect.left)/rect.width,0,1));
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
 const c=byId(next);
 const changes=' · +'+num(c.additions)+' −'+num(c.deletions);
 showTip(fDate(c.day,true)+' · Commit '+num(next)+changes,e.clientX,$('#player').getBoundingClientRect().top);
}
timeline.onpointerdown=e=>{
 if(e.target.closest('button'))return;
 closeMenu();pause();closePanel();scrubbing=true;timeline.setPointerCapture(e.pointerId);scrub(e);
};
timeline.onpointermove=e=>{if(scrubbing||!e.target.closest('button')&&e.pointerType!=='touch')scrub(e)};
timeline.onpointerup=timeline.onpointercancel=()=>{scrubbing=false;hideTip()};
timeline.onpointerleave=()=>{if(!scrubbing)hideTip()};
