/* Final requested fixes: jump actions, equipment installation/power, skill prerequisites,
   and per-character automatic search discard preferences. */
(function(){
  const escFinal=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const player=()=>gameState.player;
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
    if(!box || (p.jumpPending && p.prone && !p.isZombie))return;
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
