/* =====================================================================
   OFFLINE ENHANCEMENT LAYER — local map visibility,
   movement/barricade rules, and equipment.
   ===================================================================== */
(function(){
  const oldRenderAll = renderAll;
  // Character movement: ordinary survivors can enter/leave up to VSB+2;
  // zombies must reduce all barricades to zero before passing through.
  enterBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y); if(p.prone||p.inside||!b.info.enterable)return;
    if(p.isZombie && b.mod.barricade>0){addLog('The barricades are blocking entry. Smash them down first.','combat');renderAll();return;}
    if(!p.isZombie && b.mod.barricade>=9){addLog('The building is heavily barricaded or worse; you cannot enter.','sys');renderAll();return;}
    if(!spendAP(1))return; p.inside=true; addLog('You enter '+b.name+'.','normal'); advanceWorldTurn(1, "action");
  };
  exitBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y); if(!p.inside)return;
    if(p.isZombie && b.mod.barricade>0){addLog('The barricades block your exit. Smash them down first.','combat');renderAll();return;}
    if(!p.isZombie && b.mod.barricade>=9){addLog('The building is heavily barricaded or worse; you cannot leave through the barricaded doors.','sys');renderAll();return;}
    if(!spendAP(1))return; p.inside=false; addLog('You step outside onto the street.','normal'); advanceWorldTurn(1, "action");
  };
  const baseMovePlayer=movePlayer;
  movePlayer=function(nx,ny){
    const p=gameState.player;
    if(p.inside && !p.isZombie && hasSkill('free_running')){
      const dest=getBlockState(nx,ny);
      if(dest.info.enterable && dest.mod.barricade>=9){addLog('That building is heavily barricaded or worse; you cannot free-run inside.','sys');renderAll();return;}
    }
    baseMovePlayer(nx,ny);
  };
  // Show people and totals on every visible block; local interior/outdoor lists
  // remain exact in the location panel (same building/street only).
  renderAll=function(){
    oldRenderAll();
    const p=gameState.player, grid=document.getElementById('city-grid-body'); if(!grid)return;
    let idx=0;
    for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++,idx++){
      const gx=p.x+dx,gy=p.y+dy,td=grid.querySelectorAll('tr')[dy+1]?.children[dx+1]; if(!td||gx<0||gx>99||gy<0||gy>99)continue;
      const humans=gameState.npcs.filter(n=>n.x===gx&&n.y===gy&&n.faction==='human');
      const zeds=gameState.npcs.filter(n=>n.x===gx&&n.y===gy&&n.faction==='zombie');
      const b=getBlockState(gx,gy), title=b.name+(b.cls==='building1'?' [NT]':'');
      const here=dx===0&&dy===0;
      const btn=here?'grid-btn-here':(b.info.enterable?'grid-btn-enter':'grid-btn-move');
      let html='<span class="'+btn+'">'+esc(title)+'</span>';
      if(b.info.enterable && gameState.settings.showCoords)html+='<div class="grid-sub">'+BARRICADE_SHORT[b.mod.barricade]+'</div>';
      if(humans.length||zeds.length){
        html+='<div class="grid-sub">'+(humans.length?humans.length+' survivor'+(humans.length===1?'':'s'):'')+(humans.length&&zeds.length?' | ':'')+(zeds.length?zeds.length+' zombie'+(zeds.length===1?'':'s'):'')+'</div>';
        const visibleHumans=humans.slice(0,4);
        if(visibleHumans.length)html+='<div>'+visibleHumans.map(h=>'<a class="f1" onclick="event.stopPropagation();inspectNPC(\''+esc(h.id)+'\')">'+esc(h.name)+'</a>').join(' ')+'</div>';
        if(humans.length>4)html+='<div class="grid-sub">+'+(humans.length-4)+' more survivors</div>';
      }
      if(gameState.settings.showCoords)html+='<div class="grid-sub">['+gx+','+gy+']</div>';
      td.innerHTML=html;
    }
  };

  // Equipment installation and zombie sabotage.
  const baseUseItem=useItem;
  useItem=function(idx,target){
    const p=gameState.player,item=p.inventory[idx],b=getBlockState(p.x,p.y);if(!item){return;}
    if(item.name==='Radio Transceiver'){
      if(!p.inside){addLog('Install the radio transceiver from inside a building.','sys');renderAll();return;}
      if(!spendAP(1))return;b.mod.transceiver=true;p.inventory.splice(idx,1);gainXP(2);addLog('You install a radio transceiver in '+b.name+'. (+2 XP)','radio');saveMasterStore();renderAll();return;
    }
    baseUseItem(idx,target);
  };
  attackInstalledEquipment=function(kind){
    const p=gameState.player,b=getBlockState(p.x,p.y);if(!p.isZombie||!p.inside)return;
    if(kind==='generator'&&!b.mod.generator)return;if(kind==='radio'&&!b.mod.transceiver)return;
    if(!spendAP(1))return;
    if(kind==='generator'){b.mod.generator=false;b.mod.fuel=0;addLog('You smash the installed generator, destroying it.','combat');}
    else{b.mod.transceiver=false;addLog('You tear apart the installed radio transceiver.','combat');}
    gainXP(5);advanceWorldTurn(1, "action");
  };
  // Add visible equipment actions to the existing action panel.
  const baseRenderActions=renderAll;
  renderAll=function(){
    baseRenderActions();const p=gameState.player,b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');if(!box)return;
    if(p.inside&&!p.isZombie){
      let extra='';if(!b.mod.generator&&p.inventory.some(i=>i.name==='Portable Generator'))extra+='<button onclick="installGeneratorHere()">Install Generator</button>';
      if(b.mod.generator&&p.inventory.some(i=>i.name==='Fuel Can'))extra+='<button onclick="refuelGeneratorHere()">Refuel Generator</button>';
      if(!b.mod.transceiver&&p.inventory.some(i=>i.name==='Radio Transceiver'))extra+='<button onclick="installRadioHere()">Install Radio Transceiver</button>';
      if(b.mod.transceiver)extra+='<span class="hl-good">Radio transceiver installed</span>';
      if(extra)appendAction('<div class="action-row">'+extra+'</div>');
    }
    if(p.inside&&p.isZombie){let extra='';if(b.mod.generator)extra+='<button onclick="attackInstalledEquipment(\'generator\')">Smash Generator</button>';if(b.mod.transceiver)extra+='<button onclick="attackInstalledEquipment(\'radio\')">Smash Radio Transceiver</button>';if(extra)appendAction('<div class="action-row">'+extra+'</div>');}
    saveMasterStore();
  };
  installGeneratorHere=function(){const p=gameState.player,b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Portable Generator');if(!p.inside||i<0||b.mod.generator)return;if(!spendAP(1))return;b.mod.generator=true;b.mod.fuel=5;b.mod.lastFuelDay=worldDay();p.inventory.splice(i,1);gainXP(5);addLog('You install a generator with five days of fuel.','heal');renderAll();};
  refuelGeneratorHere=function(){const p=gameState.player,b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Fuel Can');if(!p.inside||i<0||!b.mod.generator)return;if(!spendAP(1))return;b.mod.fuel=Math.min(10,(b.mod.fuel||0)+5);b.mod.lastFuelDay=worldDay();p.inventory.splice(i,1);gainXP(3);addLog('Generator refuelled. Fuel: '+b.mod.fuel+'/10.','heal');renderAll();};
  installRadioHere=function(){const p=gameState.player,b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Radio Transceiver');if(!p.inside||i<0||b.mod.transceiver)return;if(!spendAP(1))return;b.mod.transceiver=true;p.inventory.splice(i,1);gainXP(2);addLog('Radio transceiver installed.','radio');renderAll();};

  renderAll();
})();
