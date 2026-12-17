/* Reliability fixes: stats navigation, indoor visibility, and voluntary rising. */
(function(){
  const escFix = v => String(v ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Recreate a known-good Stats entry and modal even if an earlier enhancement
  // failed while attaching its click handler.
  let statsModal=document.getElementById('modal-city-stats');
  if(!statsModal){
    statsModal=document.createElement('div');statsModal.id='modal-city-stats';statsModal.className='modal-bg';
    statsModal.innerHTML='<div class="modal-card"><div class="modal-top"><h3>The City of Malton</h3><button type="button" id="close-city-stats">Close</button></div><div id="city-stats-body"></div></div>';
    document.body.appendChild(statsModal);
  }
  const statsLink=document.querySelector('[data-city-stats]') || Array.from(document.querySelectorAll('a')).find(a=>a.textContent.trim()==='Stats');
  if(statsLink){statsLink.id='btn-city-stats';statsLink.href='#city-stats';statsLink.removeAttribute('onclick');}
  else {
    const profileLink=Array.from(document.querySelectorAll('a')).find(a=>a.textContent.trim()==='Profile');
    if(profileLink&&profileLink.parentElement){
      const a=document.createElement('a');a.className='y';a.id='btn-city-stats';a.href='#city-stats';a.textContent='Stats';profileLink.parentElement.appendChild(a);
    }
  }
  window.openCityStats=function(){
    const all=[gameState.player,...(gameState.npcs||[]).filter(n=>!n.idleOut)];
    const standing=all.filter(c=>!c.prone);
    const survivors=standing.filter(c=>c.faction==='human'||(!c.faction&&!c.isZombie));
    const zombies=standing.filter(c=>c.faction==='zombie'||c.isZombie);
    const bodies=all.filter(c=>c.prone).length;
    const hunters=standing.filter(c=>!c.isZombie&&c.faction!=='zombie'&&String(c.charClass||c.role||'').toLowerCase().includes('hunter')).length;
    const rotters=standing.filter(c=>(c.faction==='zombie'||c.isZombie)&&(c.skills||[]).includes('brain_rot')).length;
    const suburbs={};
    for(const c of all){if(c.prone)continue;const n=getSuburbName(c.x,c.y);suburbs[n]=(suburbs[n]||0)+1;}
    const top=Object.entries(suburbs).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,5);
    const pct=n=>standing.length?Math.round(n/standing.length*100):0;
    const trees=Object.values(gameState.blockMods||{}).filter(m=>m&&m.christmasTree&&!m.christmasTreeTaken).length;
    const body=document.getElementById('city-stats-body');
    body.innerHTML='<p>Active Characters : <b>'+all.length+'</b><br>Standing Survivors : '+survivors.length+' ('+pct(survivors.length)+'%)<br>Standing Zombies : '+zombies.length+' ('+pct(zombies.length)+'%)<br>Dead Bodies : '+bodies+'<br>Revivifying Bodies : 0<br>Standing Zombie Hunters : '+hunters+'<br>Standing Brain Rotters : '+rotters+'<br>Christmas Trees : '+trees+'</p><p><small>(Active Characters are simulated characters that have not idled out. Dead bodies include prone survivors and zombies.)</small></p><h4>Most Populated Suburbs:</h4><ol>'+top.map(x=>'<li>'+escFix(x[0])+'</li>').join('')+'</ol>';
    closeModals();statsModal.style.display='block';
  };
  document.addEventListener('click',function(ev){
    const a=ev.target&&ev.target.closest?ev.target.closest('a'):null;
    if(a&&(a.id==='btn-city-stats'||a.textContent.trim()==='Stats')){ev.preventDefault();ev.stopImmediatePropagation();window.openCityStats();return;}
    if(ev.target&&ev.target.id==='close-city-stats'){closeModals();}
  },true);

  // If indoors, only show occupants of this same building. Binoculars allow
  // viewing the street in the current block, but do not reveal distant blocks.
  const renderBeforeIndoorFilter=renderAll;
  renderAll=function(){
    renderBeforeIndoorFilter();
    const p=gameState.player,grid=document.getElementById('city-grid-body');
    if(!p.inside||!grid)return;
    Array.from(grid.querySelectorAll('tr')).forEach((tr,ry)=>Array.from(tr.children).forEach((td,rx)=>{
      const isCurrent=ry===1&&rx===1;
      if(isCurrent){
        // Binoculars reveal the street only in this same block. Otherwise,
        // remove outside occupants and the aggregate outside-occupant counts.
        if(!p.binocularsActive){
          td.querySelectorAll('a[onclick*="inspectNPC"]').forEach(a=>{
            const hit=a.getAttribute('onclick').match(/inspectNPC\('([^']+)'\)/),id=hit&&hit[1];
            const npc=gameState.npcs.find(n=>n.id===id);
            if(npc&&!npc.inside)a.remove();
          });
          td.querySelectorAll('.grid-sub').forEach(el=>{if(/\b(?:surv|zombie|zed)\b/i.test(el.textContent))el.remove();});
        }
      }else{
        td.querySelectorAll('a[onclick*="inspectNPC"]').forEach(a=>a.remove());
        td.querySelectorAll('.grid-sub').forEach(el=>{if(/\b(?:surv|zombie|zed)\b/i.test(el.textContent))el.remove();});
        // Some render versions output plain survivor-count/name divs.
        td.querySelectorAll('div').forEach(el=>{if(/\b(?:surv|zombie|zed)\b/i.test(el.textContent)&&!el.querySelector('.grid-btn-enter,.grid-btn-move'))el.remove();});
      }
    }));
  };

  const moveBeforeJump=movePlayer;
  movePlayer=function(x,y){if(gameState.player.jumpPending){addLog('You must rise as a zombie before moving.','sys');renderAll();return;}return moveBeforeJump(x,y);};

  renderAll();
})();
