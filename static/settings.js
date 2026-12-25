// Lecture Pad — Settings Modal & Runtime Configuration Bridge
(function(){
  const dlg = $('#cfgDlg');
  const openBtn = $('#cfgBtn');
  if(!dlg || !openBtn) return;

  let curCfg = null;

  const choices = {
    auto: ['Automatic', 'Detect on startup', 'Checks Antigravity, Gemini API, then OpenAI-compatible servers. Other agents are opt-in.'],
    codex: ['Codex', 'ChatGPT plan', 'Run codex login and choose ChatGPT. Supports image attachments.'],
    grok: ['Grok Build', 'Cursor / Grok account', 'Run grok login. Uses your Grok Build account for text requests.'],
    agy: ['Antigravity', 'Google account', 'Run agy login. Supports images and continuing conversations.'],
    claude: ['Claude Code', 'Claude plan', 'Run claude auth login and choose your Claude account. Text requests only.'],
    hermes: ['Hermes Agent', 'Hermes profile', 'Run hermes model to choose a provider. Its billing applies, including API fees if configured. One image per request.'],
    gemini: ['Gemini', 'Google API key', 'Uses your Google Gemini API key.'],
    openai: ['OpenAI compatible', 'API or local server', 'Choose an endpoint below.']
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
    for(const grid of [$('#agentGrid'), $('#apiGrid')]) grid.replaceChildren();
    for(const [id,[name,account]] of Object.entries(choices)){
      const label = document.createElement('label');
      const state = installed[id] === undefined ? '' : installed[id] ? 'Installed' : 'Not found';
      label.innerHTML = '<input type="radio" name="provider" value="'+id+'"><div><b>'+name+'</b><small>'+account+'</small></div><em>'+state+'</em>';
      label.firstChild.checked = id === selected;
      label.firstChild.onchange = ()=>selectProvider(id);
      $(['gemini','openai'].includes(id)?'#apiGrid':'#agentGrid').append(label);
    }
  }

  function showModels(){
    const draft = drafts[selected] || {};
    const list = new Set([...(draft.discoveredModels||[]), ...(draft.customModels||[])]);
    if(selected === curCfg.provider) curCfg.models.forEach(m=>list.add(m[0]));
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
    const api = ['openai','gemini'].includes(p);
    $('#apiChoices').open = api;
    $('#cfgGeminiBox').hidden = p !== 'gemini';
    $('#cfgOpenaiBox').hidden = p !== 'openai';
    $('#cfgAgyBox').hidden = p !== 'agy';
    $('#agentTitle').textContent = choices[p][0];
    $('#agentHelp').textContent = choices[p][2];
    $('#agentDocs').hidden = !setupLinks[p];
    $('#agentDocs').href = setupLinks[p] || '';
    $('#agentResult').textContent = '';
    $('#agentCheck').hidden = api || p === 'auto';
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
    const ht = $('#heroTitle'); if(ht) ht.textContent = appName;
    const hk = $('#heroKicker'); if(hk) hk.textContent = (appName.toLowerCase().replace(/\s+/g,'-') + ' · ' + (c.activeProvider || 'setup'));
    const mh = $('#mfHost'); if(mh) mh.textContent = appName.toLowerCase().replace(/\s+/g,'-');
    const ma = $('#mfAgy'); if(ma) ma.textContent = c.ready ? (c.activeProvider + ':configured') : 'setup needed';
    const abt = $('#abBrandTag'); if(abt) abt.textContent = appName.toUpperCase();

    const opBtn = $('#opBtn');
    if(opBtn) opBtn.hidden = !c.operatorEnabled;
    const op = $('#opModel');
    if(op && c.operatorModels){
      const previous=op.value;
      op.replaceChildren(...c.operatorModels.map(([id,name])=>new Option(name,id)));
      op.value=c.operatorModels.some(m=>m[0]===previous)?previous:'gemini-4-neon-medium';
    }

    const noAI = $('#noAI');
    if(noAI) noAI.hidden = !!c.ready;
    const ch = $('#connHint');
    if(ch) ch.innerHTML = c.ready
      ? ('Configured for <b>' + esc(c.statusDetail) + '</b> · Data persisted in <code>data/</code>.')
      : ('⚠️ ' + esc(c.statusDetail));

    if(Array.isArray(c.models) && c.models.length){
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
    $('#cfgStatusBanner').innerHTML = (c.ready ? '<b>Current provider</b> · ' : '<b>Setup needed</b> · ') + esc(c.statusDetail || '');
    selected = Object.hasOwn(choices,c.provider) ? c.provider : 'auto';
    drafts = {...c.modelProfiles, [selected]:c};
    renderChoices(c);
    $('#cfgGeminiKey').value = '';
    $('#cfgGemHint').textContent = c.hasGeminiKey ? ('(saved: ' + c.geminiKeyMasked + ')') : '(not set)';
    $('#cfgOpenaiBase').value = c.openaiBaseUrl || 'https://api.openai.com/v1';
    $('#cfgOpenaiKey').value = '';
    $('#cfgOaiHint').textContent = c.hasOpenaiKey ? ('(saved: ' + c.openaiKeyMasked + ')') : '(not set)';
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
    $('#cfgSaveBtn').disabled=true;
    const c = await loadConfig();
    if(c){populateForm(c); $('#cfgSaveBtn').disabled=false;}
    else $('#cfgStatusBanner').textContent='Could not load settings. Reopen to retry.';
  }

  function closeSettings(){ ++checkId; dlg.hidden = true; }

  openBtn.addEventListener('click', openSettings);
  const warnBtn = $('#openCfgFromWarn');
  if(warnBtn) warnBtn.addEventListener('click', openSettings);
  $('#cfgX').addEventListener('click', closeSettings);
  $('#cfgCancelBtn').addEventListener('click', closeSettings);
  dlg.addEventListener('click', e => { if(e.target === dlg) closeSettings(); });


  dlg.querySelectorAll('[data-oai-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      $('#cfgOpenaiBase').value = btn.dataset.oaiPreset;
    });
  });

  $('#cfgSaveBtn').addEventListener('click', async () => {
    const msg = $('#cfgSaveMsg');
    if($('#agentCheck').disabled){msg.textContent='Wait for the account check to finish.';return}
    msg.textContent = 'Saving…';
    const gemRaw = $('#cfgGeminiKey').value.trim();
    const oaiRaw = $('#cfgOpenaiKey').value.trim();
    const patch = {
      provider: selected,
      discoveredModels: drafts[selected]?.discoveredModels || [],
      geminiApiKey: gemRaw ? gemRaw : '__KEEP__',
      openaiApiKey: oaiRaw ? oaiRaw : '__KEEP__',
      openaiBaseUrl: $('#cfgOpenaiBase').value.trim() || 'https://api.openai.com/v1',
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
      msg.textContent = '✅ Saved!';
      if(typeof loadHome === 'function') loadHome();
      if(typeof loadRoadmap === 'function') loadRoadmap();
    }catch(err){
      msg.textContent = '❌ ' + (err.message || err);
    }
  });

  window.openLecturePadSettings = openSettings;
  window.refreshBackendConfig = loadConfig;
  loadConfig();
})();
