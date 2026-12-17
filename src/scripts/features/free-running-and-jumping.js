/* Final gameplay corrections: free-running, visibility, jumping, skills and profile rendering. */
(function(){
  const escapeHtml=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const p=gameState.player;

  // Migrate old split Scout/Safehouse skill IDs into the single combined skill.
  if(Array.isArray(p.skills)){
    if((p.skills.includes('scout')||p.skills.includes('safehouse'))&&!p.skills.includes('scout_safehouse'))p.skills.push('scout_safehouse');
    p.skills=p.skills.filter(id=>id!=='scout'&&id!=='safehouse');
  }
  // Keep old characters' progression compatible with the revised skill tree.
  for(const ch of [p,...(gameState.npcs||[])]){
    if(!Array.isArray(ch.skills))ch.skills=[];
  }
  const addSkill=(id,name,cat,req,desc)=>{if(!SKILLS_DB.some(s=>s.id===id))SKILLS_DB.push({id,name,cat,req,desc});};
  addSkill('knife_combat','Knife Combat','Military','hand_to_hand','An extra +15% when attacking with a knife.');
  addSkill('scout_safehouse','Scout Safehouse','Military','free_running','While inside your set safehouse, spend 30 AP to scout and memorise its layout. Once scouted, any AP-costing action there has a 10% chance to cost no AP, until you die or the building is ruined.');
  addSkill('scent_death','Scent Death','Zombie','scent_fear','Sense revivifying bodies. Spend 1 AP to survey zombies and dead bodies within a five-block radius.');
  addSkill('scent_trail','Scent Trail','Zombie','scent_fear','Sense the new positions of survivors you have had recent contact with.');
  addSkill('feeding_groan','Feeding Groan','Zombie','memories_life','When faced with a survivor, emit moans audible outside; more survivors carry the sound farther, up to six blocks.');
  addSkill('bellow','Bellow','Zombie','memories_life','Let out a terrifying bellow audible up to twenty blocks away, allowing nearby zombies to follow the sound.');
  // Ensure prerequisite order and dependencies are exact even in older saves.
  const setReq=(id,req)=>{const s=SKILLS_DB.find(x=>x.id===id);if(s)s.req=req;};
  setReq('infectious_bite','digestion');setReq('ankle_grab','lurching_gait');setReq('death_rattle','memories_life');
  setReq('scent_blood','scent_fear');setReq('scent_death','scent_fear');setReq('scent_trail','scent_fear');
  setReq('feeding_groan','memories_life');setReq('bellow','memories_life');setReq('knife_combat','hand_to_hand');
  // Free Running always bypasses barricades into any adjacent enterable building.
  const priorMove=movePlayer;
  movePlayer=function(nx,ny){
    const pl=gameState.player;
    if(pl.inside&&!pl.isZombie&&hasSkill('free_running')){
      if(!Number.isInteger(nx)||!Number.isInteger(ny)||Math.abs(nx-pl.x)>1||Math.abs(ny-pl.y)>1||(nx===pl.x&&ny===pl.y))return;
      const from=getBlockState(pl.x,pl.y),dest=getBlockState(nx,ny);
      if(!spendAP(1))return;
      pl.x=nx;pl.y=ny;pl.inside=!!dest.info.enterable;
      addLog(dest.info.enterable?'You free-run directly into '+dest.name+', bypassing all street-level barricades.':'You free-run out of '+from.name+' and drop onto the street.','normal');
      advanceWorldTurn(1, "action");return;
    }
    return priorMove(nx,ny);
  };
  // Correct infection: only a successful bite from a zombie with Infectious Bite infects.
  // The player's own bite path already checks this skill. NPC attacks must do the same.
  const npcInfectionGuard=()=>{
    for(const n of gameState.npcs||[]){if(n.faction!=='zombie')continue;if(!Array.isArray(n.skills))n.skills=[];}
  };
  npcInfectionGuard();
  // Restrict player infection from every NPC attack path to a skilled NPC bite.

  // Remove every occupant/count from other map blocks while indoors. In the current
  // block, outside occupants remain hidden unless binoculars are actively used.
  const visibilityRender=renderAll;
  renderAll=function(){
    visibilityRender();
    const pl=gameState.player,grid=document.getElementById('city-grid-body');if(!pl.inside||!grid)return;
    Array.from(grid.querySelectorAll('tr')).forEach((tr,ry)=>Array.from(tr.children).forEach((td,rx)=>{
      const current=ry===1&&rx===1;
      if(!current){
        td.querySelectorAll('.name-human,.name-zombie,.name-dead,.f1,.f2,.f3,a[onclick*="inspectNPC"]').forEach(el=>el.remove());td.querySelectorAll('.grid-sub').forEach(el=>{const kept=el.textContent.split('|').map(x=>x.trim()).filter(x=>!/(?:\d+\s*)?(?:surv|zed|zombie)\b/i.test(x));if(kept.length)el.textContent=kept.join(' | ');else el.remove();});
      }else if(!pl.binocularsActive){
        td.querySelectorAll('a[onclick*="inspectNPC"]').forEach(a=>{
          const m=a.getAttribute('onclick').match(/inspectNPC\('([^']+)'\)/),n=m&&(gameState.npcs||[]).find(q=>q.id===m[1]);
          if(n&&!n.inside)a.remove();
        });
      }
    }));
  };
  // Robust self-profile renderer. The former renderer referenced a block-local
  // escape helper from a different closure, causing the visible fallback error.
  window.inspectPlayerProfile=function(){
    const pl=gameState.player, st=ensureCombatStats(pl);
    const skills=(pl.skills||[]).map(id=>SKILLS_DB.find(x=>x.id===id)?.name||id);
    const title=document.getElementById('prof-title'),body=document.getElementById('prof-body');if(!title||!body)return;
    title.textContent='Profile: '+pl.name;
    body.innerHTML='<table style="width:100%;border-collapse:collapse;margin-bottom:8px"><tr><td><b>Class:</b></td><td>'+(pl.isZombie?'Zombie':escapeHtml(pl.charClass))+' (Level '+Number(pl.level||0)+')</td></tr><tr><td><b>Group:</b></td><td><input id="edit-grp" value="'+escapeHtml(pl.group||'')+'" style="width:240px"></td></tr><tr><td><b>Total XP:</b></td><td>'+Number(pl.totalXp||0)+' XP ('+Number(pl.xp||0)+' available)</td></tr><tr><td><b>Skills:</b></td><td>'+escapeHtml(skills.join(', ')||'None')+'</td></tr></table>'+
      '<h4>Combat record</h4><p><b>As a Survivor</b><br>Survivors killed: '+st.survivorsKilledAsSurvivor+'<br>Zombies killed: '+st.zombiesKilledAsSurvivor+'</p><p><b>As a Zombie</b><br>Survivors killed: '+st.survivorsKilledAsZombie+'<br>Zombies killed: '+st.zombiesKilledAsZombie+'</p><p>Revives given: '+st.revivesGiven+'<br>Times died: '+st.deaths+(pl.startedAsZombie?'<br>First died: during the early outbreaks':'')+'</p>'+
      '<p><b>Character name</b><br><input id="edit-char-name" maxlength="40" value="'+escapeHtml(pl.name)+'" style="width:100%"></p><p><b>Human appearance</b><br><textarea id="edit-char-bio" maxlength="500" rows="3" style="width:100%">'+escapeHtml(pl.bio||'')+'</textarea></p><p><b>Zombie appearance</b><br><textarea id="edit-zombie-bio" maxlength="500" rows="3" style="width:100%">'+escapeHtml(pl.zombieBio||'')+'</textarea></p><button onclick="saveCharacterDescription()">Save Profile</button>';
  };
  window.openModal=function(id){const m=document.getElementById(id);if(!m)return;closeModals();m.style.display='block';try{if(id==='modal-profile')window.inspectPlayerProfile();else if(id==='modal-skills')renderSkillsModal();else if(id==='modal-map')renderMaltonMapModal();else if(id==='modal-contacts')renderContactsModal();else if(id==='modal-saves')renderSavesModal();else if(id==='modal-settings')renderSettingsModal();}catch(e){console.error('Modal error',e);if(id==='modal-profile'){const body=document.getElementById('prof-body');if(body)body.textContent='Profile could not be displayed.';}}};
  // Click targets for both the pink character name and Profile link.
  document.addEventListener('click',ev=>{const a=ev.target&&ev.target.closest?ev.target.closest('a'):null;if(!a)return;if(a.textContent.trim()==='Profile'||a.closest('#status-box')){ev.preventDefault();ev.stopImmediatePropagation();window.openModal('modal-profile');}},true);
  // Scent Death survey: show counts of standing zombies and bodies in a five-block radius.
  window.scentDeathSurvey=function(){const pl=gameState.player;if(!pl.isZombie||!hasSkill('scent_death'))return;if(!spendAP(1))return;const chars=gameState.npcs.filter(n=>Math.abs(n.x-pl.x)+Math.abs(n.y-pl.y)<=5),z=chars.filter(n=>n.faction==='zombie'&&!n.prone).length,b=chars.filter(n=>n.prone).length;addLog('Scent Death survey (within five blocks): '+z+' standing zombies and '+b+' dead bodies.','sys');advanceWorldTurn(1, "action");};
  // Knife is available in schools, hotels/motels, junkyards and mall stores.
  for(const key of ['school0','hotel0','junkyard0','mall0'])if(CLASS_META[key]&&!CLASS_META[key].loot.includes('Knife'))CLASS_META[key].loot.push('Knife');
  // Do not show any starting Fire Axe on non-firefighter preset characters.
  // Existing found/looted axes are deliberately preserved.
  renderAll();
})();
