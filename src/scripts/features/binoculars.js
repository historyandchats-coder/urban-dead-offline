(function(){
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
})();
