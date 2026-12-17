/* Balance, combat persistence, survivor-safe ransacking, and NPC profile improvements. */
(function(){
  const p=()=>gameState.player;
  const esc2=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  // Newly encountered buildings begin with open, unbarricaded doors. Existing
  // saved barricades are preserved.
  const originalGetBlockState=getBlockState;
  getBlockState=function(x,y){
    const key=x+','+y, existed=!!(gameState.blockMods&&gameState.blockMods[key]);
    const b=originalGetBlockState(x,y);
    if(!existed&&b.info.enterable)b.mod.barricade=0;
    return b;
  };

  // Ransacking is prohibited while a living human survivor occupies the interior.
  // Each successful ransack action awards 1 XP.
  const originalRansack=window.ransackBuilding;
  window.ransackBuilding=function(){
    const pl=p(),b=getBlockState(pl.x,pl.y);
    if(!pl.isZombie||!pl.inside||!hasSkill('ransack')||!b.info.enterable||b.mod.ruined){
      addLog('You cannot ransack this location.','sys');renderAll();return;
    }
    const survivors=gameState.npcs.filter(n=>n.faction==='human'&&!n.prone&&n.hp>0&&n.x===pl.x&&n.y===pl.y&&n.inside);
    if(survivors.length){addLog('You cannot ransack while living survivors are inside this building.','sys');renderAll();return;}
    if(!spendAP(1))return;
    b.mod.ransacks=(b.mod.ransacks||0)+1;gainXP(1);
    if(b.mod.ransacks>=5){b.mod.ruined=true;b.mod.generator=false;b.mod.fuel=0;b.mod.transceiver=false;addLog('You complete the fifth ransack. The building is ruined. (+1 XP)','combat');}
    else addLog('You ransack the building ('+b.mod.ransacks+'/5). (+1 XP)','combat');
    advanceWorldTurn(1, "action");
  };

  // Status displays current HP, not maximum HP, for zombies and prone bodies.
  const priorStatusRender=renderAll;
  renderAll=function(){
    priorStatusRender();
    const pl=p(),box=document.getElementById('status-box');
    if(box&&(pl.isZombie||pl.prone)){
      box.innerHTML='You are <a href="#" onclick="event.preventDefault();openModal(\'modal-profile\')" style="color:#f99;font-weight:bold;">'+esc2(pl.name)+'</a> and you are <b>dead</b>. You have <b>'+Number(pl.hp||0)+'</b> Hit Points and <b>'+Number(pl.xp||0)+'</b> Experience Points. You have <b>'+Number(pl.ap||0)+'</b> Action Points remaining.';
    }
  };

  // Cathedral and all other enterable building types explicitly show barricade status.
  const priorBarricadeRender=renderAll;
  renderAll=function(){
    priorBarricadeRender();
    const pl=p(),desc=document.getElementById('desc-box'),b=getBlockState(pl.x,pl.y);
    if(desc&&b.info.enterable&&!desc.textContent.includes(BARRICADE_NAMES[b.mod.barricade])){
      desc.insertAdjacentHTML('beforeend','<br>'+BARRICADE_NAMES[b.mod.barricade]);
    }
  };

  // Crowbars have a fixed 20% character-hit chance, unaffected by Hand-to-hand bonuses.
  ITEMS_INFO['Crowbar'].acc=20;
  const originalHasSkill=hasSkill;
  const originalAttack=attackNPC;
  attackNPC=function(npcId,weaponMode){
    const pl=p(),target=gameState.npcs.find(n=>n.id===npcId);
    if(!target){return originalAttack(npcId,weaponMode);}
    pl.attackTargetId=npcId;
    if(pl.isZombie&&target.faction==='human'){
      pl.scentContacts=pl.scentContacts||[];
      const old=pl.scentContacts.find(c=>c.id===target.id);
      if(old){old.x=target.x;old.y=target.y;old.inside=target.inside;old.tick=gameState.worldTick;}
      else pl.scentContacts.push({id:target.id,x:target.x,y:target.y,inside:target.inside,tick:gameState.worldTick});
    }
    const itemIndex=Number.parseInt(weaponMode,10),weapon=Number.isInteger(itemIndex)&&!pl.isZombie?pl.inventory[itemIndex]:null;
    if(weapon&&weapon.name==='Crowbar'){
      const oldAcc=ITEMS_INFO.Crowbar.acc;
      ITEMS_INFO.Crowbar.acc=20;
      hasSkill=function(id){return id==='hand_to_hand'?false:originalHasSkill(id);};
      try{return originalAttack(npcId,weaponMode);}
      finally{hasSkill=originalHasSkill;ITEMS_INFO.Crowbar.acc=oldAcc;}
    }
    return originalAttack(npcId,weaponMode);
  };

  // Keep the selected target across rerenders and continue attacking that target
  // until it is prone, dead, changes faction, or leaves the current location.
  const targetRender=renderAll;
  function ensureUniqueNpcNames(){
    const seen=new Set();
    (gameState.npcs||[]).forEach(n=>{
      const base=String(n.name||'Survivor').trim()||'Survivor';let name=base,k=2;while(seen.has(name.toLowerCase()))name=base+' '+(k++);n.name=name;seen.add(name.toLowerCase());
    });
  }
  renderAll=function(){
    ensureUniqueNpcNames();
    const sel=document.getElementById('sel-target');
    const previous=(sel&&sel.value)||p().attackTargetId;
    targetRender();
    const next=document.getElementById('sel-target');
    if(!next)return;
    const valid=id=>Array.from(next.options).some(o=>o.value===id);
    let chosen=valid(previous)?previous:(valid(p().attackTargetId)?p().attackTargetId:null);
    Array.from(next.options).forEach(o=>{const n=gameState.npcs.find(q=>q.id===o.value);if(!n||n.prone||n.hp<=0)o.remove();});
    if(!chosen||!valid(chosen)){
      const first=Array.from(next.options).find(o=>{const n=gameState.npcs.find(q=>q.id===o.value);return n&&!n.prone&&n.hp>0;});
      chosen=first?first.value:(next.options[0]&&next.options[0].value);
    }
    if(chosen){next.value=chosen;p().attackTargetId=chosen;}
    next.onchange=function(){p().attackTargetId=this.value;};
  };
  const originalAttackAfter=attackNPC;
  attackNPC=function(id,mode){
    const n=gameState.npcs.find(q=>q.id===id);
    const result=originalAttackAfter(id,mode);
    if(!n||n.prone||n.hp<=0||n.faction==='zombie'&&n.prone){
      const pl=p();
      const replacement=gameState.npcs.find(q=>q.id!==id&&!q.prone&&q.hp>0&&q.x===pl.x&&q.y===pl.y&&q.inside===pl.inside);
      pl.attackTargetId=replacement?replacement.id:null;
      if (!result) renderAll();
    }
    return result;
  };

  if(typeof window.scentTrailSurvey==='function'){
    window.scentTrailSurvey=function(){
      const pl=p();if(!pl.isZombie||!hasSkill('scent_trail'))return;
      const contacts=(pl.scentContacts||[]).map(c=>({c,n:gameState.npcs.find(q=>q.id===c.id)})).filter(x=>x.n&&x.n.faction==='human'&&!x.n.prone&&!x.n.idleOut);
      if(!contacts.length){addLog('You cannot sense a recent survivor trail.','sys');renderAll();return;}
      if(!spendAP(1))return;
      const directions=(a,b)=>{const dx=b.x-a.x,dy=b.y-a.y;if(!dx&&!dy)return 'has not moved';const vertical=dy<0?'north':dy>0?'south':'';const horizontal=dx<0?'west':dx>0?'east':'';return 'moved '+(vertical&&horizontal?vertical+'-'+horizontal:vertical||horizontal);};
      addLog('Scent Trail: '+contacts.map(({c,n})=>{const where=getBlockState(n.x,n.y);return n.name+' '+directions(c,n)+' and is '+(n.inside?'hiding inside ':'outside ')+where.name+' in '+getSuburbName(n.x,n.y)+' ['+n.x+', '+n.y+']';}).join('; ')+'.','sys');
      contacts.forEach(({c,n})=>{c.x=n.x;c.y=n.y;c.inside=n.inside;c.tick=gameState.worldTick;});
      advanceWorldTurn(1, "action");
    };
  }

  // Syringes are revival tools only; no melee use. Apply skill and location restrictions.
  const originalUseItem=useItem;
  useItem=function(idx,targetId=null){
    const pl=p(),it=pl.inventory[idx];
    if(it&&it.name==='Revivification Syringe'){
      const z=targetId&&targetId!=='self'?gameState.npcs.find(n=>n.id===targetId):gameState.npcs.find(n=>n.x===pl.x&&n.y===pl.y&&n.inside===pl.inside&&n.faction==='zombie'&&n.prone);
      if(!z||z.faction!=='zombie'||!z.prone){addLog('A Revivification Syringe can only revive a prone zombie body.','sys');renderAll();return;}
      const brainRot=(z.skills||[]).includes('brain_rot')||z.brainRot===true||z.brain_rot===true;
      const b=getBlockState(pl.x,pl.y);
      if(brainRot){
        if(!pl.inside||b.cls!=='building1'||!b.mod.generator||b.mod.fuel<=0||!hasSkill('necronet')){addLog('Reviving a Brain Rotter requires NecroNet Access inside a powered NecroTech building with fuel.','sys');renderAll();return;}
      }else if(!hasSkill('lab_exp')){addLog('Lab Experience is required to use a Revivification Syringe.','sys');renderAll();return;}
    }
    return originalUseItem(idx,targetId);
  };

  // Make every AI character name unique in existing saves; retain stable names thereafter.
  const usedNames=new Map();
  (gameState.npcs||[]).forEach(n=>{
    const base=String(n.name||'Survivor').trim()||'Survivor';
    const count=(usedNames.get(base.toLowerCase())||0)+1;usedNames.set(base.toLowerCase(),count);
    if(count>1)n.name=base+' '+count;
  });

  // NPC profile editor: every NPC can be renamed locally and the change is saved.
  const oldInspectNPC=inspectNPC;
  inspectNPC=function(id){
    oldInspectNPC(id);
    const n=gameState.npcs.find(q=>q.id===id),body=document.getElementById('prof-body');if(!n||!body)return;
    body.insertAdjacentHTML('beforeend','<p><b>Character name</b><br><input id="npc-rename-value" maxlength="48" value="'+esc2(n.name)+'" style="width:100%"><button onclick="saveNPCName(\''+esc2(id)+'\')">Save Name</button></p>');
  };
  window.saveNPCName=function(id){
    const n=gameState.npcs.find(q=>q.id===id),input=document.getElementById('npc-rename-value');if(!n||!input)return;
    let name=input.value.trim();if(!name){addLog('A character name cannot be blank.','sys');return;}
    const base=name;let suffix=2;while(gameState.npcs.some(q=>q.id!==id&&String(q.name).toLowerCase()===name.toLowerCase()))name=base+' '+(suffix++);
    n.name=name;saveMasterStore();addLog('Character name updated.','sys');inspectNPC(id);renderAll();
  };

  // All new NPCs begin at the configured starting level (default 1); they gain
  // one level for every 20 world turns. Settings can change the start level.
  gameState.settings=gameState.settings||{};
  if(!gameState.settings.npcLevelsInitialized){
    gameState.npcs.forEach(n=>n.level=1);
    gameState.settings.npcStartLevel=1;gameState.settings.npcLevelsInitialized=true;gameState.settings.npcLastLevelTick=gameState.worldTick||0;
  }
  const oldCreateFresh=createFreshGameState;
  createFreshGameState=function(...args){
    const fresh=oldCreateFresh(...args);
    fresh.settings.npcStartLevel=1;fresh.settings.npcLevelsInitialized=true;fresh.settings.npcLastLevelTick=fresh.worldTick;
    fresh.npcs.forEach(n=>n.level=1);
    return fresh;
  };
  const oldSettingsRender=renderSettingsModal;
  renderSettingsModal=function(){
    oldSettingsRender();
    const card=document.querySelector('#modal-settings .modal-card');if(!card)return;
    let panel=document.getElementById('npc-level-settings');
    if(!panel){panel=document.createElement('div');panel.id='npc-level-settings';panel.style.cssText='margin-top:8px;padding:8px;border:1px solid #777';card.appendChild(panel);}
    const level=Math.max(1,Math.min(50,Number(gameState.settings.npcStartLevel||1)));
    panel.innerHTML='<b>AI starting level</b> <select id="npc-start-level">'+Array.from({length:50},(_,i)=>'<option value="'+(i+1)+'" '+(i+1===level?'selected':'')+'>'+(i+1)+'</option>').join('')+'</select> <button onclick="applyNPCStartLevel()">Apply to all AI characters</button><p style="margin:4px 0 0;font-size:11px">New AI characters use this level. AI characters gain one level every 20 world turns.</p>';
  };
  window.applyNPCStartLevel=function(){
    const val=Math.max(1,Math.min(50,Number(document.getElementById('npc-start-level')?.value||1)));
    gameState.settings.npcStartLevel=val;gameState.npcs.forEach(n=>n.level=val);gameState.settings.npcLastLevelTick=gameState.worldTick||0;
    saveMasterStore();addLog('AI characters now start at Level '+val+'.','sys');renderAll();renderSettingsModal();
  };
  saveMasterStore();
  renderAll();
})();
