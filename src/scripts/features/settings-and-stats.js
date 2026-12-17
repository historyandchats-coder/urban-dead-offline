/* User-requested completion patch: configurable simulation, pickup rules,
   bulk dropping, profiles, contact navigation, live statistics and visibility. */
(function () {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const player = () => gameState.player;
  const weightOf = ch => (ch.inventory || []).reduce((sum, it) => sum + (ITEMS_INFO[it.name]?.weight || 1), 0);
  const encPercent = ch => Math.round(weightOf(ch) / 24 * 100);
  const ensureSettings = () => {
    gameState.settings = gameState.settings || {};
    const s = gameState.settings;
    if (s.autoTickDefaultApplied === undefined) {
      // The requested default is automatic simulation ON; subsequent user choices persist.
      s.autoTick = true;
      s.autoTickDefaultApplied = true;
    }
    if (s.autoTickInterval == null) s.autoTickInterval = 12000;
    if (s.stopPickupAtFull == null) s.stopPickupAtFull = false;
    if (s.showCombatRecord == null) s.showCombatRecord = true;
    s.logFilters = s.logFilters || {};
    if (s.logFilters.hideCombat == null) s.logFilters.hideCombat = false;
    player().autoDiscardItems = Array.isArray(player().autoDiscardItems) ? player().autoDiscardItems : [];
  };
  ensureSettings();

  // Settings panel: adjustable timer, encumbrance guard, combat-record visibility,
  // and the per-character keep/discard list.
  const previousSettingsRender = renderSettingsModal;
  renderSettingsModal = function () {
    ensureSettings();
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
    ensureSettings(); gameState.settings[key] = value; saveMasterStore(); renderAll();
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
    ensureSettings();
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

  const statKeys = ['survivorsKilled','zombiesKilled','survivorsKilledAsSurvivor','zombiesKilledAsSurvivor','survivorsKilledAsZombie','zombiesKilledAsZombie','revivesGiven','deaths'];
  const ensureStats = ch => {
    ch.stats = ch.stats || {};
    for (const k of statKeys) if (!Number.isFinite(ch.stats[k])) ch.stats[k]=0;
    return ch.stats;
  };
  const previousAttack = attackNPC;
  attackNPC = function (id, mode) {
    const ch=player(), target=(gameState.npcs||[]).find(n=>n.id===id), before=target?{faction:target.faction,prone:!!target.prone,hp:Number(target.hp||0)}:null;
    const st=ensureStats(ch);
    const wasZombie=!!ch.isZombie;
    const result=previousAttack(id,mode);
    if (!result) return result;

    let key=null;
    if(target&&before&&!before.prone&&before.hp>0&&target.prone){
      if(before.faction==='human')key=wasZombie?'survivorsKilledAsZombie':'survivorsKilledAsSurvivor';
      else if(before.faction==='zombie')key=wasZombie?'zombiesKilledAsZombie':'zombiesKilledAsSurvivor';
    }
    if(key){st[key]++; if(key.startsWith('survivorsKilled'))st.survivorsKilled++; else st.zombiesKilled++;}
    advanceWorldTurn(1, "combat");
    return result;
  };
  const previousUseItem = useItem;
  useItem = function (idx,targetId=null) {
    const ch=player(), it=ch.inventory[idx];
    const target=it&&it.name==='Revivification Syringe' ? (targetId&&targetId!=='self'?gameState.npcs.find(n=>n.id===targetId):gameState.npcs.find(n=>n.x===ch.x&&n.y===ch.y&&n.inside===ch.inside&&n.faction==='zombie'&&n.prone)) : null;
    const wasZombie=!!(target&&target.faction==='zombie'&&target.prone);
    const st=ensureStats(ch), prior=st.revivesGiven;
    const result=previousUseItem(idx,targetId);
    st.revivesGiven=prior+(wasZombie&&target&&target.faction==='human'?1:0);
    saveMasterStore(); return result;
  };
  const previousKillPlayer = killPlayer;
  killPlayer = function (reason) {
    const st=ensureStats(player()), prior=st.deaths;
    const result=previousKillPlayer(reason);
    st.deaths=prior+1; saveMasterStore(); return result;
  };

  // Player and AI profiles share the same classic-style presentation. NPC edits
  // are saved to the current character slot; contact navigation is retained.
  window.saveNPCProfile = function (id) {
    const n=(gameState.npcs||[]).find(x=>x.id===id); if(!n)return;
    const name=document.getElementById('npc-edit-name')?.value.trim();
    if(!name){addLog('A character name cannot be blank.','sys');return;}
    n.name=name;
    n.group=document.getElementById('npc-edit-group')?.value||'';
    n.bio=document.getElementById('npc-edit-bio')?.value||'';
    saveMasterStore(); addLog('AI character profile updated.','sys'); window.inspectNPC(id); renderAll();
  };
  const previousInspectNPC = inspectNPC;
  inspectNPC = function (id) {
    previousInspectNPC(id);
    const n=(gameState.npcs||[]).find(x=>x.id===id), body=document.getElementById('prof-body');
    if(!n||!body)return;
    const title=document.getElementById('prof-title')?.textContent||'';
    if (/Unknown Zombie/.test(title)) return;
    if (window.__profileReturnToContacts) {
      body.insertAdjacentHTML('beforeend','<p><button type="button" onclick="returnToContactsList()">← Back to Contacts</button></p>');
    }
    const st=ensureStats(n);
    body.insertAdjacentHTML('beforeend',
      '<hr style="border-color:#555"><h4>Character details</h4>'+
      '<p><b>Group</b><br><input id="npc-edit-group" value="'+esc(n.group||'')+'" style="width:100%"></p>'+
      '<p><b>Character name</b><br><input id="npc-edit-name" maxlength="48" value="'+esc(n.name)+'" style="width:100%"></p>'+
      '<p><b>Description</b><br><textarea id="npc-edit-bio" maxlength="500" rows="3" style="width:100%">'+esc(n.bio||'')+'</textarea></p>'+
      (gameState.settings.showCombatRecord ? '<h4>Combat record</h4><p>Survivors killed: '+(st.survivorsKilled||0)+'<br>Zombies killed: '+(st.zombiesKilled||0)+'<br>Revives given: '+(st.revivesGiven||0)+'<br>Times died: '+(st.deaths||0)+'</p>' : '')+
      '<button type="button" onclick="saveNPCProfile(\''+esc(id)+'\')">Save AI Profile</button>'
    );
  };
  window.returnToContactsList = function () {
    window.__profileReturnToContacts=false;
    closeModals();
    openModal('modal-contacts');
  };
  const previousContactsRender = renderContactsModal;
  renderContactsModal = function () {
    previousContactsRender();
    const body=document.getElementById('contacts-body'); if(!body)return;
    body.querySelectorAll('.slot-box').forEach(box=>{
      box.style.cursor='pointer';
      box.addEventListener('click',function(ev){
        if(ev.target.closest('button')) return;
        const btn=box.querySelector('button[onclick*="inspectNPC"]');
        const match=btn&&btn.getAttribute('onclick').match(/inspectNPC\('([^']+)'\)/);
        if(match){window.__profileReturnToContacts=true;inspectNPC(match[1]);}
      });
      const btn=box.querySelector('button[onclick*="inspectNPC"]');
      if(btn){btn.textContent='Open Profile';btn.onclick=function(ev){ev.stopPropagation();const m=btn.getAttribute('onclick');const match=m&&m.match(/inspectNPC\('([^']+)'\)/);if(match){window.__profileReturnToContacts=true;inspectNPC(match[1]);}};}
    });
  };

  // Player profile: split combat totals by the faction occupied at the time;
  // the visibility switch hides the whole record without deleting its counters.
  window.inspectPlayerProfile = function () {
    const p=player(), st=ensureStats(p), skills=(p.skills||[]).map(id=>SKILLS_DB.find(x=>x.id===id)?.name||id);
    const category=({Private:'Military',Medic:'Military',Scout:'Military',Doctor:'Science','Lab Tech':'Science',Cop:'Civilian',Firefighter:'Civilian',Consumer:'Civilian',Zombie:'Dead'})[p.charClass]||'Civilian';
    const title=document.getElementById('prof-title'), body=document.getElementById('prof-body'); if(!title||!body)return;
    title.textContent='Profile: '+p.name;
    body.innerHTML='<table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr><td><b>Class:</b></td><td>'+(p.isZombie?'Zombie':esc(category+' ('+p.charClass+')'))+' (Level '+Number(p.level||1)+')</td></tr><tr><td><b>Group:</b></td><td><input id="edit-grp" value="'+esc(p.group||'')+'" style="width:100%"></td></tr><tr><td><b>Total XP:</b></td><td>'+Number(p.totalXp||0)+' XP ('+Number(p.xp||0)+' available)</td></tr><tr><td><b>Skills:</b></td><td>'+esc(skills.join(', ')||'None')+'</td></tr></table>'+
      (gameState.settings.showCombatRecord ? '<h4>Combat record</h4><p><b>As a Survivor</b><br>Survivors killed: '+st.survivorsKilledAsSurvivor+'<br>Zombies killed: '+st.zombiesKilledAsSurvivor+'</p><p><b>As a Zombie</b><br>Survivors killed: '+st.survivorsKilledAsZombie+'<br>Zombies killed: '+st.zombiesKilledAsZombie+'</p><p>Revives given: '+st.revivesGiven+'<br>Times died: '+st.deaths+(p.startedAsZombie?'<br>First died: during the early outbreaks':'')+'</p>' : '<p><i>Combat record hidden in Settings.</i></p>')+
      '<p><b>Character name</b><br><input id="edit-char-name" maxlength="40" value="'+esc(p.name)+'" style="width:100%"></p><p><b>Human appearance</b><br><textarea id="edit-char-bio" maxlength="500" rows="3" style="width:100%">'+esc(p.bio||'')+'</textarea></p><p><b>Zombie appearance</b><br><textarea id="edit-zombie-bio" maxlength="500" rows="3" style="width:100%">'+esc(p.zombieBio||'')+'</textarea></p><button onclick="saveCharacterDescription()">Save Profile</button>';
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

  // Migrate older character slots once, then preserve each slot's later toggle choice.
  const previousSwitchSlot = switchSaveSlot;
  switchSaveSlot = function (...args) {
    const result = previousSwitchSlot(...args);
    ensureSettings(); saveMasterStore();
    restartUrbanAutoTimer();
    return result;
  };

  saveMasterStore();
  renderAll();
})();
