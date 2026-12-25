// Revamp smoke tests: Part 1 bug fixes (quick match routing, resume-before-
// lock), Fake Friend mode, Santa's Sack mode, hot streak / steal / wager
// scoring rules, and the harder (4-guess) Pixel Panic.
// Usage: node tests/revamp-smoke.mjs
import { spawn } from 'child_process';
import { io } from 'socket.io-client';

const PORT = 3203;
const BASE = `http://127.0.0.1:${PORT}`;
let failures = 0;
let passes = 0;
function check(name, cond, extra = '') {
  if (cond) { passes++; console.log(`PASS  ${name}`); }
  else { failures++; console.log(`FAIL  ${name} ${extra}`); }
}

const server = spawn('npx', ['tsx', 'server/index.ts'], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
server.stderr.on('data', (d) => process.stderr.write(`[server] ${d}`));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function health() {
  for (let i = 0; i < 60; i++) { try { const r = await fetch(`${BASE}/api/health`); if (r.ok) return true; } catch { /* */ } await sleep(400); }
  return false;
}
function ack(socket, event, data = {}) {
  return new Promise((resolve) => {
    const t = setTimeout(() => resolve({ ok: false, error: 'timeout' }), 9000);
    socket.emit(event, data, (res) => { clearTimeout(t); resolve(res ?? { ok: true }); });
  });
}

class Client {
  constructor(name) {
    this.name = name;
    this.socket = io(BASE, { transports: ['websocket'] });
    this.latest = null;
    this.waiters = [];
    this.socket.on('room:state', (v) => {
      this.latest = v;
      for (let i = this.waiters.length - 1; i >= 0; i--) {
        if (this.waiters[i].pred(v)) this.waiters.splice(i, 1)[0].resolve(v);
      }
    });
    this.ready = new Promise((res, rej) => { this.socket.on('connect', res); setTimeout(() => rej(new Error('connect timeout')), 12000); });
  }
  wait(pred, timeoutMs = 45000, label = 'state') {
    if (this.latest && pred(this.latest)) return Promise.resolve(this.latest);
    return new Promise((resolve, reject) => {
      const w = { pred, resolve };
      this.waiters.push(w);
      setTimeout(() => { const i = this.waiters.indexOf(w); if (i >= 0) this.waiters.splice(i, 1); reject(new Error(`timeout waiting (${this.name}: ${label})`)); }, timeoutMs);
    });
  }
  emit(event, data = {}) { return ack(this.socket, event, data); }
  close() { try { this.socket.disconnect(); } catch { /* noop */ } }
}

// Host auto-advancer: skips reveal/leaderboard phases like the mode smoke test.
function startAdvancer(client) {
  let last = 0;
  const t = setInterval(async () => {
    const v = client.latest;
    if (!v?.match) return;
    if ((v.match.phase === 'reveal' || v.match.phase === 'leaderboard') && Date.now() - last > 2400) {
      last = Date.now();
      await client.emit('advancePhase', {}).catch(() => {});
    }
  }, 700);
  return () => clearInterval(t);
}

async function testQuickMatchAndResume() {
  console.log('--- quick match routing + resume-before-lock ---');
  const a = new Client('A'); await a.ready;
  const pub = await a.emit('createRoom', { name: 'A', settings: { mode: 'odd-mind', rounds: 3, publicRoom: true, maxPlayers: 2 } });
  check('public room created', pub.ok && pub.code, JSON.stringify(pub));

  const priv = new Client('Priv'); await priv.ready;
  const privRes = await priv.emit('createRoom', { name: 'Priv', settings: { mode: 'odd-mind', rounds: 3, publicRoom: false } });
  check('private room created', privRes.ok && privRes.code);

  const botRoom = new Client('BotRoom'); await botRoom.ready;
  const botRes = await botRoom.emit('createRoom', { name: 'BotRoom', settings: { mode: 'odd-mind', rounds: 3, publicRoom: true, botsEnabled: true, practiceBots: 1 } });
  check('bot practice room created', botRes.ok && botRes.code);

  const x = new Client('X'); await x.ready;
  const xm = await x.emit('quickMatch', { name: 'X' });
  check('quick match joins the PUBLIC no-bot room', xm.ok && xm.matched === true && xm.code === pub.code, JSON.stringify(xm));
  check('quick match never joins a bot room', xm.code !== botRes.code);
  check('quick match never joins a private room', xm.code !== privRes.code);

  const y = new Client('Y'); await y.ready;
  const ym = await y.emit('quickMatch', { name: 'Y' });
  check('quick match creates a fresh public room when none available', ym.ok && ym.code && ym.code !== pub.code && ym.code !== privRes.code && ym.code !== botRes.code, JSON.stringify(ym));
  const yView = await y.wait((v) => v.code === ym.code, 8000, 'y room view');
  check('fallback quick-match room is public', yView.settings?.publicRoom === true, JSON.stringify(yView.settings?.publicRoom));

  // resume before lock/password: join with password, then host locks the room
  const h = new Client('H'); await h.ready;
  const hr = await h.emit('createRoom', { name: 'H', settings: { mode: 'odd-mind', rounds: 3, password: 'secretpw' } });
  check('password room created', hr.ok && hr.code, JSON.stringify(hr));
  const j = new Client('J'); await j.ready;
  const bad = await j.emit('joinRoom', { code: hr.code, name: 'J', password: 'wrong' });
  check('wrong password rejected for new player', bad.ok === false);
  const good = await j.emit('joinRoom', { code: hr.code, name: 'J', password: 'secretpw' });
  check('correct password joins', good.ok === true && good.playerId, JSON.stringify(good));
  j.close();
  await sleep(600);
  const lockRes = await h.emit('updateSettings', { settings: { mode: 'odd-mind', rounds: 3, locked: true, password: 'secretpw' } });
  check('host locks the room', lockRes.ok === true, JSON.stringify(lockRes));
  const k = new Client('K'); await k.ready;
  const kJoin = await k.emit('joinRoom', { code: hr.code, name: 'K', password: 'secretpw' });
  check('locked room rejects brand-new players', kJoin.ok === false, JSON.stringify(kJoin));
  const j2 = new Client('J2'); await j2.ready;
  const resumed = await j2.emit('joinRoom', { code: hr.code, playerId: good.playerId, token: good.token });
  check('returning player resumes BEFORE lock/password checks', resumed.ok === true && resumed.resumed === true, JSON.stringify(resumed));
  check('resume keeps same playerId', resumed.playerId === good.playerId && !!good.playerId);
  for (const c of [a, priv, botRoom, x, y, h, j2, k]) c.close();
}

async function testFakeFriend() {
  console.log('--- fake friend ---');
  const host = new Client('FFHost'); await host.ready;
  const created = await host.emit('createRoom', { name: 'FFHost', settings: { mode: 'fake-friend', rounds: 1, durationSec: 6 } });
  check('fake-friend room created', created.ok && created.code, JSON.stringify(created));
  const p2 = new Client('FF2'); await p2.ready;
  const j2 = await p2.emit('joinRoom', { code: created.code, name: 'FF2' });
  const p3 = new Client('FF3'); await p3.ready;
  const j3 = await p3.emit('joinRoom', { code: created.code, name: 'FF3' });
  check('fake-friend joins ok', j2.ok && j3.ok);
  const ids = [created.playerId, j2.playerId, j3.playerId];
  await host.wait((v) => v.players.length === 3, 10000, '3 players');
  for (const c of [host, p2, p3]) await c.emit('setReady', { ready: true });
  const started = await host.emit('startMatch', {});
  check('fake-friend match started', started.ok === true, JSON.stringify(started));
  const stopAdv = startAdvancer(host);

  // answer stage: everyone answers the first option; role must be sane, no fakeId leak
  const v1 = await host.wait((v) => v.match?.phase === 'question', 20000, 'ff question');
  check('fake-friend question has no fakeId leak', v1.match.question.fakeId === undefined);
  check('fake-friend myRole present', ['fake', 'real'].includes(v1.match.myRole ?? v1.match.question.myRole), JSON.stringify(v1.match.myRole));
  for (const c of [host, p2, p3]) {
    const q = c.latest.match.question;
    await c.emit('submitAnswer', { answer: q.options?.[0] ?? 'test' });
  }
  // vote stage
  const v2 = await host.wait((v) => v.match?.question?.fakeStage === 'vote', 25000, 'ff vote stage');
  check('fake-friend vote stage reached', v2.match.question.fakeStage === 'vote');
  const others = (id) => ids.find((x) => x !== id);
  await host.emit('submitAnswer', { answer: others(created.playerId) });
  await p2.emit('submitAnswer', { answer: others(j2.playerId) });
  await p3.emit('submitAnswer', { answer: others(j3.playerId) });
  const v3 = await host.wait((v) => v.match?.phase === 'reveal' && v.match.reveal, 30000, 'ff reveal');
  const reveal = v3.match.reveal;
  check('reveal names the fake', ids.includes(reveal.fakeId), JSON.stringify(reveal.fakeId));
  check('reveal records all votes', reveal.votes && Object.keys(reveal.votes).length === 3, JSON.stringify(reveal.votes));
  check('one entry flagged as fake', reveal.entries.some((e) => e.fakeRole === 'fake'));
  check('fakeCaught is boolean', typeof reveal.fakeCaught === 'boolean');
  stopAdv();
  for (const c of [host, p2, p3]) c.close();
}

async function testExcitement() {
  console.log('--- hot streak / steal / wager (custom pack) ---');
  const pack = {
    name: 'Capitals',
    questions: [
      { mode: 'brain-bridge', prompt: 'Capital of France?', accepted: ['Paris'], answer: 'Paris' },
      { mode: 'brain-bridge', prompt: 'Capital of Germany?', accepted: ['Berlin'], answer: 'Berlin' },
      { mode: 'brain-bridge', prompt: 'Capital of England?', accepted: ['London'], answer: 'London' },
      { mode: 'brain-bridge', prompt: 'Capital of Japan?', accepted: ['Tokyo'], answer: 'Tokyo' },
    ],
  };
  const host = new Client('ExHost'); await host.ready;
  const created = await host.emit('createRoom', { name: 'ExHost', settings: { mode: 'brain-bridge', rounds: 4, durationSec: 6, customPack: pack } });
  check('excitement room created', created.ok && created.code, JSON.stringify(created));
  const p2 = new Client('Ex2'); await p2.ready;
  const j2 = await p2.emit('joinRoom', { code: created.code, name: 'Ex2' });
  const p3 = new Client('Ex3'); await p3.ready;
  const j3 = await p3.emit('joinRoom', { code: created.code, name: 'Ex3' });
  const P1 = created.playerId, P2 = j2.playerId, P3 = j3.playerId;
  await host.wait((v) => v.players.length === 3, 10000, '3 players');
  for (const c of [host, p2, p3]) await c.emit('setReady', { ready: true });
  const started = await host.emit('startMatch', {});
  check('excitement match started', started.ok === true, JSON.stringify(started));
  const stopAdv = startAdvancer(host);

  // round answers: [p1, p2, p3] per roundIndex
  const plan = [
    ['Paris', 'Banana', 'Banana'],
    ['Berlin', 'Berlin', 'Banana'],
    ['Banana', 'London', 'London'],
    ['Tokyo', 'Tokyo', 'Tokyo'],
  ];
  let stealAck = null; let wagerAck = null; let sawCanBet = false;
  for (let round = 0; round < 4; round++) {
    await host.wait((v) => v.match?.roundIndex === round && v.match?.phase === 'question', 30000, `round ${round} question`);
    if (round === 2) {
      await sleep(500);
      const info = p3.latest?.match?.stealInfo;
      sawCanBet = !!info?.canBet;
      stealAck = await p3.emit('stealBet', {});
      wagerAck = await host.emit('placeWager', { amount: 50 });
    }
    await host.emit('submitAnswer', { answer: plan[round][0] });
    await p2.emit('submitAnswer', { answer: plan[round][1] });
    await p3.emit('submitAnswer', { answer: plan[round][2] });
    const rv = await host.wait((v) => v.match?.roundIndex === round && v.match?.phase === 'reveal' && v.match.reveal, 30000, `round ${round} reveal`);
    if (round === 2) {
      check('last-place player saw canBet stealInfo', sawCanBet === true);
      check('stealBet accepted', stealAck?.ok === true, JSON.stringify(stealAck));
      check('placeWager accepted', wagerAck?.ok === true && wagerAck.stake > 0, JSON.stringify(wagerAck));
      const h2 = rv.match.history?.[2];
      check('steal resolved: last place outscored leader -> won', h2?.steal?.won === true, JSON.stringify(h2?.steal));
    }
    if (round === 3) {
      const h3 = rv.match.history?.[3];
      const e1 = h3.entries.find((e) => e.playerId === P1);
      const e2 = h3.entries.find((e) => e.playerId === P2);
      check('wager pays out on correct finale answer', e1 && e1.wagerDelta > 0, JSON.stringify(e1));
      check('hot streak bonus on 3rd straight correct', e2 && e2.hotBonus === 25, JSON.stringify(e2));
    }
  }
  check('excitement players distinct', P1 !== P2 && P2 !== P3);
  stopAdv();
  for (const c of [host, p2, p3]) c.close();
}

async function testSanta() {
  console.log('--- santa sack ---');
  const client = new Client('Santa'); await client.ready;
  const created = await client.emit('createRoom', { name: 'Santa', settings: { mode: 'santa-sack', rounds: 8, durationSec: 5, botsEnabled: true, practiceBots: 2 } });
  check('santa room created', created.ok && created.code, JSON.stringify(created));
  await client.wait((v) => v.players.length === 3, 10000, 'santa players');
  await client.emit('setReady', { ready: true });
  const started = await client.emit('startMatch', {});
  check('santa match started', started.ok === true, JSON.stringify(started));
  const stopAdv = startAdvancer(client);

  const seenSubtypes = new Set();
  const submitted = new Set();
  const driver = setInterval(async () => {
    const v = client.latest;
    if (!v?.match || v.match.phase !== 'question') return;
    const q = v.match.question;
    if (q.subtype) seenSubtypes.add(q.subtype);
    const sig = `${v.match.roundIndex}:${q.subtype || ''}:${q.santaStage || ''}`;
    if (submitted.has(sig)) return;
    submitted.add(sig);
    try {
      if (q.santaStage === 'gift') {
        const botId = v.players.find((p) => p.isBot)?.id;
        if (botId) await client.emit('submitAnswer', { answer: { action: 'give', targetId: botId } });
      } else if (q.subtype === 'carol') {
        await client.emit('submitAnswer', { answer: 'Jingle Bells' });
      } else if (q.options?.length) {
        await client.emit('submitAnswer', { answer: q.options[0] });
      } else {
        await client.emit('submitAnswer', { answer: 'test' });
      }
    } catch { /* retry next tick */ }
  }, 600);

  const done = await client.wait((v) => v.status === 'finished' && v.results, 300000, 'santa results');
  clearInterval(driver); stopAdv();
  const hist = done.results.history || [];
  check('santa played 8 rounds', hist.length === 8, `history=${hist.length}`);
  check('santa kinds cycled (mcq/carol/naughty/gift seen)', ['mcq', 'carol', 'naughty', 'gift'].every((k) => seenSubtypes.has(k)), [...seenSubtypes].join(','));
  const gifts = hist.flatMap((h) => (h.entries || []).map((e) => e.gift).filter(Boolean));
  check('santa gifts awarded (double/freeze/coal/give/steal)', gifts.length >= 3 && gifts.every((g) => ['double', 'freeze', 'coal', 'give', 'steal', 'none'].includes(g)), gifts.join(','));
  const finalEntries = hist[7]?.entries || [];
  check('santa gift stage recorded picks in finale', finalEntries.some((e) => ['give', 'steal', 'none'].includes(e.gift)), JSON.stringify(finalEntries.map((e) => e.gift)));
  check('if anyone answered the finale correctly, a gift moved', !finalEntries.some((e) => e.correct) || finalEntries.some((e) => e.gift === 'give' || e.gift === 'steal'), JSON.stringify(finalEntries.map((e) => [e.correct, e.gift])));
  client.close();
}

async function testPixelHarder() {
  console.log('--- pixel panic harder (4 guesses) ---');
  const client = new Client('Pix'); await client.ready;
  const created = await client.emit('createRoom', { name: 'Pix', settings: { mode: 'pixel', rounds: 1, durationSec: 10, botsEnabled: true, practiceBots: 1 } });
  check('pixel room created', created.ok && created.code, JSON.stringify(created));
  await client.emit('setReady', { ready: true });
  const started = await client.emit('startMatch', {});
  check('pixel match started', started.ok === true);
  await client.wait((v) => v.match?.phase === 'question', 20000, 'pixel question');
  let lastAck = null;
  for (let i = 0; i < 4; i++) {
    lastAck = await client.emit('submitAnswer', { answer: `not-the-answer-${i}` });
    await sleep(400);
    const left = client.latest?.match?.question?.pixelAttemptsLeft;
    check(`pixel attempts left after guess ${i + 1} is ${3 - i}`, left === 3 - i, `got ${left}`);
  }
  const fifth = await client.emit('submitAnswer', { answer: 'one-more-guess' });
  check('5th pixel guess rejected (out of guesses)', fifth.ok === false, JSON.stringify(fifth));
  client.close();
}


async function testHttpExtras() {
  console.log('--- http: csv imports, odd question, challenge ---');
  // CSV import store
  const row = (prompt, answer) => ({ prompt, answer, distractors: ['Alpha', 'Beta', 'Gamma'], category: 'TestBank', difficulty: 2 });
  const imp1 = await fetch(`${BASE}/api/admin/imports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ questions: [row('What is 2+2 in the test bank?', '4'), row('Capital of testland?', 'Test City')] }) }).then((r) => r.json());
  check('imports endpoint adds rows (or finds them persisted from an earlier run)', imp1.ok && imp1.added + imp1.duplicates === 2, JSON.stringify(imp1));
  const imp2 = await fetch(`${BASE}/api/admin/imports`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ questions: [row('What is 2+2 in the test bank?', '4'), row('Perfectly fine prompt?', ''), row('Bad', 'x')] }) }).then((r) => r.json());
  check('imports detect duplicates + row errors', imp2.ok && imp2.duplicates === 1 && imp2.errors.length === 2, JSON.stringify(imp2));
  const impList = await fetch(`${BASE}/api/admin/imports`).then((r) => r.json());
  check('imports list returns bank', impList.ok && impList.count >= 2, JSON.stringify(impList.count));

  // imported questions actually appear in matches (survival MCQ slots)
  const client = new Client('Imp'); await client.ready;
  const created = await client.emit('createRoom', { name: 'Imp', settings: { mode: 'two-truths', rounds: 10, durationSec: 5, botsEnabled: true, practiceBots: 1 } });
  check('import-match room created', created.ok && created.code, JSON.stringify(created));
  await client.emit('setReady', { ready: true });
  const started = await client.emit('startMatch', {});
  check('import-match started', started.ok === true);
  const stopAdv = startAdvancer(client);
  let sawImported = false;
  const seenPrompts = new Set();
  const driver = setInterval(async () => {
    const v = client.latest;
    if (!v?.match || v.match.phase !== 'question') return;
    const sig = `${v.match.roundIndex}:${v.match.question.id}`;
    if (seenPrompts.has(sig)) return;
    seenPrompts.add(sig);
    if (v.match.question.prompt === 'What is 2+2 in the test bank?' || v.match.question.prompt === 'Capital of testland?') sawImported = true;
    const opts = v.match.question.options || v.match.question.statements || [];
    if (opts.length) await client.emit('submitAnswer', { answer: opts[0] });
  }, 500);
  await client.wait((v) => v.status === 'finished' && v.results, 180000, 'import match results');
  clearInterval(driver); stopAdv();
  check('imported question appeared in a live match', sawImported === true);
  client.close();

  // odd question roundtrip
  const today = new Date().toISOString().slice(0, 10);
  const oddPost = await fetch(`${BASE}/api/odd-question`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ date: today, answer: 'Mango' }) }).then((r) => r.json());
  check('odd question records answer', oddPost.ok === true && oddPost.total >= 1, JSON.stringify(oddPost));
  const oddGet = await fetch(`${BASE}/api/odd-question?date=${today}`).then((r) => r.json());
  check('odd question counts readable', oddGet.ok && oddGet.counts?.Mango >= 1, JSON.stringify(oddGet));

  // challenge scores roundtrip
  const seed = 'testseed123';
  const chPost = await fetch(`${BASE}/api/challenge/score`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ seed, name: 'Tester', score: 4242 }) }).then((r) => r.json());
  check('challenge score saved', chPost.ok === true && chPost.scores?.[0]?.score === 4242, JSON.stringify(chPost));
  const chGet = await fetch(`${BASE}/api/challenge/scores?seed=${seed}`).then((r) => r.json());
  check('challenge best readable', chGet.best?.score === 4242, JSON.stringify(chGet.best));

  // challenge determinism: same seed -> same first question
  const grabFirstPrompt = async (name) => {
    const c = new Client(name); await c.ready;
    const cr = await c.emit('createRoom', { name, settings: { mode: 'survival', rounds: 3, durationSec: 5, challengeSeed: 'deterministic-seed-1', botsEnabled: true, practiceBots: 2 } });
    await c.emit('setReady', { ready: true });
    await c.emit('startMatch', {});
    const v = await c.wait((x) => x.match?.phase === 'question', 20000, 'challenge question');
    const prompt = v.match.question.prompt;
    c.close();
    return prompt;
  };
  const pA = await grabFirstPrompt('ChA');
  const pB = await grabFirstPrompt('ChB');
  check('challenge seed produces identical questions', !!pA && pA === pB, `${pA} vs ${pB}`);
}

async function main() {
  if (!(await health())) { console.error('server did not start'); process.exit(1); }
  const only = process.env.REVAMP_ONLY || '';
  const run = (name, fn) => !only || only === name;
  if (run('quick', testQuickMatchAndResume)) try { await testQuickMatchAndResume(); } catch (e) { failures++; console.error('FAIL  quickmatch/resume threw:', e.message); }
  if (run('fake', testFakeFriend)) try { await testFakeFriend(); } catch (e) { failures++; console.error('FAIL  fake-friend threw:', e.message); }
  if (run('excitement', testExcitement)) try { await testExcitement(); } catch (e) { failures++; console.error('FAIL  excitement threw:', e.message); }
  if (run('pixel', testPixelHarder)) try { await testPixelHarder(); } catch (e) { failures++; console.error('FAIL  pixel threw:', e.message); }
  if (run('santa', testSanta)) try { await testSanta(); } catch (e) { failures++; console.error('FAIL  santa threw:', e.message); }
  if (run('http', testHttpExtras)) try { await testHttpExtras(); } catch (e) { failures++; console.error('FAIL  http threw:', e.message); }
  console.log(`\nrevamp-smoke: ${passes} passed, ${failures} failed`);
  try { process.kill(-server.pid, 'SIGTERM'); } catch { /* noop */ }
  setTimeout(() => { try { process.kill(-server.pid, 'SIGKILL'); } catch { /* noop */ } process.exit(failures ? 1 : 0); }, 600);
}
main();
