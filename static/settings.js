// Lecture Pad — Settings Modal & Runtime Configuration Bridge
(function(){
  const dlg = $('#cfgDlg');
  const openBtn = $('#cfgBtn');
  if(!dlg || !openBtn) return;

  let curCfg = null;

  function toggleProviderBoxes(){
    const p = $('#cfgProvider').value;
    $('#cfgGeminiBox').style.display = (p === 'gemini' || p === 'auto') ? 'grid' : 'none';
    $('#cfgOpenaiBox').style.display = (p === 'openai' || p === 'auto') ? 'grid' : 'none';
    $('#cfgAgyBox').style.display = (p === 'agy' || p === 'auto') ? 'grid' : 'none';
  }

  function applyConfigToUI(c){
    if(!c) return;
    curCfg = c;
    const appName = c.appName || 'Lecture Pad';
    document.title = appName;
    const bt = $('#brandTitle'); if(bt) bt.textContent = appName;
    const ht = $('#heroTitle'); if(ht) ht.textContent = appName;
    const hk = $('#heroKicker'); if(hk) hk.textContent = (appName.toLowerCase().replace(/\s+/g,'-') + ' · ' + (c.activeProvider || 'setup'));
    const mh = $('#mfHost'); if(mh) mh.textContent = appName.toLowerCase().replace(/\s+/g,'-');
    const ma = $('#mfAgy'); if(ma) ma.textContent = c.ready ? (c.activeProvider + ':ready') : 'setup needed';
    const abt = $('#abBrandTag'); if(abt) abt.textContent = appName.toUpperCase();

    const opBtn = $('#opBtn');
    if(opBtn) opBtn.hidden = !c.operatorEnabled;

    const noAI = $('#noAI');
    if(noAI) noAI.hidden = !!c.ready;
    const ch = $('#connHint');
    if(ch) ch.innerHTML = c.ready
      ? ('Connected via <b>' + esc(c.statusDetail) + '</b> · Data persisted in <code>data/</code>.')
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
    $('#cfgStatusBanner').innerHTML = (c.ready ? '✅ <b>Ready:</b> ' : '⚠️ <b>Setup Needed:</b> ') + esc(c.statusDetail || '');
    $('#cfgProvider').value = c.provider || 'auto';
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
    toggleProviderBoxes();
  }

  async function openSettings(){
    dlg.hidden = false;
    const c = await loadConfig();
    if(c) populateForm(c);
  }

  function closeSettings(){ dlg.hidden = true; }

  openBtn.addEventListener('click', openSettings);
  const warnBtn = $('#openCfgFromWarn');
  if(warnBtn) warnBtn.addEventListener('click', openSettings);
  $('#cfgX').addEventListener('click', closeSettings);
  $('#cfgCancelBtn').addEventListener('click', closeSettings);
  dlg.addEventListener('click', e => { if(e.target === dlg) closeSettings(); });
  $('#cfgProvider').addEventListener('change', toggleProviderBoxes);

  dlg.querySelectorAll('[data-oai-preset]').forEach(btn => {
    btn.addEventListener('click', () => {
      $('#cfgOpenaiBase').value = btn.dataset.oaiPreset;
      $('#cfgProvider').value = 'openai';
      toggleProviderBoxes();
    });
  });

  $('#cfgSaveBtn').addEventListener('click', async () => {
    const msg = $('#cfgSaveMsg');
    msg.textContent = 'Saving…';
    const gemRaw = $('#cfgGeminiKey').value.trim();
    const oaiRaw = $('#cfgOpenaiKey').value.trim();
    const patch = {
      provider: $('#cfgProvider').value,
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
