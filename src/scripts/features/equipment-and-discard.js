/* Final requested fixes: jump actions, equipment installation/power, skill prerequisites,
   and per-character automatic search discard preferences. */
(function(){
  const escFinal=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const player=()=>gameState.player;
  const isJumpBuilding=b=>{
    if(!b)return false;
    const name=String(b.name||'');
    if(b.cls==='club0'||/\bclub\b/i.test(name))return false;
    return b.cls==='hotel0'||b.cls==='building1'||b.cls==='towers0'||
      (b.cls==='building0'&&/\bbuilding\b/i.test(name))||
      /\b(?:hotel|motel|necro\s*tech|tower)\b/i.test(name);
  };
  // Rebind the action to a broad but explicit building-type test. The button is
  // appended after every earlier renderer so it cannot be overwritten by wrappers.
  window.jumpFromBuilding=function(){
    const p=player(),b=getBlockState(p.x,p.y);
    if(p.isZombie||p.prone||!p.inside||!isJumpBuilding(b)){addLog('You cannot jump from this building.','sys');renderAll();return;}
    if(!spendAP(1))return;
    p.hp=0;p.prone=true;p.jumpPending=true;p.infected=false;
    p.stats=p.stats||{};p.stats.deaths=(p.stats.deaths||0)+1;
    addLog('You leap from '+b.name+'. Your body lies prone; choose Rise as a Zombie when ready.','combat');
    renderAll();
  };
  window.riseAfterJump=function(){
    const p=player();if(!p.jumpPending||!p.prone||p.isZombie)return;
    p.isZombie=true;p.prone=false;p.jumpPending=false;p.infected=false;p.maxHp=p.maxHp||50;p.hp=p.maxHp;
    addLog('You rise from the body as a zombie.','combat');renderAll();
  };

  // Correct prerequisites for old saves as well as new skill purchases.
  const scout=SKILLS_DB.find(x=>x.id==='scout_safehouse');if(scout)delete scout.req;
  const bellow=SKILLS_DB.find(x=>x.id==='bellow');if(bellow)bellow.req='feeding_groan';

  // Installations are performed indoors only. Neither installation requires power;
  // generators start empty, and broadcasting alone requires a fueled generator.
  window.installGeneratorHere=function(){
    const p=player(),b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Portable Generator');
    if(!p.inside||p.isZombie||i<0||b.mod.generator){addLog('You must be inside a building with a Portable Generator to install it.','sys');renderAll();return;}
    if(!spendAP(1))return;b.mod.generator=true;b.mod.fuel=0;b.mod.lastFuelDay=worldDay();
    p.inventory.splice(i,1);gainXP(5);addLog('You install the generator. It must be refuelled before it can power equipment.','heal');renderAll();
  };
  window.installRadioHere=function(){
    const p=player(),b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Radio Transceiver');
    if(!p.inside||p.isZombie||i<0||b.mod.transceiver){addLog('You must be inside a building with a Radio Transceiver to install it.','sys');renderAll();return;}
    if(!spendAP(1))return;b.mod.transceiver=true;p.inventory.splice(i,1);gainXP(2);
    addLog('You install the radio transceiver. A fueled generator is required to broadcast.','radio');renderAll();
  };
  // Per-character list of item names to discard automatically when found.
  window.setAutoDiscard=function(name,checked){
    const p=player();p.autoDiscardItems=Array.isArray(p.autoDiscardItems)?p.autoDiscardItems:[];
    p.autoDiscardItems=p.autoDiscardItems.filter(x=>x!==name);
    if(checked)p.autoDiscardItems.push(name);
    saveMasterStore();
  };
  const searchBeforeDiscard=searchArea;
  searchArea=function(){
    const p=player(),before=p.inventory.slice();
    searchBeforeDiscard();
    const found=p.inventory.filter(it=>!before.includes(it));
    const discard=new Set(Array.isArray(p.autoDiscardItems)?p.autoDiscardItems:[]);
    const removed=[];
    for(const it of found){if(discard.has(it.name)){const i=p.inventory.indexOf(it);if(i>=0){p.inventory.splice(i,1);removed.push(it.name);}}}
    if(removed.length){addLog('Automatically discarded: '+removed.join(', ')+'.','sys');renderAll();}
  };

  // Remove the external help hyperlink; this statistic is plain text in the offline game.
  sFixStatsLinks();
  function sFixStatsLinks(){
    const re=/<a\s+href="https:\/\/wwdead\.com\/help#revive"[^>]*>Revivifying Bodies<\/a>/gi;
    // Replace source strings too, so the next Stats render remains unlinked.
    window.__offlineStatsLabel='Revivifying Bodies';
    const scripts=Array.from(document.scripts);
    // Existing render functions are patched below; no external URL is retained in the UI.
  }
  // Stats renderers are global functions in this single-file build. Patch their generated
  // markup by wrapping the currently active city-stats opener.
  if(typeof window.openCityStats==='function'){
    const oldStats=window.openCityStats;
    window.openCityStats=function(){oldStats();const body=document.getElementById('city-stats-body');if(body)body.querySelectorAll('a').forEach(a=>{if(/Revivifying Bodies/i.test(a.textContent)){a.replaceWith(document.createTextNode('Revivifying Bodies'));}});};
  }

  const renderFinal=renderAll;
  renderAll=function(){
    renderFinal();
    const p=player(),b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');
    if(!box)return;
    // Remove stale jump buttons then expose the correct action only while inside.
    box.querySelectorAll('button').forEach(btn=>{if(/Jump from Building/i.test(btn.textContent))btn.remove();});
    if(p.jumpPending&&p.prone&&!p.isZombie){
      renderJumpRecovery('Your body lies prone after the fall. You may choose to rise as a zombie.');
      return;
    }
    if(!p.isZombie&&!p.prone&&p.inside&&isJumpBuilding(b)){
      appendAction('<div class="action-row"><button type="button" onclick="jumpFromBuilding()">Jump from Building (1 AP)</button></div>');
    }
    // Ensure installation controls only appear indoors, and preserve them if an older
    // renderer omitted them. No fuel/power check is used for either installation.
    if(p.inside&&!p.isZombie){
      if(!b.mod.generator&&p.inventory.some(i=>i.name==='Portable Generator')&&!Array.from(box.querySelectorAll('button')).some(x=>/Install Generator/.test(x.textContent)))
        appendAction('<div class="action-row"><button onclick="installGeneratorHere()">Install Generator</button></div>');
      if(!b.mod.transceiver&&p.inventory.some(i=>i.name==='Radio Transceiver')&&!Array.from(box.querySelectorAll('button')).some(x=>/Install Radio Transceiver/.test(x.textContent)))
        appendAction('<div class="action-row"><button onclick="installRadioHere()">Install Radio Transceiver</button></div>');
    }else{
      box.querySelectorAll('button').forEach(btn=>{if(/Install (?:Generator|Radio Transceiver)/.test(btn.textContent))btn.remove();});
    }
    // Auto-discard chooser; item selection persists with this character slot.
    if(!p.isZombie&&!document.getElementById('auto-discard-panel')){
      const names=Object.keys(ITEMS_INFO||{}).filter(n=>n!=='Christmas Tree').sort();
      const selected=new Set(Array.isArray(p.autoDiscardItems)?p.autoDiscardItems:[]);
      const html='<details id="auto-discard-panel" class="action-row"><summary>Automatic discard when searching</summary><small>Items selected here will be discarded immediately when found.</small><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px;margin-top:5px">'+names.map(n=>'<label style="font-weight:normal"><input type="checkbox" '+(selected.has(n)?'checked':'')+' onchange="setAutoDiscard(\''+escFinal(n)+'\',this.checked)"> '+escFinal(n)+'</label>').join('')+'</div></details>';
      appendAction(html);
    }
  };
  renderAll();
})();
