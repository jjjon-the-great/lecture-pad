// Lecture Pad — Themes, ASCII Cedar, Hero Widget, Spotify & Jobs Poller
/* ---------- Theme, Dark Paper / Zathura Recolor, Splash & Live ASCII Cedar ---------- */
const SEASONS=['evergreen','fall','winter','catppuccin','tokyonight','kanagawa','rosepine','crt','deepspace','cybervoid','paint'];
let curDarkSeason='evergreen',isLightMode=false,curSeason='evergreen';
try{
  const s=localStorage.getItem('lecpad:season');
  if(s==='light'){isLightMode=true;const ds=localStorage.getItem('lecpad:darkSeason');if(SEASONS.includes(ds))curDarkSeason=ds}
  else if(SEASONS.includes(s)){curDarkSeason=s}
}catch(e){}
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
function applyTheme(init){
  curSeason=isLightMode?'light':curDarkSeason;
  if(curSeason==='evergreen')document.documentElement.removeAttribute('data-season');
  else document.documentElement.setAttribute('data-season',curSeason);
  updateZathuraFilter();
  const ts=$('#themeSel'),lb=$('#lightBtn');
  if(ts)ts.value=curDarkSeason;
  if(lb)lb.textContent=isLightMode?'🌙 Dark':'☀️ Light';
  try{
    localStorage.setItem('lecpad:season',curSeason);
    localStorage.setItem('lecpad:darkSeason',curDarkSeason);
  }catch(e){}
  if(!init&&typeof renderFetchWidget==='function')renderFetchWidget();
}
applyTheme(true);
if($('#themeSel'))$('#themeSel').onchange=e=>{
  isLightMode=false;
  if(e.target.value==='__random__'){
    const pool=SEASONS.filter(s=>s!==curDarkSeason);
    curDarkSeason=pool[Math.floor(Math.random()*pool.length)]||'evergreen';
  }else{
    curDarkSeason=SEASONS.includes(e.target.value)?e.target.value:'evergreen';
  }
  applyTheme();
};
if($('#lightBtn'))$('#lightBtn').onclick=()=>{isLightMode=!isLightMode;applyTheme()};

let paperMode='dark'; // 'dark' (dark slate-paper + Zathura PDF recolor off by default on PDFs or on? let user cycle!)
try{const pm=localStorage.getItem('lecpad:paper');if(['dark','dark-all','light'].includes(pm))paperMode=pm}catch(e){}
function applyPaperMode(m){
  paperMode=m;
  document.body.classList.toggle('light-paper',m==='light');
  document.body.classList.toggle('recolor-pdf',m==='dark-all');
  const b=$('#paperBtn');
  if(b)b.textContent=m==='dark'?'🌙 Dark Sheet':m==='dark-all'?'🌑 Zathura All':'📄 Ivory Paper';
  try{localStorage.setItem('lecpad:paper',m)}catch(e){}
}
applyPaperMode(paperMode);
$('#paperBtn').onclick=()=>{
  const order=['dark','dark-all','light'];
  applyPaperMode(order[(order.indexOf(paperMode)+1)%order.length]);
};

const SPLASHES=[
  'Making the impossible merely very hard.',
  'Zero skipped steps, maximum clarity.',
  "You're a researcher.",
  "Let's send Fax!",
  "You have been Feler'd",
  'Everything is possible',
  'A monad is a monoid in the space of endofunctors',
  'A 2 category is a monoidal monoidoidoid',
  'I am Ori Gabai, I was in the ILOI!',
  'All concepts are Kan extensions.',
  'Up to coherent isomorphism, everything is fine.',
  'Left as an exercise for the reader.',
  'Yoneda knows where you live.',
  'Proof by "clearly".',
  'Works on my manifold.',
  'Confusion is just an unverified universal property.',
  'I HATE the Hantar!',
  "By symmetry, I don't want to write the other case.",
  'Assume a spherical cow in a symmetric monoidal category.',
  'Hard problems are the whole point.',
  "Don't memorize the theorem—own the mechanism.",
  "Today's black box is tomorrow's routine tool.",
  'Sufficiently advanced technology is indistinguishable from magic',
  'Heads. (92nd time in a row.)',
  'A weaker man might be moved to re-examine his faith.',
  'The scientific approach to the examination of phenomena is a defence against the pure emotion of fear.',
  'Every exit being an entrance somewhere else.',
  'Uncertainty is the normal state.',
  'We cross our bridges when we come to them and burn them behind us.',
  "I don't believe in it anyway.",
  'Wheels have been set in motion, and they have their own pace.',
  'If I am ever going to learn to be a scientist, I have to notice when I am confused.',
  'It is not a sin to be wrong, only to remain wrong.',
  'You can\'t just say "it\'s magic"—there has to be a mechanism.',
  "Reality is that which, when you stop believing in it, doesn't go away.",
  "The universe doesn't care what you think is weird.",
  'Notice your confusion.',
  'Do not mess with Time.',
  'A rationalist does not merely predict; a rationalist updates.',
  'There is no light side or dark side; there is only the Light of Reason.',
  'It is not round.',
  'There is no Antimemetics Division.',
  "You don't remember what you don't remember.",
  'Take your mnestics.',
  'Something ate the lemma.',
  'You are not safe because you forgot it.'
];
let splashIdx=Math.floor(Math.random()*SPLASHES.length);
function showSplash(){const el=$('#splashLine');if(el)el.textContent='// '+SPLASHES[splashIdx%SPLASHES.length]}
showSplash();
if($('#splashLine'))$('#splashLine').onclick=()=>{splashIdx=(splashIdx+1)%SPLASHES.length;showSplash()};

function updateArazBar(){
  const mEl=$('#abMode'),tEl=$('#abTitle');if(!mEl||!tEl)return;
  if(document.body.classList.contains('home')||!lec){
    mEl.textContent='HOME';tEl.textContent='Making the impossible merely very hard.';return;
  }
  if(isBook()){
    mEl.textContent='PDF';tEl.textContent=clip(lec.title,48)+' · p.'+(visiblePage()+1)+'/'+P.length;return;
  }
  mEl.textContent=lec.researchMode?'RESEARCH':'LECTURE';
  tEl.textContent=clip(latexToUnicode(lec.title),46)+' · p.'+(visiblePage()+1)+'/'+P.length+' · '+mName(lec.mTeach);
}
setInterval(updateArazBar,1200);

/* Live Statusline Clock & Battery Charge Indicator */
(function initStatusClockBat(){
  const ck=$('#abClock'),bt=$('#abBat');
  const tickClock=()=>{
    if(!ck)return;
    const now=new Date();
    const hh=String(now.getHours()).padStart(2,'0'),mm=String(now.getMinutes()).padStart(2,'0');
    ck.textContent='🕒 '+hh+':'+mm;
    ck.title=now.toLocaleString();
  };
  tickClock();setInterval(tickClock,10000);
  if(bt&&navigator.getBattery){
    navigator.getBattery().then(b=>{
      const upd=()=>{
        const pct=Math.round((b.level||0)*100),chg=!!b.charging;
        bt.hidden=false;
        bt.classList.toggle('chg',chg);
        bt.classList.toggle('low',!chg&&pct<=20);
        bt.textContent=(chg?'⚡ ':pct<=20?'🪫 ':'🔋 ')+pct+'%';
        bt.title=chg?('Charging · '+pct+'%'):('Battery · '+pct+'%');
      };
      upd();
      b.addEventListener('levelchange',upd);
      b.addEventListener('chargingchange',upd);
    }).catch(()=>{});
  }
})();

/* Subtle 5-tier swaying ASCII Cedar of Lebanon (homage to seasonal_cedar.py) */
(function initCedarCanvas(){
  const cv=$('#cedarBg');if(!cv)return;
  const ctx=cv.getContext('2d');
  const TIERS=[
    [0.06,0.18,0.00,0.26,5,0.2,1.55],
    [0.16,0.29,0.14,0.47,6,1.1,1.25],
    [0.27,0.41,0.19,0.68,7,2.3,0.95],
    [0.39,0.53,0.23,0.86,8,0.7,0.68],
    [0.51,0.66,0.26,1.00,9,1.9,0.45]
  ];
  const PAL={
    evergreen:{lit:'#9ec85a',mid:'#5b7f26',dim:'#2a3d14',bark:'#7c633b',spark:'#c9a54e',pCh:['·','.',',']},
    fall:{lit:'#f0a050',mid:'#c4641d',dim:'#5c2c0e',bark:'#785334',spark:'#fbbf24',pCh:['~',',','*']},
    winter:{lit:'#93c5fd',mid:'#3b82a6',dim:'#1b3648',bark:'#64748b',spark:'#e2e8f0',pCh:['*','+','·']},
    catppuccin:{lit:'#a6e3a1',mid:'#94e2d5',dim:'#45475a',bark:'#7f849c',spark:'#cba6f7',pCh:['✦','·','*']},
    tokyonight:{lit:'#7dcfff',mid:'#7aa2f7',dim:'#292e42',bark:'#565f89',spark:'#e0af68',pCh:['|','·','.']},
    kanagawa:{lit:'#98bb6c',mid:'#7e9cd8',dim:'#363646',bark:'#727169',spark:'#d27e99',pCh:['✿','·',',']},
    rosepine:{lit:'#9ccfd8',mid:'#31748f',dim:'#403d52',bark:'#6e6a86',spark:'#ebbcba',pCh:['❀','·','*']},
    crt:{lit:'#33ff66',mid:'#1ab844',dim:'#0e4f1e',bark:'#167a30',spark:'#33ff66',pCh:['0','1',':']},
    deepspace:{lit:'#67e8f9',mid:'#0ea5e9',dim:'#1e3a5f',bark:'#475569',spark:'#e2e8f0',pCh:['✦','·','.']},
    cybervoid:{lit:'#14f1d9',mid:'#0d9488',dim:'#0c3b40',bark:'#316673',spark:'#67e8f9',pCh:['°','·','∘']},
    paint:{lit:'#f0b541',mid:'#c16061',dim:'#3a324e',bark:'#99673d',spark:'#5fcde4',pCh:['✦','·','~']},
    light:{lit:'#4b6b1d',mid:'#354e14',dim:'#1f300c',bark:'#6b5232',spark:'#9b7826',pCh:['·',',','.']}
  };
  const CHARS=['^','*','&','%','~','.',':'];
  const pts=Array.from({length:28},()=>({x:Math.random(),y:Math.random(),vy:0.0012+Math.random()*0.002,ph:Math.random()*6.28}));
  let last=0;
  function resize(){
    const dpr=Math.min(1.5,window.devicePixelRatio||1);
    cv.width=Math.round(cv.clientWidth*dpr);cv.height=Math.round(cv.clientHeight*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
  }
  resize();window.addEventListener('resize',resize);
  function frame(ts){
    requestAnimationFrame(frame);
    if(!document.body.classList.contains('home')||ts-last<85)return;
    last=ts;
    const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;
    ctx.clearRect(0,0,w,h);
    const pal=PAL[curSeason]||PAL.evergreen;
    const t=ts*0.001;
    const topY=h*0.10,treeH=h*0.80,maxR=Math.min(w*0.19,225);
    ctx.font='600 13px "JetBrains Mono",monospace';
    ctx.textAlign='center';
    const drawTree=(cx,phOff,shadeDir)=>{
      // Trunk
      ctx.fillStyle=pal.bark;
      for(let y=0.58;y<=0.95;y+=0.026){
        const py=topY+y*treeH,sw=Math.sin(t*1.1+y*2+phOff)*2*(1-y);
        const halfW=1+(y-0.55)*7;
        for(let dx=-halfW;dx<=halfW;dx+=4.5){
          ctx.fillText(Math.abs(dx)>halfW-3?'|':'#',cx+sw+dx*2.2,py);
        }
      }
      // 5 sweeping 3D cedar tiers
      for(const[vs,ve,ir,or,lobes,ph,sway]of TIERS){
        for(let v=vs;v<=ve;v+=0.022){
          const frac=(v-vs)/(ve-vs);
          const r=(ir+(or-ir)*Math.pow(frac,0.85))*maxR;
          const py=topY+v*treeH;
          const sw=Math.sin(t*1.25+ph+phOff)*sway*5.5;
          const steps=Math.max(5,Math.floor(r/11));
          for(let s=-steps;s<=steps;s++){
            const nx=s/steps;
            const wave=Math.cos(nx*lobes+ph+phOff+t*0.25)*0.12;
            const px=cx+sw+nx*r*(1+wave);
            const shade=(nx*shadeDir)*0.45+(1-frac)*0.55;
            ctx.fillStyle=shade>0.55?pal.lit:shade>0.18?pal.mid:pal.dim;
            const ch=CHARS[Math.abs(Math.floor(s*7+v*100))%CHARS.length];
            ctx.fillText(ch,px,py+Math.abs(nx)*6);
          }
        }
      }
    };
    drawTree(w*0.16,1.4,-1);
    drawTree(w*0.84,0,1);
    // Theme-matched drifting particles (snow, sakura petals, leaves, CRT binary, sparks)
    ctx.fillStyle=pal.spark;
    const pCh=pal.pCh||['.'];
    pts.forEach((p,idx)=>{
      p.y=(p.y+p.vy)%1;
      const px=(p.x+Math.sin(t*0.8+p.ph)*0.015)*w,py=p.y*h;
      ctx.fillText(pCh[idx%pCh.length],px,py);
    });
  }
  requestAnimationFrame(frame);
})();

/* Live ASCII Weather Indicator */
function wxAsciiArt(code,isDay){
  if(code>=95)return '<span class="s">    .--.\n .-(    ).\n(___.__)__)</span>\n<span class="g">   ⚡  ⚡\n  ⚡    ⚡</span>';
  if((code>=51&&code<=67)||(code>=80&&code<=82))return '<span class="s">    .--.\n .-(    ).\n(___.__)__)</span>\n<span class="r">  ‚ʻ‚ʻ‚ʻ‚ʻ\n  ‚ʻ‚ʻ‚ʻ‚ʻ</span>';
  if(code>=71&&code<=77)return '<span class="s">    .--.\n .-(    ).\n(___.__)__)</span>\n<span class="s">   *  *  *\n  *  *  *</span>';
  if(code===45||code===48)return '<span class="s"> _ - _ - _\n  _ - _ - \n _ - _ - _\n  _ - _ - </span>';
  if(code===3)return '<span class="s">    .--.\n .-(    ).\n(___.__)__)</span>\n<span class="r">  ~~~~~~~~</span>';
  if(code===1||code===2)return isDay
    ?'<span class="g">   \\  /</span>\n<span class="g"> _ /""</span><span class="s">.-.\n   \\_(   ).\n   /(___(__)</span>'
    :'<span class="g">   _.._\n  /   *</span><span class="s">.-.\n  \\_(   ).\n   (___(__)</span>';
  return isDay
    ?'<span class="g">    \\   /\n     .-.\n  ― (   ) ―\n     `-’\n    /   \\</span>'
    :'<span class="g">    _.._\n  .\' .-\'`  *</span>\n<span class="g"> /  /   .</span>\n<span class="g"> |  |    *</span>\n<span class="g">  \\  `._.\'</span>';
}
async function loadAsciiWeather(force){
  const el=$('#asciiWx');if(!el)return;
  try{
    const r=await fetch('/api/weather'+(force?'?force=1':''));
    const d=await r.json();
    if(!d.ok){$('#wxDesc').textContent=d.desc||'Offline';$('#wxTime').textContent='offline';return}
    $('#wxArt').innerHTML=wxAsciiArt(d.code||0,d.isDay!==false);
    $('#wxTemp').textContent=Math.round(d.temp)+'°C';
    $('#wxDesc').textContent=d.desc||'Clear';
    $('#wxSub').textContent='feels '+Math.round(d.feels)+'° · 💨 '+d.wind+' km/h · 💧 '+d.humidity+'%';
    $('#wxTime').textContent=(d.updated||'').slice(11,16)||'live';
  }catch(e){$('#wxDesc').textContent='Offline';$('#wxTime').textContent='offline'}
}
loadAsciiWeather(false);
if($('#wxClick'))$('#wxClick').onclick=()=>{const t=$('#wxTime');if(t)t.textContent='refreshing…';loadAsciiWeather(true)};

/* ---------- Multi-Mode Hero Widget (LECTUREFETCH / Daily Diagram / Schedule / Weather) & Schedule Pill ---------- */
const COMM_DIAGRAMS=[
  {title:'Yoneda Embedding',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\n\\mathrm{Nat}(\\mathcal{C}(X,-),F) \\arrow[r, "\\sim"] & F(X) \\\\\n\\mathcal{C} \\arrow[r, hook, "y"] & {[\\mathcal{C}^{\\mathrm{op}},\\mathbf{Set}]}\n\\end{tikzcd}'},
  {title:'Left Kan Extension',tikz:'\\begin{tikzcd}[column sep=large,row sep=large]\n\\mathcal{C} \\arrow[r, "F"] \\arrow[d, "K"\'] & \\mathcal{E} \\\\\n\\mathcal{D} \\arrow[ur, "\\mathrm{Lan}_K F"\', ""{name=U,above}] \\arrow[from=1-1, to=U, Rightarrow, "\\eta", shorten <=4pt, shorten >=4pt]\n\\end{tikzcd}'},
  {title:'Naturality Square',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\nF(X) \\arrow[r, "F(f)"] \\arrow[d, "\\alpha_X"\'] & F(Y) \\arrow[d, "\\alpha_Y"] \\\\\nG(X) \\arrow[r, "G(f)"\'] & G(Y)\n\\end{tikzcd}'},
  {title:'Adjunction Triangle (F ⊣ G)',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\nF(X) \\arrow[r, "F\\eta_X"] \\arrow[dr, "\\mathrm{id}_{F(X)}"\'] & FGF(X) \\arrow[d, "\\varepsilon_{F(X)}"] \\\\\n& F(X)\n\\end{tikzcd}'},
  {title:'Coend Cowedge',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\nF(d,c) \\arrow[r, "{F(\\mathrm{id},f)}"] \\arrow[d, "{F(f,\\mathrm{id})}"\'] & F(d,d) \\arrow[d, "\\iota_d"] \\\\\nF(c,c) \\arrow[r, "\\iota_c"\'] & \\int^c F(c,c)\n\\end{tikzcd}'},
  {title:'Monad Associativity',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\nT^3 \\arrow[r, "T\\mu"] \\arrow[d, "\\mu T"\'] & T^2 \\arrow[d, "\\mu"] \\\\\nT^2 \\arrow[r, "\\mu"\'] & T\n\\end{tikzcd}'},
  {title:'Day Convolution',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\n\\mathcal{C}\\times\\mathcal{C} \\arrow[r, "F\\times G"] \\arrow[d, "\\otimes_{\\mathcal{C}}"\'] & \\mathcal{V}\\times\\mathcal{V} \\arrow[d, "\\otimes_{\\mathcal{V}}"] \\\\\n\\mathcal{C} \\arrow[r, "F\\circledast G"\'] & \\mathcal{V}\n\\end{tikzcd}'},
  {title:'Pullback Square',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\nP \\arrow[r, "p_2"] \\arrow[d, "p_1"\'] \\arrow[dr, phantom, "\\lrcorner", very near start] & B \\arrow[d, "g"] \\\\\nA \\arrow[r, "f"\'] & C\n\\end{tikzcd}'},
  {title:'Frobenius Law (2D TQFT)',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\nA\\otimes A \\arrow[r, "\\mu\\otimes 1"] \\arrow[d, "1\\otimes\\delta"\'] & A\\otimes A \\arrow[d, "\\delta\\otimes 1"] \\\\\nA\\otimes A \\arrow[r, "1\\otimes\\mu"\'] & A\\otimes A\n\\end{tikzcd}'},
  {title:'Enriched Left Unit',tikz:'\\begin{tikzcd}[column sep=large,row sep=normal]\nI\\otimes\\mathcal{C}(A,B) \\arrow[r, "j_B\\otimes\\mathrm{id}"] \\arrow[dr, "\\lambda"\', bend right=14] & \\mathcal{C}(B,B)\\otimes\\mathcal{C}(A,B) \\arrow[d, "c"] \\\\\n& \\mathcal{C}(A,B)\n\\end{tikzcd}'}
];
const MW_TITLES={fetch:'┌─ LECTUREFETCH',diag:'┌─ DAILY DIAGRAM',sched:'┌─ TODAY SCHEDULE',wx:'┌─ WEATHER'};
let mwMode='fetch';
try{const m=localStorage.getItem('lecpad:widgetMode');if(MW_TITLES[m])mwMode=m}catch(e){}
let diagIdx=Math.floor(Date.now()/86400000)%COMM_DIAGRAMS.length;
let schedData=null;

function renderDiagramWidget(){
  const idx=diagIdx%COMM_DIAGRAMS.length,d=COMM_DIAGRAMS[idx];
  if($('#mwDiagTitle'))$('#mwDiagTitle').textContent=d.title+' ('+(idx+1)+'/'+COMM_DIAGRAMS.length+')';
  const box=$('#mwDiagBox');if(!box)return;
  if(TIKZ_CACHE.has(d.tikz)){box.innerHTML=TIKZ_CACHE.get(d.tikz);return}
  box.innerHTML='<span style="font:11.5px var(--mono);color:var(--mut)">Compiling LaTeX tikz-cd…</span>';
  fetch('/api/render-tikz',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:d.tikz})})
    .then(r=>r.json())
    .then(res=>{
      if(res&&res.ok&&res.svg){
        TIKZ_CACHE.set(d.tikz,res.svg);
        if((diagIdx%COMM_DIAGRAMS.length)===idx)box.innerHTML=res.svg;
      }else{
        box.innerHTML='<span style="font:11px var(--mono);color:var(--mut)">Diagram unavailable</span>';
      }
    }).catch(()=>{});
}
function renderFetchWidget(){
  if($('#mfTheme'))$('#mfTheme').textContent=curSeason+' · '+(paperMode||'dark');
  if($('#mfAgy'))$('#mfAgy').textContent=sample?'agy:connected':'agy:probing…';
  if($('#mfRoad')&&ROADMAP&&Array.isArray(ROADMAP.nodes)){
    const pa=ROADMAP.nodes.filter(n=>n.phase==='A'),done=pa.filter(n=>n.status==='done').length;
    const nxt=pa.find(n=>n.status!=='done');
    $('#mfRoad').textContent='Phase A '+done+'/'+pa.length+(nxt?' · next '+nxt.id:'');
  }
  if($('#mfLib'))$('#mfLib').textContent=(LIB?LIB.length:0)+' lectures · '+(BOOKS?BOOKS.length:0)+' PDFs';
}
function openScheduleModal(){
  if(!schedData)return;
  const h=$('#rosTitle'),b=$('#rosBody'),m=$('#rosMdl');
  if(!h||!b||!m)return;
  h.textContent='📅 Today\'s Schedule — '+schedData.weekday+', '+schedData.date+' ('+schedData.source+')';
  const rows=(schedData.blocks||[]).map(bl=>{
    const isNow=schedData.current&&schedData.current.start===bl.start&&schedData.current.title===bl.title;
    return '<div style="padding:7px 10px;border:1px solid var(--line);border-inline-start:3px solid '+(isNow?'var(--gold)':'var(--acc)')+';border-radius:3px;margin-bottom:6px;background:var(--well);font-family:var(--mono);font-size:13px">'
      +'<b style="color:'+(isNow?'var(--gold)':'var(--accT)')+'">'+esc(bl.start)+' – '+esc(bl.end)+'</b>'+(isNow?' <span style="color:var(--gold)">[NOW]</span>':'')
      +' · '+esc(bl.title)+'</div>';
  }).join('');
  b.innerHTML=(rows||'<p class="mut">No blocks scheduled yet for today.</p>')+
    '<div style="margin-top:10px;font:12px var(--mono);color:var(--mut)">Source: <code>'+esc(schedData.weekFile||'docs/scheduling/week.md')+'</code></div>';
  m.hidden=false;
}
function renderScheduleWidgets(){
  const body=$('#mwSchedBody'),mini=$('#schedMini'),st=$('#smTag'),sx=$('#smTxt');
  if(!schedData||!schedData.ok)return;
  const cur=schedData.current,nxt=schedData.next;
  if(body){
    let html='';
    if(cur)html+='<div class="mw-sblk now"><small>NOW · '+esc(cur.start)+'–'+esc(cur.end)+' ('+cur.leftMin+'m left)</small><span>'+esc(cur.title)+'</span></div>';
    if(nxt)html+='<div class="mw-sblk"><small>NEXT · '+esc(nxt.start)+'–'+esc(nxt.end)+' (in '+nxt.inMin+'m)</small><span>'+esc(nxt.title)+'</span></div>';
    if(!cur&&!nxt)html+='<div class="mw-sblk"><small>'+esc(schedData.weekday)+' · '+esc(schedData.now)+'</small><span>All scheduled blocks done for today</span></div>';
    html+='<div style="display:flex;align-items:center;justify-content:space-between;margin-top:2px"><span style="font-size:10.5px;color:var(--mut)">'+esc(schedData.source)+'</span><button type="button" class="mw-mini-btn" id="mwOpenSched">📅 Full Schedule</button></div>';
    body.innerHTML=html;
    if($('#mwOpenSched'))$('#mwOpenSched').onclick=openScheduleModal;
  }
  if(mini&&st&&sx){
    if(cur){mini.hidden=false;st.textContent='NOW '+cur.start+'–'+cur.end;sx.textContent=cur.title}
    else if(nxt){mini.hidden=false;st.textContent='NEXT '+nxt.start;sx.textContent=nxt.title+' (in '+nxt.inMin+'m)'}
    else{mini.hidden=false;st.textContent='SCHED';sx.textContent='Open for '+schedData.weekday}
  }
}
async function loadTodaySchedule(){
  try{
    const r=await fetch('/api/schedule/today');
    if(r.ok){schedData=await r.json();renderScheduleWidgets()}
  }catch(e){}
}
function setMwMode(m){
  mwMode=MW_TITLES[m]?m:'fetch';
  if($('#mwTitle'))$('#mwTitle').textContent=MW_TITLES[mwMode];
  document.querySelectorAll('[data-mw]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.mw===mwMode));
  document.querySelectorAll('[data-mwp]').forEach(p=>p.hidden=p.dataset.mwp!==mwMode);
  try{localStorage.setItem('lecpad:widgetMode',mwMode)}catch(e){}
  if(mwMode==='fetch')renderFetchWidget();
  if(mwMode==='diag')renderDiagramWidget();
  if(mwMode==='sched')loadTodaySchedule();
}
document.querySelectorAll('[data-mw]').forEach(b=>{b.onclick=()=>setMwMode(b.dataset.mw)});
if($('#mwDiagNext'))$('#mwDiagNext').onclick=()=>{diagIdx=(diagIdx+1)%COMM_DIAGRAMS.length;renderDiagramWidget()};
if($('#schedMini'))$('#schedMini').onclick=openScheduleModal;
setMwMode(mwMode);
renderDiagramWidget();
loadTodaySchedule();
setInterval(()=>{renderFetchWidget();loadTodaySchedule()},60000);
setTimeout(renderFetchWidget,1500);

/* ---------- Spotify Connect Mini-Player ---------- */
let spState={connected:false},spPlaylists=[],spPlaylistsLoaded=false,spTimer=null;
function spDevIcon(t){return t==='Smartphone'?'📱':t==='Computer'?'💻':t==='Speaker'?'🔊':'🎵'}
function renderSpPlaylists(){
  const el=$('#spPls');if(!el||!spState.connected)return;
  const q=(($('#spPlFilter')&&$('#spPlFilter').value)||'').trim().toLowerCase();
  const list=q?spPlaylists.filter(p=>(p.name||'').toLowerCase().includes(q)):spPlaylists;
  el.innerHTML=list.length
    ?list.map(p=>{
      const isAct=spState.contextUri&&spState.contextUri===p.uri;
      return '<button type="button" class="sp-item'+(isAct?' act':'')+'" data-spuri="'+esc(p.uri)+'"><span>▶ '+esc(p.name)+'</span>'+(p.tracks?'<small>'+p.tracks+'</small>':'')+'</button>';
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
    nt.textContent=spState.track?(spState.track+(spState.artists?' — '+spState.artists:'')+' · '+devTag):('♫ '+devTag);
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
      ?items.map(t=>'<div class="sp-qrow">'+(t.art?'<img src="'+esc(t.art)+'" alt="">':'')+'<div class="sp-qmeta"><b>'+esc(t.name)+'</b><small>'+esc(t.artists)+'</small></div><button type="button" class="sp-qbtn" data-spaddq="'+esc(t.uri)+'" data-spname="'+esc(t.name)+'" title="Add to Spotify queue">+Q</button><button type="button" class="sp-qbtn" data-spplaytrk="'+esc(t.uri)+'" title="Play immediately">▶</button></div>').join('')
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
    const pill=j.status==='running'?'⚙️ Generating · '+elapTxt:j.status==='awaiting_approval'?'📋 Review Syllabus':j.status==='done'?'✓ Ready':j.status==='interrupted'?'⚡ Resumable':'■ Stopped';
    const acts=[];
    if(j.status==='running')acts.push('<button type="button" data-jcancel="'+esc(j.id)+'">■ Stop</button>');
    if(j.status==='awaiting_approval'){
      acts.push('<button type="button" class="pri" data-jresume="'+esc(j.id)+'">✓ Approve &amp; Author Page 1</button>');
      if(j.lectureId&&$('#opBtn')&&!$('#opBtn').hidden)acts.push('<button type="button" data-jmiko="'+esc(j.lectureId)+'" data-jtitle="'+esc(j.title||'')+'">⚡ Revise with Operator</button>');
    }
    if(j.status==='interrupted'||j.status==='cancelled')acts.push('<button type="button" class="pri" data-jresume="'+esc(j.id)+'">▶ Resume'+(j.hasSyllabus?' (from Page 1)':'')+'</button>');
    if(j.status==='done'&&j.lectureId)acts.push('<button type="button" class="pri" data-jopen="'+esc(j.lectureId)+'">▶ Open Lecture</button>');
    if(j.status!=='running')acts.push('<button type="button" data-jdismiss="'+esc(j.id)+'">× Dismiss</button>');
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

