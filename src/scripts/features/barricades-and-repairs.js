/* Statistics, progression, repair-cost and profile refinements */
(function(){
  const p0=gameState.player;
  // Persist character-specific counters and origin across older saves.
  function ensureStats(ch){
    ch.stats=ch.stats||{};
    for(const k of ['survivorsKilled','zombiesKilled','revivesGiven','deaths']) if(!Number.isFinite(ch.stats[k]))ch.stats[k]=0;
    if(ch.startedAsZombie===undefined)ch.startedAsZombie=(ch.charClass==='Zombie');
    return ch.stats;
  }
  ensureStats(p0);
  if(p0.startedAsZombie && p0.firstDied===undefined)p0.firstDied='during the early outbreaks';

  // Churches and cathedrals have neither doors nor fences; junkyards retain fences.
  const churchDescRender=renderAll;
  renderAll=function(){
    churchDescRender();
    const b=getBlockState(gameState.player.x,gameState.player.y),d=document.getElementById('desc-box');
    if(d&&(b.cls==='church0'||b.cls==='cathedral0')){
      d.innerHTML=d.innerHTML.replace(/The fence[^.]*\./g,'').replace(/The junkyard is sealed by its wire fence\./g,'');
    }
  };

  // New barricade progression: closed door (1), LoB (2), then two levels per
  // intermediate state and four EHB reinforcement levels (13-16).
  const oldNames=BARRICADE_NAMES.slice();
  const expandedNames=[
    'The doors to the street are open.',
    'The doors to the street have been closed.',
    'The building has been loosely barricaded.',
    'The building has been lightly barricaded.',
    'The building has been lightly barricaded (+2).',
    'The building is quite strongly barricaded.',
    'The building is quite strongly barricaded (+2).',
    'The building is very strongly barricaded.',
    'The building is very strongly barricaded (+2).',
    'The building is heavily barricaded.',
    'The building is heavily barricaded (+2).',
    'The building is very heavily barricaded.',
    'The building is very heavily barricaded (+2).',
    'The building is extremely heavily barricaded.',
    'The building is extremely heavily barricaded (+2).',
    'The building is extremely heavily barricaded (+3).',
    'The building is extremely heavily barricaded (+4).'
  ];
  // Translate existing save values into the expanded scale exactly once.
  if(!gameState.barricadeScaleV2){
    const map=[0,1,2,3,5,7,9,11,13,16];
    for(const mod of Object.values(gameState.blockMods||{})){if(Number.isFinite(mod.barricade))mod.barricade=map[Math.max(0,Math.min(9,mod.barricade))];mod._barricadeScaleV2=true;}
    gameState.barricadeScaleV2=true;
  }
  BARRICADE_NAMES.splice(0,BARRICADE_NAMES.length,...expandedNames);
  BARRICADE_SHORT.splice(0,BARRICADE_SHORT.length,...['Opn','Cls','LoB','LiB','LiB+2','QSB','QSB+2','VSB','VSB+2','HB','HB+2','VHB','VHB+2','EHB','EHB+2','EHB+3','EHB+4']);
  // Existing rendering for no-door sites needs the expanded levels too.
  const oldBarricade=window.barricadeBuilding;
  barricadeBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie||!p.inside||!hasSkill('construction')){addLog('You need Construction to build barricades.','sys');renderAll();return;}
    if(b.mod.barricade>=16){addLog('The barricades are already at EHB.','sys');renderAll();return;}
    if(b.mod.barricade===7){const warning="It's looking very strong, now - any further barricading will prevent survivors from climbing in.";if(!confirm(warning))return;}
    if(!spendAP(1))return;
    const old=b.mod.barricade;
    const chance=isSpecialDarkBuilding(b)?0.50:0.78;
    if(Math.random()<chance){
      // First successful barricade also closes the doors, advancing straight to LoB.
      b.mod.barricade=old===0?2:old+1;
      gainXP(1);addLog('You successfully reinforce the barricades. '+BARRICADE_NAMES[b.mod.barricade]+' (+1 XP)','normal');
    }else addLog('Your attempt to reinforce the barricades fails; the materials do not hold.','sys');
    advanceWorldTurn(1, "action");
  };

  // Successful zombie ransacks award one XP.
  const ransackBefore=window.ransackBuilding;
  window.ransackBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y),before=b.mod.ransacks||0;
    const wasRuined=!!b.mod.ruined;
    ransackBefore();
    if(p.isZombie&&!wasRuined&&(b.mod.ransacks||0)>before){gainXP(1);addLog('You gain 1 XP for ransacking the building.','heal');}
    if(b.mod.ruined&&!Number.isFinite(b.mod.ruinedAtDay))b.mod.ruinedAtDay=worldDay();
    saveMasterStore();
  };
  // Record the in-game day when any building first becomes ruined, including
  // ruins caused by other game systems.
  window.repairBuildingHere=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(!Number.isFinite(b.mod.ruinedAtDay) && b.mod.ruined)b.mod.ruinedAtDay=worldDay();
    const days=Math.max(0,worldDay()-(Number.isFinite(b.mod.ruinedAtDay)?b.mod.ruinedAtDay:worldDay()));
    const cost=1+days;
    if(p.isZombie||!p.inside||!b.info.enterable||b.cls==='junkyard0'||!b.mod.ruined){addLog('There is nothing here that can be repaired.','sys');renderAll();return;}
    if(!hasSkill('construction')){addLog('You need Construction to repair anything.','sys');renderAll();return;}
    if(isSpecialDarkBuilding(b)&&!hasPower(b)){addLog('This ruined building is too dark to repair. It must have a fueled generator first.','sys');renderAll();return;}
    const i=p.inventory.findIndex(x=>x.name==='Toolbox');if(i<0){addLog('You need a Toolbox to repair this building.','sys');renderAll();return;}
    if(!gameState.settings.infiniteAP && p.ap<cost){addLog('Repairing this building requires '+cost+' AP because it has been ruined for '+days+' in-game day(s).','sys');renderAll();return;}
    if(!spendAP(cost))return;
    p.inventory.splice(i,1);b.mod.ruined=false;b.mod.ransacks=0;b.mod.barricade=0;delete b.mod.ruinedAtDay;
    gainXP(1);addLog('You repair the building with your Toolbox ('+cost+' AP). (+1 XP)','heal');advanceWorldTurn(1, "action");
  };

  const oldUseItem=window.useItem;
  window.useItem=function(idx,target){
    const p=gameState.player,it=p.inventory[idx],z=it&&it.name==='Revivification Syringe'?(target&&target!=='self'?gameState.npcs.find(n=>n.id===target):gameState.npcs.find(n=>n.x===p.x&&n.y===p.y&&n.inside===p.inside&&n.faction==='zombie')):null;
    const wasZombie=!!(z&&z.faction==='zombie');
    oldUseItem(idx,target);
    if(wasZombie&&z.faction==='human'){ensureStats(p).revivesGiven++;saveMasterStore();}
  };
  // Character name in the status sentence uses the classic #f99 pink.

  // Rebuild self profile with separate survivor/zombie kill totals and revive/death history.
  inspectPlayerProfile=function(){
    const p=gameState.player,st=ensureStats(p),skills=(p.skills||[]).map(id=>SKILLS_DB.find(x=>x.id===id)?.name||id);
    document.getElementById('prof-title').textContent='Profile: '+p.name;
    document.getElementById('prof-body').innerHTML='<table style="width:100%;border-collapse:collapse;margin-bottom:8px">'+
      '<tr><td><b>Class:</b></td><td>'+(p.isZombie?'Zombie':esc(p.charClass))+' (Level '+p.level+')</td></tr>'+
      '<tr><td><b>Group:</b></td><td><input id="edit-grp" value="'+esc(p.group)+'" style="width:240px"></td></tr>'+
      '<tr><td><b>Total XP:</b></td><td>'+p.totalXp+' XP ('+p.xp+' available)</td></tr>'+
      '<tr><td><b>Skills:</b></td><td>'+esc(skills.join(', ')||'None')+'</td></tr></table>'+
      '<h4>Combat record</h4><p><b>As a Survivor</b><br>Survivors killed: '+st.survivorsKilled+'<br>Zombies killed: '+st.zombiesKilled+'</p>'+
      '<p><b>As a Zombie</b><br>Survivors killed: '+st.survivorsKilled+'<br>Zombies killed: '+st.zombiesKilled+'</p>'+
      '<p>Revives given: '+st.revivesGiven+'<br>Times died: '+st.deaths+(p.startedAsZombie?'<br>First died: during the early outbreaks':'')+'</p>'+
      '<p><b>Character name</b><br><input id="edit-char-name" maxlength="40" value="'+esc(p.name)+'" style="width:100%"></p>'+
      '<p><b>Human appearance</b><br><textarea id="edit-char-bio" maxlength="500" rows="3" style="width:100%">'+esc(p.bio||'')+'</textarea></p>'+
      '<p><b>Zombie appearance</b><br><textarea id="edit-zombie-bio" maxlength="500" rows="3" style="width:100%">'+esc(p.zombieBio||'')+'</textarea></p><button onclick="saveCharacterDescription()">Save Profile</button>';
  };

  // City statistics modal and navigation button.
  const statsButton=document.createElement('a');statsButton.className='y';statsButton.textContent='Stats';statsButton.href='javascript:void(0)';statsButton.onclick=()=>openCityStats();
  const nav=document.querySelector('#status-box')?.parentElement;
  const navLine=nav&&nav.querySelector('a.y[onclick*="modal-profile"]')?.parentElement;
  if(navLine&&!navLine.querySelector('[data-city-stats]')){statsButton.dataset.cityStats='1';navLine.appendChild(statsButton);}
  const modal=document.createElement('div');modal.id='modal-city-stats';modal.className='modal-bg';modal.innerHTML='<div class="modal-card"><div class="modal-top"><h3>The City of Malton</h3><button onclick="closeModals()">Close</button></div><div id="city-stats-body"></div></div>';document.body.appendChild(modal);
  window.openCityStats=function(){
    const chars=[gameState.player,...gameState.npcs.filter(n=>!n.idleOut)];
    const standing=chars.filter(c=>!c.prone),survivors=standing.filter(c=>c.faction==='human'||(!c.faction&&!c.isZombie)),zombies=standing.filter(c=>c.faction==='zombie'||c.isZombie);
    const bodies=gameState.npcs.filter(n=>n.prone).length+(gameState.player.prone?1:0);
    const hunters=standing.filter(c=>!c.isZombie&&c.faction!=='zombie'&&(c.charClass||c.role||'').toLowerCase().includes('hunter')).length;
    const rotters=standing.filter(c=>(c.faction==='zombie'||c.isZombie)&&(c.skills||[]).includes('brain_rot')).length;
    const suburbCounts={};
    for(const c of chars){if(c.prone)continue;const x=c.x,y=c.y,name=getSuburbName(x,y);suburbCounts[name]=(suburbCounts[name]||0)+1;}
    const top=Object.entries(suburbCounts).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5);
    const pct=n=>standing.length?Math.round(n/standing.length*100):0;
    document.getElementById('city-stats-body').innerHTML='<p>Active Characters : <b>'+chars.length+'</b><br>Standing Survivors : '+survivors.length+' ('+pct(survivors.length)+'%)<br>Standing Zombies : '+zombies.length+' ('+pct(zombies.length)+'%)<br>Dead Bodies : '+bodies+'<br>Revivifying Bodies : 0<br>Standing Zombie Hunters : '+hunters+'<br>Standing Brain Rotters : '+rotters+'<br>Christmas Trees : 0</p><p><small>(Active characters are those that have not idled out after five days. Dead bodies include dead survivors and zombies, but not revivifying corpses. The Zombie Hunter count does not include hunters who are currently zombies themselves. The Brain Rotter count only includes rotters currently standing as zombies.)</small></p><h4>Most Populated Suburbs:</h4><ol>'+top.map(x=>'<li>'+esc(x[0])+'</li>').join('')+'</ol>';
    modal.style.display='block';
  };
  // Show repair AP cost in the action panel and record the day of legacy ruins on first view.
  const prevFinalRender=renderAll;
  renderAll=function(){
    prevFinalRender();
    const p=gameState.player,b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');
    if(box&&p.inside&&!p.isZombie&&b.mod.ruined&&b.cls!=='junkyard0'&&hasSkill('construction')&&p.inventory.some(i=>i.name==='Toolbox')){
      if(!Number.isFinite(b.mod.ruinedAtDay)){
        b.mod.ruinedAtDay=worldDay();
        saveMasterStore();
      }
      const days=Math.max(0,worldDay()-b.mod.ruinedAtDay),cost=days+1;
      const btn=Array.from(box.querySelectorAll('button')).find(x=>x.textContent.includes('Repair building'));
      if(btn)btn.textContent='Repair building ('+cost+' AP, ruined '+days+' day'+(days===1?'':'s')+')';
    }
  };
  renderAll();
})();
