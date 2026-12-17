/* Usable zombie scent and vocalisation actions. */
(function(){
  const prevAttack=window.attackNPC;
  window.attackNPC=function(id,mode){
    const pl=gameState.player,n=gameState.npcs.find(q=>q.id===id);
    if(pl.isZombie&&n&&n.faction==='human'){
      pl.scentContacts=pl.scentContacts||[];
      const old=pl.scentContacts.find(x=>x.id===n.id);
      if(old){old.x=n.x;old.y=n.y;old.tick=gameState.worldTick;old.name=n.name;}
      else pl.scentContacts.push({id:n.id,name:n.name,x:n.x,y:n.y,tick:gameState.worldTick});
      pl.scentContacts=pl.scentContacts.slice(-20);
    }
    return prevAttack(id,mode);
  };
  window.scentTrailSurvey=function(){
    const pl=gameState.player;if(!pl.isZombie||!hasSkill('scent_trail'))return;
    const contacts=(pl.scentContacts||[]).map(c=>({c,n:gameState.npcs.find(q=>q.id===c.id)})).filter(x=>x.n&&!x.n.idleOut);
    if(!contacts.length){addLog('You cannot sense a recent survivor trail.','sys');renderAll();return;}
    if(!spendAP(1))return;
    addLog('Scent Trail: '+contacts.map(x=>x.n.name+' is now at ['+x.n.x+', '+x.n.y+']').join('; ')+'.','sys');
    advanceWorldTurn(1, "action");
  };
  window.useFeedingGroan=function(){
    const pl=gameState.player;if(!pl.isZombie||!hasSkill('feeding_groan'))return;
    const count=gameState.npcs.filter(n=>n.faction==='human'&&!n.prone&&n.x===pl.x&&n.y===pl.y).length;
    if(!count){addLog('There is no survivor here to answer your feeding groan.','sys');renderAll();return;}
    if(!spendAP(1))return;
    const distance=Math.min(6,Math.max(1,count));gameState.lastZombieSound={type:'feeding groan',x:pl.x,y:pl.y,radius:distance,tick:gameState.worldTick};
    addLog('You emit a feeding groan. Its moans carry up to '+distance+' blocks.','combat');advanceWorldTurn(1, "action");
  };
  window.useBellow=function(){
    const pl=gameState.player;if(!pl.isZombie||!hasSkill('bellow'))return;
    if(!spendAP(1))return;
    gameState.lastZombieSound={type:'bellow',x:pl.x,y:pl.y,radius:20,tick:gameState.worldTick};
    addLog('You let out a terrifying bellow, audible up to twenty blocks away.','combat');advanceWorldTurn(1, "action");
  };
  const baseRender=renderAll;
  renderAll=function(){
    baseRender();const pl=gameState.player,box=document.getElementById('actions-box');if(!box||!pl.isZombie)return;
    if(hasSkill('scent_death'))box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="scentDeathSurvey()">Scent Death Survey (1 AP)</button></div>');
    if(hasSkill('scent_trail'))box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="scentTrailSurvey()">Sense Scent Trail (1 AP)</button></div>');
    if(hasSkill('feeding_groan')&&gameState.npcs.some(n=>n.faction==='human'&&!n.prone&&n.x===pl.x&&n.y===pl.y))box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="useFeedingGroan()">Feeding Groan (1 AP)</button></div>');
    if(hasSkill('bellow'))box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="useBellow()">Bellow (1 AP)</button></div>');
  };
  renderAll();
})();
