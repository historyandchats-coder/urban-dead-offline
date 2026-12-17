/* Final correction: exact heavily-barricaded threshold and knife accuracy. */
(function(){
  const p=()=>gameState.player;
  const HEAVY_BARRICADE_LEVEL=9; // HB is level 9 on the expanded 0-16 scale.
  const previousMove=window.movePlayer;
  window.exitBuilding=function(){
    const ch=p();
    if(!ch.inside)return;
    const b=getBlockState(ch.x,ch.y);
    if(!ch.isZombie && Number(b.mod.barricade||0)>=HEAVY_BARRICADE_LEVEL){
      addLog('The barricades are too heavy to step straight outside. Click an adjacent block to leave.','sys');
      renderAll();return;
    }
    if(ch.isZombie){
      // Retain the zombie-specific door/barricade rules from the existing game.
      if(Number(b.mod.barricade||0)>=2){addLog('You are trapped inside by barricades! Smash the barricades to break out.','combat');renderAll();return;}
    }
    if(!spendAP(1))return;
    ch.inside=false;
    addLog('You step outside onto the street.','normal');
    advanceWorldTurn(1, "action");
  };

  window.movePlayer=function(nx,ny){
    const ch=p();
    if(!Number.isInteger(nx)||!Number.isInteger(ny)||nx<0||nx>99||ny<0||ny>99)return;
    if(!ch.inside||ch.isZombie)return previousMove(nx,ny);

    // Free Running allows entry into every enterable building, regardless of
    // barricade level, and also permits moving directly out to the street.
    const hasFR=hasSkill('free_running');
    const from=getBlockState(ch.x,ch.y),dest=getBlockState(nx,ny);
    if(hasFR){
      if(Math.abs(nx-ch.x)>1||Math.abs(ny-ch.y)>1||(nx===ch.x&&ny===ch.y))return;
      if(ch.prone){ch.prone=false;ch.hp=Math.max(1,ch.hp);addLog('You get back on your feet.','sys');}
      if(!spendAP(1))return;
      ch.x=nx;ch.y=ny;ch.inside=!!dest.info.enterable;
      addLog(dest.info.enterable?'You free-run directly from '+from.name+' into '+dest.name+', bypassing all barricades.':'You free-run out of '+from.name+' and drop onto the street.','normal');
      advanceWorldTurn(1, "action");return;
    }

    // Without Free Running, HB or stronger prevents stepping straight outside;
    // clicking an adjacent map block gets the survivor out into the street.
    if(Number(from.mod.barricade||0)>=HEAVY_BARRICADE_LEVEL){
      if(Math.abs(nx-ch.x)>1||Math.abs(ny-ch.y)>1||(nx===ch.x&&ny===ch.y))return;
      if(ch.prone){ch.prone=false;ch.hp=Math.max(1,ch.hp);addLog('You get back on your feet.','sys');}
      if(!spendAP(1))return;
      ch.x=nx;ch.y=ny;ch.inside=false;
      addLog('You climb out past the heavy barricades and move to '+dest.name+'.','normal');
      advanceWorldTurn(1, "action");return;
    }

    // Below HB, ordinary movement first steps outside, then moves to the
    // selected adjacent block, matching the normal two-action movement rule.
    if(ch.prone){ch.prone=false;ch.hp=Math.max(1,ch.hp);addLog('You get back on your feet.','sys');}
    if(!spendAP(1))return;
    ch.inside=false;
    addLog('You step outside '+from.name+'.','normal');
    const cost=(ch.isZombie&&!hasSkill('lurching_gait'))?2:1;
    if(!spendAP(cost)){renderAll();return;}
    ch.x=nx;ch.y=ny;ch.inside=false;
    addLog('You move to '+dest.name+' ['+nx+', '+ny+'] in '+getSuburbName(nx,ny)+'.','normal');
    advanceWorldTurn(1, "action");
  };

  // Base knife chance is 20%. Hand-to-Hand adds 15%; Knife Combat adds
  // another 15%, for exact totals of 20%, 35%, and 50% respectively.
  const previousHasSkill=hasSkill;
  const previousAttack=window.attackNPC;
  window.attackNPC=function(id,mode){
    const ch=p(),idx=Number.parseInt(mode,10),item=Number.isInteger(idx)&&!ch.isZombie?ch.inventory[idx]:null;
    if(!item||item.name!=='Knife')return previousAttack(id,mode);
    const oldAcc=ITEMS_INFO.Knife.acc;
    const oldHasSkill=hasSkill;
    ITEMS_INFO.Knife.acc=previousHasSkill('knife_combat')?35:20;
    // The existing Knife Combat wrapper adds its own +15 to the base item
    // accuracy. Suppress that wrapper's extra adjustment; the 35 base above
    // already includes it. The core attack still applies Hand-to-Hand +15.
    hasSkill=function(skill){return skill==='knife_combat'?false:oldHasSkill(skill);};
    try{return previousAttack(id,mode);}
    finally{hasSkill=oldHasSkill;ITEMS_INFO.Knife.acc=oldAcc;}
  };
  renderAll();
})();
