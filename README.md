# Want to play the game?
## You only need one file!

Download urban-dead-offline.html below, then open it in your browser. You do not need to download the source folders or install anything.

# Offline Single-File *Urban Dead* Build

A self-contained, offline single-file HTML sandbox build of *Urban Dead* that runs directly in a web browser—no server, installation, or extra software required. Works on desktop browsers and mobile browsers on Android.

## How It Was Made
Created with AI assistance (using **Gemini** and **ChatGPT**) to iterate on the mechanics, layout, and save system, then refined and tested by hand.

## Features & Highlights
* **Full 100-Suburb Malton Map**
* **Nostalgic Veteran Mechanics:** Sealed junkyards and wirecutters are back
* **Core Gameplay:** Building-to-building free running, barricade management, zombie survival skills, and generator/transceiver installation
* **Christmas trees:** Search parks to discover trees, then fell one with a Fire Axe. Carry it inside a building to put it up for 1 AP, then decorate it for another 1 AP. Each building has room for one tree.
* **Save System:** Multiple isolated character save slots plus **JSON save file export and import** for backing up or transferring progress

## How to Download & Play

### Desktop (Windows, macOS, Linux)
1. Click on `urban-dead-offline.html` in the file list above, then click the **Download raw file** button (the download icon on the top right of the file viewer) to save the `.html` file to your computer.
2. Double-click the downloaded `.html` file to open it in any modern browser (Chrome, Firefox, Edge, Safari, etc.).
3. Create a character in an open save slot and start playing.

### Android (No App Installation Needed)
1. Open `urban-dead-offline.html` in the file list above and tap the **Download raw file** option to download the `.html` file to your phone.
2. Open the downloaded file from your browser's **Downloads** list or your phone's **Files / Downloads** app—it will launch right in your mobile browser.

### Important Save Backup Tip
* Local save slots rely on browser storage tied to the local file. Use the in-game **JSON export** feature regularly to keep a backup file—especially before clearing browser data, switching browsers/devices, or downloading an updated version of the `.html` file. You can restore your progress anytime via **JSON import**.

### Building and testing

Edit the markup in `src/index.html`, JavaScript in `src/scripts/`, and CSS in `src/styles/`. The script tags in `src/index.html` define the load order. The feature scripts build on the functions established by the scripts above them.

With Node.js 22 or newer, run `node scripts/build.cjs` to regenerate `urban-dead-offline.html`. Commit the regenerated HTML with your source changes so players can keep downloading a single file.

Run `node scripts/build.cjs --check` to check that the download matches the source. Run `node --test tests/offline.test.cjs` to test the download in headless Chromium. Set `CHROME_PATH` if the test runner cannot find your browser.

## Known Quirks, Bugs & Updates
Because this was built with AI assistance and is still an active work in progress, it isn't perfect—expect rough edges, balance quirks, or glitches. Treat it as a fun sandbox to experiment in rather than a finished replacement.

If you run into bugs or broken interactions, feel free to leave feedback on the Reddit thread with details on how to reproduce the issue so it can be patched in future updates.

# Player Guide: Characters, Saves & Settings

## Starting Out & Character Slots
By default, the game starts with a premade character because at least one saved file is required.

## Rename the default character:
Click directly on the character's name or open the Profile option to change it.

## Create a new character:
Go to Save Slots [character name] and use Create New Character (Creates a Separate Slot). You can create unlimited independent character slots by entering a name, choosing a character type/class, and either picking a starting suburb or leaving it random, then clicking Create Character.

## Manage & back up saves:
Inside Save Slots, you can switch between characters, delete slots (including the default Survivor 001 character if you want), or export a character as a portable JSON file. Importing a JSON file creates a new slot by default.

# Settings & Sandbox Options
## Toggles & Actions

Automatic World Simulation: AI survivors and zombies act automatically every 12 seconds (turns can also be advanced manually).

Unlimited AP Mode: Actions cost 0 AP.

Map Fast-Travel: Teleport to any suburb or coordinate from the Malton Map.

Show Coordinates & Barricade Codes on 3x3 Grid

Refill AP (50)

Instant Revive & Full Heal

Grant +500 XP

Spawn Supply Drop Here

Call 3 AI Survivors Here

Attract 5 Zombies Here

AI Starting Level: Set to level 1 or higher for new AI characters; AI characters gain one level every 20 world turns.

## Display & Event Log Preferences

Show suburb and [X, Y] coordinates in location descriptions.

Show only the very last event in "Since your last turn:".

Hide specific event types: Movement, Searches, Combat, and Speech/Radio System.

## Additional Gameplay Settings

Encumbrance limit: Stop picking up found items at 100% encumbrance or higher (a find at 99% is still allowed).

Combat record on profiles: Toggleable, though currently somewhat glitchy.

Simulation interval: 12 seconds by default; can be toggled on or off alongside manual Pass 1 Turn and Pass 5 Turns controls.

Auto-discard items: Select items to automatically discard when found (leave unchecked to keep). Saved separately per character.

Stats page: Appears accurate so far.
