# Hollowwood

Online co-op 3D survival. The fairytales were real: wolves, goblins, trolls, witches and the Ogre King hunt you through the forest.

## Run it
```
npm install
npm start
```
Open http://localhost:3000. Friends on the same Wi-Fi join with `http://<your-PC-IP>:3000`.
Friends elsewhere need port 3000 forwarded on your router, or a tunnel, or the server hosted online.

## Controls
WASD move · Shift sprint · mouse look (click to lock) · click/Space attack or chop · 1–4 craft · Enter chat

## How it plays
- Chop trees for wood and break rocks for stone.
- Craft a sword, armour, campfires (they heal you and scare monsters off) and walls (they block monsters until broken).
- Nights are dangerous: more monsters, and they hunt from further away. Every 3rd night the Ogre King boss comes.
- If you die you respawn after 8 seconds and lose half your materials.

## Files
- `server.js`: authoritative world (monsters AI, resources, crafting, day/night), WebSocket + static server
- `public/game.js`: Three.js client (rendering, input, interpolation, HUD)
- `public/shared.js`: terrain, monster stats and recipes used by both sides
