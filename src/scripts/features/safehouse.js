/* Scout Safehouse skill effect. */
(function(){
  const baseSpend=spendAP;
  spendAP=function(amount){
    const pl=gameState.player,sh=pl.safehouse;
    if(hasSkill('scout_safehouse')&&sh&&sh.scouted&&pl.inside&&pl.x===sh.x&&pl.y===sh.y){
      const b=getBlockState(sh.x,sh.y);
      if(b.mod.ruined){sh.scouted=false;}
      else if(Math.random()<0.10){addLog('Your memorised safehouse layout saves you time. This action costs no AP.','sys');return true;}
    }
    return baseSpend(amount);
  };
  window.scoutSafehouse=function(){
    const pl=gameState.player,sh=pl.safehouse;
    if(!hasSkill('scout_safehouse')||!pl.inside||!sh||pl.x!==sh.x||pl.y!==sh.y||sh.scouted)return;
    if(!spendAP(30))return;
    sh.scouted=true;addLog('You spend 30 AP scouting and memorising your safehouse layout. Future AP-costing actions here have a 10% chance to cost no AP until you die or the building is ruined.','sys');
    advanceWorldTurn(1, "action");
  };
  const baseRender=renderAll;
  renderAll=function(){
    baseRender();const pl=gameState.player,box=document.getElementById('actions-box'),sh=pl.safehouse;
    if(box&&hasSkill('scout_safehouse')&&pl.inside&&sh&&pl.x===sh.x&&pl.y===sh.y&&!sh.scouted){box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="scoutSafehouse()">Scout Safehouse (30 AP)</button></div>');}
  };
  const baseKill=killPlayer;
  killPlayer=function(reason){if(gameState.player.safehouse)gameState.player.safehouse.scouted=false;return baseKill(reason);};
  renderAll();
})();
