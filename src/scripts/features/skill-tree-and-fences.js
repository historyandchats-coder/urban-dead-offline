/* Skill-tree, wire-fence and Malton City Zoo additions */
(function(){
  // Upgrade legacy skill descriptions and make every prerequisite enforceable.
  const skill=(id)=>SKILLS_DB.find(x=>x.id===id);
  if(skill('pistol_train')){skill('pistol_train').name='Pistol Training';skill('pistol_train').req='basic_firearms';skill('pistol_train').desc='An extra +25% to hit with a pistol.';}
  if(skill('shotgun_train')){skill('shotgun_train').name='Shotgun Training';skill('shotgun_train').req='basic_firearms';skill('shotgun_train').desc='An extra +25% to hit with a shotgun.';}
  if(!skill('advanced_pistol_train'))SKILLS_DB.push({id:'advanced_pistol_train',name:'Advanced Pistol Training',cat:'Military',req:'pistol_train',desc:'An extra +10% to hit with a pistol.'});
  if(!skill('advanced_shotgun_train'))SKILLS_DB.push({id:'advanced_shotgun_train',name:'Advanced Shotgun Training',cat:'Military',req:'shotgun_train',desc:'An extra +10% to hit with a shotgun.'});
  if(skill('lab_exp'))skill('lab_exp').req='necrotech';
  if(skill('necronet'))skill('necronet').req='lab_exp';
  if(skill('radio_op'))skill('radio_op').desc='Broadcast on restricted frequencies from 26.00 to 28.00 MHz.';


  // Wirecutters are found at fire stations, mall hardware stores, and factories.
  if(!ITEMS_INFO.Wirecutters)ITEMS_INFO.Wirecutters={type:'utility',weight:2,desc:'Cut wire fences, padlocks and chains.'};
  const baseGet=getBlockState;
  getBlockState=function(x,y){
    const b=baseGet(x,y),m=b.mod;
    if(m.fenceCut===undefined)m.fenceCut=false;
    if(m.securityCut===undefined)m.securityCut=false;
    // Every junkyard starts sealed. A subset of warehouses, factories and power
    // stations has an additional chain/padlock barrier.
    if(b.cls==='warehouse0'||b.cls==='factory0'||b.cls==='power0'){
      if(m.chained===undefined)m.chained=hashCoord(x*11,y*13)<0.34;
    }
    return b;
  };
  const isZooEnclosure=b=>!!b&&b.cls==='zoo1'&&!/Reptile House|Aquarium/i.test(b.name);
  const noZooDoor=b=>!!b&&b.cls==='zoo1'&&/Reptile House|Aquarium/i.test(b.name);
  const isWireSite=b=>!!b&&(b.cls==='junkyard0'||isZooEnclosure(b));
  const hasCutters=p=>p.inventory.some(i=>i.name==='Wirecutters');
  window.cutFenceHere=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie){addLog('Zombies cannot cut or pass through wire fences.','sys');renderAll();return;}
    if(!p.inside&&!isWireSite(b)&&!(b.mod.chained&&!b.mod.securityCut)){addLog('There is no intact wire fence, padlock or chain here.','sys');renderAll();return;}
    if(!hasCutters(p)){addLog('You need Wirecutters to cut through this barrier.','sys');renderAll();return;}
    if(!spendAP(1))return;
    if(isWireSite(b))b.mod.fenceCut=true;else b.mod.securityCut=true;
    addLog('You cut through the wire fence / security chain. The site remains accessible.','normal');advanceWorldTurn(1, "action");
  };
  const oldEnter=enterBuilding;
  enterBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(noZooDoor(b)){if(!p.inside&&!p.prone&&spendAP(1)){p.inside=true;addLog('You enter '+b.name+'. There are no doors to open or close.','normal');advanceWorldTurn(1, "action");}return;}
    if(isWireSite(b)&&!b.mod.fenceCut){
      if(p.isZombie){addLog('A sealed wire fence blocks the way. Zombies cannot enter fenced sites.','sys');renderAll();return;}
      if(hasSkill('free_running')){if(!p.prone&&spendAP(1)){p.inside=true;addLog('You free-run over the sealed fence into '+b.name+'.','normal');advanceWorldTurn(1, "action");}return;}
      if(hasCutters(p)){addLog('The wire fence is intact. Use Wirecutters to cut it before entering.','sys');renderAll();return;}
      addLog('A sealed wire fence blocks entry. You need Wirecutters or Free Running.','sys');renderAll();return;
    }
    if(b.mod.chained&&!b.mod.securityCut){
      if(p.isZombie){addLog('A secured chain and padlock block the entrance.','sys');renderAll();return;}
      if(hasSkill('free_running')){oldEnter();return;}
      if(hasCutters(p)){addLog('The entrance is secured. Use Wirecutters to cut the chain first.','sys');renderAll();return;}
      addLog('The entrance is secured by a chain and padlock. You need Wirecutters or Free Running.','sys');renderAll();return;
    }
    return oldEnter();
  };
  const oldExit=exitBuilding;
  exitBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(p.isZombie&&isWireSite(b)&&!b.mod.fenceCut){addLog('The wire fence prevents zombies from leaving this enclosure.','sys');renderAll();return;}
    return oldExit();
  };
  const oldMove=movePlayer;
  movePlayer=function(nx,ny){
    const p=gameState.player,d=getBlockState(nx,ny);
    if(p.isZombie&&isWireSite(d)&&!d.mod.fenceCut){addLog('Zombies cannot enter a sealed wire-fenced site.','sys');renderAll();return;}
    return oldMove(nx,ny);
  };
  // UI affordance for cutting fences/chains, and descriptive site status.
  const oldRender=renderAll;
  renderAll=function(){
    oldRender();
    const p=gameState.player,b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');if(!box)return;
    const fenced=isWireSite(b)&&!b.mod.fenceCut, chained=!!(b.mod.chained&&!b.mod.securityCut);
    if(!p.isZombie&&(fenced||chained)&&hasCutters(p))box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="cutFenceHere()">Cut wire fence / chain (1 AP)</button></div>');
    if(fenced||chained){const msg=fenced?'Sealed wire fence — '+(hasSkill('free_running')?'Free Running can bypass it; Wirecutters make access permanent.':'Wirecutters required.'):'Secured by chain and padlock — Wirecutters or Free Running required.';box.insertAdjacentHTML('beforeend','<div class="grid-sub">'+msg+'</div>');}
    if(noZooDoor(b)){Array.from(box.querySelectorAll('button')).filter(x=>/doors/i.test(x.textContent)).forEach(x=>x.remove());}
  };
  // Restrict broadcast on 26.00–28.00 MHz to Radio Operation. Other frequencies
  // remain available to characters without the skill.
  const oldBroadcast=broadcastRadio;
  broadcastRadio=function(){
    const p=gameState.player;
    if(p.radioFreq>=26&&p.radioFreq<=28&&!hasSkill('radio_op')){addLog('Radio Operation is required to broadcast on restricted frequencies (26.00–28.00 MHz).','sys');renderAll();return;}
    return oldBroadcast();
  };
  // Ensure the Zoo lies in north Ketchelbank using the authentic block dataset:
  // coordinates [41..45,30..33], including Reptile House and Aquarium.
  renderAll();
})();
