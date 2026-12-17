// Run with Node.js 22+ and Chromium: node --test tests/offline.test.cjs
// Set CHROME_PATH if the browser executable is elsewhere.
const assert = require('node:assert/strict');
const { execFileSync, spawn } = require('node:child_process');
const { once } = require('node:events');
const { existsSync, mkdtempSync, realpathSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { dirname, join } = require('node:path');
const { test } = require('node:test');
const { pathToFileURL } = require('node:url');
const preSplitSaves = require('./fixtures/pre-split-saves.json');

const gameUrl = pathToFileURL(join(__dirname, '..', 'urban-dead-offline.html')).href;
const chromeByPlatform = {
  win32: [
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  ],
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']
};

async function openGame(t) {
  const executable = process.env.CHROME_PATH ?? chromeByPlatform[process.platform]?.find(existsSync);
  assert.ok(executable, 'Set CHROME_PATH to a Chrome or Chromium executable');
  const tempRoot = realpathSync(tmpdir());
  const profile = mkdtempSync(join(tempRoot, 'malton-regression-'));
  const browser = spawn(executable, [
    '--headless=new', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--remote-debugging-port=0',
    '--user-data-dir=' + profile, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true });
  t.after(async () => {
    if (browser.pid && browser.exitCode === null && browser.signalCode === null) {
      const closed = once(browser, 'exit');
      browser.kill();
      await closed;
    }
    if (dirname(realpathSync(profile)) === tempRoot) {
      rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 250 });
    }
  });

  const debuggerUrl = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error('Chromium did not start: ' + output)), 8000);
    timeout.unref();
    browser.once('error', reject);
    browser.once('exit', code => reject(new Error('Chromium exited with code ' + code)));
    browser.stderr.setEncoding('utf8').on('data', chunk => {
      output += chunk;
      const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(new URL(match[1]));
      }
    });
  });
  const response = await fetch('http://' + debuggerUrl.host + '/json/list', {
    signal: AbortSignal.timeout(5000)
  });
  assert.ok(response.ok);
  const [page] = await response.json();
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  t.after(() => socket.close());
  await once(socket, 'open');

  let nextId = 0;
  const pending = new Map();
  const exceptions = [];
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const reply = pending.get(message.id);
    if (reply) {
      pending.delete(message.id);
      if (message.error) reply.reject(new Error(message.error.message));
      else reply.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') {
      const detail = message.params.exceptionDetails;
      exceptions.push(detail.exception?.description ?? detail.text);
    }
  });
  socket.addEventListener('close', () => {
    for (const reply of pending.values()) reply.reject(new Error('Chromium disconnected'));
  });

  function send(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function load(method, params) {
    const loaded = new Promise(resolve => {
      socket.addEventListener('message', function listener({ data }) {
        if (JSON.parse(data).method === 'Page.loadEventFired') {
          socket.removeEventListener('message', listener);
          resolve();
        }
      });
    });
    await send(method, params);
    await loaded;
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {
    source: `window.alerts = []; window.alert = message => alerts.push(message);`
  });
  await load('Page.navigate', { url: gameUrl });
  return {
    exceptions,
    reload: () => load('Page.reload'),
    async run(fn, input) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression: '(' + fn.toString() + ')(' + (JSON.stringify(input) ?? '') + ')',
        returnByValue: true,
        awaitPromise: true
      });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    }
  };
}

test('the downloadable HTML matches the source files', () => {
  execFileSync(process.execPath, [join(__dirname, '..', 'scripts', 'build.cjs'), '--check']);
});

test('single-file game regressions', { timeout: 30000 }, async t => {
  const game = await openGame(t);

  await t.test('startup renders the active character without script errors', async () => {
    const result = await game.run(() => {
      setOpt('autoTick', false);
      const poweredTile = document.createElement('div');
      poweredTile.className = 'generator-running';
      document.body.appendChild(poweredTile);
      const poweredColor = getComputedStyle(poweredTile).backgroundColor;
      poweredTile.remove();
      return {
        status: document.getElementById('status-box').textContent,
        externalAssets: document.querySelectorAll('script[src], link[rel="stylesheet"][href]').length,
        background: getComputedStyle(document.body).backgroundColor,
        poweredColor
      };
    });
    assert.match(result.status, /Survivor 001/);
    assert.equal(result.externalAssets, 0);
    assert.equal(result.background, 'rgb(34, 51, 34)');
    assert.equal(result.poweredColor, 'rgb(255, 255, 153)');
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('rejected imports and storage failures keep the existing slot after reload', async () => {
    const result = await game.run(() => {
      const initialStore = localStorage.getItem(MASTER_STORAGE_KEY);
      const initialState = gameState;
      const initialId = masterStore.activeSlotId;
      const valid = structuredClone(gameState);
      valid.player.name = 'Import candidate';
      const submit = value => {
        document.getElementById('save-text').value = value;
        document.querySelector('button[onclick="importSaveString()"]').click();
        return gameState === initialState && masterStore.activeSlotId === initialId &&
          Object.keys(masterStore.slots).length === 1 &&
          localStorage.getItem(MASTER_STORAGE_KEY) === initialStore;
      };

      const malformed = submit(JSON.stringify({ player: { name: 'Incomplete' }, blockMods: {}, npcs: [] }));
      const badItem = structuredClone(valid);
      badItem.player.inventory = [null];
      const invalidNestedValue = submit(JSON.stringify(badItem));
      const badRadio = structuredClone(valid);
      Object.assign(badRadio.player, { x: 43, y: 16, inside: true, isZombie: false, inventory: [{ name: 'Radio' }] });
      badRadio.blockMods['43,16'].transceiver = false;
      badRadio.radioMessages = { freq: 27.45, message: 'Expected a list of messages' };
      const invalidRadioHistory = submit(JSON.stringify(badRadio));
      const originalRender = renderCommunications;
      let renderFailure;
      try {
        renderCommunications = (...args) => {
          if (gameState.player.name === valid.player.name) throw new Error('Test render failure');
          originalRender(...args);
        };
        renderFailure = submit(JSON.stringify(valid));
      } finally {
        renderCommunications = originalRender;
      }

      const originalWrite = Storage.prototype.setItem;
      let storageFailure;
      try {
        Storage.prototype.setItem = () => { throw new DOMException('Test quota', 'QuotaExceededError'); };
        storageFailure = submit(JSON.stringify(valid));
      } finally {
        Storage.prototype.setItem = originalWrite;
      }
      return { malformed, invalidNestedValue, invalidRadioHistory, renderFailure, storageFailure, alerts, initialId };
    });
    assert.equal(result.malformed, true);
    assert.equal(result.invalidNestedValue, true);
    assert.equal(result.invalidRadioHistory, true);
    assert.equal(result.renderFailure, true);
    assert.equal(result.storageFailure, true);
    assert.equal(result.alerts.length, 5);
    assert.match(result.alerts[0], /not a valid/);
    assert.match(result.alerts[4], /Could not save the imported character/);
    await game.reload();
    assert.deepEqual(await game.run(() => [masterStore.activeSlotId, gameState.player.name]),
      [result.initialId, 'Survivor 001']);
  });

  await t.test('current file backups and legacy text backups load into separate slots', async () => {
    const result = await game.run(async () => {
      const originalId = masterStore.activeSlotId;
      const state = structuredClone(gameState);
      state.player.name = 'File backup';
      state.player.xp = 321;
      const transfer = new DataTransfer();
      const backup = { format: 'MaltonOfflineCharacter', version: 2, gameState: state };
      transfer.items.add(new File([JSON.stringify(backup)], 'character.json'));
      const input = document.querySelector('input[type="file"][onchange^="importSaveFile"]');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change'));
      for (let attempt = 0; input.value && attempt < 100; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      const fileImport = [gameState.player.name, gameState.player.xp, masterStore.activeSlotId];

      state.player.name = 'Legacy text';
      delete state.logs;
      delete state.player.radioFreq;
      document.getElementById('save-text').value = JSON.stringify(state);
      document.querySelector('button[onclick="importSaveString()"]').click();
      const persisted = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY));
      return { fileImport, legacyName: gameState.player.name, legacyRadio: gameState.player.radioFreq,
        legacyLogs: gameState.logs, persistedId: persisted.activeSlotId,
        activeId: masterStore.activeSlotId, originalName: persisted.slots[originalId].player.name,
        slots: Object.keys(persisted.slots).length, alerts };
    });
    assert.deepEqual(result.fileImport.slice(0, 2), ['File backup', 321]);
    assert.equal(result.legacyName, 'Legacy text');
    assert.equal(result.legacyRadio, 27.45);
    assert.deepEqual(result.legacyLogs, []);
    assert.equal(result.persistedId, result.activeId);
    assert.notEqual(result.fileImport[2], result.activeId);
    assert.equal(result.originalName, 'Survivor 001');
    assert.equal(result.slots, 3);
    assert.deepEqual(result.alerts, []);
  });

  await t.test('attacking through the UI saves damage and records a finishing blow once', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      const [target, next] = gameState.npcs.filter(npc => npc.faction === 'zombie');
      Object.assign(player, { x: 43, y: 16, inside: true, ap: 50, inventory: [{ name: 'Knife' }], stats: {} });
      Object.assign(target, { x: player.x, y: player.y, inside: player.inside, hp: 3, prone: false });
      Object.assign(next, { x: player.x, y: player.y, inside: player.inside, hp: 50, prone: false });
      gameState.npcs = [target, next];
      const initialTick = gameState.worldTick;
      renderAll();
      const attack = id => {
        document.getElementById('sel-target').value = id;
        document.getElementById('sel-weapon').value = '0';
        document.querySelector('button[onclick^="attackNPC("]').click();
      };
      const originalRandom = Math.random;
      try {
        Math.random = () => 0;
        attack(target.id);
        const afterHit = [target.hp, player.ap, player.stats.zombiesKilled];
        attack(target.id);
        const afterKill = [target.hp, target.prone, player.ap, gameState.worldTick - initialTick];
        attack(next.id);
        const persisted = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
        return { afterHit, afterKill, thirdAttackTurns: persisted.worldTick - initialTick,
          savedCounters: [persisted.player.stats.zombiesKilled, persisted.player.stats.zombiesKilledAsSurvivor] };
      } finally {
        Math.random = originalRandom;
      }
    });
    assert.deepEqual(result.afterHit, [1, 49, 0]);
    assert.deepEqual(result.afterKill, [0, true, 48, 0]);
    assert.equal(result.thirdAttackTurns, 1);
    assert.deepEqual(result.savedCounters, [1, 1]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('finishing blows use the correct attacker and victim faction counters', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      Object.assign(player, { x: 43, y: 16, inside: true, isZombie: false, prone: false,
        infected: false, ap: 50, hp: 35, xp: 0, totalXp: 0, stats: {},
        skills: ['headshot', 'feeding_drag', 'infectious_bite', 'rend_flesh'], inventory: [{ name: 'Knife' }] });
      gameState.settings.infiniteAP = false;
      gameState._combatTurnCounter = 0;
      gameState._aiThrottleCounter = 0;
      const victims = ['zombie', 'human', 'human', 'zombie'].map((faction, index) => ({
        id: 'combat-victim-' + index, name: 'Combat Victim ' + index, faction, x: 43, y: 16, inside: true,
        prone: false, hp: 1, maxHp: 50, weapon: 'Pistol'
      }));
      gameState.npcs = victims;
      renderAll();
      const attack = (index, buttonLabel, weapon) => {
        document.getElementById('sel-target').value = victims[index].id;
        if (weapon) document.getElementById('sel-weapon').value = weapon;
        Array.from(document.querySelectorAll('button[onclick^="attackNPC("]'))
          .find(button => button.textContent === buttonLabel).click();
      };
      const originalRandom = Math.random;
      try {
        Math.random = () => 0;
        attack(0, 'Attack', '0');
        attack(1, 'Attack', 'punch');
        player.isZombie = true;
        renderAll();
        attack(2, 'Bite');
        attack(3, 'Claw');
      } finally {
        Math.random = originalRandom;
      }
      const saved = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
      return { stats: saved.player.stats, hp: player.hp, xp: player.xp, ap: player.ap,
        victims: victims.map(npc => [npc.faction, npc.prone, npc.hp, !!npc.headshot, !!npc.infected]),
        knownZombie: !!player.knownZombies[victims[0].id],
        scent: player.scentContacts.find(contact => contact.id === victims[2].id)?.name };
    });
    assert.deepEqual(result.stats, {
      survivorsKilled: 2, zombiesKilled: 2, survivorsKilledAsSurvivor: 1, zombiesKilledAsSurvivor: 1,
      survivorsKilledAsZombie: 1, zombiesKilledAsZombie: 1, revivesGiven: 0, deaths: 0
    });
    assert.deepEqual(result.victims, [
      ['zombie', true, 0, true, false], ['zombie', true, 50, false, false],
      ['zombie', true, 50, false, true], ['zombie', true, 0, true, false]
    ]);
    assert.deepEqual([result.hp, result.xp, result.ap], [38, 50, 46]);
    assert.equal(result.knownZombie, true);
    assert.equal(result.scent, 'Combat Victim 2');
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('combat preserves weapon accuracy, ammo, and the fixed crowbar barricade chance', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      Object.assign(player, { x: 43, y: 16, inside: true, isZombie: false, prone: false, infected: false });
      const npc = { id: 'armored-survivor', name: 'Armored Survivor', faction: 'human', x: 43, y: 16,
        inside: true, prone: false, hp: 50, maxHp: 50, weapon: 'Pistol', inventory: [{ name: 'Flak Jacket' }] };
      gameState.npcs = [npc];
      const attempt = (item, skills, roll) => {
        Object.assign(npc, { prone: false, hp: 50 });
        Object.assign(player, { ap: 50, skills, inventory: [item] });
        gameState._combatTurnCounter = 0;
        Math.random = () => roll;
        attackNPC(npc.id, '0');
        return [50 - npc.hp, item.ammo ?? null, player.ap, gameState._combatTurnCounter];
      };
      const originalRandom = Math.random;
      try {
        const knife = [
          attempt({ name: 'Knife' }, [], 0.20)[0],
          attempt({ name: 'Knife' }, [], 0.19)[0],
          attempt({ name: 'Knife' }, ['hand_to_hand'], 0.34)[0],
          attempt({ name: 'Knife' }, ['hand_to_hand', 'knife_combat'], 0.49)[0]
        ];
        const training = ['hand_to_hand', 'axe_prof'];
        const axe = [attempt({ name: 'Fire Axe' }, training, 0.40)[0], attempt({ name: 'Fire Axe' }, training, 0.39)[0]];
        const crowbar = [
          attempt({ name: 'Crowbar' }, ['hand_to_hand'], 0.20)[0],
          attempt({ name: 'Crowbar' }, ['hand_to_hand'], 0.19)[0]
        ];
        const gunSkills = ['basic_firearms', 'pistol_train', 'advanced_pistol_train'];
        const pistol = [attempt({ name: 'Pistol', ammo: 1 }, gunSkills, 0.70),
          attempt({ name: 'Pistol', ammo: 1 }, gunSkills, 0.69),
          attempt({ name: 'Pistol', ammo: 0 }, gunSkills, 0)];

        player.inventory = [{ name: 'Crowbar' }];
        const block = getBlockState(player.x, player.y);
        block.mod.barricade = 4;
        renderAll();
        const select = document.getElementById('cade-weapon');
        select.value = '0';
        const label = select.selectedOptions[0].textContent;
        Math.random = () => 0.19;
        document.querySelector('button[onclick="humanBarricadeAttack()"]').click();
        return { knife, axe, crowbar, pistol, barricade: [label, block.mod.barricade],
          knifeBaseAfterOtherWeapons: ITEMS_INFO.Knife.acc };
      } finally {
        Math.random = originalRandom;
      }
    });
    assert.deepEqual(result.knife, [0, 2, 2, 2]);
    assert.deepEqual(result.axe, [0, 3]);
    assert.deepEqual(result.crowbar, [0, 2]);
    assert.deepEqual(result.pistol, [[0, 0, 49, 1], [4, 0, 49, 1], [0, 0, 49, 0]]);
    assert.deepEqual(result.barricade, ['Crowbar (20%)', 3]);
    assert.equal(result.knifeBaseAfterOtherWeapons, 25);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('deaths count once in each faction and during a voluntary jump', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      Object.assign(player, { x: 43, y: 16, inside: true, isZombie: false, prone: false, jumpPending: false,
        hp: 3, maxHp: 50, ap: 50, stats: { deaths: 2 }, infected: false,
        skills: ['body_building', 'ankle_grab'], safehouse: { x: 43, y: 16, name: 'Test safehouse', scouted: true },
        inventory: [{ name: 'Flak Jacket' }] });
      gameState.settings.infiniteAP = false;
      const npc = { id: 'death-test-attacker', name: 'Death Test Attacker', faction: 'zombie', x: 43, y: 16,
        inside: true, prone: false, hp: 50, maxHp: 50, skills: ['infectious_bite'], weapon: 'Pistol' };
      gameState.npcs = [npc];
      const nextTurn = () => document.querySelector('button[onclick="advanceWorldTurn(1)"]').click();
      const snapshot = () => [player.stats.deaths, player.hp, player.maxHp, player.isZombie, player.prone, player.ap];
      const originalRandom = Math.random;
      try {
        Math.random = () => 0;
        nextTurn();
        const killedAsSurvivor = [...snapshot(), player.infected, player.safehouse.scouted];
        nextTurn();
        const whileProne = player.stats.deaths;
        player.headshot = true;
        document.querySelector('button[onclick^="standUpZombie"]').click();
        const stoodUp = [...snapshot(), player.headshot];

        npc.faction = 'human';
        player.hp = 4;
        nextTurn();
        const killedAsZombie = snapshot();

        gameState.npcs = [];
        Object.assign(player, { isZombie: false, prone: false, hp: 20 });
        renderAll();
        document.querySelector('button[onclick*="jumpFromBuilding()"]').click();
        const jumped = [...snapshot(), player.jumpPending, player.inside];
        document.querySelector('button[onclick="riseAfterJump()"]').click();
        const rose = [...snapshot(), player.jumpPending];

        Object.assign(player, { isZombie: false, prone: false, inside: true, infected: true, hp: 1 });
        renderAll();
        document.querySelector('button[onclick*="jumpFromBuilding()"]').click();
        const infectionBeforeJump = [...snapshot(), player.jumpPending, player.inside];
        const persisted = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
        const newZombie = createFreshGameState('Zombie Test', 'Zombie Test', 'Zombie', 14).player;
        return { killedAsSurvivor, whileProne, stoodUp, killedAsZombie, jumped, rose, infectionBeforeJump,
          savedDeaths: persisted.player.stats.deaths, startingZombie: [newZombie.startedAsZombie, newZombie.stats.deaths] };
      } finally {
        Math.random = originalRandom;
      }
    });
    assert.deepEqual(result.killedAsSurvivor, [3, 0, 60, true, true, 50, false, false]);
    assert.equal(result.whileProne, 3);
    assert.deepEqual(result.stoodUp, [3, 60, 60, true, false, 44, false]);
    assert.deepEqual(result.killedAsZombie, [4, 0, 60, true, true, 44]);
    assert.deepEqual(result.jumped, [5, 0, 60, false, true, 43, true, false]);
    assert.deepEqual(result.rose, [5, 60, 60, true, false, 43, false]);
    assert.deepEqual(result.infectionBeforeJump, [6, 0, 60, true, true, 42, false, true]);
    assert.equal(result.savedDeaths, 6);
    assert.deepEqual(result.startingZombie, [true, 1]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('revives count only a successful syringe use on an eligible prone zombie', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      Object.assign(player, { x: 43, y: 16, inside: true, isZombie: false, prone: false, infected: false,
        jumpPending: false, binocularsActive: false, hp: 50,
        ap: 50, xp: 0, totalXp: 0, skills: [], stats: { revivesGiven: 2 },
        inventory: [{ name: 'Revivification Syringe' }, { name: 'Revivification Syringe' }] });
      const [standing, prone, rotter] = ['Standing', 'Prone', 'Rotter'].map((name, index) => ({
        id: 'revive-test-' + index, name, faction: 'zombie', x: 43, y: 16, inside: true,
        hp: index ? 0 : 50, maxHp: 50, prone: index > 0, brain_rot: index === 2
      }));
      gameState.npcs = [standing, prone, rotter];
      const block = getBlockState(43, 16);
      Object.assign(block.mod, { generator: true, fuel: 0 });
      renderAll();
      const inject = target => {
        const selection = document.getElementById('syr-tgt-0');
        selection.value = target.id;
        selection.parentElement.querySelector('button').click();
      };
      const snapshot = () => [player.stats.revivesGiven, player.ap, player.inventory.length, player.xp];
      const originalRandom = Math.random;
      try {
        inject(prone);
        const noLabExperience = snapshot();
        player.skills.push('lab_exp');
        inject(standing);
        const standingRejected = snapshot();
        Math.random = () => 0.44;
        inject(prone);
        const fumbled = [...snapshot(), prone.faction];
        Math.random = () => 0.45;
        useItem(0);
        const successful = [...snapshot(), standing.faction, prone.faction, prone.hp, prone.prone, prone.behavior];

        player.skills = ['necrotech'];
        player.inventory.push({ name: 'Revivification Syringe' });
        renderAll();
        inject(rotter);
        const unpoweredRotter = snapshot();
        block.mod.fuel = 1;
        inject(rotter);
        const noNecroNet = snapshot();
        player.skills.push('necronet');
        Math.random = () => 0;
        inject(rotter);
        const successfulRotter = [...snapshot(), rotter.faction, rotter.hp];
        const saved = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
        return { noLabExperience, standingRejected, fumbled, successful, unpoweredRotter, noNecroNet,
          successfulRotter, savedRevives: saved.player.stats.revivesGiven };
      } finally {
        Math.random = originalRandom;
      }
    });
    assert.deepEqual(result.noLabExperience, [2, 50, 2, 0]);
    assert.deepEqual(result.standingRejected, [2, 50, 2, 0]);
    assert.deepEqual(result.fumbled, [2, 49, 1, 0, 'zombie']);
    assert.deepEqual(result.successful, [3, 48, 0, 10, 'zombie', 'human', 25, false, 'fighter']);
    assert.deepEqual(result.unpoweredRotter, [3, 48, 1, 10]);
    assert.deepEqual(result.noNecroNet, [3, 48, 1, 10]);
    assert.deepEqual(result.successfulRotter, [4, 47, 0, 20, 'human', 25]);
    assert.equal(result.savedRevives, 4);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('repair uses the ruin age and requires power in dark buildings', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      gameState.npcs = [];
      gameState.worldTick = 200;
      const prepareRuin = (tileClass, ap) => {
        for (let y = 0; y < 100; y++) {
          for (let x = 0; x < 100; x++) {
            if (getAuthenticTile(x, y).cls !== tileClass) continue;
            Object.assign(player, { x, y, inside: true, ap, skills: ['construction'],
              inventory: [{ name: 'Toolbox' }] });
            const mod = getBlockState(x, y).mod;
            Object.assign(mod, { ruined: true, ruinedAtDay: 2, generator: false, fuel: 0, barricade: 4 });
            return mod;
          }
        }
        throw new Error('Missing building type ' + tileClass);
      };
      const repair = () => {
        renderAll();
        document.querySelector('button[onclick="repairBuildingHere()"]').click();
      };
      const hospital = prepareRuin('hospital0', 10);
      repair();
      const hospitalResult = [hospital.ruined, player.ap, player.inventory.length, hospital.barricade];
      const cinema = prepareRuin('cinema0', 0);
      gameState.settings.infiniteAP = true;
      repair();
      const unpowered = [cinema.ruined, player.inventory.length, gameState.logs[0].text];
      Object.assign(cinema, { generator: true, fuel: 1 });
      repair();
      const persisted = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
      return { hospitalResult, unpowered, powered: [cinema.ruined, player.ap, player.inventory.length],
        savedRuin: persisted.blockMods[player.x + ',' + player.y].ruined };
    });
    assert.deepEqual(result.hospitalResult, [false, 7, 0, 0]);
    assert.deepEqual(result.unpowered.slice(0, 2), [true, 1]);
    assert.match(result.unpowered[2], /too dark to repair/);
    assert.deepEqual(result.powered, [false, 0, 0]);
    assert.equal(result.savedRuin, false);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('generators use fuel at the same turn for movement, manual, and automatic time', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      Object.assign(player, { x: 43, y: 16, inside: false, isZombie: false, prone: false, ap: 50 });
      gameState.npcs = [];
      gameState.worldTick = 249;
      gameState._aiThrottleCounter = 0;
      Object.assign(getBlockState(43, 16).mod, { generator: true, fuel: 2, lastFuelDay: 0 });
      renderAll();
      const initial = structuredClone(gameState);
      const tickOnce = () => document.querySelector('button[onclick="advanceWorldTurn(1)"]').click();

      const run = turn => {
        gameState = structuredClone(initial);
        renderAll();
        turn();
        const saved = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
        return [saved.worldTick, saved.blockMods['43,16'].fuel, saved.blockMods['43,16'].lastFuelDay,
          saved.logs.filter(entry => entry.text.includes('A generator at [43,16] used fuel')).length];
      };

      const manual = run(tickOnce);
      const move = run(() => document.getElementById('city-grid-body').rows[1].cells[2].click());
      const auto = run(() => {
        const originalSetTimeout = window.setTimeout;
        const originalClearTimeout = window.clearTimeout;
        let scheduledTurn;
        try {
          window.setTimeout = callback => { scheduledTurn = callback; return 1; };
          window.clearTimeout = () => { scheduledTurn = undefined; };
          setOpt('autoTick', true);
          scheduledTurn();
          setOpt('autoTick', false);
        } finally {
          window.setTimeout = originalSetTimeout;
          window.clearTimeout = originalClearTimeout;
        }
      });

      gameState = structuredClone(initial);
      gameState.worldTick = 49;
      const legacyGenerator = getBlockState(43, 16).mod;
      delete legacyGenerator.lastFuelDay;
      tickOnce();
      const legacyStart = [legacyGenerator.fuel, legacyGenerator.lastFuelDay];
      document.querySelector('button[onclick="advanceWorldTurn(5)"]').click();
      const legacyEarlyFuel = legacyGenerator.fuel;
      gameState.worldTick = 249;
      tickOnce();
      const legacyDue = [legacyGenerator.fuel, legacyGenerator.lastFuelDay];
      return { manual, move, auto, legacyStart, legacyEarlyFuel, legacyDue };
    });
    assert.deepEqual(result.manual, [250, 1, 5, 1]);
    assert.deepEqual(result.move, result.manual);
    assert.deepEqual(result.auto, result.manual);
    assert.deepEqual(result.legacyStart, [2, 0]);
    assert.equal(result.legacyEarlyFuel, 2);
    assert.deepEqual(result.legacyDue, [1, 5]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('Pass 5 Turns matches five single turns and renders and saves only once', async () => {
    const result = await game.run(() => {
      Object.assign(gameState.player, { x: 50, y: 50, inside: false, isZombie: false,
        prone: false, infected: false, hp: 50, stats: {} });
      gameState.worldTick = 498;
      gameState.logs = [];
      gameState.settings.npcLastLevelTick = 480;
      gameState.npcs = [
        { id: 'turn-test-human', name: 'Test Survivor', faction: 'human', behavior: 'fighter',
          weapon: 'Pistol', x: 52, y: 50, inside: false, hp: 50, maxHp: 50, level: 1, _lastTravelTick: 490 },
        { id: 'turn-test-zombie', name: 'Test Zombie', faction: 'zombie', behavior: 'zombie',
          weapon: 'Claws & Teeth', x: 50, y: 50, inside: false, hp: 50, maxHp: 50, level: 1, _lastTravelTick: 490 }
      ];
      gameState.lastFlareSignal = { x: 55, y: 50, radius: 10, tick: 496, expires: 501, source: 'Test' };
      Object.assign(getBlockState(43, 16).mod, { generator: true, fuel: 3, lastFuelDay: 5 });
      renderAll();
      const initial = structuredClone(gameState);

      const run = counts => {
        gameState = structuredClone(initial);
        let renders = 0;
        let writes = 0;
        const originalRender = renderAll;
        const originalWrite = Storage.prototype.setItem;
        const originalRandom = Math.random;
        try {
          renderAll = () => { renders++; originalRender(); };
          Storage.prototype.setItem = function (...args) { writes++; return originalWrite.apply(this, args); };
          Math.random = () => 0.05;
          for (const count of counts) {
            document.querySelector('button[onclick="advanceWorldTurn(' + count + ')"]').click();
          }
        } finally {
          renderAll = originalRender;
          Storage.prototype.setItem = originalWrite;
          Math.random = originalRandom;
        }
        const saved = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).slots[masterStore.activeSlotId];
        const { worldTick, npcs, player, lastFlareSignal, logs } = saved;
        return { renders, writes, shownTick: document.getElementById('lbl-tick').textContent,
          world: { worldTick, npcs, hp: player.hp, deaths: player.stats.deaths ?? 0,
            lastFlareSignal, logs, fuel: saved.blockMods['43,16'].fuel } };
      };
      return { batch: run([5]), singles: run([1, 1, 1, 1, 1]) };
    });
    assert.deepEqual(result.batch.world, result.singles.world);
    assert.equal(result.batch.world.worldTick, 503);
    assert.ok(result.batch.world.npcs.every(npc => npc.level === 2));
    assert.equal(result.batch.world.fuel, 2);
    assert.equal(result.batch.world.lastFlareSignal, null);
    assert.ok(result.batch.world.hp < 50, 'An NPC should act during the batch');
    assert.notEqual(result.batch.world.npcs[0]._lastTravelTick, 490, 'An NPC should travel during the batch');
    assert.equal(result.batch.shownTick, '503');
    assert.deepEqual([result.batch.renders, result.batch.writes], [1, 1]);
    assert.deepEqual([result.singles.renders, result.singles.writes], [5, 5]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('automatic turns preserve speech and radio drafts, focus, and selection', async () => {
    const result = await game.run(async () => {
      const player = gameState.player;
      Object.assign(player, { x: 43, y: 16, inside: true, isZombie: false, prone: false,
        infected: false, ap: 50, skills: [], radioFreq: 27.45 });
      gameState.npcs = [];
      gameState.logs = [];
      gameState.radioMessages = [];
      gameState.worldTick = 240;
      gameState.settings.autoTickInterval = 1000;
      Object.assign(getBlockState(43, 16).mod, { generator: true, fuel: 2, lastFuelDay: 4, transceiver: true });
      const field = id => document.getElementById(id + '-input');
      const submit = id => field(id).parentElement.querySelector('button').click();
      const waitForTurn = async () => {
        const before = gameState.worldTick;
        const deadline = performance.now() + 4000;
        while (gameState.worldTick === before && performance.now() < deadline) {
          await new Promise(resolve => setTimeout(resolve, 20));
        }
        return gameState.worldTick - before;
      };
      const snapshot = (id, original, turns) => {
        const input = field(id);
        return { turns, sameInput: input === original, focused: document.activeElement === input,
          selection: [input.selectionStart, input.selectionEnd, input.selectionDirection],
          drafts: [field('speech').value, field('radio').value] };
      };

      let speechTurn, radioTurn;
      try {
        setOpt('autoTick', true);
        const speech = field('speech');
        const radio = field('radio');
        speech.value = 'Meet at <the clinic>';
        radio.value = 'Bring a fuel can';
        speech.focus();
        speech.setSelectionRange(1, 5, 'backward');
        speechTurn = snapshot('speech', speech, await waitForTurn());

        field('radio').focus();
        field('radio').setSelectionRange(2, 6, 'forward');
        radioTurn = snapshot('radio', radio, await waitForTurn());
      } finally {
        setOpt('autoTick', false);
      }

      const sentBeforeSubmit = [gameState.logs.filter(log => log.type === 'speech').length,
        gameState.radioMessages.length];
      const draftsAfterTimer = [field('speech').value, field('radio').value];
      submit('radio');
      const restrictedDraft = field('radio').value;
      const restrictedMessages = gameState.radioMessages.length;
      player.skills.push('radio_op');
      submit('radio');
      const draftsAfterBroadcast = [field('speech').value, field('radio').value];
      field('radio').value = 'Another radio draft';
      submit('speech');
      return { speechTurn, radioTurn, sentBeforeSubmit, draftsAfterTimer, restrictedDraft, restrictedMessages,
        draftsAfterBroadcast, draftsAfterSpeech: [field('speech').value, field('radio').value],
        sentRadio: gameState.radioMessages.map(message => message.message),
        speechText: document.querySelector('#event-log .l-speech')?.textContent };
    });
    const drafts = ['Meet at <the clinic>', 'Bring a fuel can'];
    assert.deepEqual(result.speechTurn, {
      turns: 1, sameInput: true, focused: true, selection: [1, 5, 'backward'], drafts
    });
    assert.deepEqual(result.radioTurn, {
      turns: 1, sameInput: true, focused: true, selection: [2, 6, 'forward'], drafts
    });
    assert.deepEqual(result.sentBeforeSubmit, [0, 0]);
    assert.deepEqual(result.draftsAfterTimer, drafts);
    assert.equal(result.restrictedDraft, drafts[1]);
    assert.equal(result.restrictedMessages, 0);
    assert.deepEqual(result.draftsAfterBroadcast, [drafts[0], '']);
    assert.deepEqual(result.draftsAfterSpeech, ['', 'Another radio draft']);
    assert.deepEqual(result.sentRadio, [drafts[1]]);
    assert.match(result.speechText, /Meet at <the clinic>/);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('radio drafts survive a power loss and stay with their character', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      player.inventory = [{ name: 'Fuel Can' }, { name: 'Radio' }];
      gameState.worldTick = 249;
      const generator = getBlockState(player.x, player.y).mod;
      Object.assign(generator, { generator: true, fuel: 1, lastFuelDay: 0, transceiver: true });
      renderAll();
      const radio = document.getElementById('radio-input');
      const speech = document.getElementById('speech-input');
      radio.value = 'Radio draft for this character';
      speech.value = 'Speech draft for this character';
      document.querySelector('button[onclick="advanceWorldTurn(1)"]').click();
      const duringOutage = [generator.fuel, radio.form.hidden, radio.value];
      document.querySelector('button[onclick="refuelGeneratorHere()"]').click();
      const afterRefuel = [generator.fuel, radio.form.hidden, radio.value];

      const firstId = masterStore.activeSlotId;
      masterStore.slots['draft-test-slot'] = structuredClone(gameState);
      masterStore.slots['draft-test-slot'].player.name = 'Another Character';
      switchSaveSlot('draft-test-slot');
      const otherDrafts = [speech.value, radio.value];
      speech.value = 'Another character speech';
      radio.value = 'Another character radio';
      switchSaveSlot(firstId);
      const restored = [speech.value, radio.value];
      const storageContainsDraft = localStorage.getItem(MASTER_STORAGE_KEY).includes('draft for this character');

      Object.assign(player, { prone: true, jumpPending: true, inside: false });
      renderAll();
      const hiddenSpeech = [speech.isConnected, speech.form.hidden, speech.value];
      Object.assign(player, { prone: false, jumpPending: false, inside: true });
      generator.transceiver = false;
      gameState.radioMessages = [
        { freq: player.radioFreq, text: 'Older message' },
        { freq: player.radioFreq, message: 'Current message' },
        { freq: 25, message: 'Other frequency' }
      ];
      renderAll();
      const received = document.getElementById('radio-messages').textContent;
      return { duringOutage, afterRefuel, otherDrafts, restored, storageContainsDraft, hiddenSpeech, received };
    });
    assert.deepEqual(result.duringOutage, [0, true, 'Radio draft for this character']);
    assert.deepEqual(result.afterRefuel, [5, false, 'Radio draft for this character']);
    assert.deepEqual(result.otherDrafts, ['', '']);
    assert.deepEqual(result.restored, ['Speech draft for this character', 'Radio draft for this character']);
    assert.equal(result.storageContainsDraft, false);
    assert.deepEqual(result.hiddenSpeech, [true, true, 'Speech draft for this character']);
    assert.match(result.received, /Older message/);
    assert.match(result.received, /Current message/);
    assert.doesNotMatch(result.received, /Other frequency/);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('the inventory and log panels keep their ordering and filters', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      player.inventory = [{ name: 'Toolbox' }, { name: 'First Aid Kit' }];
      gameState.logs = [
        { text: 'Hidden radio message', type: 'radio', tick: 5 },
        { text: 'Combat event', type: 'combat', tick: 4 },
        { text: 'Older system event', type: 'sys', tick: 3 }
      ];
      gameState.settings.logFilters = { hideSpeech: true, onlyLast: true };
      renderAll();
      const visibleLog = Array.from(document.querySelectorAll('#event-log li')).map(li => li.textContent);
      const dropList = document.getElementById('drop-select');
      const sortedOptions = Array.from(dropList.options).slice(1).map(option => [option.text, option.value]);
      dropList.value = '1';
      document.querySelector('#inv-box button[onclick="dropSelectedItem()"]').click();
      return { visibleLog, sortedOptions, remainingInventory: player.inventory.map(item => item.name) };
    });
    assert.deepEqual(result.visibleLog, ['Combat event (Turn 4)']);
    assert.deepEqual(result.sortedOptions, [['First Aid Kit', '1'], ['Toolbox', '0']]);
    assert.deepEqual(result.remainingInventory, ['Toolbox']);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('save slots from the pre-split download still load, switch, and save', async () => {
    await game.run(saved => {
      // Write the fixture under the key used by the previous downloadable HTML.
      const legacyKey = 'UD_OFFLINE_10K_CLASSIC_V1_' + location.pathname.replace(/[^a-z0-9]/gi, '_');
      localStorage.setItem(legacyKey, JSON.stringify(saved));
    }, preSplitSaves);
    await game.reload();
    const scout = await game.run(() => ({
      active: masterStore.activeSlotId,
      name: gameState.player.name,
      xp: gameState.player.xp,
      ammo: gameState.player.inventory[0].ammo,
      worldTick: gameState.worldTick,
      fuel: gameState.blockMods['43,16'].fuel,
      level: gameState.npcs[0].level,
      deaths: gameState.player.stats.deaths
    }));
    assert.deepEqual(scout, {
      active: 'slot_1', name: 'Archived Scout', xp: 240, ammo: 3, worldTick: 251, fuel: 2, level: 4, deaths: 1
    });

    await game.run(() => {
      openModal('modal-saves');
      document.querySelector('#slots-list [data-slot-id="slot_2"] button').click();
      grantBonusXP(10);
    });
    await game.reload();
    assert.deepEqual(await game.run(() => ({
      active: masterStore.activeSlotId,
      name: gameState.player.name,
      xp: gameState.player.xp,
      infiniteAP: gameState.settings.infiniteAP,
      scoutXP: masterStore.slots.slot_1.player.xp
    })), { active: 'slot_2', name: 'Archived Medic', xp: 101, infiniteAP: true, scoutXP: 240 });
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('a slot saved by the old importer no longer blocks other characters', async () => {
    const rejectedSlot = { player: { name: 'Incomplete' }, blockMods: {}, npcs: [] };
    await game.run(broken => {
      const store = JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY));
      store.slots.char_broken_import = broken;
      store.activeSlotId = 'char_broken_import';
      localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(store));
    }, rejectedSlot);
    await game.reload();
    const result = await game.run(async () => {
      openModal('modal-saves');
      const button = document.querySelector('#save-recovery-list button');
      let download;
      const click = HTMLAnchorElement.prototype.click;
      try {
        HTMLAnchorElement.prototype.click = function () {
          download = fetch(this.href).then(response => response.json());
        };
        button.click();
        return {
          active: masterStore.activeSlotId,
          slots: Object.keys(masterStore.slots),
          original: await download,
          noticeVisible: !document.getElementById('save-recovery-notice').hidden,
          status: button.parentElement.textContent
        };
      } finally {
        HTMLAnchorElement.prototype.click = click;
      }
    });
    assert.equal(result.active, 'slot_1');
    assert.deepEqual(result.slots, ['slot_1', 'slot_2']);
    assert.deepEqual(result.original, rejectedSlot);
    assert.equal(result.noticeVisible, true);
    assert.match(result.status, /Could not be loaded/);
    await game.reload();
    assert.deepEqual(await game.run(() => [gameState.player.name, masterStore.recovery.length]), ['Archived Scout', 1]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('a partially imported slot keeps valid character progress and becomes playable', async () => {
    const damaged = {
      player: { name: 'Recovered Medic', charClass: 'Medic', x: 43, y: 16, hp: 28, xp: 172,
        skills: [null, 'first_aid'], inventory: [{ name: 'Pistol', ammo: 2 }, null], stats: { deaths: 3 } },
      worldTick: 27,
      settings: { autoTick: false, logFilters: { hideCombat: true } },
      blockMods: { '43,16': { generator: true, fuel: 2 }, '20,15': null },
      npcs: [null], logs: [{ tick: 26, type: 'sys', text: 'Previous event' }, null]
    };
    await game.run(state => {
      localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify({ activeSlotId: 'char_partial', slots: { char_partial: state } }));
    }, damaged);
    await game.reload();
    const result = await game.run(() => {
      openModal('modal-saves');
      const { player, settings } = gameState;
      const recovered = {
        id: masterStore.activeSlotId,
        progress: [player.name, player.xp, player.hp, player.stats.deaths, gameState.worldTick],
        inventory: player.inventory,
        skills: player.skills,
        fuel: gameState.blockMods['43,16'].fuel,
        log: gameState.logs[0].text,
        settings: [settings.autoTick, settings.logFilters.hideCombat],
        original: JSON.parse(masterStore.recovery[0].raw),
        status: document.getElementById('save-recovery-list').textContent
      };
      advanceWorldTurn(1, 'manual');
      return recovered;
    });
    assert.deepEqual(result, {
      id: 'char_partial', progress: ['Recovered Medic', 172, 28, 3, 27], inventory: [{ name: 'Pistol', ammo: 2 }],
      skills: ['first_aid'], fuel: 2, log: 'Previous event', settings: [false, true], original: damaged,
      status: 'Recovered Medic — Repaired and available to play. Download Original'
    });
    await game.reload();
    assert.deepEqual(await game.run(() => [gameState.worldTick, masterStore.recovery.length]), [28, 1]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('a fresh playable slot is available when no saved character can load', async () => {
    await game.run(() => localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify({
      activeSlotId: 'char_broken', slots: { char_broken: { player: { x: 102, y: 16 }, blockMods: {}, npcs: [] } }
    })));
    await game.reload();
    assert.deepEqual(await game.run(() => [
      masterStore.activeSlotId, gameState.player.name, masterStore.recovery[0].id,
      JSON.parse(localStorage.getItem(MASTER_STORAGE_KEY)).recovery[0].repaired
    ]), ['slot_1', 'Survivor 001', 'char_broken', false]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('startup recovers radio messages saved by the old importer', async () => {
    const message = { freq: 27.45, text: 'Legacy radio transmission' };
    await game.run(radioMessage => {
      const state = structuredClone(gameState);
      Object.assign(state.player, { x: 43, y: 16, inside: true, radioFreq: 27.45, inventory: [{ name: 'Radio' }] });
      state.settings.autoTick = false;
      state.blockMods['43,16'].transceiver = false;
      state.radioMessages = radioMessage;
      localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify({
        activeSlotId: 'char_old_radio', slots: { char_old_radio: state }
      }));
    }, message);
    await game.reload();
    assert.deepEqual(await game.run(() => ({
      active: masterStore.activeSlotId,
      available: document.getElementById('radio-messages').textContent,
      repaired: gameState.radioMessages,
      original: JSON.parse(masterStore.recovery[0].raw).radioMessages
    })), { active: 'char_old_radio', available: '[27.45] Legacy radio transmission', repaired: [message], original: message });
    await game.reload();
    assert.equal(await game.run(() => masterStore.recovery.length), 1);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('slot creation, switching, and deletion preserve progress if storage rejects a change', async () => {
    const result = await game.run(() => {
      openModal('modal-saves');
      const firstId = masterStore.activeSlotId;
      const nameInput = document.getElementById('nc-name');
      nameInput.value = 'Second character';
      createNewCharInSlot();
      const secondId = masterStore.activeSlotId;
      const previous = gameState;
      const originalWrite = Storage.prototype.setItem;
      const originalConfirm = window.confirm;
      const saved = localStorage.getItem(MASTER_STORAGE_KEY);
      let rolledBack;
      try {
        window.confirm = () => true;
        Storage.prototype.setItem = () => { throw new DOMException('Test quota', 'QuotaExceededError'); };
        deleteSaveSlot(secondId);
        switchSaveSlot(firstId);
        nameInput.value = 'Third character';
        createNewCharInSlot();
        rolledBack = gameState === previous && masterStore.activeSlotId === secondId &&
          Object.keys(masterStore.slots).length === 2 && localStorage.getItem(MASTER_STORAGE_KEY) === saved;
        Storage.prototype.setItem = originalWrite;
        deleteSaveSlot(secondId);
      } finally {
        Storage.prototype.setItem = originalWrite;
        window.confirm = originalConfirm;
      }
      return { rolledBack, didCreate: firstId !== secondId, firstId };
    });
    assert.equal(result.didCreate, true);
    assert.equal(result.rolledBack, true);
    await game.reload();
    assert.deepEqual(await game.run(() => [masterStore.activeSlotId, Object.keys(masterStore.slots)]),
      [result.firstId, [result.firstId]]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('contacts open one dialog at a time and additions and removals survive reload', async () => {
    const result = await game.run(() => {
      gameState.settings.autoTick = false;
      restartUrbanAutoTimer();
      const npc = gameState.npcs.find(character => character.faction === 'human');
      const contactLink = document.querySelector('a[href="#modal-contacts"]');
      const click = (root, label) => [...document.querySelectorAll(`${root} button`)]
        .find(button => button.textContent.includes(label)).click();
      inspectNPC(npc.id);
      click('#prof-body', 'Add to Contacts');
      openModal('modal-contacts');
      closeModals();
      contactLink.focus();
      contactLink.click();
      click('#contacts-body', 'Open Profile');
      const visibility = ['modal-profile', 'modal-contacts'].map(id => getComputedStyle(document.getElementById(id)).display);
      const focusInProfile = document.activeElement.id;
      click('#prof-body', 'Back to Contacts');
      const focusBackInContacts = document.activeElement.id;
      click('#contacts-body', 'Open Profile');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      const focusReturned = document.activeElement === contactLink;
      inspectNPC(npc.id);
      const backFromDirectOpen = document.getElementById('prof-body').textContent.includes('Back to Contacts');
      return { id: npc.id, visibility, focusInProfile, focusBackInContacts, focusReturned, backFromDirectOpen };
    });
    assert.deepEqual(result.visibility, ['block', 'none']);
    assert.equal(result.focusInProfile, 'prof-title');
    assert.equal(result.focusBackInContacts, 'contacts-title');
    assert.equal(result.focusReturned, true);
    assert.equal(result.backFromDirectOpen, false);

    await game.reload();
    const reloaded = await game.run(id => {
      const hadContact = Object.hasOwn(gameState.player.contacts, id);
      openModal('modal-contacts');
      [...document.querySelectorAll('#contacts-body button')].find(button => button.textContent === 'Open Profile').click();
      [...document.querySelectorAll('#prof-body button')].find(button => button.textContent === 'Remove Contact').click();
      return hadContact;
    }, result.id);
    assert.equal(reloaded, true);
    await game.reload();
    assert.equal(await game.run(id => Object.hasOwn(gameState.player.contacts, id), result.id), false);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('pre-split contacts still open and unavailable entries can be removed', async () => {
    const saved = structuredClone(preSplitSaves);
    const scout = saved.slots.slot_1;
    const scoutContact = scout.npcs[0];
    scout.player.contacts = {
      [scoutContact.id]: { name: 'Older contact name', role: scoutContact.role },
      former_contact: { name: 'Lost & Found', role: 'Medic' }
    };
    await game.run(fixture => localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(fixture)), saved);
    await game.reload();
    const result = await game.run(() => {
      openModal('modal-contacts');
      const rows = [...document.querySelectorAll('#contacts-body li')];
      const missing = rows.find(row => row.textContent.includes('Lost & Found'));
      const loaded = rows.find(row => row !== missing);
      const details = { liveName: loaded.querySelector('strong').textContent, missing: missing.textContent,
        missingButtons: [...missing.querySelectorAll('button')].map(button => button.textContent) };
      missing.querySelector('button').click();
      details.remaining = document.querySelectorAll('#contacts-body li').length;
      document.querySelector('#contacts-body button').click();
      details.opened = document.getElementById('prof-title').textContent;
      return details;
    });
    assert.equal(result.liveName, scoutContact.name);
    assert.match(result.missing, /Lost & Found.*Unavailable in this save/);
    assert.deepEqual(result.missingButtons, ['Remove']);
    assert.equal(result.remaining, 1);
    assert.equal(result.opened, `Profile: ${scoutContact.name}`);
    await game.reload();
    assert.deepEqual(await game.run(() => Object.keys(gameState.player.contacts)), [scoutContact.id]);
    assert.equal(await game.run(() => Object.keys(masterStore.slots.slot_2.player.contacts).length), 0);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('player and NPC profile fields save once and unknown zombies conceal their identity', async () => {
    const result = await game.run(() => {
      const contact = gameState.npcs.find(npc => npc.faction === 'human');
      const zombie = gameState.npcs.find(npc => npc.faction === 'zombie');
      // Older saves may contain only a handful of NPCs.
      if (!zombie) {
        gameState.npcs.push({ ...contact, id: 'unknown_zombie', name: 'Secret Zombie', faction: 'zombie', role: 'Undead' });
      }
      const unknown = zombie ?? gameState.npcs.at(-1);
      document.querySelector('a[href="#modal-profile"]').click();
      const selfForm = document.querySelector('#prof-body form');
      selfForm.elements.namedItem('name').value = 'Mira & Co';
      selfForm.elements.namedItem('group').value = 'Park Medics';
      selfForm.elements.namedItem('bio').value = 'Human <appearance>';
      selfForm.elements.namedItem('zombieBio').value = 'Zombie appearance';
      selfForm.requestSubmit();

      inspectNPC(contact.id);
      const npcForm = document.querySelector('#prof-body form');
      const editControls = [npcForm.querySelectorAll('[name=name]').length, document.querySelectorAll('#prof-body button[type=submit]').length];
      const shownCombat = Boolean([...document.querySelectorAll('#prof-body h4')].find(h => h.textContent === 'Combat record'));
      npcForm.elements.namedItem('name').value = 'Sarah Vance';
      npcForm.elements.namedItem('group').value = 'Local Medics';
      npcForm.elements.namedItem('bio').value = '<description> & details';
      npcForm.requestSubmit();

      inspectNPC(unknown.id);
      const body = document.getElementById('prof-body');
      const concealment = [document.getElementById('prof-title').textContent,
        !!body.querySelector('form'), body.innerHTML.includes(unknown.name)];
      [...body.querySelectorAll('button')].find(button => button.textContent === 'Add to Contacts').click();
      const revealed = [document.getElementById('prof-title').textContent, !!body.querySelector('form')];
      const expectedTitle = `Profile: ${unknown.name}`;
      return { contactId: contact.id, zombieId: unknown.id, editControls, shownCombat, concealment, revealed, expectedTitle };
    });
    assert.deepEqual(result.editControls, [1, 1]);
    assert.equal(result.shownCombat, true);
    assert.deepEqual(result.concealment, ['Profile: Unknown Zombie', false, false]);
    assert.deepEqual(result.revealed, [result.expectedTitle, true]);
    await game.reload();
    assert.deepEqual(await game.run(({ contactId, zombieId }) => {
      const player = gameState.player;
      const contact = gameState.npcs.find(npc => npc.id === contactId);
      const savedName = gameState.slotLabel;
      gameState.settings.showCombatRecord = false;
      inspectNPC(contactId);
      return { savedName, player: [player.name, player.group, player.bio, player.zombieBio],
        npc: [contact.name, contact.group, document.querySelector('#prof-body textarea').value],
        known: player.knownZombies[zombieId], hasCombat: document.getElementById('prof-body').textContent.includes('Combat record') };
    }, result), {
      savedName: 'Mira & Co', player: ['Mira & Co', 'Park Medics', 'Human <appearance>', 'Zombie appearance'],
      npc: ['Sarah Vance', 'Local Medics', '<description> & details'], known: true, hasCombat: false
    });
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('NPC jump and rise controls keep the profile and its contact navigation', async () => {
    const result = await game.run(() => {
      const npc = gameState.npcs.find(character => character.faction === 'human');
      Object.assign(npc, { x: 43, y: 16, inside: true, prone: false });
      gameState.player.contacts[npc.id] = { name: npc.name, role: npc.role };
      openModal('modal-contacts');
      document.querySelector('#contacts-body button').click();
      const click = label => [...document.querySelectorAll('#prof-body button')]
        .find(button => button.textContent === label).click();
      click('Jump from Building');
      const afterJump = [npc.prone, npc.hp, npc.jumpPending];
      click('Rise as a Zombie');
      const afterRise = [npc.faction, npc.prone, npc.jumpPending];
      click('← Back to Contacts');
      return { afterJump, afterRise, currentList: document.getElementById('contacts-body').textContent };
    });
    assert.deepEqual(result.afterJump, [true, 0, true]);
    assert.deepEqual(result.afterRise, ['zombie', false, false]);
    assert.match(result.currentList, /Undead/);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('park trees keep their search chance and can be harvested only once with a Fire Axe', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      Object.assign(player, { x: 11, y: 0, inside: false, isZombie: false, prone: false, infected: false, ap: 20, inventory: [] });
      gameState.npcs = [];
      gameState.settings.autoTick = false;
      gameState.settings.infiniteAP = false;
      restartUrbanAutoTimer();
      const park = getBlockState(player.x, player.y);
      const tick = gameState.worldTick;
      const button = action => document.querySelector(`#location-actions button[onclick="${action}()"]`);
      const random = Math.random;
      try {
        renderAll();
        Math.random = () => 0.05;
        button('searchArea').click();
        const threshold = Boolean(park.mod.christmasTree);
        Math.random = () => 0;
        button('searchArea').click();
        const discovered = park.mod.christmasTree;
        const visible = document.getElementById('desc-box').textContent.includes('A Fire Axe is required');
        const withoutAxe = Boolean(button('fellChristmasTree'));
        fellChristmasTree();
        const afterRejectedFell = player.ap;
        player.inventory.push({ name: 'Fire Axe' });
        renderAll();
        button('fellChristmasTree').click();
        fellChristmasTree();
        // Make a duplicate discovery certain if the park were allowed to regrow.
        button('searchArea').click();
        return { park: park.cls, threshold, discovered, visible, withoutAxe, afterRejectedFell,
          ap: player.ap, turns: gameState.worldTick - tick, taken: park.mod.christmasTreeTaken,
          regrew: park.mod.christmasTree, trees: player.inventory.filter(item => item.name === 'Christmas Tree').length,
          axe: player.inventory.some(item => item.name === 'Fire Axe') };
      } finally {
        Math.random = random;
      }
    });
    assert.deepEqual(result, { park: 'park0', threshold: false, discovered: true, visible: true,
      withoutAxe: false, afterRejectedFell: 18, ap: 16, turns: 4, taken: true, regrew: false, trees: 1, axe: true });
    await game.reload();
    assert.deepEqual(await game.run(() => [gameState.blockMods['11,0'].christmasTreeTaken,
      gameState.player.inventory.filter(item => item.name === 'Christmas Tree').length]), [true, 1]);
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('legacy harvested trees can be put up, decorated once, and restored from disk and JSON', async () => {
    const saved = structuredClone(preSplitSaves);
    const state = saved.slots.slot_1;
    Object.assign(state.player, { x: 43, y: 16, inside: true, ap: 20, infected: false, prone: false, isZombie: false });
    state.player.inventory.push({ name: 'Christmas Tree' }, { name: 'Christmas Tree' });
    state.blockMods['11,0'] = { christmasTree: false, christmasTreeTaken: true };
    state.settings.infiniteAP = false;
    await game.run(fixture => localStorage.setItem(MASTER_STORAGE_KEY, JSON.stringify(fixture)), saved);
    await game.reload();

    const result = await game.run(() => {
      const player = gameState.player;
      const mod = gameState.blockMods['43,16'];
      const tick = gameState.worldTick;
      const carried = () => player.inventory.filter(item => item.name === 'Christmas Tree').length;
      const button = action => document.querySelector(`#location-actions button[onclick="${action}()"]`);
      const description = () => document.getElementById('desc-box').textContent;
      const invTree = () => Array.from(document.querySelectorAll('#inv-box button')).find(b => b.textContent === 'Christmas Tree');
      const initial = [carried(), Boolean(button('putUpChristmasTree')), Boolean(button('decorateChristmasTree'))];
      invTree().click();
      const afterSetup = [carried(), player.ap, gameState.worldTick - tick, mod.christmasTreeDisplay,
        description().includes('An undecorated Christmas tree')];
      invTree().click();
      button('decorateChristmasTree').click();
      decorateChristmasTree();
      const afterDecorating = [carried(), player.ap, gameState.worldTick - tick, mod.christmasTreeDisplay,
        description().includes('paper ornaments and tinsel'), Boolean(button('decorateChristmasTree'))];
      openCityStats();
      const statistics = document.getElementById('city-stats-body').textContent.includes('Christmas Trees: 1');
      closeModals();
      return { initial, afterSetup, afterDecorating, statistics };
    });
    assert.deepEqual(result, { initial: [2, true, false], afterSetup: [1, 19, 1, 'plain', true],
      afterDecorating: [1, 18, 2, 'decorated', true, false], statistics: true });
    await game.reload();
    const persistent = await game.run(async () => {
      const originalId = masterStore.activeSlotId;
      const before = [gameState.blockMods['43,16'].christmasTreeDisplay, gameState.blockMods['11,0'].christmasTreeTaken,
        document.getElementById('desc-box').textContent.includes('paper ornaments and tinsel')];
      let download;
      const click = HTMLAnchorElement.prototype.click;
      try {
        HTMLAnchorElement.prototype.click = function () {
          download = fetch(this.href).then(response => response.text());
        };
        exportSaveJSON();
        document.getElementById('save-text').value = await download;
      } finally {
        HTMLAnchorElement.prototype.click = click;
      }
      importSaveString();
      const imported = [masterStore.activeSlotId !== originalId, gameState.blockMods['43,16'].christmasTreeDisplay,
        gameState.blockMods['11,0'].christmasTreeTaken, gameState.player.inventory.filter(item => item.name === 'Christmas Tree').length];
      switchSaveSlot('slot_2');
      return { before, imported, otherSlot: gameState.blockMods['43,16']?.christmasTreeDisplay ?? null };
    });
    assert.deepEqual(persistent, { before: ['decorated', true, true], imported: [true, 'decorated', true, 1], otherSlot: null });
    assert.deepEqual(game.exceptions, []);
  });

  await t.test('Christmas tree setup and decoration require a standing survivor indoors', async () => {
    const result = await game.run(() => {
      const player = gameState.player;
      Object.assign(player, { x: 43, y: 16, inside: false, isZombie: false, prone: false,
        infected: false, ap: 20, inventory: [{ name: 'Christmas Tree' }] });
      gameState.npcs = [];
      gameState.settings.infiniteAP = false;
      const tree = getBlockState(player.x, player.y).mod;
      const tick = gameState.worldTick;
      const snapshot = () => [player.ap, gameState.worldTick - tick, player.inventory.length, tree.christmasTreeDisplay ?? null];
      putUpChristmasTree();
      const outside = snapshot();
      player.inside = true;
      player.isZombie = true;
      putUpChristmasTree();
      const zombie = snapshot();
      player.isZombie = false;
      player.prone = true;
      putUpChristmasTree();
      const prone = snapshot();
      player.prone = false;
      player.hp = 1;
      player.infected = true;
      putUpChristmasTree();
      const infection = [player.isZombie, ...snapshot()];

      Object.assign(player, { prone: false, isZombie: false, hp: 50, infected: false });
      renderAll();
      document.querySelector('#location-actions button[onclick="putUpChristmasTree()"]').click();
      const settled = snapshot();
      player.inside = false;
      decorateChristmasTree();
      const decoratingOutside = snapshot();
      renderAll();
      const visibleOutside = document.getElementById('desc-box').textContent.includes('Christmas tree');
      player.inside = true;
      player.isZombie = true;
      decorateChristmasTree();
      return { outside, zombie, prone, infection, settled, decoratingOutside, visibleOutside, decoratingZombie: snapshot() };
    });
    assert.deepEqual(result, { outside: [20, 0, 1, null], zombie: [20, 0, 1, null], prone: [20, 0, 1, null],
      infection: [true, 19, 0, 1, null], settled: [18, 1, 0, 'plain'], decoratingOutside: [18, 1, 0, 'plain'],
      visibleOutside: false, decoratingZombie: [18, 1, 0, 'plain'] });
    assert.deepEqual(game.exceptions, []);
  });
});
