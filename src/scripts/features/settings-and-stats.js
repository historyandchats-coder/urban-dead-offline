/* User-requested completion patch: configurable simulation, pickup rules,
   bulk dropping, live statistics and visibility. */
(function () {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const player = () => gameState.player;
  const weightOf = ch => (ch.inventory || []).reduce((sum, it) => sum + (ITEMS_INFO[it.name]?.weight || 1), 0);
  const encPercent = ch => Math.round(weightOf(ch) / 24 * 100);
  // Settings panel: adjustable timer, encumbrance guard, combat-record visibility,
  // and the per-character keep/discard list.
  const previousSettingsRender = renderSettingsModal;
  renderSettingsModal = function () {
    previousSettingsRender();
    const card = document.querySelector('#modal-settings .modal-card');
    if (!card) return;
    let panel = document.getElementById('urban-dead-extra-settings');
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'urban-dead-extra-settings';
      panel.style.cssText = 'margin-top:9px;padding:9px;border:1px solid #777;';
      card.appendChild(panel);
    }
    const interval = autoTurnDelay();
    const itemNames = Object.keys(ITEMS_INFO || {}).filter(n => n !== 'Christmas Tree').sort((a,b)=>a.localeCompare(b));
    const discard = new Set(player().autoDiscardItems || []);
    panel.innerHTML =
      '<b>Additional Gameplay Settings</b>' +
      '<label style="display:block;margin-top:6px"><input type="checkbox" '+(gameState.settings.stopPickupAtFull?'checked':'')+' onchange="setUrbanSetting(\'stopPickupAtFull\',this.checked)"> Stop picking up found items when encumbrance is 100% or higher (a find at 99% is still allowed)</label>' +
      '<label style="display:block;margin-top:6px"><input type="checkbox" '+(gameState.settings.showCombatRecord?'checked':'')+' onchange="setUrbanSetting(\'showCombatRecord\',this.checked)"> Show combat record on character profiles</label>' +
      '<label style="display:block;margin-top:8px"><b>Automatic simulation interval:</b> <input id="urban-tick-interval" type="number" min="1" max="2147483" step="1" value="'+Math.round(interval/1000)+'" style="width:72px"> seconds <button type="button" onclick="applyUrbanTickInterval()">Apply</button></label>' +
      '<p style="font-size:11px;margin:3px 0 7px">Default: 12 seconds. Automatic simulation can be switched on or off above; manual Pass 1 Turn / Pass 5 Turns controls remain available.</p>' +
      '<hr style="border-color:#555"><b>Items to automatically discard when found</b><p style="font-size:11px;margin:3px 0">Leave an item unchecked to keep it. These choices are saved separately for each character.</p>' +
      '<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px;max-height:230px;overflow:auto">' +
      itemNames.map(n=>'<label style="font-weight:normal"><input type="checkbox" '+(discard.has(n)?'checked':'')+' onchange="setAutoDiscard(\''+esc(n)+'\',this.checked)"> '+esc(n)+'</label>').join('') + '</div>';
  };
  window.setUrbanSetting = function (key, value) {
    gameState.settings[key] = value; saveMasterStore(); renderAll();
    if (key === "autoTick") restartUrbanAutoTimer();
  };
  window.applyUrbanTickInterval = function () {
    const input = document.getElementById('urban-tick-interval');
    const seconds = Math.max(1, Math.min(2147483, Math.floor(Number(input?.value) || 12)));
    gameState.settings.autoTickInterval = seconds * 1000;
    saveMasterStore();
    restartUrbanAutoTimer();
    addLog('Automatic world simulation interval set to '+seconds+' second'+(seconds===1?'':'s')+'.','sys');
    renderSettingsModal(); renderAll();
  };

  // Preserve the 99% exception: an item may take encumbrance above 100%;
  // only later pickups are blocked once the pre-pickup weight is already full.
  const previousSearch = searchArea;
  searchArea = function () {
    const ch = player();
    const before = (ch.inventory || []).slice();
    const beforeWeight = weightOf(ch);
    previousSearch();
    const newItems = (ch.inventory || []).filter(it => !before.includes(it));
    if (!newItems.length) return;
    const discardSet = new Set(ch.autoDiscardItems || []);
    const discarded = [], blocked = [];
    for (const item of newItems) {
      const idx = ch.inventory.indexOf(item);
      if (idx < 0) continue;
      if (discardSet.has(item.name)) { ch.inventory.splice(idx,1); discarded.push(item.name); }
      else if (gameState.settings.stopPickupAtFull && beforeWeight >= 24) { ch.inventory.splice(idx,1); blocked.push(item.name); }
    }
    if (discarded.length) addLog('Automatically discarded: '+discarded.join(', ')+'.','sys');
    if (blocked.length) addLog('Pickup blocked: '+blocked.join(', ')+'. Your encumbrance was already 100% or higher.','sys');
    if (discarded.length || blocked.length) { saveMasterStore(); renderAll(); }
  };

  // Bulk drop: select an item once, then choose a quantity or drop every matching copy.
  window.dropSelectedItem = function () {
    const sel = document.getElementById('drop-select');
    if (!sel || sel.value === '') return;
    const idx = Number.parseInt(sel.value,10), chosen = player().inventory[idx];
    if (!chosen) return;
    const qtyInput = document.getElementById('drop-quantity');
    const requested = qtyInput && qtyInput.value.toLowerCase() === 'all' ? Infinity : Math.max(1,Math.floor(Number(qtyInput?.value)||1));
    const same = it => it.name === chosen.name && (chosen.ammo === undefined || it.ammo === chosen.ammo);
    let removed = 0;
    for (let i=player().inventory.length-1;i>=0 && removed<requested;i--) {
      if (same(player().inventory[i])) { player().inventory.splice(i,1); removed++; }
    }
    if (removed) { addLog('You discard '+(removed===1?'the ':'')+chosen.name+(removed>1?' ×'+removed:'')+'.','normal'); saveMasterStore(); renderAll(); }
  };
  window.dropAllSelectedCopies = function () {
    const q = document.getElementById('drop-quantity'); if (q) q.value = 'all';
    window.dropSelectedItem();
  };
  const previousRenderForDrop = renderAll;
  renderAll = function () {
    previousRenderForDrop();
    const sel = document.getElementById('drop-select');
    if (sel && !document.getElementById('drop-quantity')) {
      const row = sel.parentElement;
      if (row) {
        const oldButton = row.querySelector('button[onclick*="dropSelectedItem"]');
        if (oldButton) oldButton.textContent = 'Drop quantity';
        const qty = document.createElement('input'); qty.id='drop-quantity'; qty.type='text'; qty.value='1'; qty.title='Number of matching copies to discard, or type all'; qty.setAttribute('aria-label','Quantity to discard'); qty.style.cssText='width:48px;margin-left:4px';
        const all = document.createElement('button'); all.type='button'; all.textContent='Drop all copies'; all.style.marginLeft='4px'; all.onclick=window.dropAllSelectedCopies;
        row.appendChild(qty); row.appendChild(all);
      }
    }
  };

  // Stats are recalculated from the active save every time the page is opened.
  window.openCityStats = function () {
    const chars=[player(),...(gameState.npcs||[]).filter(n=>!n.idleOut)];
    const standing=chars.filter(c=>!c.prone&&Number(c.hp||0)>0);
    const survivors=standing.filter(c=>c.faction==='human'||(!c.faction&&!c.isZombie));
    const zombies=standing.filter(c=>c.faction==='zombie'||c.isZombie);
    const bodies=chars.filter(c=>!!c.prone||Number(c.hp||0)<=0).length;
    const reviving=chars.filter(c=>!!c.revivifying).length;
    const hunters=standing.filter(c=>!c.isZombie&&c.faction!=='zombie'&&String(c.charClass||c.role||'').toLowerCase().includes('hunter')).length;
    const rotters=standing.filter(c=>(c.faction==='zombie'||c.isZombie)&&(c.skills||[]).includes('brain_rot')).length;
    const suburbs={}; for(const c of standing){const n=getSuburbName(c.x,c.y);suburbs[n]=(suburbs[n]||0)+1;}
    const top=Object.entries(suburbs).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5);
    const pct=n=>standing.length?Math.round(n/standing.length*100):0;
    const trees=Object.values(gameState.blockMods||{}).filter(m=>m&&m.christmasTree&&!m.christmasTreeTaken).length;
    const modal=document.getElementById('modal-city-stats'); if(!modal)return;
    const body=document.getElementById('city-stats-body');
    body.innerHTML='<p>Active Characters: <b>'+chars.length+'</b><br>Standing Survivors: '+survivors.length+' ('+pct(survivors.length)+'%)<br>Standing Zombies: '+zombies.length+' ('+pct(zombies.length)+'%)<br>Dead Bodies: '+bodies+'<br>Revivifying Bodies: '+reviving+'<br>Standing Zombie Hunters: '+hunters+'<br>Standing Brain Rotters: '+rotters+'<br>Christmas Trees: '+trees+'</p><p><small>Counts are recalculated from the currently loaded character slot and its simulated NPCs whenever Stats is opened.</small></p><h4>Most Populated Suburbs:</h4><ol>'+top.map(x=>'<li>'+esc(x[0])+': '+x[1]+'</li>').join('')+'</ol>';
    closeModals(); modal.style.display='block';
  };

  saveMasterStore();
  renderAll();
})();
