/* Latest gameplay fixes: dead-status XP, heavy-barricade exits, jump landing,
   strict indoor visibility, and flare-gun signals that attract NPCs. */
(function(){
  const player=()=>gameState.player;
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const heavyLevel=7; // Heavily Barricaded (and every stronger state).

  // Dead zombies and prone bodies retain the full status sentence, including XP.
  const statusRender=renderAll;
  renderAll=function(){
    statusRender();
    const p=player(),box=document.getElementById('status-box');
    if(box&&(p.isZombie||p.prone)){
      const hp=Number(p.maxHp||((p.skills||[]).some(x=>x==='flesh_rot'||x==='body_building')?60:50));
      box.innerHTML='You are <a href="#" onclick="event.preventDefault();openModal(\'modal-profile\')" style="color:#f99;font-weight:bold;">'+esc(p.name)+'</a> and you are <b>dead</b>. You have <b>'+hp+'</b> Hit Points and <b>'+Number(p.xp||0)+'</b> Experience Points. You have <b>'+Number(p.ap||0)+'</b> Action Points remaining.';
    }
  };

  // A heavily barricaded building cannot be exited with the local Exit action.
  // The player must click an adjacent map block; that moves them directly out.
  const oldExit=exitBuilding;
  exitBuilding=function(){
    const p=player(),b=getBlockState(p.x,p.y);
    if(p.inside&&Number(b.mod.barricade||0)>=heavyLevel){
      addLog('The barricades are too heavy to step straight outside. Click an adjacent block to leave.','sys');renderAll();return;
    }
    return oldExit();
  };
  const oldMove=movePlayer;
  movePlayer=function(nx,ny){
    const p=player();
    if(p.inside){
      const b=getBlockState(p.x,p.y);
      if(Number(b.mod.barricade||0)>=heavyLevel){
        if(!Number.isInteger(nx)||!Number.isInteger(ny)||Math.abs(nx-p.x)>1||Math.abs(ny-p.y)>1||(nx===p.x&&ny===p.y))return;
        const dest=getBlockState(nx,ny);
        if(p.isZombie&&!hasSkill('memories_life')&&dest.mod.barricade===1){addLog('The doors are closed. You need Memories of Life to open them.','sys');renderAll();return;}
        if(!spendAP((p.isZombie&&!hasSkill('lurching_gait'))?2:1))return;
        const from=b.name;p.x=nx;p.y=ny;
        p.inside=!!(!p.isZombie&&hasSkill('free_running')&&dest.info.enterable);
        addLog(p.inside?'You free-run directly from '+from+' into '+dest.name+'.':'You climb out past the heavy barricades and move to '+dest.name+'.','normal');
        advanceWorldTurn(1, "action");return;
      }
    }
    return oldMove(nx,ny);
  };

  // Jumping puts the prone body on the street outside the same building block.
  const priorJump=window.jumpFromBuilding;
  window.jumpFromBuilding=function(){
    const p=player();
    if(!p.inside){addLog('You must be inside an eligible building to jump.','sys');renderAll();return;}
    const beforeX=p.x,beforeY=p.y;
    priorJump();
    if(p.jumpPending&&p.prone){p.x=beforeX;p.y=beforeY;p.inside=false;p.binocularsActive=false;renderAll();}
  };

  // Hide all NPC identities and population counts on the map while indoors.
  // Binoculars may reveal only street occupants in the player's own block.
  const strictVisibilityRender=renderAll;
  renderAll=function(){
    strictVisibilityRender();
    const p=player();if(!p.inside)return;
    const grid=document.getElementById('city-grid-body');
    if(grid){
      const rows=Array.from(grid.querySelectorAll('tr'));
      rows.forEach((tr,ry)=>Array.from(tr.children).forEach((td,rx)=>{
        const here=ry===1&&rx===1;
        if(!here){
          td.querySelectorAll('.f1,.f2,.f3,.name-human,.name-zombie,.name-dead,a[onclick*="inspectNPC"]').forEach(e=>e.remove());
          td.querySelectorAll('.grid-sub').forEach(e=>{if(/surv|zombie|\bzed\b/i.test(e.textContent))e.remove();});
        }else if(!p.binocularsActive){
          td.querySelectorAll('a[onclick*="inspectNPC"]').forEach(a=>{
            const m=(a.getAttribute('onclick')||'').match(/inspectNPC\('([^']+)'\)/);
            const n=m&&(gameState.npcs||[]).find(q=>q.id===m[1]);
            if(n&&!n.inside)a.remove();
          });
          const people=td.querySelectorAll('.f1,.f2,.f3,.name-human,.name-zombie,.name-dead');
          people.forEach(e=>{const m=(e.getAttribute('onclick')||'').match(/inspectNPC\('([^']+)'\)/);const n=m&&(gameState.npcs||[]).find(q=>q.id===m[1]);if(n&&!n.inside)e.remove();});
        }
      }));
    }
    // The location panel may include outside occupants when binoculars were left
    // active in a previous save; remove those rows unless the player explicitly
    // has binoculars active now.
    if(!p.binocularsActive){
      const panel=document.getElementById('location-people')||document.getElementById('people-here');
      if(panel)panel.querySelectorAll('[data-outside="true"]').forEach(e=>e.remove());
    }
  };

  // Firing a flare skyward is a distinct outdoor action. The signal remains
  // visible for five world turns and draws nearby NPCs toward its location.
  window.fireFlareIntoSky=function(){
    const p=player(),idx=p.inventory.findIndex(i=>i.name==='Flare Gun');
    if(p.isZombie||p.inside||idx<0){addLog('You must be outside with a Flare Gun to fire a signal flare.','sys');renderAll();return;}
    if(!spendAP(1))return;
    p.inventory.splice(idx,1);
    gameState.lastFlareSignal={x:p.x,y:p.y,tick:gameState.worldTick||0,expires:(gameState.worldTick||0)+5,radius:10,source:p.name};
    addLog('You fire a flare high into the sky. Its bright signal is visible across ten blocks and may draw survivors and zombies.','radio');
    advanceWorldTurn(1, "action");
  };
  // Add the signal action after all older action-panel renderers have run.
  const flareRender=renderAll;
  renderAll=function(){
    flareRender();
    const p=player(),box=document.getElementById('actions-box');if(!box)return;
    box.querySelectorAll('[data-flare-action="1"]').forEach(e=>e.remove());
    if(!p.isZombie&&!p.inside&&p.inventory.some(i=>i.name==='Flare Gun')){
      box.insertAdjacentHTML('beforeend','<div class="action-row" data-flare-action="1"><button type="button" onclick="fireFlareIntoSky()">Fire Flare into Sky (1 AP)</button></div>');
    }
    const sig=gameState.lastFlareSignal,status=document.getElementById('status-box');
    if(sig&&status&&(gameState.worldTick||0)<=sig.expires){
      const d=Math.abs(sig.x-p.x)+Math.abs(sig.y-p.y);
      if(d<=sig.radius)status.insertAdjacentHTML('beforeend',' <span class="hl-warn">A signal flare is visible in the sky nearby.</span>');
    }
  };
  renderAll();
})();
