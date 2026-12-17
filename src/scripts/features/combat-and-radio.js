/* Additional combat, building-door and radio corrections */
(function(){
  const specialNoDoor=b=>!!b && (b.cls==='junkyard0'||b.cls==='church0'||b.cls==='cathedral0');
  const powered=b=>!!(b&&b.mod&&b.mod.generator&&b.mod.fuel>0);
  const prevRender=renderAll;
  // Doors are a separate feature from barricades. These locations have no doors.
  const prevClose=closeDoors, prevOpen=openDoors;
  closeDoors=function(){const b=getBlockState(gameState.player.x,gameState.player.y);if(specialNoDoor(b)){addLog('This location has no doors to close.','sys');renderAll();return;}return prevClose();};
  openDoors=function(){const b=getBlockState(gameState.player.x,gameState.player.y);if(specialNoDoor(b)){addLog('This location has no doors to open.','sys');renderAll();return;}return prevOpen();};
  // Hide door controls for churches and junkyards, while retaining normal barricading.
  renderAll=function(){
    prevRender();
    const p=gameState.player,b=getBlockState(p.x,p.y),box=document.getElementById('actions-box');
    const map=document.getElementById('city-grid-body');if(map)map.querySelectorAll('.dark-building').forEach(el=>el.classList.remove('dark-building'));
    if(box&&p.inside&&specialNoDoor(b)){
      Array.from(box.querySelectorAll('button')).filter(x=>/^(Close the doors|Open the doors)$/.test(x.textContent.trim())).forEach(x=>x.remove());
    }
    // Human barricade attacks use a selected weapon and half its normal hit percentage.
    if(box&&b.info.enterable&&b.mod.barricade>0&&!p.prone&&!p.isZombie){
      Array.from(box.querySelectorAll('button')).filter(x=>/Dismantle barricades/.test(x.textContent)).forEach(x=>x.remove());
      const choices=[{v:'punch',label:'Punch',chance:barricadeHitChance('punch')}];
      p.inventory.forEach((it,i)=>{
        const w=ITEMS_INFO[it.name];if(!w)return;
        if(w.type==='weapon')return;
        if(w.type!=='melee')return;
        choices.push({v:String(i),label:it.name,chance:barricadeHitChance(it.name)});
      });
      const html='<div class="action-row" id="cade-attack-controls"><label>Attack barricades with </label><select id="cade-weapon">'+choices.map(x=>'<option value="'+x.v+'">'+x.label+' ('+x.chance+'%)</option>').join('')+'</select> <button onclick="humanBarricadeAttack()">Attack barricades</button></div>';
      appendAction(html);
    }
    // Installation is skill-free, but transmission requires a fueled generator.
    if(box&&p.inside&&!p.isZombie&&!b.mod.transceiver&&p.inventory.some(i=>i.name==='Radio Transceiver')&&!Array.from(box.querySelectorAll('button')).some(x=>x.textContent.includes('Install Radio Transceiver'))){
      appendAction('<div class="action-row"><button onclick="installRadioHere()">Install Radio Transceiver</button></div>');
    }
  };
  // Radio receivers can be carried independently from transmitters.
  if(!ITEMS_INFO.Radio)ITEMS_INFO.Radio={type:'radio_receiver',weight:2,desc:'Portable radio receiver.'};
  const prevUseBase=useItem;
  useItem=function(idx,target){const it=gameState.player.inventory[idx];if(it&&it.name==='Radio'){tuneRadio();return;}if(it&&it.name==='Radio Transceiver'){installRadioHere();return;}return prevUseBase(idx,target);};
  // Transceivers install without a skill, but only in a fueled building.
  installRadioHere=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Radio Transceiver');
    if(!p.inside||i<0||b.mod.transceiver){addLog('You cannot install a transceiver here.','sys');renderAll();return;}
    if(!powered(b)){addLog('A radio transceiver requires a fueled generator in this building.','sys');renderAll();return;}
    if(!spendAP(1))return;b.mod.transceiver=true;p.inventory.splice(i,1);addLog('You install the radio transceiver. It can now broadcast while this building has power.','radio');renderAll();
  };
  // NPC zombies should be threatening but not hit and infect on nearly every player turn.
  // Tuned in the base simulation above: 15% attack attempt and 8% infection chance per turn.
  renderAll();
})();
