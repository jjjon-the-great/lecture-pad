// Page colors, schedule, music and generation jobs
function parseCssRgb(c){
  c=String(c||'').trim();
  let m=c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if(m){
    let h=m[1];if(h.length===3)h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
    return[parseInt(h.slice(0,2),16)/255,parseInt(h.slice(2,4),16)/255,parseInt(h.slice(4,6),16)/255];
  }
  m=c.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if(m)return[+m[1]/255,+m[2]/255,+m[3]/255];
  return null;
}
let zathuraRev=0;
function updateZathuraFilter(){
  const svg=$('#zathuraSvg');if(!svg)return;
  const defs=svg.querySelector('defs');if(!defs)return;
  const cs=getComputedStyle(document.documentElement);
  const bg=parseCssRgb(cs.getPropertyValue('--bar'))||[0.067,0.086,0.063];
  const ink=parseCssRgb(cs.getPropertyValue('--ink'))||[0.894,0.910,0.882];
  const f=n=>n.toFixed(4);
  const vals=`${f(ink[0]-bg[0])} 0 0 0 ${f(bg[0])}  0 ${f(ink[1]-bg[1])} 0 0 ${f(bg[1])}  0 0 ${f(ink[2]-bg[2])} 0 ${f(bg[2])}  0 0 0 1 0`;
  // Rotate filter ID so Chromium immediately invalidates & repaints cached GPU SVG filters on theme switch
  zathuraRev++;
  const fid='zathuraRecolor_'+zathuraRev;
  defs.innerHTML=`<filter id="${fid}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="${vals}"/></filter>`;
  document.documentElement.style.setProperty('--zathura-url',`url(#${fid})`);
}

function applyPaperMode(mode){
  document.body.classList.toggle('light-paper',mode==='light');
  document.body.classList.toggle('recolor-pdf',mode==='dark-all');
  $('#paperBtn').value=mode;
  try{localStorage.setItem('lecpad:paper',mode)}catch(e){}
}
let paperMode='dark';
try{const pm=localStorage.getItem('lecpad:paper');if(['dark','dark-all','light'].includes(pm))paperMode=pm}catch(e){}
applyPaperMode(paperMode);
$('#paperBtn').onchange=e=>applyPaperMode(e.target.value);

let schedData=null;
async function updateWeather(){
  const el=$('#weather');
  try {
    const d=await fetch('/api/weather').then(r=>r.json());
    el.hidden=!d.ok;
    if(d.ok)el.textContent=[d.desc, Math.round(d.temp)+'°C'].filter(Boolean).join(' ');
  } catch { el.hidden=true }
}
function openScheduleModal(){
  if(!schedData)return;
  const h=$('#rosH'),b=$('#rosBody'),m=$('#rosDlg');
  if(!h||!b||!m)return;
  h.textContent='Today\'s Schedule — '+schedData.weekday+', '+schedData.date+' ('+schedData.source+')';
  const rows=(schedData.blocks||[]).map(bl=>{
    const isNow=schedData.current&&schedData.current.start===bl.start&&schedData.current.title===bl.title;
    return '<div style="padding:7px 10px;border:0;border-radius:6px;margin-bottom:6px;background:var(--well);font-family:var(--mono);font-size:13px">'
      +'<b style="color:'+(isNow?'var(--gold)':'var(--accT)')+'">'+esc(bl.start)+' – '+esc(bl.end)+'</b>'+(isNow?' <span style="color:var(--gold)">[NOW]</span>':'')
      +' · '+esc(bl.title)+'</div>';
  }).join('');
  b.innerHTML=(rows||'<p class="mut">No blocks scheduled yet for today.</p>')+
    '<div style="margin-top:10px;font:12px var(--mono);color:var(--mut)">Source: <code>'+esc(schedData.weekFile||'docs/scheduling/week.md')+'</code></div>';
  m.hidden=false;
}
function renderScheduleWidgets(){
  const mini=$('#schedMini');
  mini.hidden=!schedData?.blocks?.length;
  if(mini.hidden)return;
  const {current,next}=schedData;
  $('#smTag').textContent=current?'Now':next?'Next':'';
  $('#smTxt').textContent=(current||next)?.title||'Schedule';
}
async function loadTodaySchedule(){
  try{
    const r=await fetch('/api/schedule/today');
    if(r.ok){schedData=await r.json();renderScheduleWidgets()}
  }catch(e){}
}
$('#schedMini').onclick=openScheduleModal;
loadTodaySchedule();
setInterval(loadTodaySchedule,60000);
setInterval(()=>{if(!$('#weather').hidden)updateWeather()},900000);

let spState={connected:false},spPlaylists=[],spPlaylistsLoaded=false,spTimer=null;
function spDevIcon(t){return t==='Smartphone'?'':t==='Computer'?'':t==='Speaker'?'':''}
function renderSpPlaylists(){
  const el=$('#spPls');if(!el||!spState.connected)return;
  const q=(($('#spPlFilter')&&$('#spPlFilter').value)||'').trim().toLowerCase();
  const list=q?spPlaylists.filter(p=>(p.name||'').toLowerCase().includes(q)):spPlaylists;
  el.innerHTML=list.length
    ?list.map(p=>{
      const isAct=spState.contextUri&&spState.contextUri===p.uri;
      return '<button type="button" class="sp-item'+(isAct?' act':'')+'" data-spuri="'+esc(p.uri)+'"><span>'+esc(p.name)+'</span>'+(p.tracks?'<small>'+p.tracks+'</small>':'')+'</button>';
    }).join('')
    :'<span style="color:var(--mut);font-size:11px">No matching playlists</span>';
}
function renderSpUI(){
  const conn=!!spState.connected;
  const cb=$('#spConnBtn'),ct=$('#spCtrls');
  if(cb)cb.hidden=conn;
  if(ct){ct.hidden=!conn;ct.style.display=conn?'inline-flex':'none'}
  if(!conn){if($('#spPop'))$('#spPop').hidden=true;return}
  const pb=$('#spPlay'),nt=$('#spNowTxt'),th=$('#spArtThumb'),bg=$('#spArtBig');
  if(pb)pb.innerHTML=spState.playing
    ?'<svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="2.8" width="3.5" height="10.4" rx=".6"/><rect x="9.5" y="2.8" width="3.5" height="10.4" rx=".6"/></svg>'
    :'<svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.8L13 8l-9 5.2V2.8z"/></svg>';
  const devTag=spState.device?(spDevIcon(spState.device.type)+' '+spState.device.name):'No active device';
  if(nt){
    nt.textContent=spState.track?(spState.track+(spState.artists?' — '+spState.artists:'')+' · '+devTag):(''+devTag);
  }
  if(th){
    if(spState.art){th.src=spState.art;th.hidden=false}
    else{th.hidden=true;th.removeAttribute('src')}
  }
  if(bg){
    const imgUrl=spState.artLarge||spState.art||'';
    if(imgUrl){bg.src=imgUrl;bg.hidden=false}
    else{bg.hidden=true;bg.removeAttribute('src')}
  }
  if($('#spTrk'))$('#spTrk').textContent=spState.track||'Nothing playing';
  if($('#spArt'))$('#spArt').textContent=spState.artists?(spState.artists+(spState.album?' · '+spState.album:'')):'Open Spotify on your phone to wake Spotify Connect';
  if($('#spProg')){
    const pct=spState.durationMs?Math.min(100,Math.round(100*(spState.progressMs||0)/spState.durationMs)):0;
    $('#spProg').style.width=pct+'%';
  }
  if(spState.device&&$('#spVol')){
    const sup=spState.device.supportsVolume!==false;
    $('#spVol').disabled=!sup;
    $('#spVol').title=sup?'Adjust device volume':'Android/iOS blocks remote volume control via Spotify Web API (works on desktop/speakers)';
    if(spState.device.volume!=null)$('#spVol').value=spState.device.volume;
    $('#spVolLbl').textContent=sup?((spState.device.volume??'--')+'%'):'phone locked';
  }
  if($('#spErr'))$('#spErr').textContent=spState.error?clip(spState.error,48):'';
  const devsEl=$('#spDevs');
  if(devsEl){
    const devs=spState.devices||[];
    devsEl.innerHTML=devs.length
      ?devs.map(d=>'<button type="button" class="sp-item'+(d.active?' act':'')+'" data-spdev="'+esc(d.id)+'"><span>'+spDevIcon(d.type)+' '+esc(d.name)+'</span><small>'+(d.active?'ACTIVE':'tap')+'</small></button>').join('')
      :'<span style="color:var(--mut);font-size:11px">No Spotify devices awake — open Spotify on your phone</span>';
  }
  if(spPlaylistsLoaded)renderSpPlaylists();
}
async function spPoll(){
  try{
    const r=await fetch('/api/spotify/state');
    if(r.ok){spState=await r.json();renderSpUI()}
  }catch(e){}
}
async function spLoadPlaylists(){
  const el=$('#spPls');if(!el||!spState.connected)return;
  try{
    const r=await fetch('/api/spotify/playlists');
    const d=await r.json();
    spPlaylists=d.items||[];
    spPlaylistsLoaded=true;
    renderSpPlaylists();
  }catch(e){el.innerHTML='<span style="color:#f87171;font-size:11px">Could not load playlists</span>'}
}
async function spLoadQueue(){
  const el=$('#spQList'),cnt=$('#spQCnt'),undo=$('#spQUndo');if(!el||!spState.connected)return;
  try{
    const r=await fetch('/api/spotify/queue');
    const d=await r.json();
    const q=d.queue||[];
    if(cnt)cnt.textContent=q.length;
    if(undo){const rc=+(d.removedCount||0);undo.hidden=!rc;if(rc)undo.textContent='↺ Restore ('+rc+')'}
    el.innerHTML=q.length
      ?q.map((t,idx)=>'<div class="sp-qrow">'+(t.art?'<img src="'+esc(t.art)+'" alt="">':'')+'<div class="sp-qmeta"><b>'+(idx+1)+'. '+esc(t.name)+'</b><small>'+esc(t.artists)+'</small></div>'+(idx<10?'<button type="button" class="sp-qbtn" data-spskip="'+(idx+1)+'" title="Skip forward '+(idx+1)+' track(s) to play this next"><svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M2.5 3.2L10 8l-7.5 4.8V3.2z"/><rect x="11.5" y="3" width="2.2" height="10" rx=".5"/></svg></button>':'')+'<button type="button" class="sp-qbtn" data-spplaytrk="'+esc(t.uri)+'" title="Play this track immediately"><svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M4 2.8L13 8l-9 5.2V2.8z"/></svg></button><button type="button" class="sp-qbtn" data-spremq="'+esc(t.uri)+'" data-spname="'+esc(t.name)+'" title="Remove from queue (auto-skips if reached)" style="color:#f87171">×</button></div>').join('')
      :'<span style="color:var(--mut);font-size:11px">Queue is empty</span>';
  }catch(e){el.innerHTML='<span style="color:#f87171;font-size:11px">Could not load queue</span>'}
}
async function spSearchTracks(){
  const inp=$('#spSearchIn'),box=$('#spSRes');if(!inp||!box||!spState.connected)return;
  const q=inp.value.trim();
  if(!q){box.hidden=true;box.innerHTML='';return}
  box.hidden=false;box.innerHTML='<span style="color:var(--mut);font-size:11px">Searching Spotify…</span>';
  try{
    const r=await fetch('/api/spotify/search?q='+encodeURIComponent(q));
    const d=await r.json();
    const items=d.items||[];
    box.innerHTML=items.length
      ?items.map(t=>'<div class="sp-qrow">'+(t.art?'<img src="'+esc(t.art)+'" alt="">':'')+'<div class="sp-qmeta"><b>'+esc(t.name)+'</b><small>'+esc(t.artists)+'</small></div><button type="button" class="sp-qbtn" data-spaddq="'+esc(t.uri)+'" data-spname="'+esc(t.name)+'" title="Add to Spotify queue">Queue</button><button type="button" class="sp-qbtn" data-spplaytrk="'+esc(t.uri)+'" title="Play immediately">Play</button></div>').join('')
      :'<span style="color:var(--mut);font-size:11px">No matching tracks</span>';
  }catch(e){box.innerHTML='<span style="color:#f87171;font-size:11px">Search failed</span>'}
}
async function spCmd(action,extra){
  const devId=(extra&&extra.device_id)||(spState.device&&spState.device.id)||((spState.devices&&spState.devices[0])?spState.devices[0].id:'');
  const body=Object.assign({action},devId?{device_id:devId}:{},extra||{});
  if($('#spErr'))$('#spErr').textContent='';
  try{
    const r=await fetch('/api/spotify/control',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const d=await r.json();
    if(!r.ok&&d.error){if($('#spErr'))$('#spErr').textContent=clip(d.error,56);status('Spotify: '+d.error,false)}
    setTimeout(spPoll,450);
    setTimeout(spPoll,1500);
  }catch(e){status('Spotify error: '+errMsg(e),false)}
}
if($('#spConnBtn'))$('#spConnBtn').onclick=()=>{window.open('/api/spotify/auth','spAuth','width=520,height=680')};
if($('#spPrev'))$('#spPrev').onclick=()=>spCmd('previous');
if($('#spPlay'))$('#spPlay').onclick=()=>spCmd('toggle');
if($('#spNext'))$('#spNext').onclick=()=>spCmd('next');
if($('#spRefBtn'))$('#spRefBtn').onclick=()=>{spPoll();spLoadPlaylists()};
if($('#spCloseBtn'))$('#spCloseBtn').onclick=()=>{$('#spPop').hidden=true};
if($('#spDiscBtn'))$('#spDiscBtn').onclick=()=>{spPlaylistsLoaded=false;spPlaylists=[];spCmd('disconnect')};
if($('#spPlFilter'))$('#spPlFilter').oninput=renderSpPlaylists;
if($('#spNowBtn'))$('#spNowBtn').onclick=()=>{
  const pop=$('#spPop');if(!pop)return;
  pop.hidden=!pop.hidden;
  if(!pop.hidden){spPoll();if(!spPlaylistsLoaded)spLoadPlaylists()}
};
if($('#spVol')){
  $('#spVol').oninput=e=>{$('#spVolLbl').textContent=e.target.value+'%'};
  $('#spVol').onchange=e=>{const v=+e.target.value;$('#spVolLbl').textContent=v+'%';spCmd('volume',{percent:v})};
}
if($('#spQueueBox'))$('#spQueueBox').addEventListener('toggle',()=>{if($('#spQueueBox').open)spLoadQueue()});
if($('#spQRef'))$('#spQRef').onclick=()=>spLoadQueue();
if($('#spQUndo'))$('#spQUndo').onclick=()=>spCmd('clear_removed').then(()=>spLoadQueue());
if($('#spSearchBtn'))$('#spSearchBtn').onclick=()=>spSearchTracks();
if($('#spSearchIn'))$('#spSearchIn').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();spSearchTracks()}};
if($('#spPop'))$('#spPop').addEventListener('click',e=>{
  const dv=e.target.closest('[data-spdev]');
  if(dv){status('Switching Spotify device…',false);spCmd('transfer',{device_id:dv.dataset.spdev,play:true});return}
  const pl=e.target.closest('[data-spuri]');
  if(pl){status('Starting playlist on Spotify…',false);spCmd('play',{uri:pl.dataset.spuri}).then(()=>setTimeout(spLoadQueue,1200));return}
  const aq=e.target.closest('[data-spaddq]');
  if(aq){status('Added "'+aq.dataset.spname+'" to Spotify queue!',false);spCmd('queue',{uri:aq.dataset.spaddq}).then(()=>setTimeout(spLoadQueue,600));return}
  const pt=e.target.closest('[data-spplaytrk]');
  if(pt){status('Playing track on Spotify…',false);spCmd('play_track',{uri:pt.dataset.spplaytrk}).then(()=>setTimeout(spLoadQueue,900));return}
  const sk=e.target.closest('[data-spskip]');
  if(sk){status('Skipping to queued track…',false);spCmd('skip_to',{steps:+sk.dataset.spskip}).then(()=>setTimeout(spLoadQueue,900));return}
  const rq=e.target.closest('[data-spremq]');
  if(rq){
    const row=rq.closest('.sp-qrow');if(row)row.remove();
    status('Removed "'+rq.dataset.spname+'" from queue (will auto-skip)',false);
    spCmd('remove_queue',{uri:rq.dataset.spremq}).then(()=>spLoadQueue());
    return;
  }
});
window.addEventListener('message',e=>{
  if(e.data&&e.data.type==='spotify_connected'){spPlaylistsLoaded=false;spPoll();status('Spotify connected!',false)}
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)spPoll()});
spPoll();
spTimer=setInterval(()=>{if(spState.connected&&!document.hidden)spPoll()},5000);

renderRoadmap();

/* ---------- Semi-Persistent Side Generation Jobs Poller ---------- */
let JOBS_LIST=[],jobsPollT=null,prevDoneJobs=new Set();
function renderJobsBox(){
  const box=$('#jobsBox');if(!box)return;
  if(!JOBS_LIST.length){box.hidden=true;box.innerHTML='';return}
  box.hidden=false;
  const now=Date.now();
  box.innerHTML=JOBS_LIST.map(j=>{
    const elap=Math.max(0,Math.round((now-(j.startedAt||now))/1000));
    const elapTxt=Math.floor(elap/60)+':'+String(elap%60).padStart(2,'0');
    const pill=j.status==='running'?'Generating · '+elapTxt:j.status==='awaiting_approval'?'Review Syllabus':j.status==='done'?'Ready':j.status==='interrupted'?'Resumable':'Stopped';
    const acts=[];
    if(j.status==='running')acts.push('<button type="button" data-jcancel="'+esc(j.id)+'">Stop</button>');
    if(j.status==='awaiting_approval'){
      acts.push('<button type="button" class="pri" data-jresume="'+esc(j.id)+'">Approve &amp; Author Page 1</button>');
      if(j.lectureId&&$('#opBtn')&&!$('#opBtn').hidden)acts.push('<button type="button" data-jmiko="'+esc(j.lectureId)+'" data-jtitle="'+esc(j.title||'')+'">Revise with Operator</button>');
    }
    if(j.status==='interrupted'||j.status==='cancelled')acts.push('<button type="button" class="pri" data-jresume="'+esc(j.id)+'">Resume'+(j.hasSyllabus?' (from Page 1)':'')+'</button>');
    if(j.status==='done'&&j.lectureId)acts.push('<button type="button" class="pri" data-jopen="'+esc(j.lectureId)+'">Open Lecture</button>');
    if(j.status!=='running')acts.push('<button type="button" data-jdismiss="'+esc(j.id)+'">Dismiss</button>');
    let sylHtml='';
    if(j.status==='awaiting_approval'&&j.syllabusPreview){
      const sp=j.syllabusPreview;
      const pts=(sp.parts||[]).map(p=>'<li><b>'+renderInlineMath(p.title||p.code)+'</b>'+(p.summary?' — <span>'+renderInlineMath(p.summary.slice(0,180)+(p.summary.length>180?'…':''))+'</span>':'')+'</li>').join('');
      sylHtml='<details class="job-syl" open><summary>Syllabus Preview ('+(sp.parts||[]).length+' subsections'+(sp.minutes?' · ~'+sp.minutes+' min':'')+')</summary>'+
        (sp.narrativeArc?'<div class="job-syl-arc"><b>Arc:</b> '+renderInlineMath(sp.narrativeArc)+'</div>':'')+
        (sp.runningExample?'<div class="job-syl-arc"><b>Anchor:</b> '+renderInlineMath(sp.runningExample)+'</div>':'')+
        (pts?'<ol class="job-syl-pts">'+pts+'</ol>':'')+
        '</details>';
    }
    return '<div class="job-card '+esc(j.status)+'">'+
      '<div class="job-top"><b>'+renderInlineMath(j.title||'New Lecture')+'</b><span class="job-pill">'+esc(pill)+'</span></div>'+
      '<div class="job-meta">'+esc(j.stageLabel||'')+(j.status==='running'&&j.charsStreamed?' · '+j.charsStreamed+' chars':'')+'</div>'+
      (j.error?'<div class="job-meta" style="color:#f87171">'+esc(j.error)+'</div>':'')+
      (j.status==='running'&&j.preview?'<div class="job-prev">… '+esc(j.preview)+'</div>':'')+
      sylHtml+
      '<div class="job-acts">'+acts.join('')+'</div></div>';
  }).join('');
  typeset(box);
}
async function pollJobs(){
  try{
    const r=await fetch('/api/jobs');
    if(!r.ok)return;
    const d=await r.json();
    JOBS_LIST=d.jobs||[];
    let newlyDone=false;
    for(const j of JOBS_LIST){
      if(j.status==='done'&&!prevDoneJobs.has(j.id)){prevDoneJobs.add(j.id);newlyDone=true}
    }
    renderJobsBox();
    if(newlyDone&&document.body.classList.contains('home')){renderLib();renderRoadmap()}
    const anyRun=JOBS_LIST.some(j=>j.status==='running');
    clearTimeout(jobsPollT);
    if(anyRun)jobsPollT=setTimeout(pollJobs,2500);
  }catch(e){}
}
if($('#jobsBox'))$('#jobsBox').onclick=async e=>{
  const c=e.target.closest('[data-jcancel]');
  if(c){await fetch('/api/jobs/'+encodeURIComponent(c.dataset.jcancel)+'/cancel',{method:'POST'});pollJobs();return}
  const rs=e.target.closest('[data-jresume]');
  if(rs){await fetch('/api/jobs/'+encodeURIComponent(rs.dataset.jresume)+'/resume',{method:'POST'});pollJobs();return}
  const ds=e.target.closest('[data-jdismiss]');
  if(ds){await fetch('/api/jobs/'+encodeURIComponent(ds.dataset.jdismiss),{method:'DELETE'});pollJobs();return}
  const mk=e.target.closest('[data-jmiko]');
  if(mk){
    const dr=$('#opDrawer'),inp=$('#opIn'),ob=$('#opBtn');
    if(dr&&!dr.classList.contains('open')&&ob)ob.click();
    if(inp){inp.value='Review and tweak the Stage-1 syllabus for "'+mk.dataset.jtitle+'" ('+mk.dataset.jmiko+'): ';inp.focus()}
    return;
  }
  const op=e.target.closest('[data-jopen]');
  if(op){const l=await store.getLec(op.dataset.jopen).catch(()=>null);if(l){lec=l;openUI()}else status('Could not open lecture.',false)}
};
pollJobs();

renderLib();

