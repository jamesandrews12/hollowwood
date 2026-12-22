// "The Bell That Names the Dead": the opening quest, from James's Hollowwood story bible (M01, Greywick).
// Pure data and pure functions, shared by the server (which decides) and the client (which shows it).
import { HOUSES, GIANTS, BRIDGE, groundAt } from './shared.js';

const INN = HOUSES[0], inn = (lx, lz) => ({ x: INN.X + INN.face * lx, z: INN.Z + INN.face * lz, y: INN.Y + 0.12 });
const out = (x, z) => ({ x, z, y: groundAt(x, z) });
export const ROOT = [...GIANTS].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0];
export const TOWER = { x: 6, z: 14 }, COMMON = { x: 5, z: -8 }, WORKSHOP = { x: 26, z: -7 };
export const LANTERNS = [[-20, -25], [-20, -65], [-20, -105]].map(([x, z]) => ({ ...out(x + 2.4, z) }));
export const newQuest = () => ({ v: 1, node: 'start', wood: false, herbs: false, choice: '', clues: [], calm: '', mode: '', kills: 0, lanterns: [], crossing: '', claimed: [] });
export const NODES = ['start', 'prep', 'supper', 'stranger', 'bell', 'root', 'barkling', 'hunt', 'bridge', 'return', 'done'];
const at = q => NODES.indexOf(q.node), past = (q, n) => at(q) >= NODES.indexOf(n);
export const DEFEND = 5, HERBS = 4, TIMBER = 6, MEND = { wood: 10, stone: 4 };

// who stands where at this point in the story
export function people(q) {
  const P = [], add = (id, name, look, pos, ry = 0) => P.push({ id, name, look, ry, ...pos });
  if (!past(q, 'bell')) add('edda', 'Edda', 'edda', inn(1.55, 0.9), -1.2);
  add('mere', 'Mother Mere', 'mere', inn(-0.35, -1.95), 0);
  const settled = q.node === 'done' && q.choice === 'sanctuary';
  add('tove', 'Tove', 'tove', settled ? out(COMMON.x - 1.9, COMMON.z + 0.3) : out(WORKSHOP.x - 0.2, WORKSHOP.z + 1.2), settled ? 1.6 : 0);
  if (past(q, 'stranger') && !(q.choice === 'register')) add('stranger', 'The Stranger', 'stranger', settled ? out(COMMON.x + 1.9, COMMON.z - 0.2) : inn(1.5, -2.35), settled ? -1.6 : -0.3);
  if (past(q, 'stranger')) add('warden', 'The Warden', 'warden', q.node === 'bridge' ? out(BRIDGE.mid - BRIDGE.span - 4.5, 2.2) : out(12.4, -5.2), q.node === 'bridge' ? -1.6 : 0.3);
  if (past(q, 'bell') && q.choice === 'shelter') { add('guard1', 'Watchman', 'guard', out(-14, 4.6), 2.9); add('guard2', 'Watchman', 'guard', out(43, 4.8), 3); }
  if (past(q, 'bell') && q.choice === 'register') add('guard1', 'Watchman', 'guard', inn(1.7, 2.7), 0.6);
  if (q.node === 'barkling') add('barkling', 'Something in the bark', 'barkling', out(ROOT.x - 4.5, ROOT.z - 7), Math.PI);
  return P;
}
// things to examine
export function points(q) {
  const P = [], add = (id, label, pos, act) => P.push({ id, label, act, ...pos });
  if (q.node === 'bell' || q.node === 'root') {
    if (!q.clues.includes('key')) add('key', 'Try the stranger\'s key', inn(3.55, -2.85), 'clue:key');
    if (!q.clues.includes('tower')) add('tower', 'Read the bell', out(TOWER.x, TOWER.z), 'clue:tower');
  }
  if (q.node === 'root') add('coat', 'Look at the coat', out(ROOT.x - 0.6, ROOT.z - 3.9), 'coat');
  if (q.node === 'bridge') {
    add('mend', `Mend the bridge (${MEND.wood} wood, ${MEND.stone} stone)`, out(BRIDGE.mid - BRIDGE.span - 3, -3.6), 'mend');
    if (q.mode === 'guide') LANTERNS.forEach((l, i) => { if (!q.lanterns.includes(i)) add('lantern' + i, 'Light the lantern', l, 'lantern:' + i); });
  }
  return P;
}
export const actor = (q, id) => people(q).find(p => p.id === id) || points(q).find(p => p.id === id);

const CLUE = {
  key: ['Key', 'The stranger\'s key turned in a lock that was bricked over before anyone alive was born.'],
  tower: ['Bell', 'Thirteen names are cut inside the bell. The last one is fresh, and nobody here has been born with it yet.'],
  ledger: ['Inn book', 'Mere\'s oldest guest book lists a woman who paid two pennies for the upstairs room, the week of the fire.'],
};
const CHOICE = {
  shelter: 'You sheltered the stranger and lied to the watch. More watchmen now stand in Greywick.',
  register: 'You had the stranger written in the Ledger. The watch took her away; the road is open to you.',
  sanctuary: 'You talked the Warden into temporary sanctuary. The village shares a common table with her.',
};
const CROSSING = { defend: 'You held the bridge against what came out of the trees.', mend: 'You mended the bridge in the storm and got everyone over.', guide: 'You lit the forest track and led the families round.' };

// what to do now: title, steps and where the map marker goes
export function objective(q) {
  const S = (t, done = false) => ({ t, done }), w = id => { const a = actor(q, id); return a ? [a] : []; };
  switch (q.node) {
    case 'start': return { title: 'Greywick', steps: [S('Talk to Edda at the inn')], to: w('edda') };
    case 'prep': return { title: 'Before the Lantern Supper', steps: [S(`Take ${TIMBER} wood to Tove for the roof`, q.wood), S(`Bring Edda ${HERBS} plant fibre for medicine`, q.herbs)], to: [...(q.wood ? [] : w('tove')), ...(q.herbs ? [] : w('edda'))] };
    case 'supper': return { title: 'The Lantern Supper', steps: [S('Tell Edda you are ready')], to: w('edda') };
    case 'stranger': return { title: 'Thirteen bells', steps: [S('Hear the soaked stranger out (optional)'), S('Answer the Warden outside the inn')], to: w('warden') };
    case 'bell': return { title: 'The Bell That Names the Dead', steps: [S('Edda is gone. Find two clues:'), S('the bricked-up door in the inn', q.clues.includes('key')), S('the bell tower', q.clues.includes('tower')), S('Mother Mere\'s memory', q.clues.includes('ledger'))], to: [...points(q), ...(q.clues.includes('ledger') ? [] : w('mere'))] };
    case 'root': return { title: 'Edda\'s trail', steps: [S('Follow her tracks south to the giant tree')], to: w('coat') };
    case 'barkling': return { title: 'A borrowed voice', steps: [S('Something by the tree is using Edda\'s voice')], to: w('barkling') };
    case 'hunt': return { title: 'A borrowed voice', steps: [S('Drive off the Barkling')], to: [{ x: ROOT.x - 4.5, z: ROOT.z - 7 }] };
    case 'bridge': return { title: 'The bridge', steps: q.mode === 'defend' ? [S(`Hold the bridge: ${q.kills} of ${DEFEND} driven off`), S('or mend it, or ask the Warden about the track')] : q.mode === 'guide' ? [S(`Light the forest track: ${q.lanterns.length} of 3 lanterns`), S('or mend the bridge, or fight')] : [S('Families are stranded. Speak to the Warden at the bridge')], to: q.mode === 'guide' ? points(q).filter(p => p.act.startsWith('lantern')) : q.mode === 'defend' ? [{ x: BRIDGE.mid, z: 0 }] : w('warden') };
    case 'return': return { title: 'Back to the inn', steps: [S('Tell Mother Mere what you found')], to: w('mere') };
    default: return q.mine ? { title: '', steps: [], to: [] } : { title: 'Greywick', steps: [S('Mother Mere has something for you')], to: w('mere') };
  }
}
export function journal(q) {
  const J = [];
  if (past(q, 'prep')) J.push('Edda, who raised me, is keeping the bell for the Lantern Supper.');
  if (past(q, 'stranger')) J.push('The bell rang thirteen times. A soaked woman came to the inn asking for a room that burned two centuries ago.');
  if (q.choice) J.push(CHOICE[q.choice]);
  if (past(q, 'bell')) J.push('Edda vanished before morning.');
  for (const c of q.clues) J.push(CLUE[c][1]);
  if (past(q, 'barkling')) J.push('Her coat was on a root of the giant tree. In the living wood, in her handwriting: "I hid you from the Ledger so that you could choose."');
  if (q.calm) J.push(q.calm === 'quiet' ? 'A Barkling spoke with her voice. I said nothing, and it gave me her bell key.' : 'A Barkling spoke with her voice. I fought it, and found her bell key where it stood.');
  if (q.crossing) J.push(CROSSING[q.crossing]);
  if (q.node === 'done') J.push('There is an order out for my arrest. Two leads: the marsh road east to Bellfen, and the woods west to Ashbarrow.');
  return J;
}

// conversations: lines to read, then answers. An answer with `act` asks the server to do something.
export function talk(id, q, me) {
  const L = (...say) => ({ say, options: [] }), bye = { t: 'Leave' };
  const E = t => ['Edda', t], T = t => ['Tove', t], M = t => ['Mother Mere', t], W = t => ['The Warden', t], R = t => ['The Stranger', t], N = t => ['', t];
  if (id === 'edda') {
    if (q.node === 'start') return { say: [E('There you are. Roof\'s letting in half the sky, and it\'s Lantern Supper tonight.'), E(`Take Tove some timber, would you? And I need ${HERBS} good handfuls of fern fibre. Old Harl\'s chest is bad again.`), E('Be back before dark. I don\'t like the way the bell has been humming.')], options: [{ t: 'I\'ll see to it.', act: 'start' }, { t: 'Humming? Bells don\'t hum.', say: [E('This one remembers things. Go on, before the rain does.')] }, bye] };
    if (q.node === 'prep') return q.herbs ? L(E('That\'s the medicine done. Tove will still be wanting that timber.')) : { say: [E('Ferns grow thick by the trees. Cut them and bring me the fibre.')], options: [{ t: `Give ${HERBS} plant fibre`, act: 'herbs', need: me.fibre >= HERBS, why: `You have ${me.fibre} of ${HERBS}` }, bye] };
    if (q.node === 'supper') return { say: [E('Leave the kettle where it is. If the bell rings again, count it. If it calls a name, do not answer for anyone else.'), T('You make it sound like it\'s the bell that ought to be frightened of us.'), E('It remembers the last time someone said that.')], options: [{ t: 'Let\'s light the lanterns. (night falls)', act: 'supper' }, { t: 'Not yet.' }] };
    return L(E('Thirteen. I counted thirteen.'), E('Listen to me. Whatever that woman says her name is, the Warden is not to hear it. Not until I\'ve looked in the tower.'));
  }
  if (id === 'tove') {
    if (q.node === 'start') return L(T('Morning! Edda\'s after you. She\'s in the inn, pretending not to worry.'));
    if (q.node === 'prep' && !q.wood) return { say: [T('If I patch this with what I\'ve got, it\'ll be more hole than roof.')], options: [{ t: `Give ${TIMBER} wood`, act: 'timber', need: me.wood >= TIMBER, why: `You have ${me.wood} of ${TIMBER}` }, { t: 'What\'s that you\'re making?', say: [T('A windmill. For you, about twelve years late. The sails keep turning when there\'s no wind, so I must have done something wrong.')] }, bye] };
    if (!past(q, 'stranger')) return L(T('That\'ll hold till spring. See you at the supper.'));
    if (!past(q, 'bell')) return L(T('Did you see her? She walked straight through the rain and she wasn\'t looking where she was going. She was looking where she *remembered* going.'));
    if (q.node === 'done') return L(T(q.choice === 'sanctuary' ? 'Pull up a bench. It\'s ugly, but it\'s long enough for everyone.' : q.choice === 'shelter' ? 'Watchmen on both ends of the road now. Worth it. Edda would have done the same.' : 'I keep thinking about her. She said thank you, you know. When they took her.'), T('They\'ve got a paper with your name on it. Funny, isn\'t it? Edda always said you didn\'t have one.'));
    return L(T('Edda\'s bed is cold. She took her coat, but not her boots.'), T('I found tracks going south, towards the giant tree. Find out what she knew first. Please.'));
  }
  if (id === 'mere') {
    if (!past(q, 'stranger')) return L(M('Mind the third stair. And wipe your feet, there\'s a supper on tonight.'));
    if (q.node === 'stranger') return L(R('I paid for the upstairs room. Two pennies. There\'s still bread on the sill.'), M('That upstairs room hasn\'t had a sill since my grandmother was born. Come inside anyway.'));
    if ((q.node === 'bell' || q.node === 'root') && !q.clues.includes('ledger')) return { say: [M('Edda went out before light. She never even finished her tea.'), M('And that poor woman keeps talking about a fire. We did have a fire here. In the old books.')], options: [{ t: 'Can I see the old books?', act: 'clue:ledger', say: [N('The oldest guest book is scorched along one edge. "Upstairs room. Two pence. One woman, travelling alone." It is two hundred years old.')] }, bye] };
    if (q.node === 'return') return { say: [N('You put Edda\'s bell key on the bar.'), M('So she left it for you. Then she isn\'t coming back tonight.'), M('A rider brought this from Oakenhold. It\'s an order for your arrest. It has no name on it, only a drawing. They don\'t know what to call you.'), M('You sleep here from now on. Anyone who wants you comes past me first.')], options: [{ t: 'Thank you, Mere.', act: 'finish' }] };
    if (q.node === 'done') return q.mine ? L(M(q.choice === 'sanctuary' ? 'I\'ve never cooked for a whole village before. Turns out it\'s the same as an inn, only louder.' : q.choice === 'shelter' ? 'She\'s asleep by the fire. The watch asked again. I told them I was short of beds.' : 'It\'s quiet with her gone. I left bread on the sill. I don\'t know why.'), M('Your bed is upstairs. The marsh road goes east, the woods go west. Neither is in a hurry.')) : { say: [M('You were part of this too. Take your share, and there\'s a bed here for you.')], options: [{ t: 'Thank you, Mere.', act: 'finish' }] };
    return L(M('Go and find her. I\'ll keep the fire in.'));
  }
  if (id === 'stranger') {
    if (q.node === 'stranger') return { say: [N('She is soaked through, and the water on her sleeves smells of smoke.'), R('I only went out to look at the fire. When I turned round, everyone was wearing the wrong clothes.')], options: [{ t: 'What fire?', say: [R('The one last night. The one over there, where that wall is. You were... no. You weren\'t there. Nobody here was.')] }, { t: 'May I see your key?', say: [N('An iron key with a maker\'s mark you have seen before. It is on Mere\'s front door.'), R('It fits. I promise you it fits.')] }, bye] };
    if (q.node === 'done') return L(R(q.choice === 'sanctuary' ? 'They laid a place for me. They didn\'t ask what year I was from.' : 'You told a lie for me. I\'ll try to be worth it.'), R('I remembered something. The woman you\'re looking for was here before. In my time. She was the same age.'));
    return L(R('My key goes to the door behind the stairs. It used to be a door.'));
  }
  if (id === 'warden') {
    if (q.node === 'stranger') return { say: [W('Thirteen bells and an unlisted woman on the same night. Name for the Ledger.')], options: [
      { t: '"There\'s no stranger here. Mere\'s cousin is ill."', act: 'shelter', confirm: 'Protect her. She stays at the inn and will talk to you, but the watch will post more men in the village.' },
      { t: '"She\'s inside. Write her down."', act: 'register', confirm: 'Hand her over. The watch will trust you, but they will take her away and you will lose what she knows.' },
      { t: '"Let her warm up first. Then we\'ll look at your records."', act: 'sanctuary', confirm: 'Ask for sanctuary. She stays in the open, under the whole village\'s protection.' },
      { t: 'I need to speak to Edda first.', say: [W('Then speak to her. I shall be here, and so will my question.')] }] };
    if (q.node === 'bridge') return { say: q.mode ? [W('Well? They can\'t stay on that bank all night.')] : [W('The storm has shaken the bridge loose, there are families on the far side, and something is following them.'), W('I have a lamp and a sword. I am open to suggestions.')], options: [
      ...(q.mode === 'defend' ? [] : [{ t: 'We hold the bridge and fight.', act: 'mode:defend', say: [W('Then stand on the planks where they can only come at you one at a time.')] }]),
      { t: `Mend it (needs ${MEND.wood} wood, ${MEND.stone} stone)`, say: [W('The timber\'s by the rail on this side. Be quick.')] },
      ...(q.mode === 'guide' ? [] : [{ t: 'Bring them round by the forest track.', act: 'mode:guide', say: [W('In the dark? Light the three lantern posts north of the village, and I\'ll send them along it.')] }]), bye] };
    if (q.node === 'done') return L(W('I have an order here for the arrest of somebody with no name.'), W('I looked for that person very hard. I looked in the wrong direction the whole time. Go before I turn round.'));
    return L(W(q.choice === 'register' ? 'She is written down. That is supposed to make people safe.' : q.choice === 'shelter' ? 'Mere has a great many cousins.' : 'Temporary sanctuary. I had to invent the form.'));
  }
  if (id === 'barkling') return { say: [N('It is the size of a child and made of twigs. It opens its mouth, and Edda speaks.'), ['Edda\'s voice', 'Leave the kettle where it is. Leave the kettle. Is that you? Say your name for me. Say your name.']], options: [
    { t: '(Say nothing. Count to thirteen.)', act: 'quiet', say: [N('It tilts its head and counts with you. At thirteen it stops, puts a bell key down in the moss, and walks backwards into the tree.')] },
    { t: '(Raise your weapon.)', act: 'drive' }, { t: '(Step back.)' }] };
  if (id.startsWith('guard')) return L(['Watchman', q.choice === 'register' ? 'We\'re just here for the paperwork. And the ale.' : 'Seen anyone who shouldn\'t be here? No? That\'s what everybody says.']);
  return L(N('...'));
}
// what you read when you examine something
export const EXAMINE = {
  key: 'Behind the stairs there is a door shape in the wall, filled with old brick. The lock is still there. The key goes in, and turns.',
  tower: CLUE.tower[1],
  coat: 'Edda\'s coat, folded, not dropped. Beside it the living root has grown letters in her handwriting: "I hid you from the Ledger so that you could choose." Something moves behind you.',
};
