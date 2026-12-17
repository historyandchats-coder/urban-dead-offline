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
      const choices=[{v:'punch',label:'Punch',chance:25+(hasSkill('hand_to_hand')?15:0)}];
      p.inventory.forEach((it,i)=>{
        const w=ITEMS_INFO[it.name];if(!w)return;
        if(w.type==='weapon')return;
        if(w.type!=='melee')return;
        let c=w.acc+(hasSkill('hand_to_hand')?15:0)+(w.skill&&hasSkill(w.skill)?15:0);
        choices.push({v:String(i),label:it.name,chance:c});
      });
      const html='<div class="action-row" id="cade-attack-controls"><label>Attack barricades with </label><select id="cade-weapon">'+choices.map(x=>'<option value="'+x.v+'">'+x.label+' ('+Math.floor(x.chance/2)+'%)</option>').join('')+'</select> <button onclick="humanBarricadeAttack()">Attack barricades</button></div>';
      box.insertAdjacentHTML('beforeend',html);
    }
    // Portable Radio is a receiver; installed Radio Transceivers are transmitters.
    const radioEl=document.getElementById('radio-box');
    if(radioEl&&!p.isZombie){
      const hasReceiver=p.inventory.some(i=>i.name==='Radio');
      const txHere=p.inside&&b.mod.transceiver&&powered(b);
      const recent=(gameState.radioMessages||[]).filter(m=>Math.abs(m.freq-p.radioFreq)<0.005).slice(-5);
      if(hasReceiver||txHere){
        radioEl.innerHTML='<div>Radio frequency: <b>'+p.radioFreq.toFixed(2)+' MHz</b> <button onclick="tuneRadio()">Retune</button></div>'+
          (hasReceiver?'<div><b>Received broadcasts:</b><br>'+(recent.length?recent.map(m=>'['+m.freq.toFixed(2)+'] '+esc2(m.text)).join('<br>'):'No messages on this frequency.')+'</div>':'<div class="grid-sub">No portable radio receiver carried.</div>')+
          (txHere?'<div style="display:flex;gap:3px;margin-top:4px"><input id="radio-input" placeholder="Broadcast message" style="flex:1"><button onclick="broadcastRadio()">Transmit</button></div>':'');
      }else radioEl.innerHTML='<span>No portable radio receiver.</span>';
    }
    // Installation is skill-free, but transmission requires a fueled generator.
    if(box&&p.inside&&!p.isZombie&&!b.mod.transceiver&&p.inventory.some(i=>i.name==='Radio Transceiver')&&!Array.from(box.querySelectorAll('button')).some(x=>x.textContent.includes('Install Radio Transceiver'))){
      box.insertAdjacentHTML('beforeend','<div class="action-row"><button onclick="installRadioHere()">Install Radio Transceiver</button></div>');
    }
  };
  // Weapon hit percentages are computed as for ordinary attacks, then halved.
  window.humanBarricadeAttack=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y),sel=document.getElementById('cade-weapon');
    if(p.isZombie||!b.info.enterable||b.mod.barricade<=0||!sel)return;
    const mode=sel.value;let chance=25,label='punch';
    if(mode==='punch'){chance+=hasSkill('hand_to_hand')?15:0;}
    else{
      const it=p.inventory[Number(mode)],w=it&&ITEMS_INFO[it.name];
      if(!w||w.type!=='melee'){addLog('Knives and firearms have no effect on barricades.','sys');renderAll();return;}
      label=it.name;chance=w.acc+(hasSkill('hand_to_hand')?15:0)+(w.skill&&hasSkill(w.skill)?15:0);
    }
    chance=Math.floor(chance/2);
    if(!spendAP(1))return;
    if(Math.random()*100<chance){b.mod.barricade=Math.max(0,b.mod.barricade-1);addLog('You strike the barricades with your '+label+' and weaken them ('+chance+'% chance). '+BARRICADE_NAMES[b.mod.barricade]+'.','combat');}
    else addLog('Your '+label+' attack fails to damage the barricades ('+chance+'% chance).','normal');
    advanceWorldTurn(1, "action");
  };
  // Zombie claw and bite have distinct barricade effects: only claws can damage them.
  dismantleBarricade=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y);if(!b.info.enterable||b.mod.barricade<=0)return;
    if(!p.isZombie){humanBarricadeAttack();return;}
    if(!spendAP(1))return;
    const clawChance=Math.floor((25+(hasSkill('vigour_mortis')?10:0)+(hasSkill('death_grip')?15:0))/2);
    if(Math.random()*100<clawChance){b.mod.barricade=Math.max(0,b.mod.barricade-1);gainXP(1);addLog('You claw at the barricades and weaken them ('+clawChance+'% chance). '+BARRICADE_NAMES[b.mod.barricade]+' (+1 XP)','combat');}
    else addLog('Your claws fail to damage the barricades ('+clawChance+'% chance).','normal');
    advanceWorldTurn(1, "action");
  };
  // Do not allow bite attack to be used as a barricade attack; the UI only exposes claw.
  // Radio receivers can be carried independently from transmitters.
  if(!ITEMS_INFO.Radio)ITEMS_INFO.Radio={type:'radio_receiver',weight:2,desc:'Portable radio receiver.'};
  const prevUseBase=useItem;
  useItem=function(idx,target){const it=gameState.player.inventory[idx];if(it&&it.name==='Radio'){tuneRadio();return;}if(it&&it.name==='Radio Transceiver'){installRadioHere();return;}return prevUseBase(idx,target);};
  tuneRadio=function(){
    const val=parseFloat(prompt('Enter frequency (25.00 - 29.00 MHz):',gameState.player.radioFreq.toFixed(2)));
    if(!Number.isNaN(val)&&val>=25&&val<=29){if(!spendAP(1))return;gameState.player.radioFreq=val;addLog('Portable radio retuned to '+val.toFixed(2)+' MHz.','radio');renderAll();}
  };
  // Transceivers install without a skill, but only in a fueled building.
  installRadioHere=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y),i=p.inventory.findIndex(x=>x.name==='Radio Transceiver');
    if(!p.inside||i<0||b.mod.transceiver){addLog('You cannot install a transceiver here.','sys');renderAll();return;}
    if(!powered(b)){addLog('A radio transceiver requires a fueled generator in this building.','sys');renderAll();return;}
    if(!spendAP(1))return;b.mod.transceiver=true;p.inventory.splice(i,1);addLog('You install the radio transceiver. It can now broadcast while this building has power.','radio');renderAll();
  };
  broadcastRadio=function(){
    const p=gameState.player,b=getBlockState(p.x,p.y),input=document.getElementById('radio-input');
    if(!input||!input.value.trim())return;
    if(!p.inside||!b.mod.transceiver||!powered(b)){addLog('Broadcasting requires an installed radio transceiver and a fueled generator in this building.','sys');renderAll();return;}
    if(!spendAP(1))return;
    gameState.radioMessages=gameState.radioMessages||[];
    gameState.radioMessages.push({freq:p.radioFreq,text:input.value.trim().slice(0,250),tick:gameState.worldTick,sender:p.name});
    if(gameState.radioMessages.length>100)gameState.radioMessages=gameState.radioMessages.slice(-100);
    addLog('[Radio '+p.radioFreq.toFixed(2)+' MHz] You broadcast: "'+esc2(input.value.trim())+'"','radio');renderAll();
  };
  // Keep transmitters inert if power runs out; they remain installed for later use.
  const oldInstall=installRadioHere;
  // NPC zombies should be threatening but not hit and infect on nearly every player turn.
  // Tuned in the base simulation above: 15% attack attempt and 8% infection chance per turn.
  renderAll();
})();
