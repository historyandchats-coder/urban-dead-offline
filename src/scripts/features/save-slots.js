/* =====================================================================
   OFFLINE ENHANCEMENT LAYER — unlimited saves, local map visibility,
   movement/barricade rules, equipment, and character editing.
   ===================================================================== */
(function(){
  const oldRenderAll = renderAll;
  const newId = () => "char_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2,8);
  const allSlotIds = () => Object.keys(masterStore.slots || {}).filter(id => !!masterStore.slots[id]);
  function downloadJSON(data, filename){ const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}); const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download=filename; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1500); }
  function randSuburb(){ return Math.floor(Math.random()*MALTON_SUBURBS.length); }
  function ensureSettings(g){ g.settings=g.settings||{}; if(g.settings.autoTick===undefined)g.settings.autoTick=false; }

  // Migrate legacy numeric slots and ensure each character remains independent.
  if(!masterStore.slots) masterStore.slots={};
  if(!masterStore.activeSlotId || !masterStore.slots[masterStore.activeSlotId]) masterStore.activeSlotId=allSlotIds()[0]||'slot_1';
  allSlotIds().forEach(id=>ensureSettings(masterStore.slots[id]));
  gameState=masterStore.slots[masterStore.activeSlotId] || gameState;

  // Character movement: ordinary survivors can enter/leave up to VSB+2;
  // zombies must reduce all barricades to zero before passing through.
  enterBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y); if(p.prone||p.inside||!b.info.enterable)return;
    if(p.isZombie && b.mod.barricade>0){addLog('The barricades are blocking entry. Smash them down first.','combat');renderAll();return;}
    if(!p.isZombie && b.mod.barricade>=9){addLog('The building is heavily barricaded or worse; you cannot enter.','sys');renderAll();return;}
    if(!spendAP(1))return; p.inside=true; addLog('You enter '+b.name+'.','normal'); advanceWorldTurn(1, "action");
  };
  exitBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y); if(!p.inside)return;
    if(p.isZombie && b.mod.barricade>0){addLog('The barricades block your exit. Smash them down first.','combat');renderAll();return;}
    if(!p.isZombie && b.mod.barricade>=9){addLog('The building is heavily barricaded or worse; you cannot leave through the barricaded doors.','sys');renderAll();return;}
    if(!spendAP(1))return; p.inside=false; addLog('You step outside onto the street.','normal'); advanceWorldTurn(1, "action");
  };
  const baseMovePlayer=movePlayer;
  movePlayer=function(nx,ny){
    const p=gameState.player;
    if(p.inside && !p.isZombie && hasSkill('free_running')){
      const dest=getBlockState(nx,ny);
      if(dest.info.enterable && dest.mod.barricade>=9){addLog('That building is heavily barricaded or worse; you cannot free-run inside.','sys');renderAll();return;}
    }
    baseMovePlayer(nx,ny);
  };
  const baseDismantle=dismantleBarricade;
  dismantleBarricade=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y); if(!p.isZombie){baseDismantle();return;}
    if(b.mod.barricade<=0)return; if(!spendAP(1))return;
    b.mod.barricade=Math.max(0,b.mod.barricade-1); gainXP(1);
    addLog('You smash the barricades ('+BARRICADE_SHORT[b.mod.barricade]+'). (+1 XP)','combat');
    advanceWorldTurn(1, "action");
  };

  // Show people and totals on every visible block; local interior/outdoor lists
  // remain exact in the location panel (same building/street only).
  renderAll=function(){
    oldRenderAll();
    const p=gameState.player, grid=document.getElementById('city-grid-body'); if(!grid)return;
    let idx=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++,idx++){
      const gx=p.x+dx,gy=p.y+dy,td=grid.querySelectorAll('tr')[dy+1]?.children[dx+1]; if(!td||gx<0||gx>99||gy<0||gy>99)continue;
      const humans=gameState.npcs.filter(n=>n.x===gx&&n.y===gy&&n.faction==='human');
      const zeds=gameState.npcs.filter(n=>n.x===gx&&n.y===gy&&n.faction==='zombie');
      const b=getBlockState(gx,gy), title=b.name+(b.cls==='building1'?' [NT]':'');
      const here=dx===0&&dy===0;
      const btn=here?'grid-btn-here':(b.info.enterable?'grid-btn-enter':'grid-btn-move');
      let html='<span class="'+btn+'">'+esc(title)+'</span>';
      if(b.info.enterable && gameState.settings.showCoords)html+='<div class="grid-sub">'+BARRICADE_SHORT[b.mod.barricade]+'</div>';
      if(humans.length||zeds.length){
        html+='<div class="grid-sub">'+(humans.length?humans.length+' survivor'+(humans.length===1?'':'s'):'')+(humans.length&&zeds.length?' | ':'')+(zeds.length?zeds.length+' zombie'+(zeds.length===1?'':'s'):'')+'</div>';
        const visibleHumans=humans.slice(0,4);
        if(visibleHumans.length)html+='<div>'+visibleHumans.map(h=>'<a class="f1" onclick="event.stopPropagation();inspectNPC(\''+esc(h.id)+'\')">'+esc(h.name)+'</a>').join(' ')+'</div>';
        if(humans.length>4)html+='<div class="grid-sub">+'+(humans.length-4)+' more survivors</div>';
      }
      if(gameState.settings.showCoords)html+='<div class="grid-sub">['+gx+','+gy+']</div>';
      td.innerHTML=html;
    }
  };

  // Unlimited save slots with individual deletion and portable backups.
  renderSavesModal=function(){
    const c=document.getElementById('slots-list'); if(!c)return;
    const ids=allSlotIds();
    c.innerHTML=ids.map((id,i)=>{
      const g=masterStore.slots[id],active=id===masterStore.activeSlotId,p=g.player;
      const place=getSuburbName(p.x,p.y)+' ['+p.x+','+p.y+']';
      return '<div class="slot-box '+(active?'cur-slot':'')+'"><div><b>'+(i+1)+'. '+esc(p.name||'Unnamed Survivor')+'</b> — '+(p.isZombie?'Zombie':esc(p.charClass))+', Level '+p.level+' — '+esc(place)+' '+(active?'<span class="hl-good">[ACTIVE]</span>':'')+'</div><div><button onclick="switchSaveSlot(\''+id+'\', '+(i+1)+')">'+(active?'Reload':'Load')+'</button> <button onclick="backupSlot(\''+id+'\')">Backup JSON</button> <button onclick="deleteSaveSlot(\''+id+'\')">Delete</button></div></div>';
    }).join('') || '<p>No character slots yet.</p>';
    const sel=document.getElementById('nc-suburb');
    if(sel && sel.options.length<=1){sel.innerHTML='<option value="random">Random starting suburb</option>'+MALTON_SUBURBS.map((n,i)=>'<option value="'+i+'">'+esc(n)+'</option>').join('');}
  };
  switchSaveSlot=function(id){ if(!masterStore.slots[id])return; saveMasterStore(); masterStore.activeSlotId=id; gameState=masterStore.slots[id]; saveMasterStore(); renderSavesModal(); renderAll(); };
  createNewCharInSlot=function(){
    const name=(document.getElementById('nc-name').value||'').trim()||('Survivor '+String(allSlotIds().length+1).padStart(3,'0'));
    const cls=document.getElementById('nc-class').value,sel=document.getElementById('nc-suburb').value;
    const sub=sel==='random'?randSuburb():Math.max(0,Math.min(99,parseInt(sel,10)||0));
    saveMasterStore(); const id=newId(); masterStore.activeSlotId=id;
    gameState=createFreshGameState(name,name,cls,sub); gameState.player.bio=''; gameState.player.zombieBio='';
    masterStore.slots[id]=gameState; saveMasterStore(); document.getElementById('nc-name').value=''; closeModals(); renderAll(); restartUrbanAutoTimer();
  };
  backupSlot=function(id){const g=masterStore.slots[id];if(g)downloadJSON({format:'MaltonOfflineCharacter',version:2,gameState:g},'malton_'+(g.player.name||'character').replace(/[^a-z0-9_-]/gi,'_')+'.json');};
  deleteSaveSlot=function(id){
    if(!masterStore.slots[id])return; if(allSlotIds().length<=1){alert('Keep at least one character slot.');return;}
    const nm=masterStore.slots[id].player.name||id;if(!confirm('Delete '+nm+' and its saved progress? This cannot be undone unless you backed it up.'))return;
    delete masterStore.slots[id];
    if (masterStore.activeSlotId === id) {
      masterStore.activeSlotId = allSlotIds()[0];
      gameState = masterStore.slots[masterStore.activeSlotId];
      restartUrbanAutoTimer();
    }
    saveMasterStore();renderSavesModal();renderAll();
  };
  exportSaveJSON=function(){backupSlot(masterStore.activeSlotId);};
  importSaveFile=function(event){const file=event.target.files&&event.target.files[0];if(!file)return;const reader=new FileReader();reader.onload=()=>{document.getElementById('save-text').value=String(reader.result||'');importSaveString();event.target.value='';};reader.onerror=()=>alert('Could not read that backup file.');reader.readAsText(file);};
  function readCharacterBackup(raw) {
    const backup = JSON.parse(raw);
    const state = backup?.gameState ?? backup;
    const player = state?.player;
    const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
    const isCoordinate = value => Number.isInteger(value) && value >= 0 && value < 100;

    if (!isRecord(state) || !isRecord(player) || !isRecord(state.blockMods) ||
        !isCoordinate(player.x) || !isCoordinate(player.y) ||
        !Number.isSafeInteger(state.worldTick) || state.worldTick < 0 ||
        !Array.isArray(player.inventory) || !Array.isArray(player.skills) ||
        !Array.isArray(state.npcs)) {
      throw new Error('Incomplete character backup');
    }

    if (!player.inventory.every(item => isRecord(item) && typeof item.name === 'string') ||
        !player.skills.every(skill => typeof skill === 'string') ||
        !state.npcs.every(npc => isRecord(npc) && isCoordinate(npc.x) && isCoordinate(npc.y)) ||
        !Object.values(state.blockMods).every(isRecord) ||
        (state.settings != null && !isRecord(state.settings)) ||
        (state.logs != null && (!Array.isArray(state.logs) || !state.logs.every(isRecord))) ||
        (player.radioFreq != null && !Number.isFinite(player.radioFreq))) {
      throw new Error('Invalid character data');
    }

    state.logs ??= [];
    player.radioFreq ??= 27.45;
    player.name = typeof player.name === 'string' && player.name.trim() ? player.name : 'Imported Character';
    state.slotLabel = player.name;
    ensureSettings(state);
    return state;
  }

  window.importSaveString = function () {
    const raw = document.getElementById('save-text').value.trim();
    if (!raw) return;

    let importedState;
    try {
      importedState = readCharacterBackup(raw);
    } catch {
      alert('That file is not a valid Malton Offline character backup.');
      return;
    }

    const previousState = gameState;
    const id = newId();
    const nextStore = {
      ...masterStore,
      activeSlotId: id,
      slots: { ...masterStore.slots, [id]: importedState }
    };

    // Check that the candidate renders before committing the active slot.
    previewingSaveImport = true;
    let failureMessage = 'That file is not a valid Malton Offline character backup.';
    try {
      gameState = importedState;
      renderAll();

      failureMessage = 'Could not save the imported character. Check that browser storage is available and try again.';
      localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(nextStore));
      masterStore = nextStore;
    } catch {
      gameState = previousState;
      renderAll();
      alert(failureMessage);
      return;
    } finally {
      previewingSaveImport = false;
    }

    closeModals();
    restartUrbanAutoTimer();
  };
  // Self profile editor: unlimited name and description edits, independent per slot.
  inspectPlayerProfile=function(){const p=gameState.player,skills=(p.skills||[]).map(id=>SKILLS_DB.find(x=>x.id===id)?.name||id);
    document.getElementById('prof-title').textContent='Profile: '+p.name;
    document.getElementById('prof-body').innerHTML='<table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr><td><b>Class:</b></td><td>'+(p.isZombie?'Zombie':esc(p.charClass))+' (Level '+p.level+')</td></tr><tr><td><b>Group:</b></td><td><input id="edit-grp" value="'+esc(p.group)+'" style="width:240px"></td></tr><tr><td><b>Total XP:</b></td><td>'+p.totalXp+' XP ('+p.xp+' available)</td></tr><tr><td><b>Skills:</b></td><td>'+esc(skills.join(', ')||'None')+'</td></tr></table><p><b>Character name</b><br><input id="edit-char-name" maxlength="40" value="'+esc(p.name)+'" style="width:100%"></p><p><b>Human appearance</b><br><textarea id="edit-char-bio" maxlength="500" rows="3" style="width:100%">'+esc(p.bio||'')+'</textarea></p><p><b>Zombie appearance</b><br><textarea id="edit-zombie-bio" maxlength="500" rows="3" style="width:100%">'+esc(p.zombieBio||'')+'</textarea></p><button onclick="saveCharacterDescription()">Save Profile</button>';
  };
  saveCharacterDescription=function(){const p=gameState.player;p.name=document.getElementById('edit-char-name').value.trim()||'Survivor';p.group=document.getElementById('edit-grp').value;p.bio=document.getElementById('edit-char-bio').value;p.zombieBio=document.getElementById('edit-zombie-bio').value;gameState.slotLabel=p.name;saveMasterStore();addLog('Character profile updated.','sys');inspectPlayerProfile();renderAll();};

  // Equipment installation and zombie sabotage.
  const baseUseItem=useItem;
  useItem=function(idx,target){
    const p=gameState.player,item=p.inventory[idx],b=getBlockState(p.x,p.y);if(!item){return;}
    if(item.name==='Radio Transceiver'){
      if(!p.inside){addLog('Install the radio transceiver from inside a building.','sys');renderAll();return;}
      if(!spendAP(1))return;b.mod.transceiver=true;p.inventory.splice(idx,1);gainXP(2);addLog('You install a radio transceiver in '+b.name+'. (+2 XP)','radio');saveMasterStore();renderAll();return;
    }
    baseUseItem(idx,target);
  };
  attackInstalledEquipment=function(kind){
    const p=gameState.player,b=getBlockState(p.x,p.y);if(!p.isZombie||!p.inside)return;
    if(kind==='generator'&&!b.mod.generator)return;if(kind==='radio'&&!b.mod.transceiver)return;
    if(!spendAP(1))return;
    if(kind==='generator'){b.mod.generator=false;b.mod.fuel=0;addLog('You smash the installed generator, destroying it.','combat');}
    else{b.mod.transceiver=false;addLog('You tear apart the installed radio transceiver.','combat');}
    gainXP(5);advanceWorldTurn(1, "action");
  };
  // Installed transceivers remain usable after leaving inventory.
  const baseBroadcast=broadcastRadio;
  broadcastRadio=function(){const p=gameState.player,b=getBlockState(p.x,p.y),input=document.getElementById('radio-input');if(!input||!input.value.trim())return;if(!hasSkill('radio_op')){addLog('You need Radio Operation to broadcast.','sys');renderAll();return;}if(!(p.inventory.some(i=>i.name==='Radio Transceiver')||b.mod.transceiver)){addLog('You need an installed or carried radio transceiver.','sys');renderAll();return;}if(!spendAP(1))return;addLog('[Radio '+p.radioFreq.toFixed(2)+' MHz] You broadcast: "'+input.value.trim()+'"','radio');input.value='';renderAll();};
  // Add visible equipment actions to the existing action panel.
  const baseRenderActions=renderAll;
  renderAll=function(){
    baseRenderActions();const p=gameState.player,b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');if(!box)return;
    if(p.inside&&!p.isZombie){
      let extra='';if(!b.mod.generator&&p.inventory.some(i=>i.name==='Portable Generator'))extra+='<button onclick="installGeneratorHere()">Install Generator</button>';
      if(b.mod.generator&&p.inventory.some(i=>i.name==='Fuel Can'))extra+='<button onclick="refuelGeneratorHere()">Refuel Generator</button>';
      if(!b.mod.transceiver&&p.inventory.some(i=>i.name==='Radio Transceiver'))extra+='<button onclick="installRadioHere()">Install Radio Transceiver</button>';
      if(b.mod.transceiver)extra+='<span class="hl-good">Radio transceiver installed</span>';
      if(extra)box.insertAdjacentHTML('beforeend','<div class="action-row">'+extra+'</div>');
    }
    const radioEl=document.getElementById('radio-box');if(radioEl&&!p.isZombie&&(p.inventory.some(i=>i.name==='Radio Transceiver')||b.mod.transceiver)){radioEl.innerHTML='Radio: <b>'+p.radioFreq.toFixed(2)+' MHz</b> <button onclick="tuneRadio()">Retune</button><div style="display:flex;gap:3px;margin-top:3px"><input type="text" id="radio-input" placeholder="Broadcast..." style="flex:1" onkeydown="if(event.key===\'Enter\')broadcastRadio()"><button onclick="broadcastRadio()">Tx</button></div>';}
    if(p.inside&&p.isZombie){let extra='';if(b.mod.generator)extra+='<button onclick="attackInstalledEquipment(\'generator\')">Smash Generator</button>';if(b.mod.transceiver)extra+='<button onclick="attackInstalledEquipment(\'radio\')">Smash Radio Transceiver</button>';if(extra)box.insertAdjacentHTML('beforeend','<div class="action-row">'+extra+'</div>');}
    saveMasterStore();
  };
  installGeneratorHere=function(){const p=gameState.player,b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Portable Generator');if(!p.inside||i<0||b.mod.generator)return;if(!spendAP(1))return;b.mod.generator=true;b.mod.fuel=5;b.mod.lastFuelDay=worldDay();p.inventory.splice(i,1);gainXP(5);addLog('You install a generator with five days of fuel.','heal');renderAll();};
  refuelGeneratorHere=function(){const p=gameState.player,b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Fuel Can');if(!p.inside||i<0||!b.mod.generator)return;if(!spendAP(1))return;b.mod.fuel=Math.min(10,(b.mod.fuel||0)+5);b.mod.lastFuelDay=worldDay();p.inventory.splice(i,1);gainXP(3);addLog('Generator refuelled. Fuel: '+b.mod.fuel+'/10.','heal');renderAll();};
  installRadioHere=function(){const p=gameState.player,b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Radio Transceiver');if(!p.inside||i<0||b.mod.transceiver)return;if(!spendAP(1))return;b.mod.transceiver=true;p.inventory.splice(i,1);gainXP(2);addLog('Radio transceiver installed.','radio');renderAll();};

  // Create initial generic survivor if migrating a brand-new installation.
  if(!masterStore.slots[masterStore.activeSlotId]){const sub=randSuburb();gameState=createFreshGameState('Survivor 001','Survivor 001','Lab Tech',sub);masterStore.slots[masterStore.activeSlotId]=gameState;saveMasterStore();}
  // Ensure settings persist and map selectors are populated.
  if(document.getElementById('nc-suburb'))document.getElementById('nc-suburb').innerHTML='<option value="random">Random starting suburb</option>'+MALTON_SUBURBS.map((n,i)=>'<option value="'+i+'">'+esc(n)+'</option>').join('');
  renderAll();
})();
