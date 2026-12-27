// Lecture Pad — Core helpers, API, Markdown/Math/TikZ, Pages, Ink & Snapshots
const $=s=>document.querySelector(s);
const viewer=$('#viewer'),docEl=$('#doc');
const W=794,SC=1.25,TILE=1300;
const cu=n=>(window.claude&&window.claude.use)?Promise.resolve(window.claude.use(n)).catch(()=>null):Promise.resolve(null);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
/* Render inline Markdown + $...$ / \(...\) math safely so MathJax compiles it everywhere in UI chrome */
function renderInlineMath(s){
  let t=String(s==null?'':s);
  const T=[],tk=h=>'\u0001'+(T.push(h)-1)+'\u0002';
  t=t.replace(/\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g,(m,a,b)=>tk('<span class="im">\\('+esc(a!=null?a:b)+'\\)</span>'));
  t=t.replace(/`([^`\n]+)`/g,(m,c)=>tk('<code>'+esc(c)+'</code>'));
  if(/\\[A-Za-z]+/.test(t))t=latexToUnicode(t);
  t=esc(t).replace(/\*\*([^*]+?)\*\*/g,'<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g,'$1<em>$2</em>');
  return t.replace(/\u0001(\d+)\u0002/g,(m,i)=>T[+i]);
}
/* Convert LaTeX snippets to clean readable Unicode for plain-text inputs/textareas where MathJax cannot run */
function latexToUnicode(s){
  let t=String(s==null?'':s);
  const cal={A:'𝒜',B:'ℬ',C:'𝒞',D:'𝒟',E:'ℰ',F:'ℱ',G:'𝒢',H:'ℋ',I:'ℐ',J:'𝒥',K:'𝒦',L:'ℒ',M:'ℳ',N:'𝒩',O:'𝒪',P:'𝒫',Q:'𝒬',R:'ℛ',S:'𝒮',T:'𝒯',U:'𝒰',V:'𝒱',W:'𝒲',X:'𝒳',Y:'𝒴',Z:'𝒵'};
  const bb={C:'ℂ',N:'ℕ',Q:'ℚ',R:'ℝ',Z:'ℤ',F:'𝔽'};
  t=t.replace(/\\mathcal\{([A-Z])\}/g,(_,c)=>cal[c]||c);
  t=t.replace(/\\mathbb\{([A-Z])\}/g,(_,c)=>bb[c]||c);
  t=t.replace(/\\(?:mathbf|mathrm|mathsf|mathfrak|mathscr|operatorname|text|underline|overline|widetilde|widehat|hat|bar|tilde)\{([^{}]*)\}/g,'$1');
  t=t.replace(/\\(?:mathbf|mathrm|mathsf|operatorname|text)\{([^{}]*)\}/g,'$1');
  const rep=[
    [/\\simeq(?![A-Za-z])/g,'≃'],[/\\cong(?![A-Za-z])/g,'≅'],[/\\equiv(?![A-Za-z])/g,'≡'],[/\\neq(?![A-Za-z])/g,'≠'],[/\\approx(?![A-Za-z])/g,'≈'],
    [/\\nrightarrow(?![A-Za-z])/g,'↛'],[/\\xrightarrow(?:\[[^\]]*\])?\{([^{}]*)\}/g,'→'],[/\\longrightarrow(?![A-Za-z])/g,'⟶'],[/\\rightarrow(?![A-Za-z])|\\to(?![A-Za-z])/g,'→'],[/\\leftarrow(?![A-Za-z])/g,'←'],[/\\leftrightarrow(?![A-Za-z])/g,'↔'],
    [/\\rightrightarrows(?![A-Za-z])/g,'⇉'],[/\\hookrightarrow(?![A-Za-z])/g,'↪'],[/\\mapsto(?![A-Za-z])/g,'↦'],[/\\implies(?![A-Za-z])|\\Rightarrow(?![A-Za-z])/g,'⇒'],[/\\iff(?![A-Za-z])|\\Leftrightarrow(?![A-Za-z])/g,'⇔'],
    [/\\otimes(?![A-Za-z])/g,'⊗'],[/\\oplus(?![A-Za-z])/g,'⊕'],[/\\times(?![A-Za-z])/g,'×'],[/\\star(?![A-Za-z])/g,'⋆'],[/\\odot(?![A-Za-z])/g,'⊙'],[/\\pitchfork(?![A-Za-z])/g,'⋔'],[/\\boxtimes(?![A-Za-z])/g,'⊠'],[/\\wedge(?![A-Za-z])/g,'∧'],[/\\sqcup(?![A-Za-z])/g,'⊔'],[/\\cup(?![A-Za-z])/g,'∪'],[/\\cap(?![A-Za-z])/g,'∩'],
    [/\\circ(?![A-Za-z])/g,'∘'],[/\\cdot(?![A-Za-z])/g,'·'],[/\\bullet(?![A-Za-z])/g,'•'],[/\\dashv(?![A-Za-z])/g,'⊣'],[/\\vdash(?![A-Za-z])/g,'⊢'],[/\\partial(?![A-Za-z])/g,'∂'],[/\\in(?![A-Za-z])/g,'∈'],[/\\subset(?![A-Za-z])/g,'⊂'],[/\\subseteq(?![A-Za-z])/g,'⊆'],[/\\forall(?![A-Za-z])/g,'∀'],[/\\exists(?![A-Za-z])/g,'∃'],[/\\langle(?![A-Za-z])/g,'⟨'],[/\\rangle(?![A-Za-z])/g,'⟩'],[/\\ldots(?![A-Za-z])|\\cdots(?![A-Za-z])|\\dots(?![A-Za-z])/g,'…'],
    [/\\coprod(?![A-Za-z])/g,'∐'],[/\\prod(?![A-Za-z])/g,'∏'],[/\\sum(?![A-Za-z])/g,'∑'],[/\\int(?![A-Za-z])/g,'∫'],[/\\infty(?![A-Za-z])/g,'∞'],[/\\le(?![A-Za-z])|\\leq(?![A-Za-z])/g,'≤'],[/\\ge(?![A-Za-z])|\\geq(?![A-Za-z])/g,'≥'],
    [/\\Pi(?![A-Za-z])/g,'Π'],[/\\Sigma(?![A-Za-z])/g,'Σ'],[/\\Omega(?![A-Za-z])/g,'Ω'],[/\\Delta(?![A-Za-z])/g,'Δ'],[/\\Gamma(?![A-Za-z])/g,'Γ'],[/\\Lambda(?![A-Za-z])/g,'Λ'],[/\\Phi(?![A-Za-z])/g,'Φ'],[/\\Psi(?![A-Za-z])/g,'Ψ'],
    [/\\alpha(?![A-Za-z])/g,'α'],[/\\beta(?![A-Za-z])/g,'β'],[/\\gamma(?![A-Za-z])/g,'γ'],[/\\delta(?![A-Za-z])/g,'δ'],[/\\epsilon(?![A-Za-z])/g,'ε'],[/\\eta(?![A-Za-z])/g,'η'],[/\\theta(?![A-Za-z])/g,'θ'],[/\\lambda(?![A-Za-z])/g,'λ'],[/\\mu(?![A-Za-z])/g,'μ'],[/\\pi(?![A-Za-z])/g,'π'],[/\\sigma(?![A-Za-z])/g,'σ'],[/\\tau(?![A-Za-z])/g,'τ'],[/\\phi(?![A-Za-z])/g,'φ'],[/\\psi(?![A-Za-z])/g,'ψ'],[/\\omega(?![A-Za-z])/g,'ω'],
    [/\\S(?![A-Za-z])/g,'§'],[/\\&/g,'&'],[/\\,/g,' '],[/\\;/g,' '],[/\\!/g,''],[/\\ /g,' '],[/\\\(/g,''],[/\\\)/g,''],[/\\\[/g,''],[/\\\]/g,''],[/\$/g,'']
  ];
  for(const[re,val]of rep)t=t.replace(re,val);
  t=t.replace(/\{([^{}]+)\}/g,'$1');
  return t.replace(/\s{2,}/g,' ').trim();
}
const clip=(s,n)=>{s=String(s||'');return s.length>n?s.slice(0,n)+'…':s};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const BOXA={check:'check',quiz:'check',question:'check',exercise:'check',hint:'hint',ex:'ex',example:'ex',examples:'ex',def:'def',defn:'def',definition:'def',thm:'thm',theorem:'thm',lemma:'thm',lem:'thm',prop:'thm',proposition:'thm',cor:'thm',corollary:'thm',claim:'thm',proof:'proof',pf:'proof',cast:'cast',characters:'cast',types:'cast',signature:'cast',zoo:'zoo',fieldguide:'zoo',boundary:'boundary',counterexample:'boundary',broken:'boundary',preview:'preview',next:'preview',note:'note',remark:'note',rem:'note',tip:'note',info:'note',warning:'note',warn:'note',important:'note',summary:'note',intuition:'note'};
const LBL={he:{check:'בדיקת הבנה',hint:'רמז',def:'הגדרה',ex:'דוגמה',thm:'משפט',proof:'הוכחה',cast:'דמויות המפתח וחתימות הטיפוסים',zoo:'גן חיות של דוגמאות',boundary:'בדיקת קצה · שבירת הנחה',preview:'הצצה לשלב הבא',note:'הערה',fb:'תשובה למה שכתבת',tr:'מה שקראתי בכתב שלך: ',notes:'מקום לשאלות והערות',clar:'דף הבהרה',part:'חלק'},
 en:{check:'Check yourself',hint:'Hint',def:'Definition',ex:'Example',thm:'Theorem',proof:'Proof',cast:'Cast of Characters & Type Signatures',zoo:'Concrete Example Zoo',boundary:'Boundary Check · Broken Hypothesis',preview:'Next-Level Preview',note:'Note',fb:'Reply to your notes',tr:'What I read in your handwriting: ',notes:'Notes',clar:'Clarification page',part:'Part'},
 ru:{check:'Проверка понимания',hint:'Подсказка',def:'Определение',ex:'Пример',thm:'Теорема',proof:'Доказательство',cast:'Действующие лица и сигнатуры типов',zoo:'Зоопарк примеров',boundary:'Проверка границ · Нарушение гипотезы',preview:'Взгляд на следующий уровень',note:'Замечание',fb:'Ответ на ваши заметки',tr:'Что я прочитал в вашем почерке: ',notes:'Место для вопросов и заметок',clar:'Страница пояснения',part:'Часть'}};
let prevTool='hand',chatSel=null;const SELIMG=new WeakMap();
let L=LBL.en,sample=null,imgLim=null,dl=null,lec=null,P=[],tool='hand',color='#60a5fa',finger=false,zoom='fit',scale=1,busy=null,active=0;
let activeProvider="", defaultModelId="", quickModelId="";
let LOCAL_AGY=false,PED_PROFILE='',PED_PROFILE_NAME='profile.example.md',PED_IS_CUSTOM=false,PED_MEM='',PED_NOTES='',PED_SPINE='',ROADMAP=null;
let MODELS=[
  ['gemini-4-carbon-high','Gemini 4 Carbon · High (Deep Reasoning)','complex'],
  ['gemini-4-carbon-medium','Gemini 4 Carbon · Medium (Balanced)','default'],
  ['gemini-4-carbon-low','Gemini 4 Carbon · Low (Fast)','quick'],
  ['gemini-4-neon-xhigh','Gemini 4 Neon · XHigh (Max Thinking)','complex'],
  ['gemini-4-neon-high','Gemini 4 Neon · High (Strong & Fast)','complex'],
  ['gemini-4-neon-medium','Gemini 4 Neon · Medium (Snappy)','default'],
  ['gemini-4-neon-low','Gemini 4 Neon · Low (Instant)','quick'],
  ['claude-opus-5-5-high','Claude Opus 5.5 · High (Deep)','complex'],
  ['claude-opus-5-5-medium','Claude Opus 5.5 · Medium (Balanced)','default'],
  ['claude-sonnet-5-5-medium','Claude Sonnet 5.5 · Medium (Snappy)','default'],
  ['claude-sonnet-5-5-low','Claude Sonnet 5.5 · Low (Fast)','quick'],
  ['gemini-4-hydrogen-high','Gemini 4 Hydrogen · High','default']
];
const mName=id=>{const f=MODELS.find(m=>m[0]===id);return f?f[1].split(' (')[0].split(' · ')[0]:(id||'Antigravity')};
function fillModels(sel,val){
  if(!sel)return;
  // Keep the selected label separate so a long model name can't displace the arrow.
  if('HTMLSelectedContentElement' in window && !sel.querySelector('selectedcontent')){
    sel.insertAdjacentHTML('afterbegin','<button type="button"><selectedcontent></selectedcontent></button>');
  }
  sel.options.length=0;
  for(const [id,label] of MODELS) sel.add(new Option(label,id));
  sel.value=MODELS.some(m=>m[0]===val)?val:MODELS[0][0];
}
function fillAllModels(defBuild,defTeach,defChat){defaultModelId=defTeach;quickModelId=defChat||defTeach;fillModels($('#mBuild'),defBuild);fillModels($('#mTeach'),defTeach);fillModels($('#popModel'),defTeach);fillModels($('#tocModel'),defTeach);fillModels($('#chatModel'),defChat||defTeach)}
fillAllModels('gemini-4-carbon-medium','gemini-4-carbon-medium','gemini-4-neon-medium');
let caps={v:2,probed:true,model:true,effort:true};
function modelOpts(id,effort){const m=MODELS.find(x=>x[0]===id)||MODELS.find(x=>x[0]===defaultModelId)||MODELS[0];const o={modelTier:m[2]};if(caps.model&&m[0]!=='auto')o.model=m[0];if(caps.effort&&effort)o.effort=effort;return o}
/* every call goes through ask(): a watchdog ends a call that hears nothing for 3 minutes, even if the app never answers */
const WD=180000;
function ask(input,opts,json){
  const ctl=new AbortController(),outer=opts.signal;let timedOut=false,t=null,settled=false;
  if(outer){if(outer.aborted)ctl.abort();else outer.addEventListener('abort',()=>ctl.abort(),{once:true})}
  const arm=()=>{clearTimeout(t);t=setTimeout(()=>{timedOut=true;ctl.abort()},WD)};arm();
  const o={...opts,signal:ctl.signal,onText:u=>{arm();if(opts.onText)opts.onText(u)}};
  return new Promise((res,rej)=>{
    const done=f=>v=>{if(settled)return;settled=true;clearTimeout(t);f(v)};
    let p;try{p=json?sample.json(input,o):sample(input,o)}catch(e){return done(rej)(e)}
    Promise.resolve(p).then(done(res),e=>done(rej)(timedOut?{code:'timeout',text:e&&e.text}:e));
    ctl.signal.addEventListener('abort',()=>setTimeout(()=>done(rej)(timedOut?{code:'timeout'}:{code:'cancelled'}),1500),{once:true});
  });
}
function race(p,ms){return Promise.race([p,new Promise((_,rej)=>setTimeout(()=>rej({code:'timeout'}),ms))])}
async function probeOne(o,ms){const ctl=new AbortController(),t0=Date.now();
  try{const r=await race(sample('Reply with exactly: OK',{...o,cache:false,signal:ctl.signal}),ms||30000);return{ok:!!(r&&r.text),ms:Date.now()-t0,r}}
  catch(e){ctl.abort();return{ok:false,e}}}
async function probe(){
  const base=await probeOne({modelTier:'quick'});
  if(!base.ok)return{base};
  const eff=await probeOne({modelTier:'quick',effort:'low'});
  const mdl=await probeOne({modelTier:'quick',model:'claude-haiku-5-5'},20000);
  caps={v:2,probed:true,effort:eff.ok,model:mdl.ok&&!!mdl.r.modelApplied};
  try{localStorage.setItem('lecpad:caps',JSON.stringify(caps))}catch(e){}
  return{base,eff,mdl};
}
async function ensureProbe(){if(caps.probed||!sample)return;status('Checking connection (one-time)…',true);await probe();status('')}
const PAGE_MIN=6;
const durTxt=m=>m>=60?(m%60?Math.floor(m/60)+'h '+m%60+'m':(m/60===1?'1 hr':m/60+' hrs')):m+'m';
let refs=[];
const plan=min=>{const pages=Math.max(3,Math.round(min/PAGE_MIN));return{pages,parts:Math.max(3,Math.min(20,Math.round(pages/1.4)))}};
function estimateRuntimeFromForm(){
  const rawTopics=($('#topics')&&$('#topics').value||'').trim();
  const topicText=($('#topic')&&$('#topic').value||'').trim();
  const isRes=!!($('#resModeChk')&&$('#resModeChk').checked);
  const lines=rawTopics?rawTopics.split(/\n+/).map(s=>s.trim()).filter(s=>s&&!/^SKIP\b/i.test(s)):[];
  let mins=0,lv1=0,lv2=0,lv3=0,plain=0;
  for(const ln of lines){
    if(/\[Lv\s*3\]/i.test(ln)){mins+=65;lv3++}
    else if(/\[Lv\s*2\]/i.test(ln)){mins+=45;lv2++}
    else if(/\[Lv\s*1\]/i.test(ln)){mins+=30;lv1++}
    else if(/\[Goal\]/i.test(ln)||isRes){mins+=50;plain++}
    else{mins+=32;plain++}
  }
  const docPages=refs.filter(r=>r.kind==='doc').reduce((a,r)=>a+(r.pages||0),0);
  if(docPages>0){
    const docMins=Math.min(180,Math.round(docPages*2.5));
    mins=lines.length?Math.round(mins*0.75+docMins*0.5):Math.max(45,docMins);
  }
  if(!lines.length&&!docPages){
    mins=isRes?90:(topicText.length>45?90:60);
  }
  const buckets=[30,45,60,90,120,180,240,360];
  let best=buckets[0],bestD=Infinity;
  for(const b of buckets){const d=Math.abs(b-mins);if(d<bestD){bestD=d;best=b}}
  const bits=[];
  if(lines.length)bits.push(lines.length+' topic'+(lines.length===1?'':'s')+(lv1+lv2+lv3?' (Lv1:'+lv1+'/Lv2:'+lv2+'/Lv3:'+lv3+')':''));
  if(docPages)bits.push(docPages+' source pp.');
  if(isRes)bits.push('Research Mode');
  return{minutes:best,reason:bits.length?bits.join(' + '):'default topic scope'};
}
function durHint(){
  const sel=document.querySelector('[name=dur]:checked');if(!sel)return;
  if(sel.value==='auto'){
    const hasSource=$('#topic').value.trim()||$('#topics').value.trim()||refs.length;
    $('#durHint').textContent=hasSource?'Estimated time: '+durTxt(estimateRuntimeFromForm().minutes):'';
    return;
  }
  const m=+sel.value,p=plan(m);
  $('#durHint').textContent='About '+p.pages+' pages';
}
$('#durSeg').addEventListener('change',durHint);
$('#topics').addEventListener('input',()=>{if(document.querySelector('[name=dur]:checked')?.value==='auto')durHint()});
$('#topic').addEventListener('input',()=>{if(document.querySelector('[name=dur]:checked')?.value==='auto')durHint()});
$('#resModeChk').addEventListener('change',()=>{if(document.querySelector('[name=dur]:checked')?.value==='auto')durHint()});
$('#durSugBtn').onclick=()=>{
  const est=estimateRuntimeFromForm();
  pickNearestDurRadio(est.minutes);
  $('#durHint').textContent='Suggested time: '+durTxt(est.minutes);
};
durHint();
function blobToDataURL(b){
  if(typeof b==='string')return Promise.resolve(b);
  return new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(r.error);r.readAsDataURL(b)});
}
function makeLocalSample(){
  const run=async(input,opts,wantJson)=>{
    opts=opts||{};
    const imgs=opts.images&&opts.images.length?await Promise.all(opts.images.map(blobToDataURL)):[];
    const resp=await fetch('/api/sample',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({input,model:opts.model||'',effort:opts.effort||'',json:!!wantJson,images:imgs,resume_id:opts.resumeId||'',keep_conv:!!opts.keepConv}),
      signal:opts.signal
    });
    if(!resp.ok||!resp.body)throw{code:'server_error',message:'HTTP '+resp.status};
    const reader=resp.body.getReader(),dec=new TextDecoder();
    let buf='',lastText='',doneEv=null;
    while(true){
      const{value,done}=await reader.read();
      if(done)break;
      buf+=dec.decode(value,{stream:true});
      const lines=buf.split('\n');buf=lines.pop()||'';
      for(const ln of lines){
        if(!ln.trim())continue;
        let ev;try{ev=JSON.parse(ln)}catch(e){continue}
        if(ev.type==='text'){lastText=ev.text||'';if(opts.onText)opts.onText({text:lastText})}
        else if(ev.type==='done'){doneEv=ev;if(ev.text!=null)lastText=ev.text;try{reader.cancel()}catch(e){}break}
        else if(ev.type==='error')throw{code:ev.code||'agy_error',message:ev.message||'',text:lastText};
      }
      if(doneEv)break;
    }
    if(wantJson){
      if(doneEv&&doneEv.json!==undefined)return doneEv.json;
      throw{code:'invalid_json',text:lastText};
    }
    return{text:lastText,convId:(doneEv&&doneEv.convId)||'',truncated:!!(doneEv&&doneEv.truncated),modelApplied:doneEv?!!doneEv.modelApplied:true};
  };
  const fn=(input,opts)=>run(input,opts,false);
  fn.json=(input,opts)=>run(input,opts,true);
  fn.limits=()=>Promise.resolve({images:{maxCount:6,maxInputBytes:12*1024*1024,mediaTypes:['image/jpeg','image/png','image/webp']}});
  return fn;
}
dl={save:async({filename,data})=>{
  const u=URL.createObjectURL(data),a=document.createElement('a');
  a.href=u;a.download=filename||'lecture.pdf';document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),4000);
}};
cu('downloads').then(d=>{if(d)dl=d;$('#pdfBtn').hidden=false});

const sampleP=(async()=>{
  if(location.protocol==='http:'||location.protocol==='https:'){
    try{
      const r=await fetch('/api/health',{cache:'no-store'});
      if(r.ok){
        const h=await r.json();
        if(h&&typeof h==='object'){
          LOCAL_AGY=true;activeProvider=h.provider;
          if(Array.isArray(h.models)&&h.models.length){
            MODELS=h.models;
            const defId=h.defaultModel||(h.models.find(m=>m[2]==='default')||h.models[0])[0];
            const quickId=(h.models.find(m=>m[2]==='quick')||h.models[0])[0];
            fillAllModels(defId,defId,quickId);
          }
          sample=makeLocalSample();
          const lim=await sample.limits();imgLim=lim.images;
          caps={v:2,probed:true,model:true,effort:h.provider==='agy'};
          if(!h.ok)$('#noAI').hidden=false;
          fetch('/api/pedagogical-memory',{cache:'no-store'}).then(x=>x.ok?x.json():null).then(pm=>{
            if(pm&&pm.ok){
              PED_PROFILE=pm.profile||'';
              PED_PROFILE_NAME=pm.profileName||'profile.example.md';
              PED_IS_CUSTOM=!!pm.isCustomProfile;
              PED_MEM=pm.memory||'';
              PED_NOTES=pm.notes||'';
              PED_SPINE=pm.roadmapSpine||'';
              $('#profNameLbl').textContent=PED_PROFILE_NAME;
            }
          }).catch(()=>{});
          return;
        }
      }
    }catch(e){}
  }
  const s=await cu('sample');
  if(s){
    sample=s;
    MODELS=[['claude-opus-5-5','Claude Opus 5.5 · Deep','complex'],['claude-sonnet-5-5','Claude Sonnet 5.5 · Balanced','default'],['claude-haiku-5-5','Claude Haiku 5.5 · Fast','quick'],['claude-fable-5-2','Claude Fable 5.2','complex'],['auto','Auto','default']];
    fillAllModels('claude-opus-5-5','claude-sonnet-5-5');
    caps={probed:false,model:false,effort:false};
    try{const c=JSON.parse(localStorage.getItem('lecpad:caps')||'null');if(c&&c.v===2)caps=c}catch(e){}
    $('#pedMemWrap').hidden=true;

    try{const l=await s.limits();imgLim=l&&l.images||null}catch(e){}
    return;
  }
  $('#noAI').hidden=false;
})();

/* ---------- reference images ---------- */
const maxRef=()=>Math.min(6,imgLim&&imgLim.maxCount||0);
const PDFJS='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',PDFW='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',JSZIPU='https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';
async function reencode(f){try{const bm=await createImageBitmap(f),k=Math.min(1,2000/Math.max(bm.width,bm.height)),c=document.createElement('canvas');
  c.width=Math.round(bm.width*k);c.height=Math.round(bm.height*k);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(bm,0,0,c.width,c.height);
  return await new Promise(r=>c.toBlob(r,'image/jpeg',.9))}catch(e){return null}}
const docKind=f=>{const n=(f.name||'').toLowerCase();if(f.type==='application/pdf'||n.endsWith('.pdf'))return'pdf';if(n.endsWith('.pptx'))return'pptx';if(n.endsWith('.docx'))return'docx';
  if(/\.(txt|md|tex|csv|json)$/.test(n)||(f.type||'').startsWith('text/'))return'text';if(/\.(ppt|doc|key|pages)$/.test(n))return'old';return null};
function xmlText(x){const d=new DOMParser().parseFromString(x,'application/xml'),out=[];for(const p of d.getElementsByTagNameNS('*','p')){const t=[...p.getElementsByTagNameNS('*','t')].map(n=>n.textContent).join('');if(t.trim())out.push(t)}return out.join('\n')}
async function openPdfData(u8){
  await loadScript(PDFJS,'pdfjsLib');const lib=window.pdfjsLib;try{if(!lib.GlobalWorkerOptions.workerSrc)lib.GlobalWorkerOptions.workerSrc=PDFW}catch(e){}
  try{return await race(lib.getDocument({data:u8.slice(0),isEvalSupported:false}).promise,20000)}
  catch(e){console.warn('pdf worker fallback',e);await loadScript(PDFW,'pdfjsWorker');return await lib.getDocument({data:u8.slice(0),isEvalSupported:false}).promise}
}
async function readPdf(f,r){
  const doc=await openPdfData(new Uint8Array(await f.arrayBuffer()));
  r.pages=doc.numPages;const parts=[];let len=0;
  for(let n=1;n<=doc.numPages&&len<120000;n++){const pg=await doc.getPage(n),tc=await pg.getTextContent();const t=tc.items.map(it=>(it.str||'')+(it.hasEOL?'\n':' ')).join('').replace(/[ \t]+\n/g,'\n').trim();parts.push('[page '+n+']\n'+t);len+=t.length}
  r.text=parts.join('\n\n');
  const want=Math.min(doc.numPages,4);
  for(let n=1;n<=want;n++){try{const pg=await doc.getPage(n),v0=pg.getViewport({scale:1}),sc=Math.min(2.2,1500/Math.max(v0.width,v0.height)),vp=pg.getViewport({scale:sc});
    const c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
    await pg.render({canvasContext:g,viewport:vp}).promise;const bl=await new Promise(res=>c.toBlob(res,'image/jpeg',.88));if(bl){r.imgs.push(bl);if(!r.thumb)r.thumb=URL.createObjectURL(bl)}}catch(e){break}}
}
async function readZip(f,r,kind){
  await loadScript(JSZIPU,'JSZip');const z=await window.JSZip.loadAsync(await f.arrayBuffer());
  if(kind==='pptx'){const names=Object.keys(z.files).filter(n=>/^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a,b)=>+a.match(/\d+/)[0]-+b.match(/\d+/)[0]);r.pages=names.length;const out=[];
    for(const n of names){const k=n.match(/\d+/)[0];let t='[slide '+k+']\n'+xmlText(await z.file(n).async('string'));const nt=z.file('ppt/notesSlides/notesSlide'+k+'.xml');if(nt){const x=xmlText(await nt.async('string')).trim();if(x)t+='\n(speaker notes: '+x+')'}out.push(t)}
    r.text=out.join('\n\n')}
  else{const d=z.file('word/document.xml');if(!d)throw new Error('no document');r.text=xmlText(await d.async('string'))}
}
async function readDoc(f,r){
  try{const k=r.dk;if(k==='pdf')await readPdf(f,r);else if(k==='pptx'||k==='docx')await readZip(f,r,k);else r.text=await f.text();
    r.text=clip(String(r.text||'').trim(),120000);r.status=r.text||r.imgs.length?'ok':'err';if(r.status==='err')r.err='No text found'}
  catch(e){console.warn(e);r.status='err';r.err='Unreadable'}
  renderThumbs();if(document.querySelector('[name=dur]:checked')?.value==='auto')durHint();
}
async function addRefs(files){
  await sampleP;const hint=$('#refHint');let bad=0,over=0,old=0;
  for(const f of files){
    if(!f)continue;
    if((f.type||'').startsWith('image/')){
      if(!imgLim){hint.textContent='Image attachments are unavailable here.';continue}
      if(refs.filter(r=>r.kind==='img').length>=maxRef()){over++;continue}
      let b=f;if(!imgLim.mediaTypes.includes(f.type)||f.size>imgLim.maxInputBytes)b=await reencode(f);
      if(!b){bad++;continue}
      refs.push({kind:'img',b,url:URL.createObjectURL(b),name:f.name||'Image'});continue}
    const dk=docKind(f);if(dk==='old'){old++;continue}if(!dk){bad++;continue}
    if(refs.filter(r=>r.kind==='doc').length>=8){over++;continue}
    const r={kind:'doc',dk,name:f.name||'Document',text:'',imgs:[],pages:0,status:'reading',thumb:null};refs.push(r);r.p=readDoc(f,r);
  }
  hint.textContent=(over?'Maximum attachment count reached. ':'')+(old?'Legacy .ppt/.doc files are unsupported—save as .pptx, .docx, or .pdf. ':'')+(bad?'One or more files could not be opened. ':'');
  renderThumbs();if(document.querySelector('[name=dur]:checked')?.value==='auto')durHint();
}
const DOCSVG='<svg viewBox="0 0 24 24"><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 15h6M9 18h4"/></svg>';
function renderThumbs(){$('#thumbs').innerHTML=refs.map((r,k)=>r.kind==='img'
  ?'<div class="th"><img alt="'+esc(r.name)+'" src="'+r.url+'"><button type="button" data-rm="'+k+'" aria-label="Remove '+esc(r.name)+'">×</button></div>'
  :'<div class="th doc'+(r.status==='err'?' err':'')+'">'+(r.thumb?'<img alt="" src="'+r.thumb+'">':DOCSVG)+'<span class="dn">'+esc(r.name)+'</span><span class="ds">'+(r.status==='reading'?'Reading…':r.status==='err'?esc(r.err||'Unreadable'):(r.pages?r.pages+(r.dk==='pptx'?' slides':' pp.')+' · ':'')+Math.max(1,Math.round(r.text.length/1000))+'K chars')+'</span><button type="button" data-rm="'+k+'" aria-label="Remove '+esc(r.name)+'">×</button></div>').join('')}
function refFree(r){if(r.url)URL.revokeObjectURL(r.url);if(r.thumb)URL.revokeObjectURL(r.thumb)}
function clearRefs(){refs.forEach(refFree);refs=[];renderThumbs();$('#refHint').textContent=''}
function refImages(skipCleanDocs){const max=imgLim?imgLim.maxCount:0,out=[],desc=[];
  refs.filter(r=>r.kind==='img').forEach(r=>{if(out.length<max){out.push(r.b);desc.push('a reference image the student attached ("'+r.name+'")')}});
  refs.filter(r=>r.kind==='doc'&&r.status==='ok').forEach(r=>{
    if(skipCleanDocs&&r.text&&r.text.trim().length>=600)return;
    r.imgs.forEach((b,k)=>{if(out.length<max){out.push(b);desc.push('page '+(k+1)+' of the document "'+r.name+'", rendered as an image')}});
  });
  return{imgs:out,desc:desc.map((d,k)=>'Image '+(k+1)+': '+d)}}
function refDocs(){return refs.filter(r=>r.kind==='doc'&&r.status==='ok'&&r.text.trim())}
function refExcerpt(q,max){const T=lec&&(lec.refText||lec.studioRefText)||'';if(!T)return'';const ch=[];for(let k=0;k<T.length;k+=800)ch.push({k,t:T.slice(k,k+900)});
  const ws=[...new Set(String(q||'').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2))];if(!ws.length)return'';
  ch.forEach(c=>{const lt=c.t.toLowerCase();c.s=ws.reduce((a,w)=>a+(lt.includes(w)?1:0),0)});
  return ch.filter(c=>c.s>0).sort((a,b)=>b.s-a.s).slice(0,Math.max(1,Math.floor(max/900))).sort((a,b)=>a.k-b.k).map(c=>'…'+c.t.trim()+'…').join('\n')}
$('#thumbs').onclick=e=>{const b=e.target.closest('[data-rm]');if(!b)return;const k=+b.dataset.rm;refFree(refs[k]);refs.splice(k,1);renderThumbs();durHint()};
$('#refIn').onchange=e=>{addRefs([...e.target.files]);e.target.value=''};
const drop=$('#drop');
drop.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('#refIn').click()}});
drop.addEventListener('dragover',e=>{e.preventDefault();drop.classList.add('over')});
drop.addEventListener('dragleave',()=>drop.classList.remove('over'));
drop.addEventListener('drop',e=>{e.preventDefault();drop.classList.remove('over');addRefs([...e.dataTransfer.files])});
document.addEventListener('paste',e=>{if(!document.body.classList.contains('home')||$('#composeSec').hidden)return;const fs=[...(e.clipboardData&&e.clipboardData.files||[])];if(fs.length){e.preventDefault();addRefs(fs)}});

/* ---------- vector commutative & string diagram renderer (:::diagram) ---------- */
function svgMathTspans(raw){
  // Convert LaTeX symbols first while preserving _{...} and ^{...} for real SVG sub/superscripts
  let s=String(raw||'').trim();
  const subs=[],sups=[];
  s=s.replace(/_\{([^}]+)\}/g,(_,g)=>`\u0003${subs.push(latexToUnicode(g))-1}\u0004`);
  s=s.replace(/_([A-Za-z0-9α-ωΑ-Ω])/g,(_,g)=>`\u0003${subs.push(latexToUnicode(g))-1}\u0004`);
  s=s.replace(/\^\{([^}]+)\}/g,(_,g)=>`\u0005${sups.push(latexToUnicode(g))-1}\u0006`);
  s=s.replace(/\^([A-Za-z0-9*′'])/g,(_,g)=>`\u0005${sups.push(latexToUnicode(g))-1}\u0006`);
  s=esc(latexToUnicode(s));
  s=s.replace(/\u0003(\d+)\u0004/g,(_,i)=>`<tspan dy="3.8" font-size="72%" font-style="normal">${esc(subs[+i])}</tspan><tspan dy="-3.8">&#8203;</tspan>`);
  s=s.replace(/\u0005(\d+)\u0006/g,(_,i)=>`<tspan dy="-4.5" font-size="72%" font-style="normal">${esc(sups[+i])}</tspan><tspan dy="4.5">&#8203;</tspan>`);
  return s;
}
const TIKZ_CACHE=new Map();
function hydrateTikzSlots(root){
  if(!root)return;
  root.querySelectorAll('.tikz-slot[data-tikz]').forEach(slot=>{
    const code=slot.dataset.tikz||'';
    if(!code)return;
    if(TIKZ_CACHE.has(code)){slot.innerHTML=TIKZ_CACHE.get(code);return}
    fetch('/api/render-tikz',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code})})
      .then(r=>r.json())
      .then(d=>{
        if(d&&d.ok&&d.svg){
          TIKZ_CACHE.set(code,d.svg);
          slot.innerHTML=d.svg;
          if(typeof relayout==='function')requestAnimationFrame(()=>relayout());
        }else{
          slot.innerHTML='<pre class="diag-pre">'+esc(code)+'</pre>';
        }
      })
      .catch(()=>{slot.innerHTML='<pre class="diag-pre">'+esc(code)+'</pre>'});
  });
}
function renderDiagramBlock(rawBody,title){
  const body=String(rawBody||'').trim();
  const hdr='<div class="box-h">Diagram'+(title?'<span class="box-t">'+esc(latexToUnicode(title))+'</span>':'')+'</div>';
  // 0. Real local LaTeX tikz-cd / tikzpicture compiled via pdflatex + dvisvgm
  if(/\\begin\{(?:tikzcd|tikzpicture)\}|\\arrow\s*\[|\\ar\s*\[/.test(body)){
    const cached=TIKZ_CACHE.get(body);
    return '<div class="box diag">'+hdr+'<div class="diag-wrap tikz-slot" data-tikz="'+esc(body)+'">'+(cached||'<span class="mut" style="font:12px var(--mono)">Compiling LaTeX tikz-cd…</span>')+'</div></div>';
  }
  // 1. Raw inline SVG (sanitized of script/handlers)
  const svgM=body.match(/<svg[\s\S]*?<\/svg>/i);
  if(svgM){
    const clean=svgM[0].replace(/<script[\s\S]*?<\/script>/gi,'').replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,'');
    return '<div class="box diag">'+hdr+'<div class="diag-wrap">'+clean+'</div></div>';
  }
  // 2. Declarative Commutative Diagram DSL
  const nodes=new Map(),edges=[],pbs=[];
  for(const rawLn of body.split('\n')){
    const ln=rawLn.trim();if(!ln||ln.startsWith('//')||ln.startsWith('#'))continue;
    let m;
    if(m=ln.match(/^(pb|po)\(\s*([A-Za-z0-9_]+)\s*\)$/i)){pbs.push({kind:m[1].toLowerCase(),id:m[2]});continue}
    if(m=ln.match(/^([A-Za-z0-9_]+)\s*@\s*\(\s*([-+]?\d*\.?\d+)\s*,\s*([-+]?\d*\.?\d+)\s*\)(?:\s*:\s*(.*))?$/)){
      const lbl=(m[4]!=null&&m[4].trim())?m[4].trim():m[1];
      const plain=latexToUnicode(lbl).replace(/[_^]/g,'');
      const hw=Math.max(24,Math.round(plain.length*5.2+12)),hh=17;
      nodes.set(m[1],{id:m[1],r:+m[2],c:+m[3],label:lbl,hw,hh});continue;
    }
    if(m=ln.match(/^([A-Za-z0-9_]+)\s*(<->|-->|->|=>|\|->|c->|hook->|--|=)\s*([A-Za-z0-9_]+)(?:\s*:\s*([^[]*))?(?:\s*\[([^\]]+)\])?$/)){
      const opts={};
      if(m[5])m[5].split(/[,;\s]+/).forEach(kv=>{const p=kv.split('=');if(p[0])opts[p[0].trim().toLowerCase()]=(p[1]||'1').trim()});
      edges.push({from:m[1],op:m[2],to:m[3],label:(m[4]||'').trim(),opts});continue;
    }
  }
  if(!nodes.size){
    return '<div class="box diag">'+hdr+'<pre class="diag-pre">'+esc(body)+'</pre></div>';
  }
  let minC=Infinity,maxC=-Infinity,minR=Infinity,maxR=-Infinity,maxHW=36;
  nodes.forEach(n=>{minC=Math.min(minC,n.c);maxC=Math.max(maxC,n.c);minR=Math.min(minR,n.r);maxR=Math.max(maxR,n.r);maxHW=Math.max(maxHW,n.hw)});
  const dx=Math.max(216,Math.round(maxHW*2+88)),dy=134;
  const padX=Math.max(88,maxHW+32),padY=46;
  const pos=n=>({x:padX+(n.c-minC)*dx,y:padY+(n.r-minR)*dy});
  const Wd=Math.max(320,Math.round((maxC-minC)*dx+padX*2));
  const Ht=Math.max(136,Math.round((maxR-minR)*dy+padY*2));
  const mid='cd'+Math.random().toString(36).slice(2,8);
  let defs=`<defs>
    <marker id="${mid}a" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M1.2 1.8L8.8 5L1.2 8.2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker>
    <marker id="${mid}g" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M1.2 1.8L8.8 5L1.2 8.2" fill="none" stroke="var(--gold)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker>
    <marker id="${mid}c" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse"><path d="M1.2 1.8L8.8 5L1.2 8.2" fill="none" stroke="var(--accT)" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></marker>
    <marker id="${mid}b" viewBox="0 0 6 10" refX="3" refY="5" markerWidth="5" markerHeight="8" orient="auto"><path d="M3 1v8" stroke="currentColor" stroke-width="1.5"/></marker>
  </defs>`;
  const boxTrim=(n,ux,uy)=>Math.min((n.hw+10)/Math.max(0.001,Math.abs(ux)),(n.hh+8)/Math.max(0.001,Math.abs(uy)));
  let els='';
  for(const e of edges){
    const a=nodes.get(e.from),b=nodes.get(e.to);if(!a||!b)continue;
    const p1=pos(a),p2=pos(b),vx=p2.x-p1.x,vy=p2.y-p1.y,len=Math.hypot(vx,vy)||1;
    const ux=vx/len,uy=vy/len,nx=-uy,ny=ux;
    const trimA=Math.min(len*0.42,boxTrim(a,ux,uy));
    const trimB=Math.min(len*0.42,boxTrim(b,ux,uy));
    const x1=p1.x+ux*trimA,y1=p1.y+uy*trimA,x2=p2.x-ux*trimB,y2=p2.y-uy*trimB;
    const bend=Number.isFinite(+e.opts.bend)?+e.opts.bend:0;
    const cx=(x1+x2)/2+nx*bend,cy=(y1+y2)/2+ny*bend;
    const is2=e.op==='=>',isDash=e.op==='-->',isEq=e.op==='='||e.op==='--';
    const col=e.opts.color==='gold'||is2?'var(--gold)':e.opts.color==='acc'?'var(--accT)':'currentColor';
    const mkId=col==='var(--gold)'?`${mid}g`:col==='var(--accT)'?`${mid}c`:`${mid}a`;
    const pathD=bend?`M${x1.toFixed(1)},${y1.toFixed(1)} Q${cx.toFixed(1)},${cy.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`:`M${x1.toFixed(1)},${y1.toFixed(1)} L${x2.toFixed(1)},${y2.toFixed(1)}`;
    if(is2){
      const o=2.3;
      const d1=bend?`M${(x1+nx*o).toFixed(1)},${(y1+ny*o).toFixed(1)} Q${(cx+nx*o).toFixed(1)},${(cy+ny*o).toFixed(1)} ${(x2+nx*o-ux*4).toFixed(1)},${(y2+ny*o-uy*4).toFixed(1)}`:`M${(x1+nx*o).toFixed(1)},${(y1+ny*o).toFixed(1)} L${(x2+nx*o-ux*4).toFixed(1)},${(y2+ny*o-uy*4).toFixed(1)}`;
      const d2=bend?`M${(x1-nx*o).toFixed(1)},${(y1-ny*o).toFixed(1)} Q${(cx-nx*o).toFixed(1)},${(cy-ny*o).toFixed(1)} ${(x2-nx*o-ux*4).toFixed(1)},${(y2-ny*o-uy*4).toFixed(1)}`:`M${(x1-nx*o).toFixed(1)},${(y1-ny*o).toFixed(1)} L${(x2-nx*o-ux*4).toFixed(1)},${(y2-ny*o-uy*4).toFixed(1)}`;
      els+=`<path d="${d1}" fill="none" stroke="${col}" stroke-width="1.35"/><path d="${d2}" fill="none" stroke="${col}" stroke-width="1.35"/>`;
      els+=`<path d="${pathD}" fill="none" stroke="transparent" stroke-width="1" marker-end="url(#${mkId})"/>`;
    }else if(e.op==='='){
      const o=2.2;
      els+=`<path d="M${(x1+nx*o).toFixed(1)},${(y1+ny*o).toFixed(1)} L${(x2+nx*o).toFixed(1)},${(y2+ny*o).toFixed(1)}" fill="none" stroke="${col}" stroke-width="1.4"/>`;
      els+=`<path d="M${(x1-nx*o).toFixed(1)},${(y1-ny*o).toFixed(1)} L${(x2-nx*o).toFixed(1)},${(y2-ny*o).toFixed(1)}" fill="none" stroke="${col}" stroke-width="1.4"/>`;
    }else{
      const mkEnd=isEq?'':` marker-end="url(#${mkId})"`;
      const mkStart=e.op==='<->'?` marker-start="url(#${mkId})"`:e.op==='|->'?` marker-start="url(#${mid}b)"`:'';
      const dash=isDash?' stroke-dasharray="5 4"':'';
      els+=`<path d="${pathD}" fill="none" stroke="${col}" stroke-width="1.5"${dash}${mkStart}${mkEnd}/>`;
    }
    if(e.label){
      const mx=bend?0.25*x1+0.5*cx+0.25*x2:(x1+x2)/2;
      const my=bend?0.25*y1+0.5*cy+0.25*y2:(y1+y2)/2;
      let lx=mx,ly=my,anchor='middle';
      if(Math.abs(uy)<0.35&&!bend){
        // Horizontal arrow: place cleanly above shaft (or below if side=right/below)
        const dir=(e.opts.side==='right'||e.opts.side==='below')?1:-1;
        ly=my+dir*16;
      }else if(Math.abs(ux)<0.35&&!bend){
        // Vertical arrow: place cleanly to the right (or left if side=left)
        const dir=e.opts.side==='left'?-1:1;
        lx=mx+dir*12;anchor=dir>0?'start':'end';
      }else{
        // Diagonal or curved arrow: offset cleanly along normal outside curve
        const side=e.opts.side==='right'?1:e.opts.side==='left'?-1:(bend<0?-1:1);
        const dist=is2?18:16;
        lx=mx+nx*side*dist;ly=my+ny*side*dist;
        if(Math.abs(nx)>0.45)anchor=(nx*side>0)?'start':'end';
      }
      els+=`<text class="cd-lbl${is2||col==='var(--gold)'?' cell2':''}" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" style="text-anchor:${anchor}">${svgMathTspans(e.label)}</text>`;
    }
  }
  for(const pb of pbs){
    const n=nodes.get(pb.id);if(!n)continue;
    const p=pos(n),s=pb.kind==='po'?-1:1;
    const ox=p.x+s*22,oy=p.y+s*18;
    els+=`<path d="M${ox},${oy+s*12} L${ox+s*12},${oy+s*12} L${ox+s*12},${oy}" fill="none" stroke="var(--gold)" stroke-width="1.4"/>`;
  }
  nodes.forEach(n=>{
    const p=pos(n);
    els+=`<text class="cd-node" x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}">${svgMathTspans(n.label)}</text>`;
  });
  return `<div class="box diag">${hdr}<div class="diag-wrap"><svg viewBox="0 0 ${Wd} ${Ht}" width="${Math.min(Wd,660)}" role="img" aria-label="${esc(title||'Commutative diagram')}">${defs}${els}</svg></div></div>`;
}

/* ---------- markdown + math ---------- */
function mdRender(src){
  const T=[],tk=h=>'\u0001'+(T.push(h)-1)+'\u0002';
  let s=String(src||'').replace(/\r/g,'');
  s=s.replace(/^:{3,}\s*(?:diagram|diag|cd)[\s:.\-–—]*(.*?)\s*\n([\s\S]*?)^:{3,}\s*$/gm,(m,tit,body)=>'\n'+tk(renderDiagramBlock(body,tit))+'\n');
  s=s.replace(/```[^\n]*\n([\s\S]*?)(?:```|$)/g,(m,c)=>'\n'+tk('<pre><code>'+esc(c.replace(/\n$/,''))+'</code></pre>')+'\n');
  s=s.replace(/`([^`\n]+)`/g,(m,c)=>tk('<code>'+esc(c)+'</code>'));
  s=s.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g,(m,a,b)=>'\n'+tk('<div class="dm">\\['+esc(a!=null?a:b)+'\\]</div>')+'\n');
  s=s.replace(/\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$/g,(m,a,b)=>tk('<span class="im">\\('+esc(a!=null?a:b)+'\\)</span>'));
  const inl=t=>esc(t).replace(/\*\*([^*]+?)\*\*/g,'<strong>$1</strong>').replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?![*\w])/g,'$1<em>$2</em>');
  const out=[];let para=[],list=null,quote=[],rows=[],stack=[],b=0;
  const B=()=>' data-b="'+(++b)+'"';
  const fp=()=>{if(!para.length)return;const t=para.join(' ').trim();para=[];
    if(/^\u0001\d+\u0002$/.test(t)&&/^<(pre|div)/.test(T[+t.slice(1,-1)]))out.push('<div'+B()+'>'+t+'</div>');else out.push('<p'+B()+'>'+inl(t)+'</p>')};
  const fl=()=>{if(!list)return;out.push('<'+list.t+B()+'>'+list.i.map(x=>'<li>'+inl(x)+'</li>').join('')+'</'+list.t+'>');list=null};
  const fq=()=>{if(!quote.length)return;out.push('<blockquote'+B()+'>'+inl(quote.join(' '))+'</blockquote>');quote=[]};
  const ft=()=>{if(!rows.length)return;const r=rows.filter(x=>!/^\|?\s*:?-{2,}/.test(x)).map(x=>x.replace(/^\||\|$/g,'').split('|'));
    out.push('<table'+B()+'>'+r.map((c,k)=>'<tr>'+c.map(v=>(k?'<td>':'<th>')+inl(v.trim())+(k?'</td>':'</th>')).join('')+'</tr>').join('')+'</table>');rows=[]};
  const fa=()=>{fp();fl();fq();ft()};
  const close=()=>{const k=stack.pop();
    if(k==='proof')out.push('<div class="qed">∎</div></details>');
    else if(k==='hint')out.push('</details>');
    else out.push((k==='check'?'<div class="ans"></div>':'')+'</div>');
  };
  for(const raw of s.split('\n')){
    const ln=raw.trim();let m;
    if(m=ln.match(/^:{3,}\s*([A-Za-z]+)?[\s:.\-–—]*(.*?)\s*:*$/)){fa();const k=(m[1]||'').toLowerCase(),title=(m[2]||'').trim();
      if((k&&k!=='end')||title){const kk=BOXA[k]||'note';stack.push(kk);
        if(kk==='proof'){
          out.push('<details class="box proof fold-box"'+B()+'><summary class="box-h">'+esc(L.proof)+(title?'<span class="box-t">'+inl(title)+'</span>':'')+'</summary>');
        }else if(kk==='hint'){
          out.push('<details class="hint-fold fold-box"'+B()+'><summary>'+(title?inl(title):esc(L.hint||'Hint'))+'</summary>');
        }else{
          out.push('<div class="box '+kk+'"'+B()+'><div class="box-h">'+esc(L[kk])+(title?'<span class="box-t">'+inl(title)+'</span>':'')+'</div>');
        }
      }
      else if(stack.length)close();continue}
    if(!ln){fa();continue}
    if(m=ln.match(/^(#{1,4})\s+(.*)$/)){fa();const h=Math.min(3,m[1].length);out.push('<h'+h+B()+'>'+inl(m[2])+'</h'+h+'>');continue}
    if(/^(-{3,}|\*{3,})$/.test(ln)){fa();out.push('<hr>');continue}
    if(ln[0]==='|'){fp();fl();fq();rows.push(ln);continue}else ft();
    if(m=ln.match(/^>\s?(.*)$/)){fp();fl();quote.push(m[1]);continue}else fq();
    if(m=ln.match(/^([-*+]|\d+[.)])\s+(.*)$/)){fp();const t=/\d/.test(m[1])?'ol':'ul';if(!list||list.t!==t){fl();list={t,i:[]}}list.i.push(m[2]);continue}
    if(list&&/^\s{2,}/.test(raw)){list.i[list.i.length-1]+=' '+ln;continue}
    fl();para.push(ln);
  }
  fa();while(stack.length)close();
  return out.join('').replace(/\u0001(\d+)\u0002/g,(m,i)=>T[+i]);
}
/* direction by language: Hebrew right-to-left, English left-to-right, math ignored when deciding */
function dirOf(t){t=String(t||'').replace(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$[^$]*\$|`[^`]*`/g,'');const he=(t.match(/[֐-׿]/g)||[]).length,la=(t.match(/[A-Za-z]/g)||[]).length;return he&&he>=la*.25?'rtl':la?'ltr':''}
function setDirs(root){root.querySelectorAll('p,li,h1,h2,h3,blockquote,td,th,.box-h,.tr').forEach(e=>{const d=dirOf(e.textContent);if(d)e.dir=d});
  root.querySelectorAll('ul,ol').forEach(e=>{const d=dirOf(e.textContent);if(d)e.dir=d})}
let mjq=Promise.resolve();
function typeset(el){if(!(window.MathJax&&MathJax.typesetPromise))return;mjq=mjq.then(()=>MathJax.typesetPromise([el])).catch(()=>{})}
window.addEventListener('mjready',()=>{P.forEach(p=>typeset(p.ct));['#roadList','#lib','#parts','#tocTitle','#tocRoadBox','#chatScope'].forEach(s=>{const el=$(s);if(el)typeset(el)})});

/* ---------- pages ---------- */
function makePage(i){
  const pw=document.createElement('div');pw.className='pw';
  const sh=document.createElement('div');sh.className='sheet';sh.dir=lec.lang==='he'?'rtl':'ltr';sh.lang=lec.lang;
  const ct=document.createElement('div');ct.className='ct';
  const cv=document.createElement('canvas');cv.className='ink';
  sh.append(ct,cv);pw.append(sh);docEl.append(pw);
  const p={pw,sh,ct,cv,ctx:cv.getContext('2d'),strokes:[],texts:[],dirty:false,r:1};
  P[i]=p;attachInk(p,i);
  p.ro=new ResizeObserver(()=>requestAnimationFrame(()=>layout(i)));p.ro.observe(sh);
  renderPage(i);layout(i);return p;
}

function renderPage(i){
  const pg=lec.pages[i],p=P[i];if(!p)return;
  let h='<div class="sh-top"><span>'+renderInlineMath(lec.title)+'</span><span>'+esc(L.part)+' '+(pg.part||1)+'</span></div><div class="sh-bar" aria-hidden="true"></div>';
  const rt=(pg.rt||'').trim(),fb=(pg.fb||'').trim(),hasRt=rt&&rt!=='—'&&rt!=='-';
  if(fb||hasRt)h+='<section class="fb"><div class="box-h">'+esc(L.fb)+'</div>'+(hasRt?'<div class="tr">'+esc(L.tr+clip(rt,500))+'</div>':'')+mdRender(fb)+'</section>';
  p.sh.classList.toggle('has-sl',!!pg.slideImg);
  p.sh.classList.toggle('web-gen',!pg.slideImg);
  if(pg.kind==='clarify'&&!pg.slideImg)h+='<span class="tag">'+esc(L.clar)+'</span>';
  const bodyHtml=pg.slideImg
    ?'<div class="sl-wrap"><img class="sl-img" src="'+esc(pg.slideImg)+'" alt="Slide '+(i+1)+'"></div>'
    :(pg.md?mdRender(pg.md):'<p class="wait">'+(i?'Reading your notes and authoring the next page…':'Authoring Page 1…')+'</p>');
  h+='<div class="body">'+bodyHtml+'</div>';
  if(Array.isArray(pg.pins)&&pg.pins.length){
    h+=pg.pins.map((pin,k)=>'<section class="pin-box"><div class="pin-h"><span>Pinned note</span><button type="button" class="pin-x" data-unpin-p="'+i+'" data-unpin-k="'+k+'" title="Remove pinned note">×</button></div>'+mdRender(pin)+'</section>').join('');
  }
  h+='<div class="notes"><div class="box-h">'+esc(L.notes)+'</div><div class="ans"></div></div><div class="foot">'+(i+1)+'</div>';
  if(window.MathJax&&MathJax.typesetClear)try{MathJax.typesetClear([p.ct])}catch(e){}
  p.ct.innerHTML=h;
  // Turn every lined .ans area into a natural, directly-typeable ruled notepad
  pg.ansTexts=Array.isArray(pg.ansTexts)?pg.ansTexts:[];
  const ansEls=[...p.ct.querySelectorAll('.ans')];
  ansEls.forEach((box,idx)=>{
    const isNotes=!!box.closest('.notes');
    const ta=document.createElement('textarea');
    ta.className='ans-in';
    ta.placeholder=isNotes?'Add notes…':'Type your answer…';
    ta.value=pg.ansTexts[idx]||'';
    const minH=isNotes?198:132;
    const grow=()=>{ta.style.height='auto';ta.style.height=Math.max(minH,ta.scrollHeight)+'px'};
    ta.addEventListener('input',()=>{
      pg.ansTexts[idx]=ta.value;
      grow();saveCurSoon();
      requestAnimationFrame(()=>layout(i));
    });
    box.append(ta);
    requestAnimationFrame(grow);
  });
  const slImg=p.ct.querySelector('img.sl-img');if(slImg)slImg.addEventListener('load',()=>layout(i),{once:true});
  setDirs(p.ct);typeset(p.ct);hydrateTikzSlots(p.ct);
}
// Narrow screens can wrap plain text. Ink, placed text, scans and slides
// always use the original sheet dimensions so coordinates stay aligned.
const phoneReader=matchMedia('(max-width: 680px)');
function readingMode(){
  return phoneReader.matches&&zoom==='fit'&&tool==='hand'&&lec&&!lec.blankMode&&!isBook();
}
function layout(i,quick){
  const p=P[i];if(!p)return;const s=scale;
  const wrap=!!readingMode()&&!p.book&&p.sh.classList.contains('web-gen')&&!p.strokes.length&&!p.texts.length;
  const wasWrapped=p.pw.classList.contains('reading');
  if(wrap!==wasWrapped)p.pw.classList.toggle('reading',wrap);
  if(wrap){
    if(!wasWrapped){
      p.pw.style.width='100%';
      p.pw.style.height='auto';
      p.sh.style.transform='none';
      p.cv.width=0;
      p.cv.height=0;
    }
    return;
  }
  const h=p.book?Math.round(W*p.ratio):(quick&&p.h&&!wasWrapped?p.h:(p.h=p.sh.offsetHeight||p.h||1000));
  p.pw.style.width=W*s+'px';p.pw.style.height=h*s+'px';p.sh.style.transform='scale('+s+')';
  if(quick)return;
  if(p.book&&!p.active){if(p.cv.width){p.cv.width=0;p.cv.height=0}return}
  // Only allocate/resize HiDPI ink canvases for pages with ink or near the current viewport
  const vp=visiblePage();
  const isNear=Math.abs(i-vp)<=2;
  if(!isNear&&!(p.strokes&&p.strokes.length)){
    if(p.cv.width){p.cv.width=0;p.cv.height=0}
    return;
  }
  const r=Math.min(2,s*(window.devicePixelRatio||1)),cw=Math.round(W*r),ch=Math.round(h*r);
  if(p.cv.width!==cw||p.cv.height!==ch){p.cv.width=cw;p.cv.height=ch;p.r=r;redraw(i)}
}
function relayout(quick){
  scale=zoom==='fit'?Math.max(.3,Math.min(1.3,(viewer.clientWidth-24)/W)):zoom;
  $('#zl').textContent=readingMode()?'Fit':Math.round(scale*100)+'%';
  if(!quick)P.forEach(p=>{if(p&&!p.book)p.h=p.sh.offsetHeight||p.h||1000});
  P.forEach((p,i)=>layout(i,quick));
  if(isBook()&&!quick){const nw=needW();P.forEach((p,i)=>{if(p.active&&nw>p.pw0*1.15)bq.add(i)});pump()}
}
/* Ctrl + wheel (and trackpad pinch) zooms the pages around the pointer */
let zRaf=0,zT=null,zPend=null;
function zoomAt(factor,y){
  const old=scale,ns=Math.max(.3,Math.min(2.5,old*factor));if(Math.abs(ns-old)<.001)return;
  const vr=viewer.getBoundingClientRect(),py=y==null?viewer.clientHeight/2:y-vr.top,ratio=(viewer.scrollTop+py)/Math.max(1,viewer.scrollHeight);
  zoom=Math.round(ns*100)/100;relayout(true);viewer.scrollTop=ratio*viewer.scrollHeight-py;
  clearTimeout(zT);zT=setTimeout(()=>relayout(),260);
}
viewer.addEventListener('wheel',e=>{
  if(!(e.ctrlKey||e.metaKey)||!lec)return;e.preventDefault();fling.stop();jk.stop();
  const f=Math.exp(-Math.max(-60,Math.min(60,e.deltaMode===1?e.deltaY*16:e.deltaY))*.0025);
  zPend=zPend?{f:zPend.f*f,y:e.clientY}:{f,y:e.clientY};
  if(!zRaf)zRaf=requestAnimationFrame(()=>{zRaf=0;const z=zPend;zPend=null;if(z)zoomAt(z.f,z.y)});
},{passive:false});
const vro=new ResizeObserver(()=>{if(zoom==='fit')requestAnimationFrame(()=>relayout())});vro.observe(viewer);

/* ---------- momentum scrolling ---------- */
const fling={raf:0,s:[],
  stop(){if(this.raf)cancelAnimationFrame(this.raf);this.raf=0},
  begin(x,y){this.stop();this.s=[{t:performance.now(),x,y}]},
  track(x,y){const t=performance.now();this.s.push({t,x,y});while(this.s.length>2&&t-this.s[0].t>100)this.s.shift()},
  release(){
    const s=this.s,a=s[0],b=s[s.length-1],now=performance.now();this.s=[];
    if(!a||s.length<2||now-b.t>60||b.t-a.t<10)return;
    if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    let vx=(b.x-a.x)/(b.t-a.t),vy=(b.y-a.y)/(b.t-a.t);
    if(Math.hypot(vx,vy)<.35)return;
    const cap=6,sp=Math.hypot(vx,vy);if(sp>cap){vx*=cap/sp;vy*=cap/sp}
    let last=now;
    const step=t=>{const dt=Math.min(32,t-last);last=t;
      const top=viewer.scrollTop,left=viewer.scrollLeft;viewer.scrollBy(-vx*dt,-vy*dt);
      const k=Math.pow(.955,dt/16);vx*=k;vy*=k;
      const stuck=viewer.scrollTop===top&&viewer.scrollLeft===left;
      if(Math.hypot(vx,vy)<.03||stuck){this.raf=0;return}
      this.raf=requestAnimationFrame(step)};
    this.raf=requestAnimationFrame(step);
  }};
viewer.addEventListener('pointerdown',()=>fling.stop(),true);
viewer.addEventListener('wheel',()=>fling.stop(),{passive:true});

/* ---------- ink ---------- */
function drawStroke(g,s){
  const a=s.p;if(!a||a.length<3)return;g.lineCap='round';g.lineJoin='round';
  if(s.t==='h'){g.save();g.strokeStyle=s.highlight||'rgba(255,212,0,.5)';g.lineWidth=s.w;g.beginPath();g.moveTo(a[0],a[1]);
    for(let j=3;j<a.length;j+=3)g.lineTo(a[j],a[j+1]);if(a.length===3)g.lineTo(a[0]+.1,a[1]);g.stroke();g.restore();return}
  g.strokeStyle=s.c;g.fillStyle=s.c;
  if(a.length===3){g.beginPath();g.arc(a[0],a[1],s.w*.6,0,7);g.fill();return}
  for(let j=3;j<a.length;j+=3)seg(g,s,j);
}
function seg(g,s,j){const a=s.p;g.lineWidth=s.w*(.45+a[j+2]);g.beginPath();g.moveTo(a[j-3],a[j-2]);g.lineTo(a[j],a[j+1]);g.stroke()}
function redraw(i){const p=P[i];if(!p)return;const g=p.ctx;g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,p.cv.width,p.cv.height);g.setTransform(p.r,0,0,p.r,0,0);for(const s of p.strokes)drawStroke(g,s)}
function attachInk(p,i){
  const cv=p.cv;let cur=null,pid=null,scr=false,lx=0,ly=0,sx=0,sy=0,tp=null;
  const pos=e=>{const r=cv.getBoundingClientRect(),k=W/r.width;return[Math.round((e.clientX-r.left)*k*2)/2,Math.round((e.clientY-r.top)*k*2)/2,e.pointerType==='pen'?Math.round((e.pressure||.5)*100)/100:.5]};
  const erase=pt=>{for(let k=p.texts.length-1;k>=0;k--){const t=p.texts[k],el=TEL.get(t),h=el?el.offsetHeight:30;if(pt[0]>=t.x&&pt[0]<=t.x+t.w&&pt[1]>=t.y&&pt[1]<=t.y+h){cur.texts.push({t,k});p.texts.splice(k,1);if(el)el.remove()}}let hit=false;for(let k=p.strokes.length-1;k>=0;k--){const a=p.strokes[k].p;for(let j=0;j<a.length;j+=3){if(Math.hypot(a[j]-pt[0],a[j+1]-pt[1])<14){cur.items.push(p.strokes[k]);p.strokes.splice(k,1);hit=true;break}}}if(hit)redraw(i)};
  cv.addEventListener('pointerdown',e=>{
    if(pid!==null)return;
    // Allow clicking collapsible :::proof / :::hint <summary> headers and unpin buttons even with Pen/Hand active!
    if(tool!=='sel'&&(e.pointerType!=='mouse'||e.button===0)){
      const hits=p.ct.querySelectorAll('details.fold-box>summary,.pin-x');
      for(const el of hits){
        const r=el.getBoundingClientRect();
        if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){
          e.preventDefault();e.stopPropagation();
          if(el.tagName==='SUMMARY'){const d=el.parentElement;if(d&&d.tagName==='DETAILS'){d.open=!d.open;requestAnimationFrame(()=>layout(i))}}
          else el.click();
          return;
        }
      }
    }
    blurText();
    if(i===P.length-1)warmUp();
    if(e.pointerType==='touch'&&!finger&&tool!=='sel'){scr=true;pid=e.pointerId;lx=sx=e.clientX;ly=sy=e.clientY;tp=pos(e);cv.setPointerCapture(pid);fling.begin(e.clientX,e.clientY);return}
    if(e.pointerType==='mouse'&&e.button!==0)return;
    e.preventDefault();active=i;if(!p.cv.width)layout(i);
    const pt=pos(e);
    if(tool==='text'){addText(i,pt[0],pt[1]);return}
    pid=e.pointerId;cv.setPointerCapture(pid);
    if(tool==='sel'){const b=document.createElement('div');b.className='selbox';p.sh.append(b);cur={sel:true,x:pt[0],y:pt[1],x2:pt[0],y2:pt[1],b};return}
    if(tool==='eraser'||(e.buttons&32)){cur={erase:true,items:[],texts:[]};erase(pt)}
    else{cur={t:tool==='hl'?'h':'p',c:color,w:tool==='hl'?18:2.4,p:pt};
      if(cur.t==='h'&&document.documentElement.classList.contains('monochrome'))cur.highlight='rgba(145,145,145,.5)';
      p.strokes.push(cur);if(cur.t==='h')redraw(i);else drawStroke(p.ctx,cur)}
  });
  cv.addEventListener('pointermove',e=>{
    if(e.pointerId!==pid)return;
    if(scr){viewer.scrollBy(lx-e.clientX,ly-e.clientY);lx=e.clientX;ly=e.clientY;fling.track(e.clientX,e.clientY);return}
    if(!cur)return;
    if(cur.sel){const q=pos(e);cur.x2=q[0];cur.y2=q[1];const x=Math.min(cur.x,cur.x2),y=Math.min(cur.y,cur.y2);Object.assign(cur.b.style,{left:x+'px',top:y+'px',width:Math.abs(cur.x2-cur.x)+'px',height:Math.abs(cur.y2-cur.y)+'px'});return}
    const evs=e.getCoalescedEvents?e.getCoalescedEvents():[e];
    for(const ev of(evs.length?evs:[e])){const pt=pos(ev);
      if(cur.erase){erase(pt);continue}
      const a=cur.p,n=a.length;if(Math.hypot(pt[0]-a[n-3],pt[1]-a[n-2])<1)continue;
      a.push(pt[0],pt[1],pt[2]);if(cur.t==='p')seg(p.ctx,cur,a.length-3)}
    if(cur.t==='h')redraw(i);
  });
  const end=e=>{
    if(e.pointerId!==pid)return;pid=null;
    if(scr){scr=false;fling.release();if(tool==='text'&&Math.hypot(e.clientX-sx,e.clientY-sy)<8){active=i;addText(i,tp[0],tp[1])}return}
    if(!cur)return;
    if(cur.sel){cur.b.remove();const x=Math.min(cur.x,cur.x2),y=Math.min(cur.y,cur.y2),w=Math.abs(cur.x2-cur.x),h=Math.abs(cur.y2-cur.y);cur=null;if(w>12&&h>12)takeSel(i,{x,y,w,h});return}
    if(cur.erase){if(cur.items.length||cur.texts.length){pushUndo(i,{type:'erase',items:cur.items,texts:cur.texts});markDirty(i)}}
    else{pushUndo(i,{type:'add',s:cur});markDirty(i)}
    cur=null;
  };
  cv.addEventListener('pointerup',end);cv.addEventListener('pointercancel',end);
}
const inkT={};
function saveInk(i){clearTimeout(inkT[i]);const id=lec.id;inkT[i]=setTimeout(()=>{if(lec&&lec.id===id&&P[i]){store.putInk(id,i,P[i].strokes,P[i].dirty,P[i].texts).catch(saveErr);if(lec.kind==='book')updAnn(i)}},1200)}
function markDirty(i){P[i].dirty=true;saveInk(i)}

/* ---------- text boxes ---------- */
/* text boxes: every change goes on the page's undo stack */
const TEL=new WeakMap();
function blurText(){const a=document.activeElement;if(a&&a.classList&&a.classList.contains('tbt'))a.blur()}
function addText(i,x,y){
  const p=P[i],t={x:Math.max(0,Math.min(W-120,x-8)),y:Math.max(0,y-14),w:260,t:'',c:color};
  p.texts.push(t);pushUndo(i,{type:'tadd',t});const el=textEl(i,t);el.querySelector('.tbt').focus();setTool('hand');
}
function renderTexts(i){
  const p=P[i];
  p.sh.querySelectorAll('.tbox').forEach(e=>e.remove());
  p.texts.forEach(t=>textEl(i,t));
  if(p.pw.classList.contains('reading'))layout(i);
}
function placeText(t){const el=TEL.get(t);if(!el)return;el.style.left=t.x+'px';el.style.top=t.y+'px';el.style.width=t.w+'px';const tx=el.querySelector('.tbt');if(tx.innerText.replace(/\n$/,'')!==t.t)tx.textContent=t.t}
function delText(i,t,record){
  const p=P[i],k=p.texts.indexOf(t);if(k<0)return;p.texts.splice(k,1);const el=TEL.get(t);if(el)el.remove();
  if(record==='empty'&&cur.e&&cur.e.a.type==='tadd'&&cur.e.a.t===t&&!cur.kids.length){const n=cur;cur=n.parent;cur.kids.splice(cur.kids.indexOf(n),1);if(cur.last===n)cur.last=cur.kids[cur.kids.length-1]||null;seq=Math.max(...allNodes().map(x=>x.id));updUndo()}
  else if(record)pushUndo(i,{type:'tdel',t,k});
  markDirty(i);
}
function textEl(i,t){
  const p=P[i],el=document.createElement('div');el.className='tbox';el.dir='auto';TEL.set(t,el);
  el.style.cssText='left:'+t.x+'px;top:'+t.y+'px;width:'+t.w+'px;color:'+t.c;
  el.innerHTML='<button type="button" class="tb-g" aria-label="Move" title="Drag to move">⠿</button><button type="button" class="tb-x" aria-label="Delete text box" title="Delete box">×</button><div class="tbt" contenteditable="true" dir="auto"></div><div class="tb-w" title="Drag to resize width"></div>';
  const tx=el.querySelector('.tbt');tx.textContent=t.t;let before=null;
  tx.addEventListener('input',()=>{t.t=tx.innerText.replace(/\n$/,'');markDirty(i)});
  tx.addEventListener('focus',()=>{active=i;before=t.t});
  tx.addEventListener('keydown',e=>{
    if(e.key==='Escape')tx.blur();
    else if((e.key==='Backspace'||e.key==='Delete')&&!t.t){e.preventDefault();delText(i,t,before===''?'empty':true)}
  });
  tx.addEventListener('blur',()=>{
    if(!t.t.trim()){setTimeout(()=>{if(document.activeElement!==tx&&!t.t.trim()&&p.texts.includes(t))delText(i,t,before===''?'empty':true)},150);return}
    if(before!==null&&before!==t.t&&before!=='')pushUndo(i,{type:'tedit',t,old:before});
    before=null;
  });
  el.addEventListener('pointerdown',e=>{if(tool==='eraser'){e.preventDefault();e.stopPropagation();blurText();active=i;delText(i,t,true)}},true);
  el.querySelector('.tb-x').addEventListener('pointerdown',e=>e.preventDefault());
  el.querySelector('.tb-x').addEventListener('click',()=>{active=i;delText(i,t,before===''&&!t.t?'empty':true)});
  const drag=(h,move)=>{let d=null;
    h.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();blurText();h.setPointerCapture(e.pointerId);active=i;d={x:e.clientX,y:e.clientY,ox:t.x,oy:t.y,ow:t.w,k:W/p.sh.getBoundingClientRect().width}});
    h.addEventListener('pointermove',e=>{if(!d)return;move(d,(e.clientX-d.x)*d.k,(e.clientY-d.y)*d.k);placeText(t)});
    const up=()=>{if(!d)return;if(d.ox!==t.x||d.oy!==t.y||d.ow!==t.w){pushUndo(i,{type:'tmove',t,x:d.ox,y:d.oy,w:d.ow});markDirty(i)}d=null};
    h.addEventListener('pointerup',up);h.addEventListener('pointercancel',up)};
  drag(el.querySelector('.tb-g'),(d,dx,dy)=>{t.x=Math.max(0,Math.min(W-60,d.ox+dx));t.y=Math.max(0,d.oy+dy)});
  drag(el.querySelector('.tb-w'),(d,dx)=>{t.w=Math.max(90,Math.min(W-d.ox,d.ow+dx))});
  p.sh.append(el);return el;
}
/* one history for the whole lecture: Ctrl+Z undoes the last thing done on any page, Ctrl+R / Ctrl+Y redoes it */
/* undo tree, like Vim: every change is a node; undoing and then changing starts a new branch instead of throwing the old one away */
let root,cur,seq;
function resetTree(){root={id:0,parent:null,kids:[],last:null,e:null,t:Date.now()};cur=root;seq=0}
resetTree();
function allNodes(){const out=[],st=[root];while(st.length){const n=st.pop();out.push(n);st.push(...n.kids)}return out}
function pushUndo(i,a){const n={id:++seq,parent:cur,kids:[],last:null,e:{i,a},t:Date.now()};cur.kids.push(n);cur.last=n;cur=n;updUndo()}
function updUndo(){$('#undoBtn').disabled=!cur.parent;$('#redoBtn').disabled=!(cur.last||cur.kids.length);if(!$('#utree').hidden)renderTree()}
function rmText(p,t){const k=p.texts.indexOf(t);if(k>=0)p.texts.splice(k,1);const el=TEL.get(t);if(el)el.remove()}
function addTextAt(i,t,k){const p=P[i];if(p.texts.includes(t))return;p.texts.splice(Math.min(k==null?p.texts.length:k,p.texts.length),0,t);textEl(i,t)}
function rmStroke(p,s){const k=p.strokes.lastIndexOf(s);if(k>=0)p.strokes.splice(k,1)}
function applyHist(e,dir){
  const i=e.i,p=P[i],a=e.a;if(!p)return false;active=i;
  if(a.type==='add'){if(dir<0)rmStroke(p,a.s);else p.strokes.push(a.s)}
  else if(a.type==='erase'||a.type==='clear'){
    if(dir<0){p.strokes.push(...(a.items||[]));(a.texts||[]).slice().sort((x,y)=>x.k-y.k).forEach(o=>addTextAt(i,o.t,o.k))}
    else{(a.items||[]).forEach(s=>rmStroke(p,s));(a.texts||[]).forEach(o=>rmText(p,o.t))}}
  else if(a.type==='tadd'){if(dir<0)rmText(p,a.t);else addTextAt(i,a.t)}
  else if(a.type==='tdel'){if(dir<0)addTextAt(i,a.t,a.k);else rmText(p,a.t)}
  else if(a.type==='tedit'){if(dir<0){a.nw=a.t.t;a.t.t=a.old}else a.t.t=a.nw;placeText(a.t)}
  else if(a.type==='tmove'){if(dir<0){a.n={x:a.t.x,y:a.t.y,w:a.t.w};Object.assign(a.t,{x:a.x,y:a.y,w:a.w})}else Object.assign(a.t,a.n);placeText(a.t)}
  if(readingMode())layout(i);
  redraw(i);markDirty(i);return true;
}
function stepUp(){if(!cur.parent)return false;applyHist(cur.e,-1);cur.parent.last=cur;cur=cur.parent;return true}
function stepDown(n){applyHist(n.e,1);cur.last=n;cur=n}
function undo(){blurText();stepUp();updUndo();flash()}
function redo(){blurText();const n=cur.last||cur.kids[cur.kids.length-1];if(n)stepDown(n);updUndo();flash()}
/* jump to any state: undo up to the common ancestor, then redo down the target's branch */
function gotoNode(t){
  blurText();if(!t||t===cur)return;
  const anc=new Set();for(let n=t;n;n=n.parent)anc.add(n);
  while(!anc.has(cur))stepUp();
  const path=[];for(let n=t;n!==cur;n=n.parent)path.unshift(n);
  path.forEach(stepDown);updUndo();flash();
}
/* g- and g+: move through states in the order they were created, across branches */
function chrono(d){const ns=allNodes();const t=ns.find(n=>n.id===cur.id+d);if(t)gotoNode(t)}
const UDESC={add:'Pen stroke',hl:'Highlight',erase:'Erase',clear:'Clear page',tadd:'Add text box',tdel:'Delete box',tedit:'Edit text',tmove:'Move/resize box'};
const ago=t=>{const s=Math.round((Date.now()-t)/1000);return s<60?s+'s':s<3600?Math.round(s/60)+'m':Math.round(s/3600)+'h'};
function renderTree(){
  const ns=allNodes().sort((a,b)=>a.id-b.id),lane=new Map(),used=new Map();let maxL=0;
  for(const n of ns){if(!n.parent){lane.set(n,0);continue}
    const pl=lane.get(n.parent);if(!used.get(n.parent)){used.set(n.parent,true);lane.set(n,pl)}else{lane.set(n,++maxL)}}
  const rows=ns.slice().reverse(),RH=30,LW=24,X0=16,w=X0+(maxL+1)*LW,y=new Map();rows.forEach((n,k)=>y.set(n,k*RH+RH/2));
  const onPath=new Set();for(let n=cur;n;n=n.parent)onPath.add(n);
  let svg='<svg width="'+w+'" height="'+rows.length*RH+'" aria-hidden="true">';
  for(const n of ns)if(n.parent){const x1=X0+lane.get(n)*LW,x2=X0+lane.get(n.parent)*LW,y1=y.get(n),y2=y.get(n.parent);
    svg+='<path d="M'+x1+' '+y1+' L'+x1+' '+(y2-RH/2)+' L'+x2+' '+y2+'" fill="none" stroke="'+(onPath.has(n)?'var(--acc)':'var(--line)')+'" stroke-width="2"/>'}
  for(const n of ns){const x=X0+lane.get(n)*LW;svg+='<circle cx="'+x+'" cy="'+y.get(n)+'" r="'+(n===cur?7:5)+'" fill="'+(n===cur?'var(--acc)':onPath.has(n)?'var(--accT)':'var(--bar)')+'" stroke="'+(onPath.has(n)?'var(--acc)':'var(--mut)')+'" stroke-width="2"/>'}
  svg+='</svg>';
  const lab=rows.map(n=>{const a=n.e&&n.e.a,d=!a?'Initial state':(a.type==='add'&&a.s.t==='h'?UDESC.hl:UDESC[a.type]||a.type);
    return '<button type="button" class="un'+(n===cur?' cur':'')+(onPath.has(n)?'':' off')+'" data-n="'+n.id+'" style="height:'+RH+'px"><b>#'+n.id+'</b> '+esc(d)+(a?' · p.'+(n.e.i+1):'')+' <span>'+ago(n.t)+'</span></button>'}).join('');
  $('#utBody').innerHTML='<div class="ut-g">'+svg+'</div><div class="ut-l">'+lab+'</div>';
  const c=$('#utBody').querySelector('.un.cur');if(c)c.scrollIntoView({block:'nearest'});
}
let flT=null;function flash(){const n=cur;$('#utState').textContent='State #'+n.id+(n.kids.length>1?' · '+n.kids.length+' branches':'');clearTimeout(flT)}
function toggleTree(on){const u=$('#utree');u.hidden=on===undefined?!u.hidden:!on;if(!u.hidden){renderTree();flash()}}
function clearPage(){
  const i=active,p=P[i];if(!p||(!p.strokes.length&&!p.texts.length))return;
  pushUndo(i,{type:'clear',items:p.strokes.slice(),texts:p.texts.map((t,k)=>({t,k}))});
  p.strokes=[];p.texts.forEach(t=>{const el=TEL.get(t);if(el)el.remove()});p.texts=[];redraw(i);markDirty(i);
}
function textsDesc(k){const p=P[k];if(!p)return'';const h=p.sh.offsetHeight||1;
  const out=(p.texts||[]).filter(t=>t.t.trim()).map(t=>'- at about '+Math.round(100*t.y/h)+'% down page '+(k+1)+': "'+clip(t.t.trim(),600)+'"');
  const pg=lec&&lec.pages&&lec.pages[k];
  if(pg&&Array.isArray(pg.ansTexts))pg.ansTexts.forEach((v,idx)=>{if(v&&v.trim())out.push('- typed on lined area #'+(idx+1)+' of page '+(k+1)+': "'+clip(v.trim(),800)+'"')});
  return out.join('\n')}

/* ---------- fixed-size page images for chat and export ---------- */
function onPaper(p,render){
  if(!p.pw.classList.contains('reading'))return render();
  p.pw.classList.remove('reading');
  try{return render()}finally{p.pw.classList.add('reading')}
}
function snap(i,sc=SC){
  if(P[i]&&P[i].book)return snapBook(i,sc);
  const p=P[i],h=onPaper(p,()=>p.sh.offsetHeight);
  const cl=p.sh.cloneNode(true);cl.querySelector('canvas').remove();
  const origImgs=p.sh.querySelectorAll('img.sl-img'),clImgs=cl.querySelectorAll('img.sl-img');
  origImgs.forEach((im,idx)=>{
    if(im.complete&&im.naturalWidth&&clImgs[idx]){
      try{
        const ic=document.createElement('canvas');ic.width=im.naturalWidth;ic.height=im.naturalHeight;
        ic.getContext('2d').drawImage(im,0,0);clImgs[idx].src=ic.toDataURL('image/jpeg',.92);
      }catch(e){}
    }
  });cl.querySelectorAll('.tb-g,.tb-x,.tb-w,.pin-x').forEach(e=>e.remove());cl.querySelectorAll('.tbox').forEach(e=>{if(!e.textContent.trim())e.remove()});cl.style.transform='none';cl.style.boxShadow='none';cl.style.position='relative';
  const mj=document.getElementById('MJX-SVG-styles');
  const css=($('#sheetcss').textContent+(mj?mj.textContent:'')).replace(/\]\]>/g,'');
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+h+'"><foreignObject x="0" y="0" width="'+W+'" height="'+h+'"><div xmlns="http://www.w3.org/1999/xhtml"><style><![CDATA['+css+']]></style>'+new XMLSerializer().serializeToString(cl)+'</div></foreignObject></svg>';
  return new Promise((res,rej)=>{
    const img=new Image();
    img.onload=()=>{try{
      const c=document.createElement('canvas');c.width=Math.round(W*sc);c.height=Math.round(h*sc);
      const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
      g.getImageData(0,0,1,1);
      g.setTransform(sc,0,0,sc,0,0);g.globalCompositeOperation='multiply';for(const s of p.strokes)drawStroke(g,s);
      res(c)}catch(e){rej(e)}};
    img.onerror=()=>rej(new Error('svg'));setTimeout(()=>rej(new Error('timeout')),6000);
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
  });
}
function wireSnap(i){
  return onPaper(P[i],()=>drawWireSnap(i));
}
function drawWireSnap(i){
  const p=P[i],h=p.sh.offsetHeight,c=document.createElement('canvas');c.width=Math.round(W*SC);c.height=Math.round(h*SC);
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.setTransform(SC,0,0,SC,0,0);
  const R=p.sh.getBoundingClientRect(),k=W/R.width;g.font='13px sans-serif';g.lineWidth=1;
  p.ct.querySelectorAll('[data-b],.ans').forEach(el=>{const r=el.getBoundingClientRect(),x=(r.left-R.left)*k,y=(r.top-R.top)*k;
    g.strokeStyle=el.classList.contains('ans')?'#9db7ea':'#cfcac0';g.strokeRect(x,y,r.width*k,r.height*k);g.fillStyle='#8a857b';g.fillText(el.dataset.b?'B'+el.dataset.b:'answer space',x+4,y+14)});
  g.globalCompositeOperation='multiply';for(const s of p.strokes)drawStroke(g,s);return c;
}
const toBlob=c=>new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('blob')),'image/jpeg',.9));
const inkIn=(i,y0,y1)=>P[i].strokes.some(s=>{for(let j=1;j<s.p.length;j+=3)if(s.p[j]>=y0&&s.p[j]<=y1)return true;return false});
async function pageImages(cur){
  const imgs=[],desc=[],sent=[];let wire=false;
  if(!imgLim||cur<0)return{imgs,desc,sent,wire};
  const max=imgLim.maxCount||1;
  const order=[cur,...P.map((p,k)=>k).filter(k=>k!==cur&&P[k].dirty&&(P[k].strokes.length||P[k].texts.length))];
  for(const k of order){
    if(imgs.length>=max)break;
    let c;try{c=await snap(k)}catch(e){c=wireSnap(k);wire=true}
    const ph=c.height/SC,n=Math.max(1,Math.ceil(ph/TILE)),th=Math.ceil(ph/n);let any=false;
    for(let t=0;t<n&&imgs.length<max;t++){
      const y0=t*th,y1=Math.min(ph,(t+1)*th);
      if(k!==cur&&!inkIn(k,y0,y1)&&!P[k].texts.some(t=>t.y>=y0-20&&t.y<=y1))continue;
      const tc=document.createElement('canvas');tc.width=c.width;tc.height=Math.round((y1-y0)*SC);tc.getContext('2d').drawImage(c,0,-Math.round(y0*SC));
      imgs.push(await toBlob(tc));any=true;
      desc.push('Image '+imgs.length+': page '+(k+1)+(k===cur?' (the page the student just finished)':' (an earlier page the student went back and wrote on)')+(n>1?', part '+(t+1)+' of '+n+' from the top':''));
    }
    if(any)sent.push(k);
  }
  return{imgs,desc,sent,wire};
}

