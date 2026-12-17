/* Final reliability patch: Construction action, eligible building jumps, and Scout loadout. */
(function(){
  const pl=()=>gameState.player;
  const isJumpableNow=b=>{
    if(!b)return false;
    const n=String(b.name||'');
    const label=String((b.info&&b.info.label)||'');
    if(b.cls==='club0'||/\bclub\b/i.test(n+' '+label))return false;
    return ['hotel0','building1','towers0'].includes(b.cls) ||
      (b.cls==='building0' && /\b(?:building|motel|hotel|tower|necro\s*tech)\b/i.test(n)) ||
      /\b(?:hotel|motel|necro\s*tech|tower)\b/i.test(n+' '+label);
  };

  // Rebind both names so inline onclick handlers and direct calls reach the same function.
  window.barricadeBuilding=function(){
    const p=pl(),b=getBlockState(p.x,p.y);
    if(p.isZombie||!p.inside){addLog('You must be inside a building to barricade it.','sys');renderAll();return;}
    if(!p.skills.includes('construction')){addLog('You need Construction to build barricades.','sys');renderAll();return;}
    const level=Math.max(0,Number(b.mod.barricade)||0);
    if(level>=16){addLog('The barricades are already at the maximum level.','sys');renderAll();return;}
    if(level===7&&!confirm("It's looking very strong, now - any further barricading will prevent survivors from climbing in."))return;
    if(!spendAP(1))return;
    // A successful attempt reinforces one level; the first one also closes the doors.
    if(Math.random()<0.78){
      b.mod.barricade=level===0?2:Math.min(16,level+1);
      gainXP(1);
      addLog('You successfully reinforce the barricades. '+(BARRICADE_NAMES[b.mod.barricade]||'The barricades are reinforced.')+' (+1 XP)','normal');
    }else addLog('Your attempt to reinforce the barricades fails; the materials do not hold.','sys');
    advanceWorldTurn(1, "action");
  };
  barricadeBuilding=window.barricadeBuilding;

  window.jumpFromBuilding=function(){
    const p=pl(),b=getBlockState(p.x,p.y);
    if(p.isZombie||p.prone||!p.inside||!isJumpableNow(b)){addLog('You cannot jump from this building.','sys');renderAll();return;}
    if(!spendAP(1))return;
    p.hp=0;p.prone=true;p.jumpPending=true;p.infected=false;
    p.stats=p.stats||{};p.stats.deaths=(p.stats.deaths||0)+1;
    addLog('You leap from '+b.name+'. Your body lies prone; choose Rise as a Zombie when ready.','combat');
    renderAll();
  };
  window.riseAfterJump=function(){
    const p=pl();if(!p.jumpPending||!p.prone||p.isZombie)return;
    p.isZombie=true;p.prone=false;p.jumpPending=false;p.infected=false;p.hp=p.maxHp||50;
    addLog('You rise from the body as a zombie.','combat');renderAll();
  };

  const previousRender=renderAll;
  renderAll=function(){
    // Keep the rest of the interface rendering even if a legacy renderer throws.
    try{previousRender();}catch(err){console.error('Legacy render error:',err);}
    const p=pl(),b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');
    if(!box)return;
    // Remove stale duplicate controls before rebuilding the relevant actions.
    box.querySelectorAll('[data-final-action="jump"],[data-final-action="barricade"]').forEach(x=>x.remove());
    if(p.jumpPending&&p.prone&&!p.isZombie){
      box.insertAdjacentHTML('beforeend','<div class="action-row" data-final-action="jump"><button type="button" onclick="riseAfterJump()">Rise as a Zombie</button></div>');
    }else if(!p.isZombie&&!p.prone&&p.inside&&isJumpableNow(b)){
      box.insertAdjacentHTML('beforeend','<div class="action-row" data-final-action="jump"><button type="button" onclick="window.jumpFromBuilding()">Jump from Building (1 AP)</button></div>');
    }
    if(!p.isZombie&&p.inside&&p.skills.includes('construction')){
      const already=Array.from(box.querySelectorAll('button')).some(x=>/barricade the building/i.test(x.textContent));
      if(!already)box.insertAdjacentHTML('beforeend','<div class="action-row" data-final-action="barricade"><button type="button" onclick="window.barricadeBuilding()">Barricade the building (1 AP)</button></div>');
    }
  };
  renderAll();
})();
