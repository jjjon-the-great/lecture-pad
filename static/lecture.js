// Lecture Pad — Prompts, Persistent Authoring, Prefetch, Side-Chat & Beat Cache
/* ---------- talking to Claude ---------- */
function pedMemBlock(useIt){
  if(!useIt||(!PED_PROFILE&&!PED_MEM&&!PED_NOTES&&!PED_SPINE))return'';
  let out='\nSTUDENT PROFILE, ROADMAP SPINE & PEDAGOGICAL PREFERENCES (Strictly honor these background anchors, mastered prerequisites, Veto rules, and explanation standards):\n';
  if(PED_SPINE)out+=clip(PED_SPINE,2200)+'\n\n';
  if(PED_PROFILE)out+='=== Active Student Profile ('+PED_PROFILE_NAME+') ===\n'+clip(PED_PROFILE,7500)+'\n';
  if(PED_MEM)out+='\n=== Empirical Lecture Feedback Ledger ===\n'+clip(PED_MEM,4200)+'\n';
  if(PED_NOTES)out+='\n=== Recent Lecture Pad Retrospective Notes ===\n'+clip(PED_NOTES,2000)+'\n';
  return out;
}
function pedMemCompact(useIt){
  if(!useIt||(!PED_PROFILE&&!PED_MEM))return'';
  const bits=[];
  if(PED_PROFILE)bits.push('Profile ('+PED_PROFILE_NAME+'): '+clip(PED_PROFILE.replace(/\s+/g,' ').trim(),700));
  if(PED_MEM)bits.push('Key feedback: '+clip(PED_MEM.replace(/\s+/g,' ').trim(),420));
  return '\nSTUDENT DIGEST (honor preferences, rigor, and veto rules):\n'+bits.join('\n')+'\n';
}
const CORE_TEACHING_RULES=
  'TEACHING, NARRATIVE CONTINUITY & SINGLE-PAGE PACING RULES (Mandatory!)\n'+
  '- CONTINUOUS NARRATIVE VOICE (CRITICAL!): Write as ONE continuous, lively chalkboard lecture addressing the student directly—NEVER as disconnected encyclopedia entries or standalone flashcards! Every page after Page 1 MUST open with a natural 1–2 sentence bridge picking up directly from the previous page\'s closing question, calculation, or tension (FORBIDDEN: cold resets like "In an ordinary category..." or "Without monoidal structure..."). Actively call back to the exact running example and promises made on earlier pages.\n'+
  '- STRICT PAGE LENGTH (**200–320 words MAX per page**, fits ~1 physical A4 page): NEVER cram an entire section onto one giant scrolling page! Let an idea breathe naturally across 2–4 connected pages (e.g. Page A = motivation + toy example; Page B = Definition + worked step; Page C = Proof + boundary check). Use AT MOST 2–3 semantic boxes per page.\n'+
  '- Forced Motivation Before Formalism: NEVER drop a definition, formula, or twisted gadget out of thin air. First state the natural mathematical question/obstruction it solves, show why the naive attempt fails, and explain how requirements force its shape.\n'+
  '- Meaning & Toy Instance BEFORE Notation Walls: Before introducing stacked subscripts/superscripts or nested higher notation, give (1) plain-language meaning & lower-dimensional/elementary parallel, (2) a minimal-notation concrete toy instance, and (3) full symbolic formulas LAST.\n'+
  '- Unhurried Core Definitions & Classical Backstory: Unpack every foundational definition\'s exact data, axioms (or absence of axioms), and sanity-check example before jumping to theorems. When importing a classical concept, give its classical motivation and preserved invariants first.\n'+
  '- Concise Cast of Characters (`:::cast`): Include a concise `:::cast` box ONLY when entering a *new* ambient category, functor setup, or theorem context—do NOT repeat `:::cast` on consecutive pages that continue the same setting.\n'+
  '- Zero-Skipped-Steps Proofs, Triage & No Unintroduced Terms: Before any heavy proof, label whether it is **Prove for Insight** vs. **Conceptual / Black-Box** (so the student knows what to retain vs. skim), state the high-level strategy first, and give a numbered step-by-step walkthrough. NEVER drop a term or object not yet defined in this lecture or the student\'s mastered prerequisites (e.g. augmented simplex category, bicolimits, enriched Kan extensions) without a crisp 1–2 line definition first.\n'+
  '- Sharp Boundary Checks (`:::boundary`): When introducing a major theorem or axiom, include a 2–4 line `:::boundary` counterexample showing exactly what collapses when one hypothesis is dropped.\n'+
  '- Math in LaTeX: inline \\( ... \\), display \\[ ... \\] (break chained equations cleanly with `aligned` when wide). Never use $ signs.\n'+
  '- Markdown only: ## headings, **bold**, *italic*, lists, > quotes, tables, fenced code. No raw HTML, links or external images.\n'+
  '- Semantic Boxes: a line `:::def`, `:::thm`, `:::proof`, `:::ex`, `:::cast`, `:::zoo`, `:::boundary`, `:::preview`, `:::note`, or `:::diagram` (optionally followed by a short title on the same line), then content, then a line with only `:::`.\n'+
  '- Vector Commutative Diagrams (`:::diagram Title`): Whenever a square, triangle, naturality, adjunction, or 2-cell diagram clarifies the structure, emit a `:::diagram Title` block containing real LaTeX `\\begin{tikzcd}[column sep=large, row sep=large] ... \\end{tikzcd}` (compiled locally by pdflatex+dvisvgm into crisp theme-matched vector SVG!).\n'+
  '- Natural Checkpoint Pacing (`:::check`): Place a `:::check` (1–2 sharp conceptual questions, optionally with a collapsible `:::hint` inside) ONLY at genuine conceptual milestones—roughly every 2–3 pages, or at the close of a key definition/derivation—NOT robotically at the bottom of every single page! On mid-derivation or bridge pages without a `:::check`, end with a crisp 1-sentence forward narrative hook pulling directly into the next page.\n'+
  '- Direct Slip Correction: When student work has an obvious routine calculation/sign/index slip, state the exact correction directly instead of coy hints, and clearly confirm which parts are right. If handwriting is illegible, state which part.\n';

function buildPrompt(mode,desc,wire,note,boxes){
  const lang=lec.lang==='he'?'Hebrew (written right-to-left; keep math, code and standard symbols as they are)':lec.lang==='ru'?'Russian (keep standard LaTeX math, code, and notation as they are)':'English';
  const parts=lec.outline.parts.map((x,k)=>(k+1)+'. '+x.title+' — '+x.summary).join('\n');
  const n=lec.pages.length;
  const hist=lec.pages.map((pg,k)=>{
    const head=(pg.md.match(/^#{1,3}\s+(.+)$/m)||[])[1]||'';
    let s='Page '+(k+1)+' (part '+(pg.part||1)+(pg.kind==='clarify'?', clarification side-board':'')+'): '+head;
    if(k>=n-2){
      s+='\n--- full text of page '+(k+1)+' ---\n'+pg.md+'\n--- end of page '+(k+1)+' ---';
    }else{
      // Compact narrative memory for earlier pages so examples, definitions, and open threads never vanish
      const boxes=(pg.md.match(/^:::(?:def|thm|ex|zoo|boundary|preview)\s+(.+)$/gm)||[]).map(b=>b.replace(/^:::\w+\s+/,'').trim()).slice(0,3);
      const plain=pg.md.replace(/^#{1,3}.*$/gm,'').replace(/^:::.*$/gm,'').replace(/\s+/g,' ').trim();
      if(boxes.length)s+='\n  Key anchors: '+boxes.join(' | ');
      if(plain)s+='\n  Thread: '+clip(plain,180);
    }
    if(k>=n-3||mode==='reply'){
      const rt=lec.pages[k+1]&&lec.pages[k+1].rt;
      if(rt&&rt!=='—')s+='\nWhat the student wrote on it (transcription): '+clip(rt,500);
      if(pg.note&&k<n-1)s+='\nStudent\'s typed note on it: '+clip(pg.note,500);
      if(pg.fb&&k>=n-3)s+='\nTutor reply on it: '+clip(pg.fb,700);
    }
    return s}).join('\n\n');
  const task=mode==='ahead'
    ?'The student is now reading page '+n+'. Write page '+(n+1)+' as a SEAMLESS continuation of page '+n+'\'s narrative thread (pick up directly from its closing idea/question without resetting the scene!). Stay in the current part while it needs more pages; move to the next part once thoroughly covered, with a smooth narrative transition. Their handwriting on page '+n+' is answered separately, so write NO transcript and NO feedback.'
    :mode==='reply'
    ?'The student finished page '+n+' and sends it back. Read their handwriting, typed text boxes and typed note, and reply. Do NOT write a new page: the next page was already written before their answers were seen, so if their work shows a misconception, correct and unpack it fully here.'
    :mode==='first'
    ?'Write page 1. Open the overarching narrative arc in a warm, direct lecturer voice (showing where naive intuition stalls), introduce the early concrete examples (`:::zoo` if appropriate for Part 1), and launch Part 1 cleanly. There is nothing to read or reply to yet: write — under TRANSCRIPT and leave FEEDBACK empty.'
    :mode==='clarify'
    ?'The student finished page '+n+' and wants to STAY on this point (Side-Board / Clarification Page). Read their handwriting, reply in FEEDBACK, then write a focused clarification page unpacking what confused them from a cleaner angle, concrete toy example, or zero-skipped-steps derivation. Keep the SAME part number as page '+n+'; do NOT advance the outline. End with a targeted `:::check`.'
    :'The student finished page '+n+' and sends it back. Read their handwriting, reply in FEEDBACK, then write page '+(n+1)+' as a SEAMLESS continuation of page '+n+'\'s narrative thread (and any questions/misconceptions they just raised!). Stay in the current part while it needs more pages, move to the next part once thoroughly covered with a smooth narrative bridge.';
  const imgs=mode==='ahead'?'':mode==='first'?(desc.length?'\nATTACHED IMAGES\n'+desc.join('\n')+'\nThese are the reference images the student attached when creating the lecture. Follow their notation, scope and emphasis.':''):(desc.length
    ?'\nATTACHED IMAGES\n'+desc.join('\n')+'\nThe images show the pages exactly as the student sees them, with their handwriting on top: pen in blue, red, green or black, yellow highlighter. Lined areas are answer spaces; "'+L.notes+'" at the bottom is for free notes. Read every mark: circles, arrows, underlines, question marks, numbers next to questions.'+(wire?'\nThis viewer could not photograph the page, so gray boxes stand in for it: B1, B2, … label the page\'s blocks in the order they appear in the Markdown source above; boxes marked "answer space" are the lined areas. The handwriting is real.':'')
    :'\nNo images could be sent from this viewer, so only the typed note below reaches you.');
  const resClause=lec.researchMode?'\nRESEARCH CO-EXPLORATION MODE (ACTIVE!): This is an OPEN research milestone (not a textbook lecture). Act as a rigorous mathematical co-researcher: frame candidate higher-categorical definitions carefully, test 1D/2D/single-object toy specializations first, compare tradeoffs across frameworks (Gurski Gray-cats, (infty,3)-cats, Walker disclike 3-cats, semi-strict models), highlight exact coherence obstructions, and make each `:::check` an open scratch derivation or sanity check to explore together!':'';
  const verClause=lec.versionNote?'\nCUSTOM VERSION GUIDELINES (High Priority — honor this specific angle/emphasis for this version of the lecture): '+lec.versionNote:'';
  const lockedMeta=(lec.roadmapNodeId?'\nRoadmap Node: '+lec.roadmapNodeId:'')+(lec.conventions?'\nLocked Course Conventions (keep 100% consistent): '+lec.conventions:'')+(lec.runningExample?'\nUnified Running Example (thread across parts): '+lec.runningExample:'')+(lec.narrativeArc?'\nOverarching Narrative Arc (keep this single connected story alive across every page!): '+lec.narrativeArc:'')+verClause+resClause;
  const briefs=(mode!=='reply'&&Array.isArray(lec.nextPageBriefs)&&lec.nextPageBriefs.length)
    ?'TARGETED STEERING FROM SIDE-CHAT TUTOR (curated notes explicitly forwarded for this next page — weave in cleanly):\n'+lec.nextPageBriefs.map(b=>'- '+clip(b,400)).join('\n')+'\n\n'
    :'';
  return 'You are a master mathematical and technical lecturer teaching one student an unhurried, deeply motivated course page by page. '+(mode==='reply'?'Read the student\'s handwriting/note and reply directly and clearly.':'Author the next crisp monograph page cleanly along the outline.')+'\n'+
  pedMemBlock(lec.usePedMem!==false)+'\n'+
  'LECTURE\nTopic: '+lec.topic+'\nStudent\'s background: '+(lec.bg||'see Pedagogical Memory above if provided, otherwise calibrate carefully')+(lec.topics?'\nTopics requested (all must appear in a natural pedagogical arc):\n'+lec.topics:'')+lockedMeta+(lec.refNotes?'\nReference material synthesis (follow its scope, order, theorem numbers & notation):\n'+lec.refNotes:'')+(lec.refText?(()=>{const pt=lec.pages.length?lec.pages[lec.pages.length-1].part||1:1,qs=[pt,pt+1].map(k=>lec.outline.parts[k-1]).filter(Boolean).map(x=>x.title+' '+x.summary).join(' '),ex=refExcerpt(qs,5000);return ex?'\nVerbatim excerpts from the student\'s documents matching the current part:\n'+ex:''})():'')+'\nWrite everything in '+lang+'.\nOutline:\n'+parts+'\n'+
  (lec.minutes?'Planned length: about '+lec.minutes+' minutes (~'+plan(lec.minutes).pages+' regular pages; clarification pages do not count). This will be regular page '+(lec.pages.filter(p=>p.kind!=='clarify').length+(mode==='clarify'?0:1))+'. Pace thoughtfully: go deeper if ahead, tighten non-essential detours if behind, and never rush core definitions.\n':'')+'\n'+
  (n?'PAGES SO FAR\n'+hist+'\n\n':'')+briefs+
  'NOW\n'+task+imgs+(boxes?'\nText boxes the student typed on the page (exact text, more reliable than OCR):\n'+boxes:'')+(note?'\nTyped note from the student: '+note:'')+'\n\n'+
  (mode==='reply'?'REPLY RULES\n- Answer their questions and evaluate their comprehension check; state clearly which parts are right.\n- For plain calculation/sign/index slips, give the exact correction directly instead of coy hints.\n- If any handwriting is illegible, state which part.\n- Math in LaTeX: inline \\( ... \\), display \\[ ... \\]. Never use $ signs. Markdown only.\n\nOUTPUT FORMAT: exactly these markers, in this order, nothing before the first one:\n<<<TRANSCRIPT>>>\nA 1–2 line plain transcription of everything the student wrote or marked, with location. Write — if nothing.\n<<<FEEDBACK>>>\nYour clear, direct reply.\n<<<END>>>'
  :mode==='ahead'?CORE_TEACHING_RULES+'\nOUTPUT FORMAT: exactly these markers, in this order, nothing before the first one:\n<<<PART n>>>\n(n = the outline part number the new page belongs to)\n<<<PAGE>>>\nThe new page in Markdown, starting with a "## " heading.\n<<<END>>>\nWhen every part of the outline has been thoroughly covered, make the new page a synthesis & forward-research summary and write <<<DONE>>> after <<<END>>>.'
  :CORE_TEACHING_RULES+'\nOUTPUT FORMAT: exactly these markers, in this order, nothing before the first one:\n<<<TRANSCRIPT>>>\nA plain transcription of everything the student wrote or marked, with location (e.g. circled formula in §2 and wrote "why minus?"; answer to Q1: ...). Write — if nothing.\n<<<FEEDBACK>>>\nYour reply to their handwriting and typed note. Leave empty if nothing to reply to.\n<<<PART n>>>\n(n = the outline part number the new page belongs to)\n<<<PAGE>>>\nThe new page in Markdown, starting with a "## " heading.\n<<<END>>>\nWhen every part of the outline has been covered and the last answers are solid, make the new page a synthesis summary and write <<<DONE>>> after <<<END>>>.');
}
function parse(t){
  const ix=k=>t.indexOf('<<<'+k+'>>>');
  const iT=ix('TRANSCRIPT'),iF=ix('FEEDBACK'),iP=ix('PAGE'),iE=ix('END'),pm=t.match(/<<<PART\s*(\d+)\s*>>>/),iPa=pm?pm.index:-1;
  const cut=(a,len,...ends)=>{if(a<0)return'';const st=a+len,e=ends.filter(x=>x>=st).sort((x,y)=>x-y)[0];return t.slice(st,e==null?t.length:e)};
  const clean=s=>s.replace(/<{1,3}[A-Z ]*\d*>{0,3}\s*$/,'').trim();
  let md=clean(cut(iP,10,iE));
  if(iP<0&&iT<0&&iF<0&&!t.includes('<<<'))md=clean(t);
  return{tr:clean(cut(iT,16,iF,iPa,iP,iE)),fb:clean(cut(iF,14,iPa,iP,iE)),md,part:pm?+pm[1]:0,done:t.includes('<<<DONE>>>')};
}
const ERR={timeout:'No response for 3 minutes — request cancelled. Try again or pick a faster model.',not_granted:'Model access was not granted.',sampling_disabled:'Sampling is unavailable on this account.',rate_limited:'Rate limit or temporary quota reached. Retry shortly or switch models.',session_expired:'Please re-authenticate agy.',refused:'Model declined to generate this page. Try rephrasing your note.',image_rejected:'Page snapshot was rejected. Please retry.',prompt_too_large:'Lecture context exceeded prompt limit.',invalid_json:'Model returned malformed JSON. Please retry.',empty_completion:'Model returned empty text. Please retry.',agy_error:'Local agy execution error.',server_error:'Local Lecture Pad server error.'};
const errMsg=e=>(ERR[e&&e.code]||(e&&e.message?clip(e.message,160):'Model connection error. Please retry.'))+(e&&e.code?' ['+e.code+(e.message&&!ERR[e.code]?': '+clip(e.message,140):'')+']':'');
let stT=null,stHideT=null,stBase='',st0=0;
function status(t,spin){const s=$('#status');clearInterval(stT);stT=null;clearTimeout(stHideT);stHideT=null;if(!t){s.hidden=true;return}s.hidden=false;stBase=t;$('#stTxt').textContent=t;s.querySelector('.dot').classList.toggle('off',!spin);$('#stBtn').textContent=spin?'Stop':'Dismiss';
  if(spin){st0=Date.now();stT=setInterval(()=>{const k=Math.round((Date.now()-st0)/1000);$('#stTxt').textContent=stBase+' '+Math.floor(k/60)+':'+String(k%60).padStart(2,'0')+(k>=90?' · Still thinking — you can stop and pick a faster model if needed.':'')},1000)}
  else{stHideT=setTimeout(()=>{stHideT=null;status('')},10000)}}
$('#stBtn').onclick=()=>{if(busy)busy.stop();else status('')};
function setBusy(b){$('#sendBtn').disabled=b;$('#pdfBtn').disabled=b;$('#goBtn').disabled=b}

/* prefetch: the next page is written while the student reads */
let pf=null;
const regCount=()=>lec.pages.filter(p=>p.kind!=='clarify').length;
function updSendBtn(){
  const b=$('#sendBtn');if(!b)return;
  if(lec&&pf&&pf.lec===lec.id&&!pf.err){
    if(pf.done){b.textContent='Submit Page ⚡';b.title='Next page is pre-fetched and ready for instant flip!'}
    else{b.textContent='Submit Page ⋯';b.title='Pre-fetching next page in the background…'}
  }else{
    b.textContent='Submit Page';b.title='Submit page & proceed to next slide';
  }
}
function stopPrefetch(){if(pf){pf.ctl.abort();pf=null}updSendBtn()}
function buildContinuationPrompt(mode,desc,wire,note,boxes){
  const n=lec.pages.length;
  const last=n?lec.pages[n-1]:null;
  const lastHead=last?((last.md.match(/^#{1,3}\s+(.+)$/m)||[])[1]||''):'';
  const lastTail=last?clip(last.md.replace(/\s+/g,' ').trim().slice(-260),260):'';
  const lastPart=last?(last.part||1):1;
  const recentFb=[];
  for(let k=Math.max(0,n-2);k<n;k++){
    const pg=lec.pages[k];if(!pg)continue;
    const rt=lec.pages[k+1]&&lec.pages[k+1].rt;
    if(rt&&rt!=='—')recentFb.push('Page '+(k+1)+' student ink: '+clip(rt,400));
    if(pg.note&&k<n-1)recentFb.push('Page '+(k+1)+' student note: '+clip(pg.note,400));
    if(pg.fb)recentFb.push('Page '+(k+1)+' tutor reply: '+clip(pg.fb,500));
  }
  const briefs=(Array.isArray(lec.nextPageBriefs)&&lec.nextPageBriefs.length)
    ?'TARGETED STEERING FROM SIDE-CHAT TUTOR (weave in cleanly):\n'+lec.nextPageBriefs.map(b=>'- '+clip(b,400)).join('\n')+'\n\n'
    :'';
  const ex=(lec.refText&&n)?(()=>{const qs=[lastPart,lastPart+1].map(k=>lec.outline.parts[k-1]).filter(Boolean).map(x=>x.title+' '+x.summary).join(' '),t=refExcerpt(qs,3200);return t?'\nVerbatim document excerpt for Part '+lastPart+'/'+(lastPart+1)+':\n'+t+'\n':''})():'';
  const imgs=mode==='ahead'?'':(desc.length
    ?'\nATTACHED IMAGES\n'+desc.join('\n')+'\nRead every pen mark, circle, underline, and answer in the lined areas.'+(wire?'\n(Wireframe fallback; handwriting is real.)':'')
    :'');
  const task=mode==='ahead'
    ?'Continue seamlessly from Page '+n+' (part '+lastPart+', heading: "'+lastHead+'") and write Page '+(n+1)+'. Pick up directly from Page '+n+'\'s closing thread without resetting the scene. Stay in part '+lastPart+' while it needs more pages, or transition smoothly to part '+(lastPart+1)+' once covered. Write NO transcript and NO feedback.'
    :mode==='clarify'
    ?'The student finished Page '+n+' and requested a Side-Board / Clarification Page to STAY on this point. Read their handwriting/note, reply in FEEDBACK, then write a focused clarification page unpacking what confused them from a cleaner angle or concrete toy example. Keep part '+lastPart+' (do NOT advance the outline) and end with a targeted `:::check`.'
    :'The student finished Page '+n+' (part '+lastPart+', heading: "'+lastHead+'") and sends it back. Read their handwriting/note, reply in FEEDBACK, then write Page '+(n+1)+' picking up directly from Page '+n+'\'s closing thread and addressing anything they raised.';
  const pacing=lec.minutes?('Pacing: regular page '+(lec.pages.filter(p=>p.kind!=='clarify').length+(mode==='clarify'?0:1))+' of ~'+plan(lec.minutes).pages+' planned pages ('+lec.minutes+' min).\n'):'';
  const rules='\nREMINDERS (you already have the full syllabus, narrativeArc, conventions, and all earlier pages in this conversation):\n'+
    '- **200–320 words MAX**, AT MOST 2–3 semantic boxes, inline \\( ... \\) / display \\[ ... \\] (never $).\n'+
    '- Open with a natural 1–2 sentence bridge from Page '+n+' (NO cold resets!). Keep one continuous lecturer voice and call back to our running example.\n'+
    '- Do NOT repeat `:::cast` if staying in the same setting. Label heavy proofs **Prove for Insight** vs **Conceptual / Black-Box**, and never drop an unintroduced term without a 1–2 line definition.\n'+
    '- Place a `:::check` ONLY at genuine conceptual milestones (~every 2–3 pages, or on clarify pages); otherwise end with a crisp 1-sentence forward narrative hook.\n';
  const fmt=mode==='ahead'
    ?'\nOUTPUT FORMAT (exact markers, nothing before first):\n<<<PART n>>>\n<<<PAGE>>>\nMarkdown starting with "## "\n<<<END>>>\n(If every outline part is thoroughly covered, make this a synthesis finale and write <<<DONE>>> after <<<END>>>.)'
    :'\nOUTPUT FORMAT (exact markers, nothing before first):\n<<<TRANSCRIPT>>>\nPlain transcription of student marks, or — if nothing.\n<<<FEEDBACK>>>\nYour reply (or empty if nothing to reply to).\n<<<PART n>>>\n<<<PAGE>>>\nMarkdown starting with "## "\n<<<END>>>\n(If every outline part is thoroughly covered and answers are solid, write <<<DONE>>> after <<<END>>>.)';
  return 'CONTINUING PERSISTENT LECTURE SESSION (Page '+n+' ended with: "...'+lastTail+'")\n'+
    pacing+(recentFb.length?'RECENT STUDENT/TUTOR CONTEXT:\n'+recentFb.join('\n')+'\n\n':'')+briefs+ex+
    'NOW\n'+task+imgs+(boxes?'\nTyped text boxes:\n'+boxes:'')+(note?'\nStudent typed note: '+note:'')+rules+fmt;
}

function askAuthor(mode,desc,wire,note,boxes,opts){
  const canResume=!!(LOCAL_AGY&&lec&&lec.authorConvId&&mode!=='first'&&mode!=='reply');
  const baseOpts=Object.assign({},opts,{keepConv:!!LOCAL_AGY});
  if(canResume){
    const rOpts=Object.assign({},baseOpts,{resumeId:lec.authorConvId});
    return ask(buildContinuationPrompt(mode,desc,wire,note,boxes),rOpts)
      .then(r=>{if(r&&r.convId&&lec)lec.authorConvId=r.convId;return r})
      .catch(e=>{
        if(e&&e.code==='cancelled')throw e;
        if(lec)lec.authorConvId='';
        return ask(buildPrompt(mode,desc,wire,note,boxes),baseOpts)
          .then(r=>{if(r&&r.convId&&lec)lec.authorConvId=r.convId;return r});
      });
  }
  return ask(buildPrompt(mode,desc,wire,note,boxes),baseOpts)
    .then(r=>{if(r&&r.convId&&lec)lec.authorConvId=r.convId;return r});
}

function startPrefetch(mid){
  stopPrefetch();if(!sample||!lec||lec.blankMode)return null;
  const p={lec:lec.id,reg:regCount(),mid:mid||lec.mTeach,ctl:new AbortController(),text:'',done:false,err:null,r:null,subs:new Set()};
  const ping=()=>{p.subs.forEach(f=>f());updSendBtn()};
  p.promise=askAuthor('ahead',[],false,'','',{...modelOpts(p.mid,lec.effort),signal:p.ctl.signal,cache:false,onText:({text})=>{p.text=text;ping()}})
    .then(r=>{p.text=r.text;p.r=r;p.done=true;ping();return r},e=>{p.err=e;p.done=true;if(e&&e.text)p.text=e.text;ping();throw e});
  p.promise.catch(()=>{});pf=p;updSendBtn();return p;
}
function hasPrebuiltQueue(){return !!(lec&&Array.isArray(lec.prebuiltQueue)&&lec.prebuiltQueue.length>0)}
function updRevealBtn(){
  const b=$('#revealAllBtn');if(!b)return;
  if(lec&&!isBook()&&hasPrebuiltQueue()){b.hidden=false;b.textContent='📄 Reveal All '+lec.prebuiltQueue.length+' Queued Slides'}
  else b.hidden=true;
}
function warmUp(){
  if(!lec||lec.kind==='book'||lec.blankMode)return;
  if(hasPrebuiltQueue()){const nx=lec.prebuiltQueue[0];if(nx&&nx.slideImg){const im=new Image();im.src=nx.slideImg}return}
  if(caps.probed&&!busy&&!pf&&lec.ahead!==false&&!lec.done&&lec.pages.length&&sample)startPrefetch();
}

async function send(mode){
  if(busy)return;await sampleP;if(!sample){status('Antigravity connection is unavailable.',false);return}
  if(!caps.probed){$('#pop').hidden=true;await ensureProbe()}
  $('#pop').hidden=true;
  const cur=lec.pages.length-1,note=mode==='first'?'':$('#note').value.trim();
  const mid=mode==='first'?lec.mTeach:$('#popModel').value;if(mode!=='first')lec.mTeach=mid;
  if(mode!=='first')lec.ahead=$('#aheadChk').checked;
  const fast=mode==='next'&&lec.ahead!==false;
  const op={ctls:[],done:false};busy=op;setBusy(true);
  let pg=null,ni=-1,timer=null,shot={imgs:[],desc:[],sent:[],wire:false};
  const render=()=>{if(!timer)timer=setTimeout(()=>{timer=null;if(ni>=0&&P[ni])renderPage(ni)},400)};
  const end=(err,info)=>{
    if(op.done)return;op.done=true;op.ctls.forEach(c=>c.abort());clearTimeout(timer);timer=null;busy=null;setBusy(false);
    if(!pg){status(err&&err.code!=='cancelled'?errMsg(err):'',false);return}
    renderPage(ni);
    if(err&&!pg.md.trim()&&!pg.slideImg){P[ni].ro.disconnect();P[ni].pw.remove();P.pop();lec.pages.pop();active=Math.max(0,ni-1);if(cur>=0)$('#note').value=note;status(err.code==='cancelled'?'':errMsg(err),false);renderToc();return}
    let msg='';
    if(err)msg=err.code==='cancelled'?'Stopped — partial page saved.':errMsg(err)+' Partial page saved.';
    else{
      shot.sent.forEach(k=>{if(P[k]){P[k].dirty=false;saveInk(k)}});$('#note').value='';
      if(mode!=='reply'&&Array.isArray(lec.nextPageBriefs)&&lec.nextPageBriefs.length)lec.nextPageBriefs=[];
      if(info.truncated)msg='Page output was truncated — submit again to continue.';
      else if(lec.done)msg='Lecture complete! You can still annotate or ask about any page, or run a 4-Axis Debrief.';
      if(info.fbErr)msg+=(msg?' ':'')+'Could not grade your handwriting ('+errMsg(info.fbErr)+').';
      if(caps.model&&mid!=='auto'&&!info.modelApplied)msg+=(msg?' ':'')+mName(mid)+' was unavailable; answered with fallback model.';
    }
    status(msg,false);renderToc();store.putLec(lec).catch(saveErr);
    if(!err&&lec.ahead!==false&&!lec.done&&!(mode==='clarify'&&pf))startPrefetch(mid);
  };
  op.stop=()=>end({code:'cancelled'});
  if(mode==='first'&&refs.length&&imgLim){const ri=refImages();shot.imgs=ri.imgs;shot.desc=ri.desc}
  let boxes='';
  const wantGradeInk=!!($('#gradeInkChk')&&$('#gradeInkChk').checked);
  if(mode!=='first'){
    const hasInk=!!((P[cur]&&P[cur].strokes.length)||P.some((p,k)=>k!==cur&&p.dirty&&p.strokes.length));
    if(wantGradeInk&&hasInk){
      status('Capturing page & handwriting…',true);try{shot=await pageImages(cur)}catch(e){console.warn(e)}
      if(op.done)return;
    }
    const textPages=wantGradeInk?[cur,...shot.sent.filter(k=>k!==cur)]:[cur];
    boxes=textPages.map(textsDesc).filter(Boolean).join('\n');
    lec.pages[cur].note=note;
  }
  const prebuiltNext=(mode==='next'&&hasPrebuiltQueue())?lec.prebuiltQueue.shift():null;
  pg=prebuiltNext?{...prebuiltNext,fb:'',rt:''}:{md:'',fb:'',rt:'',part:cur>=0?lec.pages[cur].part||1:1,kind:mode==='clarify'?'clarify':'page'};
  lec.pages.push(pg);ni=lec.pages.length-1;makePage(ni);active=ni;renderToc();updRevealBtn();
  P[ni].pw.scrollIntoView({behavior:'smooth',block:'start'});
  const clampPart=n=>Math.max(1,Math.min(lec.outline.parts.length,n));
  if(prebuiltNext){
    if(!shot.imgs.length&&!note&&!boxes){end(null,{truncated:false,modelApplied:true});return}
    status('Reading your ink & posting reply above next slide…',true);
    const fctl=new AbortController();op.ctls.push(fctl);
    const fo={...modelOpts(mid,lec.effort||'low'),signal:fctl.signal,cache:false,onText:({text})=>{if(op.done)return;const o=parse(text);pg.rt=o.tr;pg.fb=o.fb;render()}};
    if(shot.imgs.length)fo.images=shot.imgs;
    ask(buildPrompt('reply',shot.desc,shot.wire,note,boxes),fo)
      .then(r=>{if(op.done)return;const o=parse(r.text);pg.rt=o.tr;pg.fb=o.fb;end(null,{truncated:false,modelApplied:r.modelApplied})})
      .catch(e=>{if(op.done)return;if(e&&e.text){const o=parse(e.text);pg.rt=o.tr;pg.fb=o.fb}end(null,{truncated:false,modelApplied:true,fbErr:e})});
    return;
  }
  if(fast){
    let src=pf&&pf.lec===lec.id&&pf.reg===regCount()-1&&pf.mid===mid&&!pf.err?pf:null;
    if(!src){pf=null;src=startPrefetch(mid)}
    pf=null;op.ctls.push(src.ctl);
    const needReply=!!(shot.imgs.length||note||boxes);
    status(src.done?(needReply?'Replying to your note…':'Opening next page…'):(needReply?'Authoring page '+(ni+1)+' & replying…':'Authoring page '+(ni+1)+'…'),true);
    let fbDone=false,fbErr=null;
    const check=()=>{if(op.done)return;if(src.done&&src.err)return end(src.err);if(src.done&&fbDone){if(!pg.md.trim())return end({code:'empty_completion'});if(src.text.includes('<<<DONE>>>'))lec.done=true;end(null,{truncated:src.r.truncated,modelApplied:src.r.modelApplied,fbErr})}};
    const onPage=()=>{if(op.done)return;const o=parse(src.text);pg.md=o.md;if(o.part)pg.part=clampPart(o.part);render();check()};
    src.subs.add(onPage);onPage();
    const fctl=new AbortController();op.ctls.push(fctl);
    const fo={...modelOpts(mid,lec.effort||'low'),signal:fctl.signal,cache:false,onText:({text})=>{if(op.done)return;const o=parse(text);pg.rt=o.tr;pg.fb=o.fb;render()}};
    if(shot.imgs.length)fo.images=shot.imgs;
    if(!shot.imgs.length&&!note&&!boxes){fbDone=true;check()}
    else ask(buildPrompt('reply',shot.desc,shot.wire,note,boxes),fo)
      .then(r=>{if(op.done)return;const o=parse(r.text);pg.rt=o.tr;pg.fb=o.fb;fbDone=true;render();check()})
      .catch(e=>{if(op.done)return;if(e&&e.text){const o=parse(e.text);pg.rt=o.tr;pg.fb=o.fb}fbDone=true;fbErr=e;check()});
    return;
  }
  stopPrefetch();
  status('Authoring page '+(ni+1)+'…',true);
  const ctl=new AbortController();op.ctls.push(ctl);
  const apply=t=>{const o=parse(t);pg.rt=o.tr;pg.fb=o.fb;pg.md=o.md;if(o.part)pg.part=clampPart(o.part)};
  const opts={...modelOpts(mid,lec.effort),signal:ctl.signal,cache:false,onText:({text})=>{if(op.done)return;apply(text);render()}};
  if(shot.imgs.length)opts.images=shot.imgs;
  askAuthor(mode,shot.desc,shot.wire,note,boxes,opts)
    .then(r=>{if(op.done)return;apply(r.text);if(!pg.md.trim())return end({code:'empty_completion'});if(parse(r.text).done)lec.done=true;end(null,{truncated:r.truncated,modelApplied:r.modelApplied})})
    .catch(e=>{if(op.done)return;if(e&&e.text)apply(e.text);end(e)});
}

async function startLecture(ev){
  if(ev&&ev.preventDefault)ev.preventDefault();if(busy)return;
  await sampleP;if(!sample){$('#noAI').hidden=false;return}
  await ensureProbe();
  const topic=$('#topic').value.trim();if(!topic&&!refs.length){$('#topic').focus();status('Enter a topic or attach source material.',false);return}
  const bg=$('#bg').value.trim(),topics=$('#topics').value.trim(),durVal=document.querySelector('[name=dur]:checked').value,autoDur=durVal==='auto',estDur=estimateRuntimeFromForm(),minutes=autoDur?estDur.minutes:+durVal,lang=document.querySelector('[name=lang]:checked').value;
  const researchMode=$('#resModeChk').checked,roadmapNodeId=$('#linkedNodeId').value.trim(),verNote=$('#verNote').value.trim(),rawVerGroup=$('#verGroup').value.trim();
  const mBuild=$('#mBuild').value,mTeach=$('#mTeach').value,effort=$('#effort').value,pl=plan(minutes);
  const ctl=new AbortController(),op={stop(){if(busy!==op)return;ctl.abort();busy=null;setBusy(false);status('')}};busy=op;setBusy(true);status(mName(mBuild)+' is designing syllabus, Example Tournament & Rosetta Stone…',true);
  try{
    if(refs.some(r=>r.status==='reading')){status('Reading attached documents…',true);await Promise.all(refs.map(r=>r.p).filter(Boolean));if(busy!==op)return;status(mName(mBuild)+' is designing syllabus, Example Tournament & Rosetta Stone…',true)}
    const ri=refImages(true),rs=ri.imgs,docs=refDocs(),per=docs.length?Math.floor(60000/docs.length):0;
    const docTxt=docs.length?'\n\nATTACHED DOCUMENTS (text extracted automatically from files the student attached; figures, layout and some math may be lost). Base the lecture on them: their scope, order, definitions, notation and examples.\n'+docs.map(d=>'=== '+d.name+(d.pages?' ('+d.pages+(d.dk==='pptx'?' slides':' pages')+')':'')+' ===\n'+clip(d.text,per)).join('\n\n')+'\n=== end of documents ===\n':'';
    const refTxt=(rs.length?'\nAttached images:\n'+ri.desc.join('\n'):'')+docTxt+(!topic&&(rs.length||docs.length)?'\nNo topic was typed: work out the topic from the attached material.':'');
    const usePedMem=!$('#pedMemWrap').hidden&&$('#usePedMem').checked;
    const composePrompt=
      (researchMode?'You are a senior mathematical research collaborator designing an interactive Research Co-Exploration Pad for an OPEN MSc thesis milestone (NOT a textbook lecture—structure parts to test 1D/2D toy specializations, compare candidate definitions across frameworks, and isolate exact coherence obstructions!).\n'
      :'You are an elite mathematical & technical curriculum architect designing an unhurried, deeply motivated interactive lecture taught one page at a time (~'+PAGE_MIN+' min per page).\n')+
      pedMemBlock(usePedMem)+
      '\nTOPIC: '+(topic||'infer from attached material')+refTxt+
      '\nSTUDENT BACKGROUND: '+(bg||'use Pedagogical Memory if provided, otherwise calibrate carefully')+
      (verNote?'\nCUSTOM VERSION GUIDELINES (High Priority — tailor syllabus, examples & pacing to these specific guidelines): '+verNote:'')+
      (topics?'\nREQUIRED TOPICS (every item must appear in a natural motivated sequence):\n'+topics:'')+
      '\nPLANNED LENGTH: '+(autoDur?'AUTO-DETERMINE the optimal unhurried runtime in `estimatedMinutes` (between 30 and 360 minutes; heuristic starting guess ~'+minutes+' min based on '+estDur.reason+') so every required topic gets proper motivation, examples, and derivations without rushing.':'~'+minutes+' minutes (~'+pl.pages+' pages across ~'+pl.parts+' detailed lesson subsections).')+
      '\nLANGUAGE: Write title, conventions, runningExample, parts, and rosetta in '+(lang==='he'?'Hebrew (with standard LaTeX math \\( ... \\))':lang==='ru'?'Russian (with standard LaTeX math \\( ... \\))':'English')+'.\n\n'+
      'MANDATORY PRE-DESIGN CHECKS (Perform internally before outputting JSON):\n'+
      '1. Granular Subsection Outline (`parts`): Do NOT output only 3–4 coarse Part buckets! Break the course into 6–16 granular, numbered Lesson subsections (e.g. `1.1 Motivation & Naive Failure`, `1.2 Concrete Example Zoo`, `1.3 Core Axioms`, `2.1 ...`), tagging each subsection with its overarching `group` (e.g. `"Part I: Foundations"`), `code` (`"1.1"`), and a rich 1–2 sentence `summary` naming the exact definitions, worked examples, and boundary checks.\n'+
      '2. Example Tournament & Single Narrative Arc: Vet 3–4 candidate examples and pick a single killer `runningExample` with maximum structural payoff (shows abstract machinery cleanly solving a concrete geometric/algebraic headache without tedious matrix drudgery), plus an early Part 1 Concrete Example Zoo. Then write a 3–5 sentence `narrativeArc` describing the SINGLE connected story linking Part I -> Part II -> Finale (the opening mystery/bottleneck, how each part is forced by the previous part\'s obstruction, and the final payoff).\n'+
      '3. Lock Conventions: Explicitly state composition order, variance/orientation conventions, and any textbook page/notation notes in `conventions`.\n'+
      '4. Rosetta Stone Matrix: Build a 4–5 column dictionary (`rosetta`) translating 5–6 core concepts of this lecture across concrete worlds (e.g. Toy/Poset/Geometric world, Algebraic/Linear world, the Running Example, Diagrammatic/Intuitive picture, Next-Level Lift).\n'+
      (rs.length||docs.length?'5. Source Synthesis (`notes`): Later pages only see short excerpts, so write thorough notes (up to '+(docs.length?950:450)+' words) capturing exact theorem/definition order, notation, formulas in \\( ... \\), and page offsets.\n':'')+
      '\nReply with ONLY valid raw JSON matching this exact structure:\n'+
      '{"title":"lecture title","topic":"concise topic","estimatedMinutes":'+minutes+',"pacingRationale":"1 sentence justifying the runtime","conventions":"locked notation & sign/order conventions","runningExample":"1–2 sentences describing the main concrete running example","narrativeArc":"3–5 sentences stating the single connected storyline from Part I to the climax",'+(rs.length||docs.length?'"notes":"thorough source synthesis",':'')+'"rosetta":{"columns":["Concept","World 1","World 2","Running Example","Diagram / Lift"],"rows":[["Core Object","...","...","...","..."]]},"parts":[{"group":"Part I: Foundations","code":"1.1","title":"1.1 — Motivation, Naive Failure & Example Zoo","summary":"specific definitions, examples, and boundary checks covered in this subsection"}]}';

    // When running on local Antigravity server, dispatch as a semi-persistent background job on the side!
    if(LOCAL_AGY){
      const versionGroup=rawVerGroup||roadmapNodeId||('vg_'+uid());
      const siblings=(LIB||[]).filter(x=>(x.versionGroup||x.roadmapNodeId||x.studioSlug||x.id)===versionGroup);
      const maxVer=siblings.reduce((m,x)=>Math.max(m,+(x.versionNumber||1)),0);
      const versionNumber=siblings.length?maxVer+1:1;
      const imgsB64=[];
      for(const b of rs){
        if(!b)continue;
        try{imgsB64.push({mime:b.type||'image/jpeg',data:await b64(b)})}catch(e){}
      }
      const p1Style=pedMemBlock(usePedMem)+(researchMode?'\nResearch Co-Exploration Mode: frame Page 1 to test 1D/2D toy specializations and sharpen the exact obstruction.':'');
      const r=await fetch('/api/jobs/generate',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          lectureId:uid(),topic:topic||'',bg,topics,lang,minutes,autoDur,usePedMem,researchMode,
          roadmapNodeId,versionGroup,versionNumber,versionNote:verNote||(versionNumber>1?'Version '+versionNumber:''),
          mBuild,mTeach,effort,refText:clip(docs.map(d=>'=== '+d.name+' ===\n'+d.text).join('\n\n'),60000),
          refNames:docs.map(d=>d.name),composePrompt,page1PromptTemplate:p1Style,images:imgsB64
        })
      });
      if(!r.ok)throw new Error('HTTP '+r.status);
      const job=await r.json();
      $('#linkedNodeId').value='';$('#verGroup').value='';$('#verNote').value='';$('#resModeChk').checked=false;
      clearRefs();busy=null;setBusy(false);
      status('Generating "'+clip(latexToUnicode(job.title),40)+'" in the background — safe to browse or reload!',false);
      if(typeof pollJobs==='function')pollJobs();
      return;
    }

    const o=await ask(composePrompt,Object.assign({...modelOpts(mBuild,effort||'high'),signal:ctl.signal},rs.length?{images:rs}:{}),true);
    if(!o||!Array.isArray(o.parts)||!o.parts.length)throw{code:'invalid_json'};
    const finalMinutes=autoDur&&Number.isFinite(+o.estimatedMinutes)&&+o.estimatedMinutes>=15?Math.min(480,Math.max(15,Math.round(+o.estimatedMinutes))):minutes;
    const versionGroup=rawVerGroup||roadmapNodeId||('vg_'+uid());
    const siblings=(LIB||[]).filter(x=>(x.versionGroup||x.roadmapNodeId||x.studioSlug||x.id)===versionGroup);
    const maxVer=siblings.reduce((m,x)=>Math.max(m,+(x.versionNumber||1)),0);
    const versionNumber=siblings.length?maxVer+1:1;
    lec={id:uid(),topic:topic||clip(String(o.topic||o.title||''),300),usePedMem,researchMode,roadmapNodeId,versionGroup,versionNumber,versionNote:verNote||(versionNumber>1?'Version '+versionNumber:''),conventions:clip(String(o.conventions||''),800),runningExample:clip(String(o.runningExample||''),800),narrativeArc:clip(String(o.narrativeArc||''),1400),rosetta:o.rosetta&&Array.isArray(o.rosetta.columns)&&Array.isArray(o.rosetta.rows)?o.rosetta:null,refNotes:rs.length||docs.length?clip(String(o.notes||''),12000):'',refText:clip(docs.map(d=>'=== '+d.name+' ===\n'+d.text).join('\n\n'),60000),refNames:docs.map(d=>d.name),bg,topics,minutes:finalMinutes,pacingRationale:clip(String(o.pacingRationale||''),300),lang,mBuild,mTeach,effort,title:clip(String(o.title||topic),140),outline:{parts:o.parts.slice(0,28).map((x,idx)=>({group:clip(String(x&&x.group||''),120),code:clip(String(x&&x.code||(idx+1)),12),title:clip(String(x&&x.title||''),140),summary:clip(String(x&&x.summary||''),450)}))},pages:[],done:false,created:Date.now()};
    $('#linkedNodeId').value='';$('#verGroup').value='';$('#verNote').value='';$('#resModeChk').checked=false;
  }catch(e){if(busy!==op)return;busy=null;setBusy(false);status(e&&e.code==='cancelled'?'':errMsg(e),false);return}
  if(busy!==op)return;
  busy=null;setBusy(false);openUI();await send('first');clearRefs();
}

/* ---------- region selection -> chat ---------- */
function takeSel(i,r){
  if(chatSel&&chatSel.url&&!chatSel.used)URL.revokeObjectURL(chatSel.url);
  const h=P[i].sh.offsetHeight||1,sel={i,blob:null,url:null,a:Math.round(100*r.y/h),b:Math.round(100*(r.y+r.h)/h)};chatSel=sel;
  sel.ready=(async()=>{let c=null,k=2;try{c=await snap(i,k)}catch(e){k=SC;c=wireSnap(i)}
    const cc=document.createElement('canvas');cc.width=Math.round(r.w*k);cc.height=Math.round(r.h*k);
    const g=cc.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,cc.width,cc.height);g.drawImage(c,-Math.round(r.x*k),-Math.round(r.y*k));
    sel.blob=await toBlob(cc);sel.url=URL.createObjectURL(sel.blob);if(chatSel===sel)showSel()})();
  setTool(prevTool||'hand');showSel();toggleChat(true);
}
function showSel(){const ch=$('#selChip');if(!chatSel){ch.hidden=true;return}ch.hidden=false;if(chatSel.url)$('#selImg').src=chatSel.url;else $('#selImg').removeAttribute('src');$('#selTxt').textContent='Asking about selected region on page '+(chatSel.i+1);$('#cq').placeholder='What would you like to ask about this region? (Enter to send)'}
function dropSel(){if(chatSel&&!chatSel.used)URL.revokeObjectURL(chatSel.url);chatSel=null;$('#selChip').hidden=true;$('#cq').placeholder='Ask about what you are reading… (Enter to send, Shift+Enter for newline)'}

/* ---------- side chat ---------- */
let chatOp=null,attach=false;
const SUGG=['Explain the intuition here in plain terms','Give a concrete topological / 2-Vect example','How does this connect to the previous part?','Check what I wrote on this page'];
function chatQs(){return(lec.chat||[]).filter(m=>m.role==='user').slice(-5).map(m=>'- (while on page '+m.page+') '+clip(m.content,300)).join('\n')}
function visiblePage(){const vr=viewer.getBoundingClientRect(),y=vr.top+viewer.clientHeight/3;let best=P.length-1;P.forEach((p,i)=>{const r=p.pw.getBoundingClientRect();if(r.top<=y&&r.bottom>=y)best=i});return Math.max(0,best)}
function chatCtx(){
  if(!lec||!P.length)return;
  const vp=visiblePage();
  $('#chCtx').textContent='Viewing page '+(vp+1)+(attach?' · Page snapshot attached':'');
  if(typeof updateDeliverBar==='function')updateDeliverBar();
  if(typeof scheduleBeatPrefetch==='function')scheduleBeatPrefetch();
}
let ctxT=null;viewer.addEventListener('scroll',()=>{if(!document.body.classList.contains('chat-open')||ctxT)return;ctxT=setTimeout(()=>{ctxT=null;chatCtx()},200)},{passive:true});
const PERSONAS={
  neutral:{label:'Neutral',hint:'rigorous · direct',prompt:''},
  socratic:{label:'Socratic',hint:'guided discovery · probing questions',prompt:'\n\nPERSONA (MANDATORY): Adopt a warm, rigorous Socratic teaching style. Guide the student toward key insights with crisp leading questions and immediate concrete verification, while never leaving definitions or proofs vague.'},
  copilot:{label:'Co-Pilot',hint:'playful · high-energy · supportive',prompt:'\n\nPERSONA (MANDATORY): Adopt a playful, high-energy, teasing-yet-supportive study co-pilot persona. Celebrate clean derivations and breakthroughs with dry wit when it fits naturally, while keeping every mathematical definition, type signature, and proof step 100% exact.'},
  mentor:{label:'Mentor',hint:'composed · dry wit',prompt:'\n\nPERSONA (MANDATORY): Adopt the persona of a composed, dignified, dry-witted mentor. Keep explanations impeccably structured, calm, encouraging, and mathematically exact.'},
  drill:{label:'Drill Coach',hint:'terse · tactical drill',prompt:'\n\nPERSONA (MANDATORY): Adopt a terse, no-nonsense tactical drill coach persona. Keep explanations punchy, disciplined, and mercilessly clear about hypotheses, edge cases, and proof steps.'}
};
let curPersona='neutral';
try{const p=localStorage.getItem('lecpad:persona');if(PERSONAS[p])curPersona=p}catch(e){}
function applyPersona(p,init){
  curPersona=PERSONAS[p]?p:'neutral';
  const sel=$('#chatPersona'),h=$('#personaHint');
  if(sel)sel.value=curPersona;
  if(h)h.textContent=PERSONAS[curPersona].hint;
  try{localStorage.setItem('lecpad:persona',curPersona)}catch(e){}
  if(!init&&lec){
    if(typeof abortBeatPrefetch==='function')abortBeatPrefetch();
    if(typeof refreshBeatIndex==='function')refreshBeatIndex();
  }
}
applyPersona(curPersona,true);
if($('#chatPersona'))$('#chatPersona').onchange=e=>applyPersona(e.target.value);

function renderChatCollapsible(md){
  return{html:mdRender(md),hasSec:false};
}

function renderChat(){
  const isBk=isBook();
  $('#chatHead b').textContent=isBk?'Document Chat':(lec&&lec.studioSlug?'Live Conductor':'Tutor & Seminar Chat');
  const dbar=$('#deliverBar');
  if(dbar){
    dbar.hidden=isBk||!lec;
    const db=$('#deliverBtn');
    if(db)db.textContent=(lec&&lec.studioSlug)?'🎙️ Deliver Slide':'🎙️ Walk Through Page';
  }
  const scEl=$('#chatScope');
  if(scEl){
    if(isBk&&lec&&lec.roadmapScope){scEl.hidden=false;scEl.innerHTML='<b>🗺️ Roadmap Scope & Skip Guide</b>'+renderInlineMath(lec.roadmapScope);typeset(scEl)}
    else scEl.hidden=true;
  }
  const box=$('#msgs'),ch=lec&&lec.chat||[];
  if(!ch.length){
    const ban=isBk
      ?'┌───[ DOC READER // TUTOR ]───┐\n│  snip (S) · ask · verify    │\n└─────────────────────────────┘'
      :(lec&&lec.studioSlug
        ?'┌───[ LIVE CONDUCTOR // BOARD ]───┐\n│  [Deliver Slide] · [Diff Ex]    │\n└─────────────────────────────────┘'
        :'┌───[ SEMINAR CO-PILOT ]───┐\n│  ask · snip (S) · pin    │\n└──────────────────────────┘');
    const intro=isBk
      ?'Ask anything about this PDF. The tutor receives the current page text, Roadmap scope notes, and—when you snip a region (S) or toggle the camera—a visual snapshot.'
      :(lec&&lec.studioSlug
        ?'This synced LaTeX studio is a chalkboard! Click <b>🎙️ Deliver Slide</b> above for a topic-by-topic walkthrough from <code>lecture_plan.md</code>, or pick a teaching persona above.'
        :'Your live seminar partner is open beside the page. Ask for alternative intuitions, topological / 2-Vect examples, or step-by-step proof tours—and pin any great reply directly onto the page!');
    box.innerHTML='<div class="ch-empty"><pre class="ascii-ban">'+esc(ban)+'</pre><p class="mut">'+intro+'</p><div class="sugg">'+SUGG.map(q=>'<button type="button" data-q="'+esc(q)+'">'+esc(q)+'</button>').join('')+'</div></div>';
    return;
  }
  box.innerHTML=ch.map((m,idx)=>{
    if(m.role==='user')return '<div class="msg u">'+(m.sel&&SELIMG.get(m)?'<img class="selthumb" alt="Selected region" src="'+SELIMG.get(m)+'">':'')+esc(m.content)+'<small>Page '+esc(m.page)+(m.sel?' · Selected region':'')+'</small></div>';
    if(m.err)return '<div class="msg err">'+esc(m.content)+'</div>';
    const pTag=(m.persona&&m.persona!=='neutral'&&PERSONAS[m.persona])?'<div class="p-tag">'+esc(PERSONAS[m.persona].label)+'</div>':'';
    const cTag=m.beatTag?'<span class="c-tag">'+esc(m.beatTag)+'</span>':'';
    const hdr=(pTag||cTag)?'<div style="margin-bottom:4px">'+pTag+cTag+'</div>':'';
    const ren=m.content?renderChatCollapsible(m.content):{html:'<p class="mut">Thinking…</p>',hasSec:false};
    const acts=(m.content&&(ren.hasSec||!isBk))?'<div class="msg-acts">'+(ren.hasSec?'<button type="button" data-togglesec="1" title="Expand or collapse all topic sections in this reply">📂 Expand All</button>':'')+(!isBk?'<button type="button" data-pinmsg="'+idx+'" title="Insert this explanation directly onto the current lecture page">📌 Pin to Page</button><button type="button" data-sbmsg="'+idx+'" title="Promote this explanation into a dedicated Clarification Side-Board page">➕ Side-Board</button>':'')+'</div>':'';
    return '<div class="msg a">'+hdr+ren.html+acts+'</div>';
  }).join('');
  box.querySelectorAll('.msg.a').forEach(setDirs);box.querySelectorAll('.msg.u').forEach(e=>{const d=dirOf(e.firstChild&&e.firstChild.nodeType===3?e.textContent:[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join(' '));if(d)e.dir=d});
  typeset(box);hydrateTikzSlots(box);box.scrollTop=box.scrollHeight;
}
function chatRules(){
  const pBlock=(PERSONAS[curPersona]&&PERSONAS[curPersona].prompt)||'';
  const fmtHint='\n- Write clear, cohesive explanations directly in the chat stream (no unnecessary multi-section splitting).';
  if(isBook())return 'You are an expert mathematical tutor in a side chat next to a PDF the student is reading: "'+lec.title+'" ('+lec.n+' pages). Answer clearly, rigorously, and concisely in English (unless asked in another language). Declare ambient categories and functor type signatures explicitly. Base answers on the shown page text and explicitly note when adding external background knowledge.'+(lec.roadmapScope?'\n\nROADMAP SCOPE FOR THIS PDF:\n'+lec.roadmapScope:'')+pedMemCompact(true)+fmtHint+'\n- Math in LaTeX: inline \\( ... \\), display \\[ ... \\]. Never use $ signs. Markdown only, no HTML.\n- Correct plain calculation/sign slips directly.'+pBlock;
  const lang=lec.lang==='he'?'Hebrew':lec.lang==='ru'?'Russian':'English';
  if(lec.blankMode){
    return 'You are conducting an interactive **Blank Lecture** (on-the-spot Q&A lecture studio) in '+lang+' (unless asked in another language). For EVERY substantive question the student asks:\n'+
      '1. First, give a clear, rigorous, well-structured conversational explanation in the chat (using `### Topic` headings if multi-part).\n'+
      '2. Then, at the end of your reply, emit a self-contained monograph slide wrapped in `<slide>` and `</slide>` tags that summarizes the concept, definitions, type signatures, worked example, or proof cleanly on the board! Start the slide with `## <Concise Slide Title>` and use callouts (`:::cast`, `:::def`, `:::thm`, `:::proof`, `:::ex`, `:::boundary`, `:::diagram`, `:::check`) as appropriate.\n'+
      '- Math in LaTeX: inline \\( ... \\), display \\[ ... \\]. Never use $ signs.\n'+
      pedMemCompact(lec.usePedMem!==false)+
      '\nSlides created so far: '+(lec.pages||[]).filter(p=>!p.isWelcome).map((pg,k)=>(k+1)+'. '+((pg.md.match(/^#{1,3}\s+(.+)$/m)||[])[1]||'Slide '+(k+1))).join('; ')+pBlock;
  }
  return 'You are the tutor in a side chat next to an interactive lecture. Answer clearly, rigorously, and concisely in '+lang+' (unless asked in another language). Declare ambient categories and functor type signatures explicitly.'+fmtHint+'\n- Math in LaTeX: inline \\( ... \\), display \\[ ... \\]. Never use $ signs. Markdown only, no HTML.\n- Focus on what they asked without rewriting the whole page. Correct plain calculation slips directly.\n- SELECTIVE NEXT-PAGE STEERING (OPTIONAL): The next-page authoring agent does NOT read this chat automatically. After answering the student, decide whether the next-page author genuinely needs to know something from this exchange (e.g., an unresolved conceptual snag, a specific example/angle the student wants on the next page, or a pacing change). If YES, append a concise 1–2 sentence directive at the very end wrapped in `<next_page_note>...</next_page_note>`. If the question is already fully resolved here or routine Q&A, emit NO `<next_page_note>` tag.\n- ON-THE-SPOT SLIDE CREATION: If the student asks for a substantial new example, a full proof detour, or an explanation that genuinely belongs on the board as its own reference slide, you MAY optionally append a clean monograph slide at the very end of your reply wrapped in `<slide>` and `</slide>` tags (starting with `## <Concise Slide Title>` and using callouts like `:::cast`, `:::def`, `:::thm`, `:::proof`, `:::ex`, `:::boundary`, `:::diagram`). For quick clarifications, just reply in chat without `<slide>`.\n'+pedMemCompact(lec.usePedMem!==false)+'\nLECTURE\nTopic: '+lec.topic+(lec.conventions?'\nLocked Conventions: '+lec.conventions:'')+(lec.refNotes?'\nReference synthesis: '+clip(lec.refNotes,2200):'')+'\nOutline:\n'+lec.outline.parts.map((x,k)=>(k+1)+'. '+x.title+' — '+x.summary).join('\n')+'\nPages so far: '+lec.pages.map((pg,k)=>(k+1)+'. '+((pg.md.match(/^#{1,3}\s+(.+)$/m)||[])[1]||'')).join('; ')+pBlock;
}
const CHAT_CONV_IDS=new Map(); // `${lecId}:${persona}:${model}` -> agy conversation_id for --resume prompt caching
function setChatBusy(b){$('#cqBtn').textContent=b?'Stop':'Send';$('#cqBtn').classList.toggle('pri',!b)}
async function chatSend(q,opts={}){
  q=(q||'').trim();if(!q&&chatSel)q='Explain the region I selected step by step.';if(!q||!lec||chatOp)return;
  if(typeof abortBeatPrefetch==='function')abortBeatPrefetch();
  await sampleP;if(!sample){status('Antigravity connection is unavailable.',false);return}
  if(!caps.probed)await ensureProbe();
  const sel=chatSel,L0=lec,pi=sel?sel.i:visiblePage(),page=isBook()?{md:'',part:0}:lec.pages[pi];if(!page)return;
  lec.chat=lec.chat||[];
  const hist=lec.chat.filter(m=>!m.err&&m.content.trim()).slice(-16);
  const um={role:'user',content:q,page:pi+1};if(sel){um.sel=1;sel.used=true;chatSel=null;dropSel();if(sel.url)SELIMG.set(um,sel.url);else sel.ready.then(()=>{SELIMG.set(um,sel.url);if(lec===L0)renderChat()})}lec.chat.push(um);
  const am={role:'assistant',content:'',persona:curPersona};lec.chat.push(am);
  $('#cq').value='';renderChat();
  const el=$('#msgs').lastElementChild,op={done:false},ctl=new AbortController();chatOp=op;setChatBusy(true);
  const fin=err=>{if(op.done)return;op.done=true;ctl.abort();if(chatOp===op)chatOp=null;setChatBusy(false);
    if(err&&!am.content.trim()){if(err.code==='cancelled'){L0.chat.pop()}else{am.content=errMsg(err);am.err=true}}
    else if(!err&&am.content.trim()){
      if(!isBook()){
        const nm=am.content.match(/<next_page_note>([\s\S]*?)<\/next_page_note>/i);
        if(nm&&nm[1].trim()){
          const brief=nm[1].trim();
          am.content=am.content.replace(/<next_page_note>[\s\S]*?<\/next_page_note>/i,'').trim();
          L0.nextPageBriefs=(L0.nextPageBriefs||[]).concat([brief]).slice(-3);
          am.beatTag=(am.beatTag?am.beatTag+' · ':'')+'→ noted for next page';
          if(lec===L0&&!L0.blankMode&&!L0.done&&L0.ahead!==false&&pf){
            stopPrefetch();
            setTimeout(()=>{if(lec===L0&&!busy)startPrefetch()},300);
          }
        }
        const sm=am.content.match(/<slide>([\s\S]*?)<\/slide>/i);
        if(sm&&sm[1].trim()){
          const slideMd=sm[1].trim();
          am.content=am.content.replace(/<slide>[\s\S]*?<\/slide>/i,'').trim()||'Generated a new slide on the board for your question!';
          const slideTitle=((slideMd.match(/^#{1,3}\s+(.+)$/m)||[])[1]||clip(q,64)).replace(/\*\*/g,'').trim();
          let insIdx=L0.pages.length;
          if(L0.blankMode){
            if(L0.pages.length===1&&L0.pages[0].isWelcome){L0.pages=[];L0.outline={parts:[]}}
            insIdx=L0.pages.length;
            L0.outline=L0.outline||{parts:[]};
            L0.outline.parts.push({group:'Blank Lecture',code:String(insIdx+1),title:(insIdx+1)+'. '+slideTitle,summary:clip(q,140)});
            L0.pages.push({md:slideMd,fb:'',rt:'',part:insIdx+1});
          }else{
            insIdx=Math.min(L0.pages.length,pi+1);
            const curPart=(L0.pages[pi]&&L0.pages[pi].part)||1;
            L0.pages.splice(insIdx,0,{md:slideMd,fb:'',rt:'',part:curPart,kind:'clarify'});
          }
          am.beatTag='📄 Slide '+(insIdx+1)+' added';
          if(lec===L0){
            const oldInk=P.map(p=>({s:p.strokes||[],t:p.texts||[],d:!!p.dirty}));
            if(!L0.blankMode)oldInk.splice(insIdx,0,{s:[],t:[],d:false});
            P.forEach(p=>p.ro&&p.ro.disconnect());docEl.innerHTML='';P=[];
            lec.pages.forEach((_,k)=>makePage(k));
            lec.pages.forEach((_,k)=>{if(oldInk[k]&&P[k]){P[k].strokes=oldInk[k].s;P[k].texts=oldInk[k].t;P[k].dirty=oldInk[k].d;redraw(k);renderTexts(k)}});
            renderToc();relayout();
            if(P[insIdx])P[insIdx].pw.scrollIntoView({behavior:'smooth',block:'start'});
            status('Added Slide '+(insIdx+1)+': "'+clip(latexToUnicode(slideTitle),44)+'"',false);
          }
        }
      }
      if(typeof opts.onDone==='function'){try{opts.onDone(am.content,L0,pi)}catch(e){}}
    }
    L0.chat=L0.chat.slice(-80);if(lec===L0){renderChat();saveCur(L0);if(typeof updateDeliverBar==='function')updateDeliverBar();if(typeof scheduleBeatPrefetch==='function')scheduleBeatPrefetch()}};
  op.stop=()=>fin({code:'cancelled'});
  let imgs=[];
  if(sel&&sel.ready)await sel.ready.catch(()=>{});
  if(sel&&imgLim&&sel.blob)imgs.push(sel.blob);
  if(attach&&imgLim){try{imgs.push(await toBlob(await snap(pi)))}catch(e){try{imgs.push(await toBlob(wireSnap(pi)))}catch(e2){}}}
  if(op.done)return;
  const tb=textsDesc(pi);
  const btx=isBook()?await bookText(pi):'',btn=isBook()&&pi+1<P.length?clip(await bookText(pi+1),1500):'';if(op.done)return;
  const bookPlanEx=isBook()&&lec.studioRefText?refExcerpt(q+' '+clip(btx,300),3500):'';
  const cachedCtx=(!isBook()&&typeof getCachedBeatContext==='function')?getCachedBeatContext(L0,pi):'';
  const ctx=(isBook()?'[The student is reading page '+(pi+1)+' of '+lec.n+'. Text extracted from this page (layout, figures and some math may be lost):\n---\n'+(clip(btx,7000)||'(no extractable text on this page; rely on the image if one is attached)')+'\n---'+(btn?'\nStart of the next page:\n'+btn:'')+(bookPlanEx?'\nRelevant sections from this course\'s SESSION_START.md / lecture_plan.md:\n'+bookPlanEx:''):'[The student is looking at page '+(pi+1)+' (part '+(page.part||1)+'). Its text:\n---\n'+page.md+'\n---')+(page.fb?'\nYour reply printed at its top: '+clip(page.fb,1200):'')+(tb?'\nText boxes they typed on it:\n'+tb:'')+(cachedCtx?'\nCached slide beats for context (already prepared for this slide):\n'+cachedCtx:'')+(sel&&imgLim?'\nThe student SELECTED a region of this page (from about '+sel.a+'% to '+sel.b+'% down the page) and the question is about that region. The first attached image shows exactly the selected region.':'')+(attach&&imgLim?'\nAn image of the whole page as they see it, with their handwriting, is attached'+(sel?' as the second image':'')+'.':'')+(()=>{const ex=refExcerpt(q+' '+(page.md.match(/^#{1,3}\s+(.+)$/m)||[])[1],3000);return ex?'\nMatching excerpts from the documents the student attached:\n'+ex:''})()+']\n\n';
  const chatMod=$('#chatModel').value;
  const convKey=L0.id+':'+curPersona+':'+chatMod;
  const prevConvId=LOCAL_AGY?(CHAT_CONV_IDS.get(convKey)||''):'';
  const turns=prevConvId
    ?[{role:'user',content:ctx+q}]
    :[{role:'user',content:chatRules()},...hist.map(m=>({role:m.role,content:m.content})),{role:'user',content:ctx+q}];
  let t=null;const upd=()=>{if(!t)t=setTimeout(()=>{t=null;if(op.done||lec!==L0)return;const vis=am.content.replace(/<next_page_note>[\s\S]*?(?:<\/next_page_note>|$)/gi,'').trim();el.innerHTML=mdRender(vis);setDirs(el);typeset(el);const b=$('#msgs');b.scrollTop=b.scrollHeight},300)};
  const c0=Date.now(),ct=setInterval(()=>{if(op.done||am.content){clearInterval(ct);return}const k=Math.round((Date.now()-c0)/1000);el.innerHTML='<p class="mut">Thinking… '+k+'s'+(k>=60?' · You can stop and pick a faster chat model above':'')+'</p>'},1000);
  const o={...modelOpts(chatMod,lec.effort||'low'),signal:ctl.signal,cache:false,keepConv:!!LOCAL_AGY,resumeId:prevConvId,onText:({text})=>{if(op.done)return;am.content=text;upd()}};
  if(imgs.length)o.images=imgs;
  ask(turns,o).then(r=>{if(op.done)return;if(r&&r.convId)CHAT_CONV_IDS.set(convKey,r.convId);am.content=r.text;fin(null)}).catch(e=>{if(prevConvId)CHAT_CONV_IDS.delete(convKey);if(op.done)return;if(e&&e.text)am.content=e.text;fin(e)});
}
/* chat size, text size, floating window */
let CL={w:390,fs:15,float:false,x:null,y:null,fw:420,fh:560};try{Object.assign(CL,JSON.parse(localStorage.getItem('lecpad:chat')||'{}'))}catch(e){}
const saveCL=()=>{try{localStorage.setItem('lecpad:chat',JSON.stringify(CL))}catch(e){}};
const chatEl=$('#chat');
function applyCL(){
  CL.w=Math.max(300,Math.min(Math.round(window.innerWidth*.7),CL.w));CL.fs=Math.max(12,Math.min(24,CL.fs));
  document.body.style.setProperty('--chatW',CL.w+'px');chatEl.style.setProperty('--fs',CL.fs+'px');
  document.body.classList.toggle('chat-float',CL.float);$('#popBtn').setAttribute('aria-pressed',CL.float);
  if(CL.float){
    const vw=window.innerWidth,vh=window.innerHeight;CL.fw=Math.min(CL.fw,vw-8);CL.fh=Math.min(CL.fh,vh-8);
    if(CL.x==null){CL.x=24;CL.y=72}
    CL.x=Math.max(4,Math.min(vw-CL.fw-4,CL.x));CL.y=Math.max(4,Math.min(vh-60,CL.y));
    Object.assign(chatEl.style,{left:CL.x+'px',top:CL.y+'px',width:CL.fw+'px',height:CL.fh+'px',right:'auto',bottom:'auto'});
  }else['left','top','width','height','right','bottom'].forEach(k=>chatEl.style[k]='');
}
applyCL();
$('#fsUp').onclick=()=>{CL.fs+=1;applyCL();saveCL()};
$('#fsDn').onclick=()=>{CL.fs-=1;applyCL();saveCL()};
$('#popBtn').onclick=()=>{CL.float=!CL.float;applyCL();saveCL();relayout()};
{const g=$('#chatGrip');let d=null;
 g.addEventListener('pointerdown',e=>{e.preventDefault();g.setPointerCapture(e.pointerId);g.classList.add('on');d={right:chatEl.getBoundingClientRect().right}});
 g.addEventListener('pointermove',e=>{if(!d)return;CL.w=Math.round(d.right-e.clientX);applyCL()});
 const up=()=>{if(!d)return;d=null;g.classList.remove('on');saveCL();relayout()};g.addEventListener('pointerup',up);g.addEventListener('pointercancel',up);
 g.addEventListener('dblclick',()=>{CL.w=390;applyCL();saveCL();relayout()});}
{const h=$('#chatHead');let d=null;
 h.addEventListener('pointerdown',e=>{if(!CL.float||e.target.closest('button,select'))return;e.preventDefault();h.setPointerCapture(e.pointerId);d={x:e.clientX-CL.x,y:e.clientY-CL.y}});
 h.addEventListener('pointermove',e=>{if(!d)return;CL.x=e.clientX-d.x;CL.y=e.clientY-d.y;applyCL()});
 const up=()=>{if(d){d=null;saveCL()}};h.addEventListener('pointerup',up);h.addEventListener('pointercancel',up);}
document.querySelectorAll('.rz').forEach(h=>{let d=null;
  h.addEventListener('pointerdown',e=>{e.preventDefault();e.stopPropagation();h.setPointerCapture(e.pointerId);d={x:e.clientX,y:e.clientY,l:CL.x,w:CL.fw,h:CL.fh}});
  h.addEventListener('pointermove',e=>{if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;
    if(h.dataset.rz==='l'){const w=Math.max(300,d.w-dx);CL.x=d.l+(d.w-w);CL.fw=w}else CL.fw=Math.max(300,d.w+dx);
    CL.fh=Math.max(320,d.h+dy);applyCL()});
  const up=()=>{if(d){d=null;saveCL()}};h.addEventListener('pointerup',up);h.addEventListener('pointercancel',up)});
const chatRO=new ResizeObserver(()=>{if(!CL.float||!document.body.classList.contains('chat-open'))return;const r=chatEl.getBoundingClientRect();if(r.width&&(Math.abs(r.width-CL.fw)>2||Math.abs(r.height-CL.fh)>2)){CL.fw=Math.round(r.width);CL.fh=Math.round(r.height);saveCL()}});chatRO.observe(chatEl);
window.addEventListener('resize',()=>{if(CL.float)applyCL()});
function toggleChat(on){document.body.classList.toggle('chat-open',on);if(on){applyCL();renderChat();chatCtx();setTimeout(()=>$('#cq').focus(),50)}relayout()}
$('#chatBtn').onclick=()=>toggleChat(!document.body.classList.contains('chat-open'));
$('#chatX').onclick=()=>toggleChat(false);
$('#cqBtn').addEventListener('click',()=>{if(chatOp)chatOp.stop();else chatSend($('#cq').value)});
$('#cq').addEventListener('input',e=>{const t=e.target;t.style.height='auto';t.style.height=Math.min(240,t.scrollHeight+3)+'px'});
$('#cq').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!chatOp)chatSend($('#cq').value)}});
$('#msgs').addEventListener('click',e=>{
  const b=e.target.closest('[data-q]');if(b){chatSend(b.dataset.q);return}
  const tsB=e.target.closest('[data-togglesec]');
  if(tsB){
    const msg=tsB.closest('.msg.a');if(!msg)return;
    const secs=[...msg.querySelectorAll('details.ch-sec')];
    const allOpen=secs.every(d=>d.open);
    secs.forEach(d=>d.open=!allOpen);
    tsB.textContent=allOpen?'📂 Expand All':'📁 Collapse All';
    return;
  }
  const pinB=e.target.closest('[data-pinmsg]');
  if(pinB&&lec&&!isBook()){
    const m=lec.chat&&lec.chat[+pinB.dataset.pinmsg];if(!m||!m.content)return;
    const pi=visiblePage(),pg=lec.pages[pi];if(!pg)return;
    pg.pins=pg.pins||[];pg.pins.push(m.content);
    renderPage(pi);store.putLec(lec).catch(saveErr);
    status('Pinned walkthrough onto Page '+(pi+1)+'!',false);return;
  }
  const sbB=e.target.closest('[data-sbmsg]');
  if(sbB&&lec&&!isBook()){
    const m=lec.chat&&lec.chat[+sbB.dataset.sbmsg];if(!m||!m.content)return;
    const pi=visiblePage(),curPg=lec.pages[pi];if(!curPg)return;
    const sbPage={
      md:'## Side-Board Walkthrough (Page '+(pi+1)+')\n\n'+m.content+'\n\n:::check Quick Sanity Check\n1. Summarize the key step from this side-board in your own notation or test it on a toy example.\n:::',
      fb:'',rt:'',part:curPg.part||1,kind:'clarify'
    };
    lec.pages.splice(pi+1,0,sbPage);
    // Rebuild DOM pages cleanly to keep indices synced
    P.forEach(p=>p.ro&&p.ro.disconnect());docEl.innerHTML='';P=[];
    lec.pages.forEach((_,k)=>makePage(k));
    const id=lec.id;
    lec.pages.forEach((_,k)=>store.getInk(id,k).then(v=>{if(v&&lec&&lec.id===id&&P[k]){P[k].strokes=v.s||[];P[k].texts=v.t||[];P[k].dirty=!!v.d;redraw(k);renderTexts(k)}}).catch(()=>{}));
    renderToc();relayout();store.putLec(lec).catch(saveErr);
    if(P[pi+1])P[pi+1].pw.scrollIntoView({behavior:'smooth',block:'start'});
    status('Promoted reply to Clarification Side-Board (Page '+(pi+2)+')!',false);
  }
});
/* ---------- Hybrid Slide Beat Cache & Background Lookahead Prefetch ---------- */
const BEAT_CACHE=new Map();   // key: `${ck}:${page1}:${persona}` -> {beats:[{title,md}], md, model}
const BEAT_CURSOR=new Map();  // key: `${ck}:${page1}:${persona}` -> revealed beat count
let CACHED_PAGES=new Set();   // 1-indexed page numbers cached on disk for current lec + curPersona
let beatPrefetchOn=true;
try{const v=localStorage.getItem('lecpad:beatPrefetch');if(v==='0')beatPrefetchOn=false}catch(e){}
let beatPrefTimer=null,beatPrefCtl=null,beatPrefPage=null,deliveredInSession=false;

function beatCacheKey(L){return((L&&(L.studioSlug||L.id))||'lec').replace(/[^A-Za-z0-9_-]/g,'_').slice(0,75)}
function beatSlotKey(L,pi,p){return beatCacheKey(L)+':'+(pi+1)+':'+(p||curPersona)}

function parseBeats(md){
  const lines=(md||'').split(/\r?\n/);
  const beats=[];let intro=[];let cur=null;
  for(const ln of lines){
    const m=ln.match(/^(#{2,4})\s+(.+?)\s*$/);
    if(m){
      if(cur)beats.push({title:cur.title,md:cur.lines.join('\n').trim()});
      cur={title:m[2].replace(/\*\*/g,'').trim(),lines:[ln]};
    }else if(cur){
      cur.lines.push(ln);
    }else{
      intro.push(ln);
    }
  }
  if(cur)beats.push({title:cur.title,md:cur.lines.join('\n').trim()});
  const introTxt=intro.join('\n').trim();
  if(!beats.length)return[{title:'Walkthrough',md:(md||'').trim()}];
  if(introTxt)beats[0].md=introTxt+'\n\n'+beats[0].md;
  return beats;
}

function getCachedBeatContext(L,pi){
  const entry=BEAT_CACHE.get(beatSlotKey(L,pi,curPersona));
  if(!entry||!entry.md)return'';
  return clip(entry.md,1600);
}

async function fetchBeatCache(L,pi,p){
  const persona=p||curPersona,sk=beatSlotKey(L,pi,persona);
  if(BEAT_CACHE.has(sk))return BEAT_CACHE.get(sk);
  try{
    const r=await fetch('/api/notes_cache/'+encodeURIComponent(beatCacheKey(L))+'/'+(pi+1)+'?persona='+encodeURIComponent(persona));
    if(!r.ok)return null;
    const d=await r.json();
    if(!d.cached||!d.md)return null;
    const entry={md:d.md,beats:Array.isArray(d.beats)&&d.beats.length?d.beats:parseBeats(d.md),model:d.model||''};
    BEAT_CACHE.set(sk,entry);
    if(L===lec&&persona===curPersona)CACHED_PAGES.add(pi+1);
    return entry;
  }catch(e){return null}
}

async function saveBeatCache(L,pi,p,md,model){
  const persona=p||curPersona,sk=beatSlotKey(L,pi,persona);
  const beats=parseBeats(md);
  const entry={md,beats,model:model||''};
  BEAT_CACHE.set(sk,entry);
  if(L===lec&&persona===curPersona)CACHED_PAGES.add(pi+1);
  try{
    await fetch('/api/notes_cache/'+encodeURIComponent(beatCacheKey(L))+'/'+(pi+1)+'?persona='+encodeURIComponent(persona),{
      method:'PUT',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({md,beats,model:model||''})
    });
  }catch(e){}
  return entry;
}

async function refreshBeatIndex(){
  CACHED_PAGES=new Set();
  if(!lec||isBook()){updateDeliverBar();return}
  const L0=lec,p0=curPersona;
  try{
    const r=await fetch('/api/notes_cache/'+encodeURIComponent(beatCacheKey(L0))+'?persona='+encodeURIComponent(p0));
    if(r.ok&&lec===L0&&curPersona===p0){
      const d=await r.json();
      CACHED_PAGES=new Set(d.pages||[]);
    }
  }catch(e){}
  if(lec===L0&&curPersona===p0){updateDeliverBar();scheduleBeatPrefetch()}
}

function updateDeliverBar(){
  const dbar=$('#deliverBar');if(!dbar||!lec||isBook())return;
  const vp=visiblePage(),pnum=vp+1,sk=beatSlotKey(lec,vp,curPersona);
  const cached=CACHED_PAGES.has(pnum)||BEAT_CACHE.has(sk);
  const db=$('#deliverBtn'),rb=$('#regenBeatBtn');
  if(db){
    const base=lec.studioSlug?'Deliver Slide':'Walk Through';
    db.textContent='🎙️ '+base;
  }
  if(rb)rb.hidden=!cached;
}

function beatPromptFor(L,vp){
  const pg=L.pages[vp];
  if(pg&&pg.slideImg){
    return 'Walk me through this slide (Page '+(vp+1)+') clearly and concisely in one cohesive explanation: motivation, key definitions/type signatures, step-by-step crux, and pause before giving away any ? drill answer.';
  }
  return 'Walk me through Page '+(vp+1)+' clearly and concisely in one cohesive explanation: core intuition, key mechanism or proof crux, and any subtle edge case.';
}

async function deliverCurrentSlide(){
  if(!lec||isBook()||chatOp)return;
  const L0=lec,vp=visiblePage(),p0=curPersona;
  const entry=await fetchBeatCache(L0,vp,p0);
  if(entry&&entry.md){
    L0.chat=L0.chat||[];
    L0.chat.push({role:'assistant',content:entry.md,persona:p0});
    L0.chat=L0.chat.slice(-80);
    renderChat();saveCur(L0);updateDeliverBar();
    return;
  }
  const pg=L0.pages[vp],prompt=beatPromptFor(L0,vp);
  const prevAtt=attach;
  if(pg&&pg.slideImg)attach=true;
  const mod=$('#chatModel').value;
  chatSend(prompt,{
    onDone:(txt,L,pi)=>{
      saveBeatCache(L,pi,p0,txt,mod).then(()=>{updateDeliverBar()});
    }
  }).finally(()=>{attach=prevAtt;chatCtx()});
}

async function stepNextBeat(){
  if(!lec||isBook()||chatOp)return;
  const L0=lec,vp=visiblePage(),p0=curPersona,sk=beatSlotKey(L0,vp,p0);
  const entry=await fetchBeatCache(L0,vp,p0);
  if(!entry||!entry.beats.length)return;
  const cur=BEAT_CURSOR.get(sk)||0;
  if(cur>=entry.beats.length){updateDeliverBar();return}
  const b=entry.beats[cur];
  L0.chat=L0.chat||[];
  L0.chat.push({role:'assistant',content:b.md,persona:p0,beatTag:'⚡ Beat '+(cur+1)+'/'+entry.beats.length+' · p.'+(vp+1)});
  BEAT_CURSOR.set(sk,cur+1);
  L0.chat=L0.chat.slice(-80);
  renderChat();saveCur(L0);updateDeliverBar();
}

async function regenCurrentSlideBeats(){
  if(!lec||isBook()||chatOp)return;
  const L0=lec,vp=visiblePage(),p0=curPersona,sk=beatSlotKey(L0,vp,p0);
  BEAT_CACHE.delete(sk);BEAT_CURSOR.delete(sk);CACHED_PAGES.delete(vp+1);
  try{await fetch('/api/notes_cache/'+encodeURIComponent(beatCacheKey(L0))+'/'+(vp+1)+'?persona='+encodeURIComponent(p0),{method:'DELETE'})}catch(e){}
  updateDeliverBar();
  deliverCurrentSlide();
}

function abortBeatPrefetch(){
  if(beatPrefTimer){clearTimeout(beatPrefTimer);beatPrefTimer=null}
  if(beatPrefCtl){beatPrefCtl.abort();beatPrefCtl=null}
  beatPrefPage=null;
  updateDeliverBar();
}

function scheduleBeatPrefetch(){}
async function runBeatPrefetch(){}

if($('#deliverBtn'))$('#deliverBtn').onclick=()=>deliverCurrentSlide();
if($('#regenBeatBtn'))$('#regenBeatBtn').onclick=()=>regenCurrentSlideBeats();
if($('#clearChatBtn'))$('#clearChatBtn').onclick=()=>{
  if(!lec||chatOp)return;
  lec.chat=[];
  CHAT_CONV_IDS.forEach((_,k)=>{if(k.startsWith(lec.id+':'))CHAT_CONV_IDS.delete(k)});
  renderChat();saveCur(lec);
};
$('#altExBtn').onclick=()=>{
  if(!lec||isBook()||chatOp)return;
  chatSend('Give me a concrete alternative example of the main concept on Page '+(visiblePage()+1)+'—matched to my background profile—with an explicit Cast of Characters and zero skipped steps.');
};
docEl.addEventListener('click',e=>{
  const ux=e.target.closest('[data-unpin-p]');
  if(!ux||!lec||isBook())return;
  const pi=+ux.dataset.unpinP,ki=+ux.dataset.unpinK;
  if(lec.pages[pi]&&Array.isArray(lec.pages[pi].pins)){
    lec.pages[pi].pins.splice(ki,1);renderPage(pi);store.putLec(lec).catch(saveErr);
  }
});
$('#attBtn').onclick=()=>{attach=!attach;$('#attBtn').setAttribute('aria-pressed',attach);$('#attTxt').textContent=attach?'Page snapshot attached':'';chatCtx()};
$('#selX').onclick=dropSel;
$('#chatModel').onchange=e=>{if(lec)lec.mChat=e.target.value};
fillModels($('#chatModel'),LOCAL_AGY?'gemini-4-neon-medium':'claude-sonnet-5-5');

/* ---------- diagnostics ---------- */
window.addEventListener('error',e=>{if(/ResizeObserver loop/i.test(String(e.message||'')))return;status('Page error: '+clip(e.message||'',160)+(e.lineno?' ['+(String(e.filename||'').split('/').pop().slice(0,30)||'page')+':'+e.lineno+':'+e.colno+']':''),false)});
window.addEventListener('unhandledrejection',e=>{const r=e.reason;if(r&&r.code==='cancelled')return;status('Page error: '+clip(r&&(r.message||r.code)||String(r),160)+(r&&r.stack?' ['+clip(String(r.stack).split('\n').slice(1,2).join('').trim(),90)+']':''),false)});
async function testConn(){
  status('Testing Antigravity connection…',true);
  await sampleP;
  if(!sample){
    try{
      const hr=await fetch('/api/health',{cache:'no-store'});
      if(hr.ok){const hj=await hr.json();if(hj&&hj.ok){LOCAL_AGY=true;sample=makeLocalSample()}}
    }catch(e){}
  }
  if(!sample){status('Disconnected: launch lecture (or ./start_lecture_pad.sh) and reload.',false);return}
  if(LOCAL_AGY){
    const t0=Date.now();
    try{
      const h=await fetch('/api/health',{cache:'no-store'}).then(r=>r.json());
      const p=await probeOne({model:'gemini-4-neon-low',effort:'low'},60000);
      if(!p.ok){status('Local server reachable, but agy call failed: '+errMsg(p.e),false);return}
      status('Local Antigravity OK ('+((Date.now()-t0)/1000).toFixed(1)+'s) · '+MODELS.length+' models · Vision & Ink: Ready · Pedagogical Memory: '+(h.hasPedagogicalMemory?'Connected':'Off')+'.',false);
    }catch(e){status('Local server diagnostic error: '+errMsg(e),false)}
    return;
  }
  const r=await probe(),f=x=>x.ok?'OK ('+(x.ms/1000).toFixed(1)+'s)':'Failed '+(x.e&&x.e.code?'['+x.e.code+']':'');
  if(!r.base.ok){status('Connection failed: '+errMsg(r.base.e),false);return}
  status('Base: '+f(r.base)+' · Effort: '+f(r.eff)+' · Model selection: '+f(r.mdl)+' · Vision: '+(imgLim?'Available':'Unavailable')+'.',false);
}
$('#testBtn').addEventListener('click',testConn);$('#testBtn2').addEventListener('click',testConn);

