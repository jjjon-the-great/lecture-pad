// Lecture Pad — Settings Modal & Runtime Configuration Bridge
(function(){
  const dlg = $('#cfgDlg');
  const openBtn = $('#cfgBtn');
  if(!dlg || !openBtn) return;

  let curCfg = null;

  const choices = {
    auto:   ['Server default'],
    codex:  ['Codex', 'codex login'],
    grok:   ['Grok Build', 'grok login'],
    agy:    ['Antigravity', 'agy login'],
    claude: ['Claude Code', 'claude auth login'],
    hermes: ['Hermes Agent', 'hermes model'],
  };
  const setupLinks = {
    codex:'https://developers.openai.com/codex/cli/',
    grok:'https://x.ai/cli',
    agy:'https://antigravity.google/docs/cli/',
    claude:'https://code.claude.com/docs/en/quickstart',
    hermes:'https://hermes-agent.nousresearch.com/'
  };
  let selected, drafts, checkId = 0;

  function renderChoices(c){
    const installed = {...c.installed, agy:c.hasAgy};
    $('#agentGrid').replaceChildren();
    const fallback = c.serverDefault ?? (c.provider==='auto' ? c.activeProvider : null);
    for(const [id,[name]] of Object.entries(choices)){
      const label = document.createElement('label');
      const detail = id==='auto' ? (choices[fallback]?.[0] || (fallback==='none'?'Unconfigured':''))
                                : installed[id]===false ? 'Not found' : '';
      const mark = id==='auto' ? icon('server',22)
        : '<img class="agent-mark '+id+'" width="22" height="22" alt="" src="/static/providers/'+id+'.svg">';
      label.innerHTML = mark+'<span>'+name+'</span><em>'+detail+'</em><input type="radio" name="provider" value="'+id+'">';
      const radio=label.querySelector('input');
      radio.checked = id === selected;
      radio.onchange = ()=>selectProvider(id);
      $('#agentGrid').append(label);
    }
  }

  function showModels(){
    const draft = drafts[selected] || {};
    const list = new Set([...(draft.discoveredModels||[]), ...(draft.customModels||[])]);
    if(selected === (curCfg.configuredProvider ?? curCfg.provider)) curCfg.models.forEach(m=>list.add(m[0]));
    if(selected === 'claude') ['sonnet','opus','haiku'].forEach(m=>list.add(m));
    list.delete('cli-default');
    $('#agentModels').replaceChildren(...Array.from(list, id=>new Option(id,id)));
  }

  function selectProvider(p){
    if(selected && selected !== p){
      drafts[selected] = {...drafts[selected], defaultModel:$('#cfgDefModel').value,
        customModels:$('#cfgCustomModels').value.split(',').map(x=>x.trim()).filter(Boolean)};
    }
    selected = p;
    ++checkId;
    const draft = drafts[p] || {};
    $('#cfgDefModel').value = draft.defaultModel || '';
    $('#cfgCustomModels').value = (draft.customModels||[]).map(x=>Array.isArray(x)?x[0]:x).join(', ');
    showModels();
    $('#cfgAgyBox').hidden = p !== 'agy';
    const setup = choices[p]?.[1];
    $('.agent-info').hidden = !setup;
    $('#agentHelp').textContent = setup || '';
    $('#cfgStatusBanner').textContent = !p ? 'Choose a supported provider.' :
      p==='auto' && (curCfg.serverDefault ?? curCfg.activeProvider)==='none' ? 'Choose an installed provider to generate lectures.' : '';
    $('#agentDocs').hidden = !setupLinks[p];
    $('#agentDocs').href = setupLinks[p] || '';
    $('#agentResult').textContent = '';
    $('#agentCheck').hidden = !p || p === 'auto';
    $('#agentCheck').disabled = false;
    $('#agentCheck').textContent = p==='hermes'?'Check CLI':'Check account';
    $('#cfgSaveMsg').textContent = '';
  }

  $('#agentCheck').onclick = async ()=>{
    const id = ++checkId, p = selected;
    const result = $('#agentResult');
    result.textContent = 'Checking the CLI…';
    $('#agentCheck').disabled = true;
    try{
      const r = await fetch('/api/agents/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({provider:p})});
      const data = await r.json();
      if(id !== checkId) return;
      if(!r.ok) throw Error(data.error);
      result.textContent = data.detail;
      if(data.models?.length){
        drafts[p] = {...drafts[p], discoveredModels:data.models};
        showModels();
        result.textContent += ' · '+data.models.length+' models found. Save to update the model menus.';
      }
    }catch(e){
      if(id === checkId) result.textContent = 'Check failed. '+e.message;
    }finally{
      if(id === checkId) $('#agentCheck').disabled = false;
    }
  };

  function applyConfigToUI(c){
    if(!c) return;
    if(activeProvider && activeProvider!==c.activeProvider){
      CHAT_CONV_IDS.clear();
      if(lec) lec.authorConvId='';
    }
    activeProvider=c.activeProvider;
    caps.effort=activeProvider==='agy';
    $('#effort').closest('label').hidden=!caps.effort;
    curCfg = c;
    const appName = c.appName || 'Lecture Pad';
    document.title = appName;
    const bt = $('#brandTitle'); if(bt) bt.textContent = appName;
    const ht = $('#workspaceTitle'); if(ht) ht.textContent = appName;

    const opBtn = $('#opBtn');
    if(opBtn) opBtn.hidden = !c.operatorEnabled;
    $('#operatorLink').hidden=!c.operatorEnabled;
    $('#spWrap').hidden=!c.spotifyClientId;
    if(c.weather?.enabled)updateWeather();else $('#weather').hidden=true;
    const op = $('#opModel');
    if(op && c.operatorModels){
      const previous=op.value;
      op.replaceChildren(...c.operatorModels.map(([id,name])=>new Option(name,id)));
      op.value=c.operatorModels.some(m=>m[0]===previous)?previous:'gemini-4-neon-medium';
    }

    const noAI = $('#noAI');
    if(noAI) noAI.hidden = !!c.ready;

    if(c.activeProvider==='none'){
      MODELS=[['auto','Choose an agent in Settings','default']];
      fillAllModels('auto','auto','auto');
    }else if(Array.isArray(c.models) && c.models.length){
      MODELS = c.models;
      const defId = c.defaultModel || (c.models.find(m=>m[2]==='default') || c.models[0])[0];
      const quickId = (c.models.find(m=>m[2]==='quick') || c.models[0])[0];
      fillAllModels(defId, defId, quickId);
    }
  }

  async function loadConfig(){
    try{
      const r = await fetch('/api/config', {cache:'no-store'});
      if(!r.ok) return null;
      const c = await r.json();
      applyConfigToUI(c);
      return c;
    }catch(e){ return null; }
  }

  function populateForm(c){
    if(!c) return;
    const configured=c.configuredProvider ?? c.provider;
    selected = Object.hasOwn(choices,configured) ? configured : null;
    drafts = {...c.modelProfiles, [selected]:c};
    renderChoices(c);
    $('#cfgAgyBin').value = c.agyBin || '';
    $('#cfgDefModel').value = c.defaultModel || '';
    $('#cfgCustomModels').value = (c.customModels || []).map(x => Array.isArray(x) ? x[0] : x).join(', ');
    $('#cfgAppName').value = c.appName || 'Lecture Pad';
    $('#cfgDocsDir').value = c.documentsDir || '';
    $('#cfgRoadmapPath').value = c.roadmapPath || '';
    $('#cfgStudioDirs').value = (c.studioDirs || []).join('\n');
    $('#cfgSchedDir').value = c.scheduleDir || '';
    $('#cfgSpotifyCid').value = c.spotifyClientId || '';
    const w = c.weather || {};
    $('#cfgWxOn').checked = !!w.enabled;
    $('#cfgWxCity').value = w.city || '';
    $('#cfgWxLat').value = (w.lat !== null && w.lat !== undefined) ? String(w.lat) : '';
    $('#cfgWxLon').value = (w.lon !== null && w.lon !== undefined) ? String(w.lon) : '';
    $('#cfgSaveMsg').textContent = '';
    selectProvider(selected);
  }

  async function openSettings(){
    dlg.hidden = false;
    $('#cfgX').focus();
    $('#cfgSaveBtn').disabled=true;
    const c = await loadConfig();
    if(c){populateForm(c); $('#cfgSaveBtn').disabled=false;}
    else $('#cfgStatusBanner').textContent='Could not load settings. Reopen to retry.';
  }

  function closeSettings(){ ++checkId; dlg.hidden = true; }

  dlg.querySelectorAll('[data-settings-tab]').forEach(button => {
    button.addEventListener('click', () => {
      const tab = button.dataset.settingsTab;
      dlg.querySelector('.settings-content').scrollTop=0;
      dlg.querySelectorAll('[data-settings-tab]').forEach(item => {
        const active = item === button;
        item.classList.toggle('active', active);
        if(active) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
      });
      dlg.querySelectorAll('[data-settings-panel]').forEach(panel => {
        panel.hidden = panel.dataset.settingsPanel !== tab;
      });
    });
  });

  openBtn.addEventListener('click', openSettings);
  const warnBtn = $('#openCfgFromWarn');
  if(warnBtn) warnBtn.addEventListener('click', openSettings);
  $('#cfgX').addEventListener('click', closeSettings);
  $('#cfgCancelBtn').addEventListener('click', closeSettings);
  dlg.addEventListener('click', e => { if(e.target === dlg) closeSettings(); });


  $('#cfgSaveBtn').addEventListener('click', async () => {
    const msg = $('#cfgSaveMsg');
    if(!selected){msg.textContent='Choose an agent first.';return}
    if($('#agentCheck').disabled){msg.textContent='Wait for the account check to finish.';return}
    msg.textContent = 'Saving…';
    const patch = {
      provider: selected,
      discoveredModels: drafts[selected]?.discoveredModels || [],
      agyBin: $('#cfgAgyBin').value.trim(),
      defaultModel: $('#cfgDefModel').value.trim(),
      customModels: $('#cfgCustomModels').value.trim(),
      appName: $('#cfgAppName').value.trim() || 'Lecture Pad',
      documentsDir: $('#cfgDocsDir').value.trim(),
      roadmapPath: $('#cfgRoadmapPath').value.trim(),
      studioDirs: $('#cfgStudioDirs').value.trim(),
      scheduleDir: $('#cfgSchedDir').value.trim(),
      spotifyClientId: $('#cfgSpotifyCid').value.trim(),
      weather: {
        enabled: $('#cfgWxOn').checked,
        city: $('#cfgWxCity').value.trim(),
        lat: $('#cfgWxLat').value.trim() || null,
        lon: $('#cfgWxLon').value.trim() || null,
      },
    };
    try{
      const r = await fetch('/api/config', {
        method: 'PUT',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(patch),
      });
      const j = await r.json();
      if(!r.ok || !j.ok) throw new Error(j.error || ('HTTP ' + r.status));
      applyConfigToUI(j.config);
      populateForm(j.config);
      msg.textContent = 'Saved.';
      if(!lec){renderLib(); renderBooks(); renderRoadmap(); loadTodaySchedule()}

    }catch(err){
      msg.textContent = 'Could not save: ' + (err.message || err);
    }
  });

  window.openLecturePadSettings = openSettings;
  window.refreshBackendConfig = loadConfig;
  loadConfig();
})();
