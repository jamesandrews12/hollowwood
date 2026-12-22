// Runs the story on the server. Every request is checked against the current step and where the player stands.
import { newQuest, NODES, people, points, DEFEND, HERBS, TIMBER, MEND, ROOT } from './public/story.js';
import { BRIDGE } from './public/shared.js';

export function makeQuest(world) {
  const { send, broadcast, players, monsters } = world;
  let q = newQuest(), timer = 0;
  const key = p => p.name.trim().toLowerCase();
  const view = p => { const { claimed, ...v } = q; return { ...v, mine: claimed.includes(key(p)) }; };
  const share = () => { for (const p of players.values()) send(p.ws, { t: 'quest', q: view(p) }); };
  const go = n => { q.node = n; };
  const say = (text, big = false) => broadcast({ t: 'msg', text, big });
  const pay = (p, cost) => { if (Object.entries(cost).some(([k, v]) => p[k] < v)) return false; for (const [k, v] of Object.entries(cost)) p[k] -= v; return true; };
  const crossed = how => { q.crossing = how; q.mode = ''; go('return'); say('Everyone is across. Go back to the inn.', true); };
  const ACTS = {
    start: { npc: 'edda', node: 'start', run: () => go('prep') },
    timber: { npc: 'tove', node: 'prep', run: p => { if (q.wood || !pay(p, { wood: TIMBER })) return false; q.wood = true; if (q.herbs) go('supper'); } },
    herbs: { npc: 'edda', node: 'prep', run: p => { if (q.herbs || !pay(p, { fibre: HERBS })) return false; q.herbs = true; if (q.wood) go('supper'); } },
    supper: { npc: 'edda', node: 'supper', run: () => { go('stranger'); world.stormyNight(); broadcast({ t: 'bell', n: 13 }); say('The bell of Greywick is ringing.', true); } },
    ...Object.fromEntries(['shelter', 'register', 'sanctuary'].map(c => [c, { npc: 'warden', node: 'stranger', run: () => { q.choice = c; go('bell'); say('Edda has vanished.', true); } }])),
    'clue:ledger': { npc: 'mere', node: ['bell', 'root'], run: () => clue('ledger') },
    'clue:key': { npc: 'key', node: ['bell', 'root'], run: () => clue('key') },
    'clue:tower': { npc: 'tower', node: ['bell', 'root'], run: () => clue('tower') },
    coat: { npc: 'coat', node: 'root', run: () => go('barkling') },
    quiet: { npc: 'barkling', node: 'barkling', run: () => { q.calm = 'quiet'; go('bridge'); say('You have Edda\'s bell key.'); } },
    drive: { npc: 'barkling', node: 'barkling', run: () => { q.calm = 'fight'; go('hunt'); timer = 0; } },
    'mode:defend': { npc: 'warden', node: 'bridge', run: () => { q.mode = 'defend'; timer = 1; } },
    'mode:guide': { npc: 'warden', node: 'bridge', run: () => { q.mode = 'guide'; } },
    mend: { npc: 'mend', node: 'bridge', run: p => { if (!pay(p, MEND)) { send(p.ws, { t: 'msg', text: `You need ${MEND.wood} wood and ${MEND.stone} stone.` }); return false; } crossed('mend'); } },
    ...Object.fromEntries([0, 1, 2].map(i => ['lantern:' + i, { npc: 'lantern' + i, node: 'bridge', run: () => { if (q.lanterns.includes(i)) return false; q.lanterns.push(i); if (q.lanterns.length === 3) crossed('guide'); } }])),
    finish: { npc: 'mere', node: ['return', 'done'], run: p => {
      if (q.claimed.includes(key(p))) return false;
      q.claimed.push(key(p)); for (const k of ['wood', 'stone', 'fibre']) p[k] += 15;
      if (q.node === 'return') { go('done'); say('The Bell That Names the Dead: complete', true); }
      send(p.ws, { t: 'msg', text: 'Mere gives you 15 wood, stone and fibre. The inn is now your safehouse: you will wake there if you fall.' });
    } },
  };
  function clue(c) { if (q.clues.includes(c)) return false; q.clues.push(c); if (q.clues.length >= 2) go('root'); }
  const mine = tag => [...monsters.values()].filter(m => m.quest === tag);
  return {
    act(p, name) {
      const a = Object.hasOwn(ACTS, name) && ACTS[name]; if (!a || p.dead || ![].concat(a.node).includes(q.node)) return;
      const o = people(q).find(x => x.id === a.npc) || points(q).find(x => x.id === a.npc);
      if (!o || Math.hypot(o.x - p.x, o.z - p.z) > 5) return;
      if (a.run(p) === false) return;
      share(); world.save();       // story steps are saved straight away
    },
    greet: p => send(p.ws, { t: 'quest', q: view(p) }),
    killed(m) {
      if (m.quest === 'barkling' && q.node === 'hunt') { go('bridge'); say('The voice stops. Edda\'s bell key lies in the moss.'); share(); world.save(); }
      if (m.quest === 'bridge' && q.mode === 'defend' && q.node === 'bridge') { q.kills++; if (q.kills >= DEFEND) crossed('defend'); share(); world.save(); }
    },
    // keep quest creatures around while they are needed, even after a restart or if they stray
    tick(dt) {
      timer -= dt; if (timer > 0) return; timer = 2;
      const near = (x, z, r) => [...players.values()].some(p => !p.dead && Math.hypot(p.x - x, p.z - z) < r);
      if (q.node === 'hunt' && !mine('barkling').length && near(ROOT.x, ROOT.z, 60)) world.spawnAt('barkling', ROOT.x - 4.5, ROOT.z - 7, 'barkling');
      if (q.node === 'bridge' && q.mode === 'defend' && near(BRIDGE.mid, 0, 45)) { const n = mine('bridge').length; if (n < 2 && n + q.kills < DEFEND) { world.spawnAt('goblin', BRIDGE.mid + BRIDGE.span + 12, (Math.random() - 0.5) * 4, 'bridge'); timer = 3; } }
    },
    safehouse: p => q.claimed.includes(key(p)),
    dump: () => q,
    load(d) { if (d && d.v === 1 && NODES.includes(d.node)) { const b = newQuest(); for (const k in b) if (typeof d[k] === typeof b[k] && Array.isArray(d[k]) === Array.isArray(b[k])) b[k] = d[k]; q = b; } },
    debug(n) { if (n === 'reset') q = newQuest(); else if (NODES.includes(n)) q.node = n; share(); },
  };
}
