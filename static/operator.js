// Lecture Pad — Persistent Studio Operator Drawer (Survives Ctrl+R, requires agy CLI)
/* ---------- Persistent Studio Operator Drawer (Survives Ctrl+R) ---------- */
(function initOperatorDrawer(){
  const dr=document.createElement('aside');
  dr.id='opDrawer';
  dr.innerHTML=
    '<div id="opResize" title="Drag to resize · Double-click to reset width"></div>'+
    '<div id="opHead">'+
      '<b>⚡ Studio Operator</b>'+
      '<select id="opModeSel" title="Permission Mode">'+
        '<option value="operator">🟢 Content</option>'+
        '<option value="dev">🟠 Dev Mode</option>'+
      '</select>'+
      '<select id="opModel" title="Operator Model"></select>'+
      '<button id="opWide" type="button" title="Toggle wide / normal width">⤢</button>'+
      '<button id="opReset" type="button" title="Start a fresh persistent agy conversation">New</button>'+
      '<button id="opClose" type="button" title="Close (Ctrl+Shift+M)">×</button>'+
    '</div>'+
    '<div id="opMsgs"></div>'+
    '<div class="op-meta"><span id="opStatus">Persistent workspace session · survives Ctrl+R</span><span id="opConvTag"></span></div>'+
    '<form id="opForm">'+
      '<textarea id="opIn" rows="2" placeholder="Ask the Studio Operator — draft blueprints, split/fix pages, update roadmap, or switch to Dev Mode to edit the app…"></textarea>'+
      '<button id="opSend" type="submit">Send</button>'+
    '</form>';
  document.body.appendChild(dr);

  const btn=$('#opBtn'),msgsEl=$('#opMsgs'),modeSel=$('#opModeSel'),modSel=$('#opModel'),inEl=$('#opIn'),sendBtn=$('#opSend'),stEl=$('#opStatus'),convTag=$('#opConvTag'),resEl=$('#opResize'),wideBtn=$('#opWide');
  const OP_W_KEY='arazim_op_width',OP_W_DEF=540,OP_W_MIN=340;
  const maxOpW=()=>Math.max(OP_W_MIN,Math.floor(window.innerWidth*0.94));
  const applyOpW=(px,save=true)=>{
    const w=Math.max(OP_W_MIN,Math.min(maxOpW(),Math.round(px)));
    dr.style.setProperty('--op-w',w+'px');
    if(wideBtn)wideBtn.textContent=(w>=Math.min(820,maxOpW()-40))?'⤡':'⤢';
    if(save)try{localStorage.setItem(OP_W_KEY,String(w))}catch(e){}
    return w;
  };
  {
    let saved=OP_W_DEF;
    try{const v=parseInt(localStorage.getItem(OP_W_KEY)||'',10);if(Number.isFinite(v)&&v>=OP_W_MIN)saved=v}catch(e){}
    applyOpW(saved,false);
  }
  let dragOn=false;
  resEl.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();
    dragOn=true;
    dr.classList.add('resizing');
    document.body.style.userSelect='none';
    resEl.setPointerCapture(e.pointerId);
  });
  resEl.addEventListener('pointermove',e=>{
    if(!dragOn)return;
    applyOpW(window.innerWidth-e.clientX,false);
  });
  const endDrag=e=>{
    if(!dragOn)return;
    dragOn=false;
    dr.classList.remove('resizing');
    document.body.style.userSelect='';
    try{if(e&&e.pointerId!=null)resEl.releasePointerCapture(e.pointerId)}catch(_){}
    applyOpW(dr.getBoundingClientRect().width,true);
  };
  resEl.addEventListener('pointerup',endDrag);
  resEl.addEventListener('pointercancel',endDrag);
  resEl.addEventListener('dblclick',()=>applyOpW(OP_W_DEF,true));
  if(wideBtn)wideBtn.onclick=()=>{
    const cur=dr.getBoundingClientRect().width;
    const wide=Math.min(920,Math.floor(window.innerWidth*0.72));
    applyOpW(cur>=wide-40?OP_W_DEF:wide,true);
  };
  window.addEventListener('resize',()=>{
    const cur=parseInt(dr.style.getPropertyValue('--op-w'),10)||OP_W_DEF;
    applyOpW(cur,false);
  });
  if(MODELS&&MODELS.length)fillModels(modSel,'gemini-4-neon-medium');
  let opSess={convId:'',mode:'operator',model:'gemini-4-neon-medium',effort:'medium',open:false,messages:[]};
  let opBusy=false;

  const syncModeCls=()=>modeSel.classList.toggle('dev',modeSel.value==='dev');
  const setOpen=(v,persist=true)=>{
    opSess.open=!!v;
    dr.classList.toggle('open',opSess.open);
    if(btn)btn.classList.toggle('on',opSess.open);
    if(persist)fetch('/api/operator/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({open:opSess.open})}).catch(()=>{});
    if(opSess.open)setTimeout(()=>inEl.focus(),120);
  };
  const renderOpMsgs=()=>{
    if(!opSess.messages.length){
      msgsEl.innerHTML='<div class="op-msg a"><div style="color:var(--mut);font-size:13px"><b>Studio Operator is docked with local workspace access (via <code>agy</code> CLI).</b><br>Conversation persists on disk across <code>Ctrl+R</code> refreshes.<br><br>Try: <i>"Draft a 3-episode blueprint for my next topic"</i>, <i>"Split the bloated page in my active lecture"</i>, or switch to <b>🟠 Dev Mode</b> to modify <code>Lecture Pad</code> live.</div></div>';
    }else{
      msgsEl.innerHTML=opSess.messages.map(m=>{
        const isU=m.role==='user';
        const chips=(!isU&&Array.isArray(m.tools)&&m.tools.length)?'<div class="op-tools">'+m.tools.map(t=>'<span class="op-tool-chip">⚙ '+esc(t)+'</span>').join('')+'</div>':'';
        const body=isU?esc(m.text||'').replace(/\n/g,'<br>'):mdRender(m.text||'');
        return '<div class="op-msg '+(isU?'u':'a')+'">'+chips+body+'</div>';
      }).join('');
      typeset(msgsEl);
    }
    convTag.textContent=opSess.convId?('id:'+opSess.convId.slice(0,8)):'fresh';
    msgsEl.scrollTop=msgsEl.scrollHeight;
  };

  async function loadOpSession(){
    try{
      const r=await fetch('/api/operator/session');
      if(!r.ok)return;
      opSess=await r.json();
      modeSel.value=opSess.mode==='dev'?'dev':'operator';
      syncModeCls();
      if(opSess.model&&Array.from(modSel.options).some(o=>o.value===opSess.model))modSel.value=opSess.model;
      renderOpMsgs();
      setOpen(!!opSess.open,false);
    }catch(e){}
  }

  if(btn)btn.onclick=()=>setOpen(!opSess.open);
  $('#opClose').onclick=()=>setOpen(false);
  modeSel.onchange=()=>{
    opSess.mode=modeSel.value;syncModeCls();
    fetch('/api/operator/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mode:opSess.mode})}).catch(()=>{});
  };
  modSel.onchange=()=>{
    opSess.model=modSel.value;
    fetch('/api/operator/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:opSess.model})}).catch(()=>{});
  };
  $('#opReset').onclick=async()=>{
    if(opBusy)return;
    const r=await fetch('/api/operator/reset',{method:'POST'});
    if(r.ok){const d=await r.json();opSess=d.session||opSess;renderOpMsgs();stEl.textContent='Started fresh persistent session.'}
  };

  async function sendOp(ev){
    if(ev)ev.preventDefault();
    if(opBusy)return;
    const msg=inEl.value.trim();
    if(!msg)return;
    inEl.value='';
    opBusy=true;sendBtn.disabled=true;
    opSess.messages.push({role:'user',text:msg,mode:modeSel.value,ts:Date.now()});
    const aMsg={role:'assistant',text:'*Thinking…*',tools:[],mode:modeSel.value,ts:Date.now()};
    opSess.messages.push(aMsg);
    renderOpMsgs();
    stEl.textContent='Operator is working…';

    const ctx={
      view:document.body.classList.contains('home')?'Home':'Lecture',
      lectureId:(lec&&lec.id)||'',
      lectureTitle:(lec&&lec.title)||'',
      page:(lec&&lec.pages&&lec.pages.length)?(active+1):0,
      totalPages:(lec&&lec.pages)?lec.pages.length:0
    };
    try{
      const resp=await fetch('/api/operator/chat',{
        method:'POST',
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({message:msg,mode:modeSel.value,model:modSel.value,context:ctx})
      });
      if(!resp.ok)throw new Error('HTTP '+resp.status);
      const reader=resp.body.getReader(),dec=new TextDecoder();
      let buf='',mutated=false;
      while(true){
        const {done,value}=await reader.read();
        if(done)break;
        buf+=dec.decode(value,{stream:true});
        let nl;
        while((nl=buf.indexOf('\n'))>=0){
          const ln=buf.slice(0,nl).trim();buf=buf.slice(nl+1);
          if(!ln)continue;
          let evObj;try{evObj=JSON.parse(ln)}catch(e){continue}
          if(evObj.type==='tool'){
            if(!aMsg.tools.includes(evObj.name))aMsg.tools.push(evObj.name);
            stEl.textContent='⚙ Running '+evObj.name+'…';
            renderOpMsgs();
          }else if(evObj.type==='text'){
            aMsg.text=evObj.text;
            renderOpMsgs();
          }else if(evObj.type==='done'){
            aMsg.text=evObj.text||aMsg.text;
            if(evObj.convId)opSess.convId=evObj.convId;
            if(Array.isArray(evObj.tools))aMsg.tools=evObj.tools;
            mutated=!!evObj.mutated;
            renderOpMsgs();
          }else if(evObj.type==='error'){
            aMsg.text='**Error:** '+(evObj.message||'Operator request failed');
            renderOpMsgs();
          }
        }
      }
      stEl.textContent=mutated?'Done · workspace updated (UI refreshed)':'Session persisted · survives Ctrl+R';
      if(mutated){
        try{renderRoadmap()}catch(e){}
        try{renderLib()}catch(e){}
        try{pollJobs()}catch(e){}
        if(lec&&lec.id&&!document.body.classList.contains('home')){
          const fresh=await store.getLec(lec.id).catch(()=>null);
          if(fresh&&fresh.updated&&fresh.updated!==lec.updated){lec=fresh;openUI()}
        }
      }
    }catch(e){
      aMsg.text='**Connection error:** '+(e&&e.message?e.message:String(e));
      renderOpMsgs();
      stEl.textContent='Error — retry when ready';
    }finally{
      opBusy=false;sendBtn.disabled=false;
    }
  }
  $('#opForm').onsubmit=sendOp;
  inEl.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();sendOp()}});
  window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='m'){e.preventDefault();setOpen(!opSess.open)}});
  loadOpSession();
})();
