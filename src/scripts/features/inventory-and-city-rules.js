/* v15 Comprehensive Patch: AI pacing & unique handles, fencing/doorless rules,
   ruined free-running hazard, Mall store selection & Bargain Hunting,
   combat records, default group, class category, alphabetical inventory,
   event log filters, and suburb/coordinate display toggle. */
(function () {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const pl = () => gameState.player;

  // 1. UNIQUE USERNAMES & SLOWER AI REACTIONS
  const HANDLE_PREFIXES = [
    'Ash','Bale','Cinder','Crow','Dusk','Edge','Flint','Grim','Hollow','Iron',
    'Jagged','Kestrel','Lich','Malton','Nether','Onyx','Pale','Quarry','Rust','Sable',
    'Thorn','Umbra','Vesper','Warden','Yagoton','Zero','Cipher','Vortex','Reaper','Drifter',
    'Specter','Nomad','Pilgrim','Strider','Outcast','Scav','Medic','Sarge','Doc','Tech'
  ];
  const HANDLE_SUFFIXES = [
    'Runner','Walker','Hunter','Watch','Blade','Medic','Tech','Guard','Ghost','Hound',
    '77','99','404','X','Prime','Zero','One','MK2','V2','Actual','Ops','Wolf','Fox','Hawk',
    'Crow','Bane','Grim','Cold','Dead','Alive','Pulse','Spark','Bolt','Steel','Cross','Vane'
  ];

  function generateUniqueHandle(usedSet) {
    for (let attempt = 0; attempt < 500; attempt++) {
      const a = HANDLE_PREFIXES[Math.floor(Math.random() * HANDLE_PREFIXES.length)];
      const b = HANDLE_SUFFIXES[Math.floor(Math.random() * HANDLE_SUFFIXES.length)];
      const num = attempt > 60 ? String(Math.floor(10 + Math.random() * 890)) : '';
      const sep = (attempt % 3 === 0) ? '_' : '';
      const candidate = a + sep + b + num;
      if (!usedSet.has(candidate.toLowerCase())) {
        usedSet.add(candidate.toLowerCase());
        return candidate;
      }
    }
    const fallback = 'Survivor_' + Math.random().toString(36).slice(2, 8);
    usedSet.add(fallback.toLowerCase());
    return fallback;
  }

  function enforceAllUniqueHandles() {
    const used = new Set();
    if (pl() && pl().name) used.add(String(pl().name).toLowerCase());
    for (const n of (gameState.npcs || [])) {
      const raw = String(n.name || '').trim();
      const looksGeneric = /^(Marcus|Elena|Sgt\. Miller|Dr\. Vance|Sarah|Darius|Kira|Hector|Nadia|Cole|Tessa|Gideon|Maya|Bram|Vesper|Orlok|Caleb|Rowan|Juno|Soren)\s+(Vance|Kerr|Mercer|Holloway|Frost|Graves|Steele|Reyes|Bishop|Cross|Sterling|Vane|Thorne|Murnau|Harker|Black)(\s+\d+)?$/i.test(raw)
        || /^(Shambling Corpse|Rotter)\s*#\d+/i.test(raw);
      if (!raw || looksGeneric || used.has(raw.toLowerCase())) {
        n.name = generateUniqueHandle(used);
      } else {
        used.add(raw.toLowerCase());
      }
    }
  }
  enforceAllUniqueHandles();

  // 2. JUNKYARDS, ZOO BUILDINGS, CHURCHES & CATHEDRALS (DOORLESS / FENCED RULES)
  const isJunkyard = b => !!b && b.cls === 'junkyard0';
  const isZoo = b => !!b && (b.cls === 'zoo0' || b.cls === 'zoo1');
  const isChurchOrCathedral = b => !!b && (b.cls === 'church0' || b.cls === 'cathedral0');
  const isDoorlessBuilding = b => isJunkyard(b) || isZoo(b) || isChurchOrCathedral(b);

  // Prevent junkyards from ever being ransacked or ruined
  const prevRansack = window.ransackBuilding;
  window.ransackBuilding = function () {
    const b = getBlockState(pl().x, pl().y);
    if (isJunkyard(b)) {
      addLog('There is nothing inside this junkyard that can be ransacked or ruined.', 'sys');
      renderAll();
      return;
    }
    return prevRansack();
  };

  const LEVEL_ADVERBS = [
    '', '',
    'loosely',
    'lightly', 'lightly (+2)',
    'quite strongly', 'quite strongly (+2)',
    'very strongly', 'very strongly (+2)',
    'heavily', 'heavily (+2)',
    'very heavily', 'very heavily (+2)',
    'extremely heavily', 'extremely heavily (+2)', 'extremely heavily (+3)', 'extremely heavily (+4)'
  ];

  function describeBoundary(b) {
    const lvl = Math.max(0, Math.min(16, Number(b.mod.barricade || 0)));
    if (isJunkyard(b)) {
      if (!b.mod.fenceCut) return 'It has been sealed by a wire fence.';
      if (lvl <= 1) return 'The fence hangs open.';
      return `A hole in its fencing has been ${LEVEL_ADVERBS[lvl]} barricaded.`;
    }
    if (isZoo(b) || isChurchOrCathedral(b)) {
      if (lvl <= 1) return '';
      return `The entrance has been ${LEVEL_ADVERBS[lvl]} barricaded.`;
    }
    if (lvl === 0) return 'The doors to the street are wide open.';
    return BARRICADE_NAMES[lvl] || '';
  }

  // 3. RUINED BUILDING FREE-RUNNING HAZARD (FAIL OUTSIDE + CHANCE OF 5 HP INJURY)
  const prevMovePlayer = window.movePlayer;
  window.movePlayer = function (nx, ny) {
    const ch = pl();
    if (!Number.isInteger(nx) || !Number.isInteger(ny) || nx < 0 || nx > 99 || ny < 0 || ny > 99) return;
    if (ch.inside && !ch.isZombie && hasSkill('free_running')) {
      const dest = getBlockState(nx, ny);
      if (dest.info.enterable && dest.mod.ruined) {
        if (Math.abs(nx - ch.x) > 1 || Math.abs(ny - ch.y) > 1 || (nx === ch.x && ny === ch.y)) return;
        if (!spendAP(1)) return;
        ch.x = nx;
        ch.y = ny;
        ch.inside = false;
        if (Math.random() < 0.5) {
          ch.hp = Math.max(0, ch.hp - 5);
          addLog(`You attempt to free-run into the ruined ${dest.name}, but the collapsed masonry gives way! You fall onto the street and take 5 damage.`, 'combat');
          if (ch.hp === 0) killPlayer('You died from your fall into the ruined building.');
        } else {
          addLog(`You attempt to free-run into the ruined ${dest.name}, but lose your footing and tumble safely onto the street outside.`, 'normal');
        }
        advanceWorldTurn(1, "action");
        return;
      }
    }
    return prevMovePlayer(nx, ny);
  };

  // 4. MALL STORE SELECTION (SHOPPING SKILL) & BARGAIN HUNTING
  const MALL_STORES = {
    all:       { label: 'General Concourse', loot: ['Mobile Phone', 'Spray Can', 'Book', 'Newspaper', 'Beer', 'Wine', 'Knife', 'Length of Pipe'] },
    bookstore: { label: 'Bookstore', loot: ['Book', 'Book', 'Newspaper', 'Crucifix'] },
    drugstore: { label: 'Drugstore', loot: ['First Aid Kit', 'First Aid Kit', 'Mobile Phone'] },
    gunstore:  { label: 'Gun Store', loot: ['Pistol', 'Pistol Clip', 'Shotgun', 'Shotgun Shell', 'Flak Jacket', 'Flare Gun'] },
    hardware:  { label: 'Hardware Store', loot: ['Crowbar', 'Toolbox', 'Fuel Can', 'Wirecutters', 'Fire Axe', 'Length of Pipe'] },
    liquor:    { label: 'Liquor Store', loot: ['Beer', 'Wine', 'Wine'] },
    sports:    { label: 'Sports Store', loot: ['Baseball Bat', 'Hockey Stick', 'Golf Club', 'Binoculars'] },
    tech:      { label: 'Tech Store', loot: ['Radio', 'Radio Transceiver', 'Mobile Phone', 'GPS Unit'] }
  };

  const prevSearchArea = window.searchArea;
  window.searchArea = function () {
    const p = pl();
    const b = getBlockState(p.x, p.y);
    if (p.isZombie || !p.inside || b.cls !== 'mall0') return prevSearchArea();
    if (!spendAP(1)) return;

    const storeKey = (hasSkill('shopping') && p.selectedMallStore && MALL_STORES[p.selectedMallStore])
      ? p.selectedMallStore : 'all';
    const store = MALL_STORES[storeKey];

    let findChance = 0.44 + (hasSkill('bargain_hunt') ? 0.25 : 0);
    if (b.mod.ruined) findChance *= 0.35;

    if (Math.random() < findChance) {
      const pool = store.loot;
      const itemName = pool[Math.floor(Math.random() * pool.length)];
      const discardSet = new Set(Array.isArray(p.autoDiscardItems) ? p.autoDiscardItems : []);
      if (discardSet.has(itemName)) {
        addLog(`Searching the ${store.label} in ${b.name}, you find a ${itemName} and automatically discard it.`, 'sys');
      } else {
        const newItem = { name: itemName };
        if (itemName === 'Pistol') newItem.ammo = 6;
        if (itemName === 'Shotgun') newItem.ammo = 2;
        if (itemName === 'Flare Gun') newItem.ammo = 1;
        p.inventory.push(newItem);
        addLog(`Searching the ${store.label} in ${b.name}, you find a ${itemName}!`, 'heal');
      }
    } else {
      addLog(`You search the ${store.label} in ${b.name}, but find nothing of use.`, 'normal');
    }
    advanceWorldTurn(1, "action");
  };

  // 5. DEFAULT GROUP = NONE, CLASS CATEGORY IN PROFILE, ACCURATE COMBAT STATS
  const CLASS_CATEGORIES = {
    Private: 'Military',
    Medic: 'Military',
    Scout: 'Military',
    Doctor: 'Science',
    'Lab Tech': 'Science',
    Cop: 'Civilian',
    Firefighter: 'Civilian',
    Consumer: 'Civilian',
    Zombie: 'Dead'
  };

  const prevCreateFresh = createFreshGameState;
  createFreshGameState = function (...args) {
    const fresh = prevCreateFresh(...args);
    fresh.player.group = '';
    fresh.player.stats = {
      survivorsKilledAsSurvivor: 0,
      zombiesKilledAsSurvivor: 0,
      survivorsKilledAsZombie: 0,
      zombiesKilledAsZombie: 0,
      revivesGiven: 0,
      deaths: fresh.player.charClass === 'Zombie' ? 1 : 0
    };
    return fresh;
  };

  function ensureCombatStats(p) {
    p.stats = p.stats || {};
    for (const k of [
      'survivorsKilledAsSurvivor', 'zombiesKilledAsSurvivor',
      'survivorsKilledAsZombie', 'zombiesKilledAsZombie',
      'revivesGiven', 'deaths'
    ]) {
      if (!Number.isFinite(p.stats[k])) p.stats[k] = 0;
    }
    return p.stats;
  }

  const prevKillPlayer = killPlayer;
  killPlayer = function (reason) {
    const p = pl();
    const wasZombie = !!p.isZombie;
    prevKillPlayer(reason);
    if (!wasZombie) {
      ensureCombatStats(p).deaths++;
    }
  };

  const prevUseForStats = window.useItem;
  window.useItem = function (idx, targetId = null) {
    const p = pl();
    const it = p.inventory[idx];
    const z = (it && it.name === 'Revivification Syringe')
      ? ((targetId && targetId !== 'self')
        ? gameState.npcs.find(n => n.id === targetId)
        : gameState.npcs.find(n => n.x === p.x && n.y === p.y && n.inside === p.inside && n.faction === 'zombie'))
      : null;
    const wasZed = !!(z && z.faction === 'zombie');
    const res = prevUseForStats(idx, targetId);
    if (wasZed && z && z.faction === 'human') {
      ensureCombatStats(p).revivesGiven++;
    }
    return res;
  };

  window.inspectPlayerProfile = function () {
    const p = pl();
    const st = ensureCombatStats(p);
    const cat = CLASS_CATEGORIES[p.charClass] || 'Civilian';
    const classLabel = p.isZombie
      ? `Zombie (formerly ${cat}: ${esc(p.charClass)})`
      : `${cat} (${esc(p.charClass)})`;
    const skills = (p.skills || []).map(id => SKILLS_DB.find(x => x.id === id)?.name || id);
    const title = document.getElementById('prof-title');
    const body = document.getElementById('prof-body');
    if (!title || !body) return;
    title.textContent = 'Profile: ' + p.name;
    body.innerHTML =
      `<table style="width:100%;border-collapse:collapse;margin-bottom:8px">` +
      `<tr><td><b>Class:</b></td><td>${classLabel} (Level ${Number(p.level || 1)})</td></tr>` +
      `<tr><td><b>Group:</b></td><td><input id="edit-grp" placeholder="None" value="${esc(p.group || '')}" style="width:240px"></td></tr>` +
      `<tr><td><b>Total XP:</b></td><td>${Number(p.totalXp || 0)} XP (${Number(p.xp || 0)} available)</td></tr>` +
      `<tr><td><b>Skills:</b></td><td>${esc(skills.join(', ') || 'None')}</td></tr>` +
      `</table>` +
      `<h4>Combat record</h4>` +
      `<p><b>As a Survivor</b><br>Survivors killed: ${st.survivorsKilledAsSurvivor}<br>Zombies killed: ${st.zombiesKilledAsSurvivor}</p>` +
      `<p><b>As a Zombie</b><br>Survivors killed: ${st.survivorsKilledAsZombie}<br>Zombies killed: ${st.zombiesKilledAsZombie}</p>` +
      `<p>Revives given: ${st.revivesGiven}<br>Times died: ${st.deaths}${p.startedAsZombie ? '<br>First died: during the early outbreaks' : ''}</p>` +
      `<p><b>Character name</b><br><input id="edit-char-name" maxlength="40" value="${esc(p.name)}" style="width:100%"></p>` +
      `<p><b>Human appearance</b><br><textarea id="edit-char-bio" maxlength="500" rows="3" style="width:100%">${esc(p.bio || '')}</textarea></p>` +
      `<p><b>Zombie appearance</b><br><textarea id="edit-zombie-bio" maxlength="500" rows="3" style="width:100%">${esc(p.zombieBio || '')}</textarea></p>` +
      `<button onclick="saveCharacterDescription()">Save Profile</button>`;
  };

  // 6. SETTINGS: LOCATION COORDS/SUBURB TOGGLE (DEFAULT OFF) & EVENT LOG FILTERS
  gameState.settings = gameState.settings || {};
  if (gameState.settings.showLocationDetails === undefined) gameState.settings.showLocationDetails = false;
  gameState.settings.logFilters = gameState.settings.logFilters || {
    onlyLast: false,
    hideMove: false,
    hideCombat: false,
    hideSearch: false,
    hideSpeech: false,
    hideSys: false
  };

  const prevRenderSettings = renderSettingsModal;
  renderSettingsModal = function () {
    prevRenderSettings();
    const card = document.querySelector('#modal-settings .modal-card');
    if (!card) return;
    let extra = document.getElementById('v15-extra-settings');
    if (!extra) {
      extra = document.createElement('div');
      extra.id = 'v15-extra-settings';
      extra.style.cssText = 'margin-top:8px;padding:8px;border:1px solid #777;';
      card.appendChild(extra);
    }
    const lf = gameState.settings.logFilters;
    extra.innerHTML =
      `<div><b>Display &amp; Event Log Preferences</b></div>` +
      `<label style="display:block;margin-top:4px;"><input type="checkbox" ${gameState.settings.showLocationDetails ? 'checked' : ''} onchange="setV15Opt('showLocationDetails', this.checked)"> Show suburb and [X, Y] coordinates in location description</label>` +
      `<label style="display:block;margin-top:4px;"><input type="checkbox" ${lf.onlyLast ? 'checked' : ''} onchange="setLogFilter('onlyLast', this.checked)"> Show only the very last event in "Since your last turn:"</label>` +
      `<div style="margin-top:4px;font-size:11px;">Hide specific event types:</div>` +
      `<label style="margin-right:8px;"><input type="checkbox" ${lf.hideMove ? 'checked' : ''} onchange="setLogFilter('hideMove', this.checked)"> Movement</label>` +
      `<label style="margin-right:8px;"><input type="checkbox" ${lf.hideSearch ? 'checked' : ''} onchange="setLogFilter('hideSearch', this.checked)"> Searches</label>` +
      `<label style="margin-right:8px;"><input type="checkbox" ${lf.hideCombat ? 'checked' : ''} onchange="setLogFilter('hideCombat', this.checked)"> Combat</label>` +
      `<label style="margin-right:8px;"><input type="checkbox" ${lf.hideSpeech ? 'checked' : ''} onchange="setLogFilter('hideSpeech', this.checked)"> Speech/Radio</label>` +
      `<label><input type="checkbox" ${lf.hideSys ? 'checked' : ''} onchange="setLogFilter('hideSys', this.checked)"> System</label>`;
  };

  window.setV15Opt = function (k, v) {
    gameState.settings[k] = v;
    saveMasterStore();
    renderAll();
  };
  window.setLogFilter = function (k, v) {
    gameState.settings.logFilters[k] = v;
    saveMasterStore();
    renderAll();
  };

  // 7. MASTER RENDER POST-PROCESSOR
  const prevRenderAll = renderAll;
  renderAll = function () {
    prevRenderAll();
    const p = pl();
    const b = getBlockState(p.x, p.y);

    const desc = document.getElementById('desc-box');
    if (desc) {
      let html = desc.innerHTML;
      for (const oldLine of BARRICADE_NAMES) {
        html = html.split(oldLine).join('');
      }
      html = html.replace(/The (?:junkyard is sealed by its wire fence|wire fence has been cut|fence [^.]*)\./gi, '');

      if (!gameState.settings.showLocationDetails) {
        html = html.replace(/\s*\([^()]+?\[\d+,\s*\d+\]\)/, '');
      }

      const boundarySentence = b.info.enterable ? describeBoundary(b) : '';
      if (boundarySentence) {
        html = html.replace(/(You are (?:inside|standing outside)[^.]*\.)\s*/, `$1 ${boundarySentence} `);
      }
      desc.innerHTML = html.replace(/\s{2,}/g, ' ').trim();
    }

    const box = document.getElementById('actions-box');
    if (box) {
      if (isDoorlessBuilding(b)) {
        Array.from(box.querySelectorAll('button')).forEach(btn => {
          if (/^(Close the doors|Open the doors)$/i.test(btn.textContent.trim())) btn.remove();
        });
      }
      box.querySelectorAll('[data-mall-store="1"]').forEach(el => el.remove());
      if (!p.isZombie && p.inside && b.cls === 'mall0' && hasSkill('shopping')) {
        const curStore = p.selectedMallStore || 'all';
        const opts = Object.entries(MALL_STORES)
          .map(([k, info]) => `<option value="${k}" ${k === curStore ? 'selected' : ''}>${esc(info.label)}</option>`)
          .join('');
        box.insertAdjacentHTML('beforeend',
          `<div class="action-row" data-mall-store="1"><label>Mall store to search: </label>` +
          `<select onchange="gameState.player.selectedMallStore=this.value;saveMasterStore();">${opts}</select></div>`
        );
      }
    }

    const invEl = document.getElementById('inv-box');
    if (invEl && p.inventory.length > 0) {
      const locHumans = gameState.npcs.filter(n => n.x === p.x && n.y === p.y && (n.inside === p.inside || (p.inside && p.binocularsActive)) && n.faction === 'human');
      const locZeds = gameState.npcs.filter(n => n.x === p.x && n.y === p.y && (n.inside === p.inside || (p.inside && p.binocularsActive)) && n.faction === 'zombie');

      const sortedEntries = p.inventory
        .map((it, idx) => ({ it, idx }))
        .sort((a, bItem) => a.it.name.localeCompare(bItem.it.name));

      let invHtml = sortedEntries.map(({ it, idx }) => {
        const info = ITEMS_INFO[it.name] || {};
        let label = it.name;
        if (it.ammo !== undefined) {
          const maxC = info.cap || it.ammo;
          label += ` (${it.ammo}/${maxC})`;
        }
        if (it.name === 'GPS Unit') label += ` [${p.x}, ${p.y}]`;
        const usable = ['ammo', 'heal', 'revive', 'utility', 'generator', 'fuel', 'drink', 'read'].includes(info.type);
        if (it.name === 'First Aid Kit' && !p.isZombie) {
          const opts = `<option value="self">yourself</option>` + locHumans.map(h => `<option value="${h.id}">${esc(h.name)}</option>`).join('');
          return `<span class="inv-chip"><button onclick="useItem(${idx}, document.getElementById('fak-tgt-${idx}').value)">${esc(label)}</button> on <select id="fak-tgt-${idx}">${opts}</select></span>`;
        }
        if (it.name === 'Revivification Syringe' && !p.isZombie) {
          if (locZeds.length === 0) return `<button disabled title="No zombies available">${esc(label)}</button>`;
          const zOpts = locZeds.map(z => `<option value="${z.id}">${esc(z.name)}</option>`).join('');
          return `<span class="inv-chip"><button onclick="useItem(${idx}, document.getElementById('syr-tgt-${idx}').value)">${esc(label)}</button> on <select id="syr-tgt-${idx}">${zOpts}</select></span>`;
        }
        if (usable && !p.isZombie) {
          return `<button onclick="useItem(${idx})" title="${esc(info.desc || '')}">${esc(label)}</button>`;
        }
        return `<button onclick="addLog('${esc(it.name)}: ${esc(info.desc || '')}', 'sys'); renderAll();">${esc(label)}</button>`;
      }).join(' ');

      const dropOpts = `<option value="">-----</option>` + sortedEntries
        .map(({ it, idx }) => `<option value="${idx}">${esc(it.name)}${it.ammo !== undefined ? ' (' + it.ammo + ')' : ''}</option>`)
        .join('');
      invHtml += `<div style="width:100%; margin-top:6px;"><button onclick="dropSelectedItem()">Drop</button> <select id="drop-select">${dropOpts}</select> (0 AP)</div>`;
      invEl.innerHTML = invHtml;
    }

    const logEl = document.getElementById('event-log');
    if (logEl) {
      const lf = gameState.settings.logFilters || {};
      let visibleLogs = (gameState.logs || []).filter(l => {
        const t = String(l.text || '');
        if (lf.hideMove && /^(You move to|You step outside|You enter|You free-run|You climb out|Fast-traveled)/i.test(t)) return false;
        if (lf.hideSearch && /^(Searching |You search |Automatically discarded)/i.test(t)) return false;
        if (lf.hideCombat && l.type === 'combat') return false;
        if (lf.hideSpeech && (l.type === 'speech' || l.type === 'radio')) return false;
        if (lf.hideSys && l.type === 'sys') return false;
        return true;
      });
      if (lf.onlyLast && visibleLogs.length > 0) {
        visibleLogs = [visibleLogs[0]];
      }
      logEl.innerHTML = visibleLogs.map(l => {
        const cls = l.type === 'combat' ? 'l-combat' : (l.type === 'heal' ? 'l-heal' : (l.type === 'speech' ? 'l-speech' : (l.type === 'radio' ? 'l-radio' : (l.type === 'sys' ? 'l-sys' : ''))));
        return `<li class="${cls}">${l.text} <i class="ls">(Turn ${l.tick})</i></li>`;
      }).join('');
    }

    saveMasterStore();
  };

  renderAll();
})();
