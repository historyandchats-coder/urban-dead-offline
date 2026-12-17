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
  renderAll();
})();
