/* Final indoor location-panel filter: only same-building occupants unless binoculars are active. */
(function(){
  const prior=renderAll;
  renderAll=function(){
    prior();
    const p=gameState.player;
    if(!p.inside||p.binocularsActive)return;
    const desc=document.getElementById('desc-box');if(!desc)return;
    desc.querySelectorAll('a.name-human,a.name-zombie,a.name-dead').forEach(a=>{
      const m=(a.getAttribute('onclick')||'').match(/inspectNPC\('([^']+)'\)/);
      const npc=m&&(gameState.npcs||[]).find(n=>n.id===m[1]);
      if(npc&&!npc.inside)a.remove();
    });
    // Remove empty introductory labels left behind after filtering outside occupants.
    desc.innerHTML=desc.innerHTML.replace(/<br\s*\/?><br\s*\/?>\s*Also here are\s*,/gi,'').replace(/<br\s*\/?><br\s*\/?>\s*Zombies here:\s*\./gi,'');
  };
  renderAll();
})();
