(function(){
  // Convert newly-instantiated map blocks to the expanded barricade scale too.
  const getBlockBase=getBlockState;
  getBlockState=function(x,y){
    const b=getBlockBase(x,y);
    if(b&&b.mod&&!b.mod._barricadeScaleV2){
      {const m=[0,1,2,3,5,7,9,11,13,16];b.mod.barricade=m[Math.max(0,Math.min(9,b.mod.barricade||0))];}
      b.mod._barricadeScaleV2=true;
    }
    return b;
  };
  // Correct entry thresholds for the expanded barricade scale: HB begins at 9.
  const oldEnter=enterBuilding;
  enterBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(!p.isZombie&&b.mod.barricade>=9){addLog('The building is heavily barricaded or worse; you cannot enter from the street.','sys');renderAll();return;}
    return oldEnter();
  };
  const oldExit=exitBuilding;
  exitBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(!p.isZombie&&b.mod.barricade>=9){addLog('The building is heavily barricaded or worse; you cannot leave through the barricaded doors.','sys');renderAll();return;}
    return oldExit();
  };
  const oldMove=movePlayer;
  movePlayer=function(x,y){
    const p=gameState.player,d=getBlockState(x,y);
    if(p.inside&&p.isZombie===false&&hasSkill('free_running')&&d.info.enterable&&d.mod.barricade>=9){addLog('That building is heavily barricaded or worse; you cannot free-run inside.','sys');renderAll();return;}
    return oldMove(x,y);
  };
  // Split combat records by the faction the character was in at the time.
  const ensure=ch=>{ch.stats=ch.stats||{};for(const k of ['survivorsKilled','zombiesKilled','survivorsKilledAsSurvivor','zombiesKilledAsSurvivor','survivorsKilledAsZombie','zombiesKilledAsZombie','revivesGiven','deaths'])if(!Number.isFinite(ch.stats[k]))ch.stats[k]=0;return ch.stats;};
  const oldProf=inspectPlayerProfile;
  inspectPlayerProfile=function(){
    const p=gameState.player,st=ensure(p),skills=(p.skills||[]).map(id=>SKILLS_DB.find(x=>x.id===id)?.name||id);
    document.getElementById('prof-title').textContent='Profile: '+p.name;
    document.getElementById('prof-body').innerHTML='<table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr><td><b>Class:</b></td><td>'+(p.isZombie?'Zombie':esc(p.charClass))+' (Level '+p.level+')</td></tr><tr><td><b>Group:</b></td><td><input id="edit-grp" value="'+esc(p.group)+'" style="width:240px"></td></tr><tr><td><b>Total XP:</b></td><td>'+p.totalXp+' XP ('+p.xp+' available)</td></tr><tr><td><b>Skills:</b></td><td>'+esc(skills.join(', ')||'None')+'</td></tr></table>'+
    '<h4>Combat record</h4><p><b>As a Survivor</b><br>Survivors killed: '+st.survivorsKilledAsSurvivor+'<br>Zombies killed: '+st.zombiesKilledAsSurvivor+'</p><p><b>As a Zombie</b><br>Survivors killed: '+st.survivorsKilledAsZombie+'<br>Zombies killed: '+st.zombiesKilledAsZombie+'</p><p>Revives given: '+st.revivesGiven+'<br>Times died: '+st.deaths+(p.startedAsZombie?'<br>First died: during the early outbreaks':'')+'</p>'+
    '<p><b>Character name</b><br><input id="edit-char-name" maxlength="40" value="'+esc(p.name)+'" style="width:100%"></p><p><b>Human appearance</b><br><textarea id="edit-char-bio" maxlength="500" rows="3" style="width:100%">'+esc(p.bio||'')+'</textarea></p><p><b>Zombie appearance</b><br><textarea id="edit-zombie-bio" maxlength="500" rows="3" style="width:100%">'+esc(p.zombieBio||'')+'</textarea></p><button onclick="saveCharacterDescription()">Save Profile</button>';
  };
  renderAll();
})();
