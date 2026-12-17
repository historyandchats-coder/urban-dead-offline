/* Reliability fixes: profile/stats navigation, indoor visibility, and voluntary rising. */
(function(){
  const escFix = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const eligibleJump = b => !!b && (b.cls==='hotel0' || b.cls==='building1' || b.cls==='towers0' || (b.cls==='building0' && /\bBuilding\b/i.test(b.name||'')));

  // Make modal opening a single, explicit global entry point. Show the modal
  // before rendering its contents so a profile-rendering issue cannot make
  // the click appear to do nothing.
  window.openModal = function(id){
    const modal=document.getElementById(id);
    if(!modal)return;
    closeModals();
    modal.style.display='block';
    try{
      if(id==='modal-skills')renderSkillsModal();
      else if(id==='modal-profile')inspectPlayerProfile();
      else if(id==='modal-map')renderMaltonMapModal();
      else if(id==='modal-contacts')renderContactsModal();
      else if(id==='modal-saves')renderSavesModal();
      else if(id==='modal-settings')renderSettingsModal();
    }catch(err){
      console.error('Modal content error:',err);
      if(id==='modal-profile'){
        const body=document.getElementById('prof-body');
        if(body)body.innerHTML='<p>Profile details could not be rendered. Your character data is still saved.</p>';
      }
    }
  };

  // Recreate a known-good Stats entry and modal even if an earlier enhancement
  // failed while attaching its click handler.
  let statsModal=document.getElementById('modal-city-stats');
  if(!statsModal){
    statsModal=document.createElement('div');statsModal.id='modal-city-stats';statsModal.className='modal-bg';
    statsModal.innerHTML='<div class="modal-card"><div class="modal-top"><h3>The City of Malton</h3><button type="button" id="close-city-stats">Close</button></div><div id="city-stats-body"></div></div>';
    document.body.appendChild(statsModal);
  }
  const statsLink=document.querySelector('[data-city-stats]') || Array.from(document.querySelectorAll('a')).find(a=>a.textContent.trim()==='Stats');
  if(statsLink){statsLink.id='btn-city-stats';statsLink.href='#city-stats';statsLink.removeAttribute('onclick');}
  else {
    const profileLink=Array.from(document.querySelectorAll('a')).find(a=>a.textContent.trim()==='Profile');
    if(profileLink&&profileLink.parentElement){
      const a=document.createElement('a');a.className='y';a.id='btn-city-stats';a.href='#city-stats';a.textContent='Stats';profileLink.parentElement.appendChild(a);
    }
  }
  window.openCityStats=function(){
    const all=[gameState.player,...(gameState.npcs||[]).filter(n=>!n.idleOut)];
    const standing=all.filter(c=>!c.prone);
    const survivors=standing.filter(c=>c.faction==='human'||(!c.faction&&!c.isZombie));
    const zombies=standing.filter(c=>c.faction==='zombie'||c.isZombie);
    const bodies=all.filter(c=>c.prone).length;
    const hunters=standing.filter(c=>!c.isZombie&&c.faction!=='zombie'&&String(c.charClass||c.role||'').toLowerCase().includes('hunter')).length;
    const rotters=standing.filter(c=>(c.faction==='zombie'||c.isZombie)&&(c.skills||[]).includes('brain_rot')).length;
    const suburbs={};
    for(const c of all){if(c.prone)continue;const n=getSuburbName(c.x,c.y);suburbs[n]=(suburbs[n]||0)+1;}
    const top=Object.entries(suburbs).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5);
    const pct=n=>standing.length?Math.round(n/standing.length*100):0;
    const trees=Object.values(gameState.blockMods||{}).filter(m=>m&&m.christmasTree&&!m.christmasTreeTaken).length;
    const body=document.getElementById('city-stats-body');
    body.innerHTML='<p>Active Characters : <b>'+all.length+'</b><br>Standing Survivors : '+survivors.length+' ('+pct(survivors.length)+'%)<br>Standing Zombies : '+zombies.length+' ('+pct(zombies.length)+'%)<br>Dead Bodies : '+bodies+'<br>Revivifying Bodies : 0<br>Standing Zombie Hunters : '+hunters+'<br>Standing Brain Rotters : '+rotters+'<br>Christmas Trees : '+trees+'</p><p><small>(Active Characters are simulated characters that have not idled out. Dead bodies include prone survivors and zombies.)</small></p><h4>Most Populated Suburbs:</h4><ol>'+top.map(x=>'<li>'+escFix(x[0])+'</li>').join('')+'</ol>';
    closeModals();statsModal.style.display='block';
  };
  document.addEventListener('click',function(ev){
    const a=ev.target&&ev.target.closest?ev.target.closest('a'):null;
    if(a&&(a.id==='btn-city-stats'||a.textContent.trim()==='Stats')){ev.preventDefault();ev.stopImmediatePropagation();window.openCityStats();return;}
    if(a&&(a.textContent.trim()==='Profile'||a.closest('#status-box'))){ev.preventDefault();ev.stopImmediatePropagation();window.openModal('modal-profile');return;}
    if(ev.target&&ev.target.id==='close-city-stats'){closeModals();}
  },true);

  // If indoors, only show occupants of this same building. Binoculars allow
  // viewing the street in the current block, but do not reveal distant blocks.
  const renderBeforeIndoorFilter=renderAll;
  renderAll=function(){
    renderBeforeIndoorFilter();
    const p=gameState.player,grid=document.getElementById('city-grid-body');
    if(!p.inside||!grid)return;
    Array.from(grid.querySelectorAll('tr')).forEach((tr,ry)=>Array.from(tr.children).forEach((td,rx)=>{
      const isCurrent=ry===1&&rx===1;
      if(isCurrent){
        // Binoculars reveal the street only in this same block. Otherwise,
        // remove outside occupants and the aggregate outside-occupant counts.
        if(!p.binocularsActive){
          td.querySelectorAll('a[onclick*="inspectNPC"]').forEach(a=>{
            const hit=a.getAttribute('onclick').match(/inspectNPC\('([^']+)'\)/),id=hit&&hit[1];
            const npc=gameState.npcs.find(n=>n.id===id);
            if(npc&&!npc.inside)a.remove();
          });
          td.querySelectorAll('.grid-sub').forEach(el=>{if(/\b(?:surv|zombie|zed)\b/i.test(el.textContent))el.remove();});
        }
      }else{
        td.querySelectorAll('a[onclick*="inspectNPC"]').forEach(a=>a.remove());
        td.querySelectorAll('.grid-sub').forEach(el=>{if(/\b(?:surv|zombie|zed)\b/i.test(el.textContent))el.remove();});
        // Some render versions output plain survivor-count/name divs.
        td.querySelectorAll('div').forEach(el=>{if(/\b(?:surv|zombie|zed)\b/i.test(el.textContent)&&!el.querySelector('.grid-btn-enter,.grid-btn-move'))el.remove();});
      }
    }));
  };

  // Jumping is available from hotels/motels, named buildings, NecroTech buildings, and towers. The body remains prone until the player
  // explicitly chooses to rise as a zombie.
  window.jumpFromBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie||p.prone||!p.inside||!eligibleJump(b))return;
    if(!spendAP(1))return;
    p.hp=0;p.prone=true;p.jumpPending=true;p.infected=false;
    p.stats=p.stats||{};p.stats.deaths=(p.stats.deaths||0)+1;
    addLog('You leap from the building. Your body lies prone; you may choose to rise as a zombie.','combat');
    renderAll();
  };
  window.riseAfterJump=function(){
    const p=gameState.player;
    if(!p.jumpPending||!p.prone||p.isZombie)return;
    p.isZombie=true;p.prone=false;p.jumpPending=false;p.infected=false;
    p.maxHp=(hasSkill('flesh_rot')||hasSkill('body_building'))?60:50;p.hp=p.maxHp;
    addLog('You rise from the body as a zombie.','combat');
    renderAll();
  };
  const baseRenderForJump=renderAll;
  renderAll=function(){
    baseRenderForJump();
    const p=gameState.player,b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');
    if(!box)return;
    if(p.jumpPending&&p.prone&&!p.isZombie){
      box.innerHTML='<p>Your body lies prone after the fall. You can choose to rise as a zombie.</p><div class="action-row"><button onclick="riseAfterJump()">Rise as a Zombie</button></div>';
    }else if(!p.isZombie&&!p.prone&&p.inside&&eligibleJump(b)){
      box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="jumpFromBuilding()">Jump from Building (1 AP)</button></div>');
    }
  };
  const moveBeforeJump=movePlayer;
  movePlayer=function(x,y){if(gameState.player.jumpPending){addLog('You must rise as a zombie before moving.','sys');renderAll();return;}return moveBeforeJump(x,y);};

  // NPC survivor profiles can also be made to jump and then explicitly rise.
  const inspectNpcBeforeJump=inspectNPC;
  inspectNPC=function(id){
    inspectNpcBeforeJump(id);
    const n=gameState.npcs.find(x=>x.id===id);if(!n)return;
    const body=document.getElementById('prof-body');if(!body)return;
    if(n.jumpPending&&n.prone&&n.faction==='human'){
      body.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="riseNPCAsZombie(\''+escFix(id)+'\')">Rise as a Zombie</button></div>');
    }else if(n.faction==='human'&&!n.prone&&n.inside&&eligibleJump(getBlockState(n.x,n.y))){
      body.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="jumpNPCFromBuilding(\''+escFix(id)+'\')">Jump from Building</button></div>');
    }
    document.getElementById('modal-profile').style.display='block';
  };
  window.jumpNPCFromBuilding=function(id){
    const n=gameState.npcs.find(x=>x.id===id);if(!n||n.faction!=='human'||n.prone||!n.inside||!eligibleJump(getBlockState(n.x,n.y)))return;
    n.hp=0;n.prone=true;n.jumpPending=true;n.infected=false;
    addLog(n.name+' jumps from the building and lies prone.','combat');inspectNPC(id);
  };
  window.riseNPCAsZombie=function(id){
    const n=gameState.npcs.find(x=>x.id===id);if(!n||!n.jumpPending||!n.prone||n.faction!=='human')return;
    n.faction='zombie';n.role='Undead';n.behavior='zombie';n.weapon='Claws & Teeth';n.prone=false;n.jumpPending=false;n.hp=n.maxHp||50;n.maxHp=n.maxHp||50;
    addLog(n.name+' rises as a zombie.','combat');inspectNPC(id);renderAll();
  };

  // Existing player and NPC records remain backward-compatible; no migration
  // is required until a character uses the new jump action.
  renderAll();
})();
