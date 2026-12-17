/* Gameplay corrections and persistence polish — December 2026 */
(function(){
  const esc2 = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const known = npc => !!(npc && (npc.faction !== 'zombie' || gameState.player.contacts?.[npc.id] || gameState.player.knownZombies?.[npc.id]));
  const npcLabel = npc => npc.faction === 'zombie' && !known(npc) ? 'Unknown Zombie' : npc.name;
  function revealZombie(npc){
    if(!npc || npc.faction!=='zombie') return;
    gameState.player.knownZombies = gameState.player.knownZombies || {};
    gameState.player.knownZombies[npc.id] = true;
  }

  // Rend Flesh: zombie hand/claw attacks inflict one additional point of damage.
  if(!SKILLS_DB.some(x=>x.id==='rend_flesh')) SKILLS_DB.push({id:'rend_flesh',name:'Rend Flesh',cat:'Zombie',desc:'Hand attacks deal an extra 1 damage.'});
  const priorAttackNPC = attackNPC;
  attackNPC = function(npcId, weaponMode){
    const target=gameState.npcs.find(n=>n.id===npcId);
    if(target && target.faction==='zombie') revealZombie(target);
    return priorAttackNPC(npcId,weaponMode);
  };
  // Keep zombie identities concealed until a permitted reveal event.
  const priorInspectNPC = inspectNPC;
  inspectNPC = function(npcId){
    const npc=gameState.npcs.find(n=>n.id===npcId); if(!npc)return;
    if(npc.faction==='zombie' && !known(npc)){
      document.getElementById('prof-title').textContent='Profile: Unknown Zombie';
      document.getElementById('prof-body').innerHTML='<p>An unidentified zombie. Its name is unknown until you add it to your contacts, scan it with a DNA Extractor, revivify it, or it attacks/interacts with you.</p><button onclick="toggleContact(\''+esc2(npc.id)+'\')">Add to Contacts</button>';
      document.getElementById('modal-profile').style.display='block'; return;
    }
    return priorInspectNPC(npcId);
  };
  const priorToggleContact = toggleContact;
  toggleContact = function(id){
    const npc=gameState.npcs.find(n=>n.id===id);
    if(npc && npc.faction==='zombie') revealZombie(npc);
    return priorToggleContact(id);
  };
  // DNA extraction and revivification are explicit identity-reveal actions.
  const priorUseItem = useItem;
  useItem = function(idx,targetId=null){
    const p=gameState.player, item=p.inventory[idx];
    if(item && item.name==='DNA Extractor'){
      const z=gameState.npcs.find(n=>n.x===p.x&&n.y===p.y&&n.inside===p.inside&&n.faction==='zombie');
      if(z && (p.ap>0 || gameState.settings.infiniteAP)) revealZombie(z);
    }
    if(item && item.name==='Revivification Syringe'){
      const z=targetId && targetId!=='self' ? gameState.npcs.find(n=>n.id===targetId) : gameState.npcs.find(n=>n.x===p.x&&n.y===p.y&&n.inside===p.inside&&n.faction==='zombie');
      if(z) revealZombie(z);
    }
    return priorUseItem(idx,targetId);
  };
  // A zombie that actually claws the player has revealed itself.
  const priorAddLog = addLog;
  addLog = function(message,type){
    if(typeof message==='string' && message.includes('clawed you')){
      const m=message.match(/inspectNPC\('([^']+)'\)/);
      if(m){const n=gameState.npcs.find(x=>x.id===m[1]);if(n)revealZombie(n);}
    }
    return priorAddLog(message,type);
  };

  // Construction is a learned skill; each attempt can fail after spending its AP.
  barricadeBuilding = function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie || !p.inside || !hasSkill('construction')){addLog('You need Construction to build barricades.','sys');renderAll();return;}
    if(b.mod.barricade>=9){addLog('The barricades are already at EHB.','sys');renderAll();return;}
    if(!spendAP(1))return;
    if(Math.random()<0.78){b.mod.barricade++;gainXP(1);addLog('You successfully reinforce the barricades. '+BARRICADE_NAMES[b.mod.barricade]+' (+1 XP)','normal');}
    else addLog('Your attempt to reinforce the barricades fails; the materials do not hold.','sys');
    advanceWorldTurn(1, "action");
  };
  // Both human dismantling and zombie barricade attacks have a failure chance.
  dismantleBarricade = function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(!b.info.enterable || b.mod.barricade<=0)return;
    if(p.isZombie && b.mod.barricade===1 && !hasSkill('memories_life')){addLog('These are closed doors, not barricades. You need Memories of Life to open them.','sys');renderAll();return;}
    if(!spendAP(1))return;
    const crowbar=p.inventory.some(i=>i.name==='Crowbar');
    const chance=p.isZombie?0.72:(crowbar?0.82:0.62);
    if(Math.random()<chance){
      b.mod.barricade=Math.max(0,b.mod.barricade-1);
      if(p.isZombie)gainXP(1);
      addLog((p.isZombie?'You claw and smash at the barricades. ':'You manage to dismantle part of the barricade. ')+BARRICADE_NAMES[b.mod.barricade]+(p.isZombie?' (+1 XP)':''),'combat');
    }else addLog(p.isZombie?'You claw at the barricades, but they hold firm.':'You struggle with the barricades, but fail to shift them.','normal');
    advanceWorldTurn(1, "action");
  };
  // Closed doors (level 1) require Memories of Life for zombies; actual barricades must be smashed.
  enterBuilding = function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.prone||p.inside||!b.info.enterable)return;
    if(p.isZombie){
      if(b.mod.barricade===1&&!hasSkill('memories_life')){addLog('The doors are closed. You need Memories of Life to open them.','sys');renderAll();return;}
      if(b.mod.barricade>=2){addLog('The barricades block entry. Smash them down first.','combat');renderAll();return;}
    }else if(b.mod.barricade>=9){addLog('The building is heavily barricaded or worse; you cannot enter from the street.','sys');renderAll();return;}
    if(!spendAP(1))return;
    p.inside=true;
    if(p.isZombie&&b.mod.barricade===1){b.mod.barricade=0;addLog('Using Memories of Life, you open the closed doors and enter '+b.name+'.','normal');}
    else addLog('You enter '+b.name+'.','normal');
    advanceWorldTurn(1, "action");
  };
  // Free Running bypasses even heavily barricaded neighboring buildings.
  const priorMovePlayer = movePlayer;
  movePlayer = function(nx,ny){
    const p=gameState.player;
    if(p.inside&&!p.isZombie&&hasSkill('free_running')){
      if(nx<0||nx>99||ny<0||ny>99)return;
      const from=getBlockState(p.x,p.y),dest=getBlockState(nx,ny);
      if(!spendAP(1))return;
      p.x=nx;p.y=ny;p.inside=!!dest.info.enterable;
      addLog(dest.info.enterable?'You free-run directly into '+dest.name+', bypassing the street-level barricades.':'You free-run out of '+from.name+' and drop onto the street.','normal');
      advanceWorldTurn(1, "action");return;
    }
    return priorMovePlayer(nx,ny);
  };

  // Dump a prone zombie corpse from a building onto the street outside it.
  window.dumpBodyOutside = function(id){
    const p=gameState.player,b=getBlockState(p.x,p.y),z=gameState.npcs.find(n=>n.id===id);
    if(!p.inside||p.isZombie||!z||z.faction!=='zombie'||!z.prone||z.x!==p.x||z.y!==p.y||!z.inside)return;
    if(!spendAP(1))return;
    z.inside=false;b.mod.bodies=(b.mod.bodies||0)+1;
    addLog('You drag the zombie body outside onto the street.','normal');
    advanceWorldTurn(1, "action");
  };
  // Ransack: five successful actions ruin a building.
  window.ransackBuilding = function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(!p.isZombie||!p.inside||!hasSkill('ransack')||!b.info.enterable||b.mod.ruined){addLog('You cannot ransack this location.','sys');renderAll();return;}
    if(!spendAP(1))return;
    b.mod.ransacks=(b.mod.ransacks||0)+1;
    if(b.mod.ransacks>=5){b.mod.ruined=true;b.mod.generator=false;b.mod.fuel=0;b.mod.transceiver=false;addLog('You complete the fifth ransack. The building is ruined, its interior wrecked beyond use.','combat');}
    else addLog('You ransack the building ('+b.mod.ransacks+'/5). The interior is further damaged.','combat');
    advanceWorldTurn(1, "action");
  };

  // Settings: the checkbox reflects the persisted world setting, not player.settings.
  renderSettingsModal = function(){
    const st=gameState.settings||{};
    document.getElementById('set-autotick').checked=!!st.autoTick;
    document.getElementById('set-infap').checked=!!st.infiniteAP;
    document.getElementById('set-fasttravel').checked=!!st.fastTravel;
    document.getElementById('set-coords').checked=!!st.showCoords;
  };
  setOpt = function(key,val){
    gameState.settings=gameState.settings||{};gameState.settings[key]=!!val;
    saveMasterStore();
    const el=document.getElementById(key==='autoTick'?'set-autotick':key==='infiniteAP'?'set-infap':key==='fastTravel'?'set-fasttravel':key==='showCoords'?'set-coords':'');
    if(el)el.checked=!!val;
    renderAll();
    if (key === "autoTick") restartUrbanAutoTimer();
  };

  // Persist and restore selected target/weapon across every action-driven redraw.
  const priorRenderAll = renderAll;
  renderAll = function(){
    const p=gameState.player;gameState.uiPrefs=gameState.uiPrefs||{};
    const oldTarget=document.getElementById('sel-target');
    const oldWeapon=document.getElementById('sel-weapon');
    if(oldTarget && oldTarget.value)gameState.uiPrefs.targetId=oldTarget.value;
    if(oldWeapon){
      const v=oldWeapon.value;
      gameState.uiPrefs.weaponName=(v==='punch'?'punch':(p.inventory[Number(v)]?.name||'punch'));
    }
    priorRenderAll();
    const target=document.getElementById('sel-target');
    if(target){
      const wanted=gameState.uiPrefs.targetId;
      if(wanted && Array.from(target.options).some(o=>o.value===wanted))target.value=wanted;
      else if(target.options.length)gameState.uiPrefs.targetId=target.value;
      target.onchange=()=>{gameState.uiPrefs.targetId=target.value;saveMasterStore();};
    }
    const weapon=document.getElementById('sel-weapon');
    if(weapon){
      const wanted=gameState.uiPrefs.weaponName||'punch';
      if(wanted==='punch')weapon.value='punch';
      else{
        const idx=p.inventory.findIndex(i=>i.name===wanted && ITEMS_INFO[i.name] && ['weapon','melee'].includes(ITEMS_INFO[i.name].type));
        if(idx>=0)weapon.value=String(idx);
        else weapon.value='punch';
      }
      weapon.onchange=()=>{const v=weapon.value;gameState.uiPrefs.weaponName=v==='punch'?'punch':(p.inventory[Number(v)]?.name||'punch');saveMasterStore();};
    }
    // Fix map visibility: outside entities are visible in surrounding blocks; indoor
    // entities are visible only when the player is inside that exact building.
    const grid=document.getElementById('city-grid-body');
    if(grid){
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const x=p.x+dx,y=p.y+dy,td=grid.querySelectorAll('tr')[dy+1]?.children[dx+1];
        if(!td||x<0||x>99||y<0||y>99)continue;
        const b=getBlockState(x,y),local=dx===0&&dy===0;
        const visible=gameState.npcs.filter(n=>n.x===x&&n.y===y&&(local?n.inside===p.inside:!n.inside));
        const humans=visible.filter(n=>n.faction==='human');
        const zombies=visible.filter(n=>n.faction==='zombie');
        const title=b.name+(b.cls==='building1'?' [NT]':'');
        const btn=local?'grid-btn-here':(b.info.enterable?'grid-btn-enter':'grid-btn-move');
        let html='<span class="'+btn+'">'+esc2(title)+'</span>';
        if(b.info.enterable && gameState.settings.showCoords)html+='<div class="grid-sub">'+esc2(BARRICADE_SHORT[b.mod.barricade])+'</div>';
        if(zombies.length)html+='<div class="grid-sub">'+zombies.length+' zombie'+(zombies.length===1?'':'s')+'</div>';
        if(humans.length){
          html+='<div>'+humans.slice(0,4).map(h=>'<a class="f1" onclick="event.stopPropagation();inspectNPC(\''+esc2(h.id)+'\')">'+esc2(h.name)+'</a>').join(' ')+'</div>';
          if(humans.length>4)html+='<div class="grid-sub">+'+(humans.length-4)+' more</div>';
        }
        if(gameState.settings.showCoords)html+='<div class="grid-sub">['+x+','+y+']</div>';
        td.innerHTML=html;
        td.classList.toggle('generator-running',!!(b.mod.generator&&b.mod.fuel>0));
        if(b.mod.ruined)td.classList.add('ruined');
      }
    }
    // Hide the Construction action unless the character owns the skill.
    const actions=document.getElementById('actions-box');
    if(actions){
      if(!p.isZombie&&!hasSkill('construction'))Array.from(actions.querySelectorAll('button')).filter(b=>/^Barricade the building/i.test(b.textContent)).forEach(b=>b.remove());
      if(p.isZombie&&p.inside&&hasSkill('ransack')){
        const b=getBlockState(p.x,p.y);
        if(b.info.enterable&&!b.mod.ruined)actions.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="ransackBuilding()">Ransack building ('+(b.mod.ransacks||0)+'/5)</button></div>');
      }
      if(p.inside&&!p.isZombie){
        const bodies=gameState.npcs.filter(n=>n.faction==='zombie'&&n.prone&&n.inside&&n.x===p.x&&n.y===p.y);
        if(bodies.length)actions.insertAdjacentHTML('beforeend','<div class="action-row"><b>Prone bodies:</b> '+bodies.map(z=>'<button onclick="dumpBodyOutside(\''+esc2(z.id)+'\')">Dump '+esc2(npcLabel(z))+' outside</button>').join(' ')+'</div>');
      }
      // Target list names stay anonymous until the player has learned an undead identity.
      const sel=document.getElementById('sel-target');
      if(sel)Array.from(sel.options).forEach(o=>{const n=gameState.npcs.find(x=>x.id===o.value);if(n)o.textContent=npcLabel(n);});
    }
    saveMasterStore();
  };

  // Make only a running generator highlight a block in yellow; default building buttons
  // use the ordinary pale control colour. Ruined blocks retain their darker treatment.

  // Rend Flesh damage is handled directly by the core combat engine (3 claw damage).

  // Final gameplay corrections: level/skill gating, building rules, repairs, doors, and warnings.
  function isJunkyard(b){ return !!b && b.cls === "junkyard0"; }
  function normalizePlayerLevel(){
    const p=gameState.player;
    p.skills=Array.isArray(p.skills)?p.skills:[];
    p.level=p.skills.length;
  }
  normalizePlayerLevel();

  // Repairing structures requires Construction. Junkyards can never be ransacked or ruined.
  window.repairBuildingHere=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie||!p.inside||!b.info.enterable||isJunkyard(b)||!b.mod.ruined){addLog('There is nothing here that can be repaired.','sys');renderAll();return;}
    if(!hasSkill('construction')){addLog('You need Construction to repair anything.','sys');renderAll();return;}
    if(isSpecialDarkBuilding(b) && !hasPower(b)){addLog('This ruined building is too dark to repair. It must have a fueled generator first.','sys');renderAll();return;}
    const i=p.inventory.findIndex(x=>x.name==='Toolbox');
    if(i<0){addLog('You need a Toolbox to repair this building.','sys');renderAll();return;}
    if(!spendAP(1))return;
    p.inventory.splice(i,1);b.mod.ruined=false;b.mod.ransacks=0;b.mod.barricade=0;
    addLog('You repair the building with your Toolbox.','heal');advanceWorldTurn(1, "action");
  };

  // Doors: humans may use them normally; zombies need Memories of Life to open/close them.
  closeDoors=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(!p.inside||b.mod.barricade!==0)return;
    if(p.isZombie&&!hasSkill('memories_life')){addLog('You need Memories of Life to close doors.','sys');renderAll();return;}
    if(!spendAP(1))return;b.mod.barricade=1;
    addLog((p.isZombie?'You use Memories of Life to close the doors of ':'You pull the doors of ')+b.name+' shut.','normal');advanceWorldTurn(1, "action");
  };
  openDoors=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(!p.inside||b.mod.barricade!==1)return;
    if(p.isZombie&&!hasSkill('memories_life')){addLog('You need Memories of Life to open doors.','sys');renderAll();return;}
    if(!spendAP(1))return;b.mod.barricade=0;
    addLog((p.isZombie?'You use Memories of Life to open the doors of ':'You open the doors of ')+b.name+'.','normal');advanceWorldTurn(1, "action");
  };

  // Barricading: Construction is required, attempts can fail, and the jump from VSB to HB warns first.
  barricadeBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie||!p.inside||!hasSkill('construction')){addLog('You need Construction to build barricades.','sys');renderAll();return;}
    if(b.mod.barricade>=9){addLog('The barricades are already at EHB.','sys');renderAll();return;}
    if(b.mod.barricade===6){
      const warning="It's looking very strong, now - any further barricading will prevent survivors from climbing in.";
      if(!confirm(warning))return;
    }
    if(!spendAP(1))return;
    const successChance=isSpecialDarkBuilding(b)?0.50:0.78;
    if(Math.random()<successChance){b.mod.barricade++;gainXP(1);addLog('You successfully reinforce the barricades. '+BARRICADE_NAMES[b.mod.barricade]+' (+1 XP)','normal');}
    else addLog('Your attempt to reinforce the barricades fails; the materials do not hold.','sys');
    advanceWorldTurn(1, "action");
  };

  // Ransack is forbidden in junkyards, which also can never become ruined.
  const priorRansack=window.ransackBuilding;
  window.ransackBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(isJunkyard(b)){addLog('Junkyards cannot be ransacked or ruined.','sys');renderAll();return;}
    return priorRansack();
  };

  // Skill purchase is the only thing that changes level; XP gain itself never does.
  const priorBuySkill=buySkill;
  buySkill=function(skillId){
    const before=gameState.player.skills.length;
    priorBuySkill(skillId);
    normalizePlayerLevel();
    if(gameState.player.skills.length>before) addLog('You are now Level '+gameState.player.level+'.','heal');
    renderAll();
  };

  // Auto-display special-building darkness and repair action.
  const finalRenderBase=renderAll;
  renderAll=function(){
    normalizePlayerLevel();
    finalRenderBase();
    const p=gameState.player,b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');
    if(!box)return;
    if(p.inside && !p.isZombie && b.mod.ruined && !isJunkyard(b) && hasSkill('construction') && p.inventory.some(i=>i.name==='Toolbox')){
      box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="repairBuildingHere()">Repair building</button></div>');
    }
    if(isSpecialDarkBuilding(b) && !hasPower(b)){
      const desc=document.getElementById('desc-box');
      if(desc && !desc.textContent.includes('dark')) desc.innerHTML += '<br><br><b>The building is dark without a fueled generator.</b>';
    }
    // Cinemas, clubs, and banks are visibly dark unless their generator is fueled.
    const grid=document.getElementById('city-grid-body');
    if(grid){
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const x=p.x+dx,y=p.y+dy,td=grid.querySelectorAll('tr')[dy+1]?.children[dx+1];
        if(!td||x<0||x>99||y<0||y>99)continue;
        const gb=getBlockState(x,y);
        td.classList.toggle('dark-building',isSpecialDarkBuilding(gb)&&!hasPower(gb));
      }
    }
    saveMasterStore();
  };

  // Keep the exact intended level on every redraw, including legacy saves.
  normalizePlayerLevel();
  // Save settings and character state after initial render.
  renderAll();
})();
