(function(){
  // Keep both profile entry points reliably clickable, including browsers that
  // do not activate anchors without a real href.
  document.addEventListener('click',function(ev){
    const a=ev.target&&ev.target.closest?ev.target.closest('a'):null;
    if(!a)return;
    if(a.textContent.trim()==='Profile' || a.closest('#status-box')){
      ev.preventDefault();ev.stopPropagation();openModal('modal-profile');
    }
  },true);
  // A portable pair of binoculars lets an indoor character inspect the street
  // in the same block. Without active binoculars the existing indoor/outdoor
  // visibility separation remains in force.
  ITEMS_INFO.Binoculars={type:'utility',weight:1,desc:'Use to observe characters outside while inside a building.'};
  const useBase=useItem;
  useItem=function(idx,target){
    const it=gameState.player.inventory[idx];
    if(it&&it.name==='Binoculars'){
      const p=gameState.player;
      if(!p.inside){addLog('Binoculars are only useful from inside a building.','sys');renderAll();return;}
      p.binocularsActive=!p.binocularsActive;
      addLog(p.binocularsActive?'You look outside through your binoculars.':'You lower your binoculars.','normal');
      renderAll();return;
    }
    return useBase(idx,target);
  };
  // Make binoculars discoverable in police departments and parks.
  if(CLASS_META.police0&&!CLASS_META.police0.loot.includes('Binoculars'))CLASS_META.police0.loot.push('Binoculars');
  if(CLASS_META.park0&&!CLASS_META.park0.loot.includes('Binoculars'))CLASS_META.park0.loot.push('Binoculars');
  // Crowbars retain their fixed 20% chance against barricades; other weapons
  // continue to use the halved attack chance.
  const humanCadeBase=window.humanBarricadeAttack;
  window.humanBarricadeAttack=function(){
    const sel=document.getElementById('cade-weapon');
    if(sel&&sel.value!=='punch'){
      const it=gameState.player.inventory[Number(sel.value)];
      if(it&&it.name==='Crowbar'){
        const p=gameState.player,b=getBlockState(p.x,p.y);
        if(p.isZombie||!b.info.enterable||b.mod.barricade<=0)return;
        if(!spendAP(1))return;
        const chance=20;
        if(Math.random()*100<chance){b.mod.barricade=Math.max(0,b.mod.barricade-1);addLog('You use your crowbar to weaken the barricades (20% chance). '+BARRICADE_NAMES[b.mod.barricade]+'.','combat');}
        else addLog('Your crowbar attack fails to damage the barricades (20% chance).','normal');
        advanceWorldTurn(1, "action");return;
      }
    }
    return humanCadeBase();
  };
  // Parks have a 5% chance per search to reveal a Christmas tree. Once found,
  // a survivor carrying a Fire Axe can fell it and take the tree.
  ITEMS_INFO['Christmas Tree']={type:'misc',weight:4,desc:'A freshly felled Christmas tree.'};
  const searchBase=searchArea;
  searchArea=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie||b.cls!=='park0')return searchBase();
    if(!spendAP(1))return;
    if(!b.mod.christmasTree&&!b.mod.christmasTreeTaken&&Math.random()<0.05){
      b.mod.christmasTree=true;
      addLog('You discover a Christmas Tree growing in the park! Bring a Fire Axe to fell it.','heal');
    }else{
      const pool=b.info.loot||['Length of Pipe'];
      if(Math.random()<0.18){const itemName=pool[Math.floor(Math.random()*pool.length)];p.inventory.push({name:itemName});addLog('Searching '+b.name+', you find a '+itemName+'!','heal');}
      else addLog('You search the park, but find nothing of use.','normal');
    }
    advanceWorldTurn(1, "action");
  };
  const renderBase=renderAll;
  renderAll=function(){
    renderBase();
    const p=gameState.player,b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');
    if(!box)return;
    if(b.cls==='park0'&&b.mod.christmasTree&&!b.mod.christmasTreeTaken){
      if(!p.isZombie&&p.inventory.some(i=>i.name==='Fire Axe'))box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="fellChristmasTree()">Fell Christmas Tree (1 AP)</button></div>');
      else box.insertAdjacentHTML('beforeend','<p>You have found a Christmas Tree here. A Fire Axe is required to fell it.</p>');
    }
  };
  window.fellChristmasTree=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie||b.cls!=='park0'||!b.mod.christmasTree||b.mod.christmasTreeTaken||!p.inventory.some(i=>i.name==='Fire Axe'))return;
    if(!spendAP(1))return;
    b.mod.christmasTree=false;b.mod.christmasTreeTaken=true;p.inventory.push({name:'Christmas Tree'});
    addLog('You fell the Christmas Tree with your Fire Axe and take it with you.','heal');
    advanceWorldTurn(1, "action");
  };
  // Convert a stale inventory item definition gracefully for older saves.
  renderAll();
})();
