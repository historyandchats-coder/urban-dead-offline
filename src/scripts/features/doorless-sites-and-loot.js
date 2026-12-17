/* Junkyard / no-door description, adjacent Free Running and scavenging refinements */
(function(){
  const noDoor=b=>!!b&&(b.cls==='junkyard0'||b.cls==='church0'||b.cls==='cathedral0');
  const isJunk=b=>!!b&&b.cls==='junkyard0';
  const oldRender=renderAll;
  renderAll=function(){
    oldRender();
    const p=gameState.player,b=getBlockState(p.x,p.y),desc=document.getElementById('desc-box');
    if(!desc||!noDoor(b))return;
    // Replace the generic building/door barricade sentence with fence wording.
    const level=Math.max(0,Math.min(9,b.mod.barricade||0));
    const fenceText=[
      'The fence is open.',
      'The fence has been closed.',
      'The fence has been loosely barricaded.',
      'The fence has been lightly barricaded.',
      'The fence is quite strongly barricaded.',
      'The fence is very strongly barricaded.',
      'The fence is very strongly barricaded (+2).',
      'The fence is heavily barricaded.',
      'The fence is very heavily barricaded.',
      'The fence is extremely heavily barricaded.'
    ][level];
    let html=desc.innerHTML;
    html=html.replace(BARRICADE_NAMES[level],fenceText);
    if(isJunk(b)){
      const loc=p.inside
        ? 'You are inside a junkyard. Narrow lanes wind between walls of crushed cars and salvage.'
        : 'You are standing outside a junkyard, a walled yard stacked with crushed cars and twisted scrap.';
      // Keep the suburb/coordinate suffix, but replace the generic location lead-in.
      const suffixAt=html.indexOf('). ');
      const suffix=suffixAt>=0?html.slice(suffixAt+3):'';
      const lead=loc+' ('+getSuburbName(p.x,p.y)+' ['+p.x+', '+p.y+']). ';
      html=lead+suffix;
      if(!b.mod.fenceCut){
        html=html.replace(fenceText, 'The junkyard is sealed by its wire fence. '+fenceText);
      } else {
        html=html.replace(fenceText, 'The wire fence has been cut. '+fenceText);
      }
    }
    desc.innerHTML=html;
  };

  // A fenced junkyard can only be free-run into from a neighboring building,
  // never by stepping in from the street. The adjacent-building movement handler
  // handles the legitimate Free Running route.
  const oldEnter=enterBuilding;
  enterBuilding=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);
    if(isJunk(b)&&!b.mod.fenceCut&&!p.isZombie){
      addLog('The junkyard is sealed by its wire fence. You must cut it with Wirecutters or free-run into it from an adjacent building.','sys');
      renderAll();return;
    }
    return oldEnter();
  };

  // Expand junkyard searches to the requested mix of valuable and common salvage.
  const junkLoot=[
    'Crowbar','Wirecutters','Mobile Phone','Flak Jacket','Fire Axe',
    'Pistol Clip','Shotgun Shell','Spray Can','Fuel Can',
    'Baseball Bat','Book','Knife','Length of Pipe','Newspaper'
  ];
  if(typeof CLASS_META!=='undefined'&&CLASS_META.junkyard0){
    CLASS_META.junkyard0.loot=junkLoot.slice();
  }
  // Some builds use the block's generated info as the active loot source.
  const oldSearch=searchArea;
  searchArea=function(){
    const b=getBlockState(gameState.player.x,gameState.player.y);
    if(!isJunk(b))return oldSearch();
    const prior=b.info.loot;
    b.info.loot=junkLoot;
    try{return oldSearch();}finally{b.info.loot=prior;}
  };
})();
