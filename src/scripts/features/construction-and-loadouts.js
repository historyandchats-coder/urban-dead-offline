/* Final reliability patch: Construction action, eligible building jumps, and Scout loadout. */
(function(){
  const pl=()=>gameState.player;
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

  const previousRender=renderAll;
  renderAll=function(){
    // Let save transactions reject a candidate that fails to render.
    try {
      previousRender();
    } catch (err) {
      if (previewingSaveChange) throw err;
      console.error('Legacy render error:', err);
    }
    const p=pl(),b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');
    if(!box)return;
    // Remove stale duplicate controls before rebuilding the relevant actions.
    box.querySelectorAll('[data-final-action="jump"],[data-final-action="barricade"]').forEach(x=>x.remove());
    if(p.jumpPending&&p.prone&&!p.isZombie){
      renderJumpRecovery('Your body lies prone after the fall. You may choose to rise as a zombie.');
      return;
    }
    if(!p.isZombie&&!p.prone&&p.inside&&canJumpFromBuilding(b)){
      appendAction('<div class="action-row" data-final-action="jump"><button type="button" onclick="window.jumpFromBuilding()">Jump from Building (1 AP)</button></div>');
    }
    if(!p.isZombie&&p.inside&&p.skills.includes('construction')){
      const already=Array.from(box.querySelectorAll('button')).some(x=>/barricade the building/i.test(x.textContent));
      if(!already)appendAction('<div class="action-row" data-final-action="barricade"><button type="button" onclick="window.barricadeBuilding()">Barricade the building (1 AP)</button></div>');
    }
  };
  renderAll();
})();
