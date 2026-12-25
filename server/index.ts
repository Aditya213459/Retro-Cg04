// OFFBEAT game server — authoritative Node + Socket.IO.
// The server owns match state, question selection, timers, validation and
// scoring. Clients never submit scores/timestamps and never see correct
// answers before the reveal phase (views are built per-player).

import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { Server as SocketServer } from 'socket.io';
import {
  normalizeAnswer, canonicalize, matchAccepted, matchBank, parseNumeric,
  estimateScore, speedBonus, makeRng, hashString, shuffled, pick, maskProfanity,
} from '../shared/validation';
import {
  buildQuestion, dailyQuestions, modeMeta, poolCounts, totalPlayableQuestions,
  CATEGORY_BANKS, type ModeId, type Question,
  buildSantaQuestion, type SantaKind,
} from '../shared/questions';
import { BLUFFS, FACTS } from '../shared/data';

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';

const app = express();
app.use(express.json({ limit: '256kb' }));
const httpServer = http.createServer(app);
const io = new SocketServer(httpServer, { cors: { origin: '*' }, pingInterval: 20000, pingTimeout: 30000 });

// ---------------------------------------------------------------- helpers
const now = () => Date.now();
const uid = (n = 8) => crypto.randomBytes(n).toString('hex').slice(0, n);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, isFinite(v) ? v : lo));
const cleanName = (v: any) => maskProfanity(String(v ?? '').replace(/[<>&"']/g, '').trim().slice(0, 24)) || 'Player';
const cleanText = (v: any, max = 140) => maskProfanity(String(v ?? '').replace(/[<>&"']/g, '').trim().slice(0, max));
const sha = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
const IST_OFFSET = 330 * 60000;
function istDateKey(ms = now()): string { return new Date(ms + IST_OFFSET).toISOString().slice(0, 10); }
function istResetInMs(ms = now()): number {
  const ist = new Date(ms + IST_OFFSET);
  const nextIstMidnight = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1);
  return Math.max(0, nextIstMidnight - IST_OFFSET - ms);
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function genCode(): string {
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
  } while (rooms.has(code));
  return code;
}

const VALID_MODES: ModeId[] = [
  'odd-mind', 'brain-bridge', 'estimate', 'bluff', 'category-chaos', 'survival',
  'chain', 'who-knows', 'pixel', 'timeline', 'odd-one', 'higher-lower', 'two-truths', 'speed', 'mind-wars', 'fake-friend', 'santa-sack',
  'emoji-decoder', 'reverse-trivia', 'secret-category', 'drawing-disaster', 'memory-mayhem', 'boss-battle', 'story-builder', 'sound-detective',
];

interface Settings {
  mode: ModeId; rounds: number; durationSec: number | null; difficulty: number; botSkill: string;
  maxPlayers: number; spectatorsAllowed: boolean; powerupsEnabled: boolean;
  botsEnabled: boolean; allowLateJoin: boolean; locked: boolean; hasPassword: boolean;
  passwordHash?: string; familyFriendly: boolean; finalMultiplier: number;
  language: string; daily: boolean; practiceBots: number; customPackName?: string;
  customPack?: any[] | null;
  publicRoom: boolean; stealEnabled: boolean; wagersEnabled: boolean;
  comebackEnabled: boolean; adaptiveDifficulty: boolean;
  teamsEnabled: boolean; teamSize: number;
  tournamentModes: ModeId[]; tournamentRounds: number;
  challengeSeed?: string;
}

const defaultSettings = (partial: any = {}): Settings => ({
  mode: VALID_MODES.includes(partial.mode) ? partial.mode : 'mind-wars',
  rounds: clamp(Math.round(partial.rounds ?? 10), 1, 20),
  durationSec: partial.durationSec ? clamp(Math.round(partial.durationSec), 5, 120) : null,
  difficulty: clamp(Math.round(partial.difficulty ?? 2), 1, 3),
  botSkill: partial.botSkill === 'easy' ? 'easy' : 'spicy',
  maxPlayers: clamp(Math.round(partial.maxPlayers ?? 12), 2, 12),
  spectatorsAllowed: partial.spectatorsAllowed !== false,
  powerupsEnabled: partial.powerupsEnabled !== false,
  botsEnabled: !!partial.botsEnabled,
  allowLateJoin: partial.allowLateJoin !== false,
  locked: !!partial.locked,
  hasPassword: !!partial.password,
  passwordHash: partial.password ? sha(String(partial.password)) : undefined,
  familyFriendly: partial.familyFriendly !== false,
  finalMultiplier: partial.finalMultiplier === 1 ? 1 : 2,
  language: ['en', 'hi', 'hinglish'].includes(partial.language) ? partial.language : 'en',
  daily: !!partial.daily,
  publicRoom: !!partial.publicRoom,
  challengeSeed: partial.challengeSeed ? String(partial.challengeSeed).slice(0, 40) : undefined,
  // OFFBEAT 2.0: wagering is OFF by default \u2014 skill-based comeback challenges instead.
  stealEnabled: partial.stealEnabled === true,
  wagersEnabled: partial.wagersEnabled === true,
  comebackEnabled: partial.comebackEnabled !== false,
  adaptiveDifficulty: partial.adaptiveDifficulty !== false,
  teamsEnabled: !!partial.teamsEnabled,
  teamSize: clamp(Math.round(partial.teamSize ?? 2), 2, 6),
  tournamentModes: Array.isArray(partial.tournamentModes)
    ? partial.tournamentModes.filter((m: string) => VALID_MODES.includes(m as ModeId) && m !== 'mind-wars').slice(0, 8)
    : [],
  tournamentRounds: clamp(Math.round(partial.tournamentRounds ?? 1), 1, 3),
  practiceBots: clamp(Math.round(partial.practiceBots ?? 0), 0, 5),
  customPackName: partial.customPack ? String(partial.customPack.name || 'Custom pack').slice(0, 40) : undefined,
  customPack: normalizeCustomPack(partial.customPack),
});

function normalizeCustomPack(pack: any): any[] | null {
  if (!pack || !Array.isArray(pack.questions)) return null;
  const out = pack.questions.slice(0, 50).map((q: any, i: number) => ({
    id: `pack-${i}`,
    mode: VALID_MODES.includes(q.mode) ? q.mode : 'odd-mind',
    prompt: cleanText(q.prompt, 220),
    accepted: Array.isArray(q.accepted) ? q.accepted.map((a: any) => cleanText(a, 60)).filter(Boolean).slice(0, 12) : [],
    valid: Array.isArray(q.valid) ? q.valid.map((a: any) => cleanText(a, 60)).filter(Boolean).slice(0, 400) : [],
    options: Array.isArray(q.options) ? q.options.map((a: any) => cleanText(a, 80)).filter(Boolean).slice(0, 6) : [],
    answer: cleanText(q.answer, 80),
    numericAnswer: typeof q.numericAnswer === 'number' ? q.numericAnswer : undefined,
    unit: cleanText(q.unit, 12),
    isYear: !!q.isYear,
    why: cleanText(q.why, 300) || 'From your custom pack.',
    hint: cleanText(q.hint, 200),
    category: cleanText(q.category, 40) || 'Custom',
  })).filter((q: any) => q.prompt);
  return out.length ? out : null;
}

type Phase = 'mode-intro' | 'question' | 'reveal' | 'leaderboard';

interface Player {
  id: string; token: string; socketId: string | null; name: string;
  team?: number | null; accountId?: string | null; lastStrokeAt?: number;
  characterId: number; color: string; accessory: string; title: string;
  ready: boolean; connected: boolean; isBot: boolean; isSpectator: boolean;
  joinedAt: number; score: number; lives: number; eliminated: boolean;
  powerups: Record<string, number>; stats: any; dailyPractice: boolean;
  lastReactionAt: number; graceTimer?: NodeJS.Timeout | null;
  frozenUntil?: number;
}

interface Room {
  code: string; hostId: string; players: Map<string, Player>;
  settings: Settings; status: 'lobby' | 'playing' | 'finished';
  createdAt: number; timers: Set<NodeJS.Timeout>;
  match: any | null; emptyTimer: NodeJS.Timeout | null; lastActivity: number;
  matchNumber?: number;
  seenQuestions?: Set<string>;
  drawRotation?: number;
  adaptiveLevel?: number;
}

const rooms = new Map<string, Room>();

// Admin-imported question bank (CSV imports persist on disk across restarts).
interface ImportedQ { prompt: string; answer: string; distractors: string[]; category: string; difficulty: number }
const IMPORTS_FILE = path.join(process.cwd(), 'data', 'imported-questions.json');
let importedQuestions: ImportedQ[] = [];
try {
  const raw = fs.readFileSync(IMPORTS_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed?.questions)) importedQuestions = parsed.questions.filter((q: any) => q?.prompt && q?.answer);
} catch { /* first boot: no imports yet */ }
function persistImports() {
  try {
    fs.mkdirSync(path.dirname(IMPORTS_FILE), { recursive: true });
    fs.writeFileSync(IMPORTS_FILE, JSON.stringify({ questions: importedQuestions }, null, 2));
  } catch (e) { console.error('[imports] persist failed', e); }
}
const MCQ_FAMILY = new Set(['survival', 'speed', 'odd-one', 'higher-lower', 'two-truths', 'fake-friend']);
function maybeImported(room: Room, built: Question, rng: () => number): Question {
  if (!importedQuestions.length || !MCQ_FAMILY.has(built.mode) || rng() > 0.35) return built;
  const row = importedQuestions[Math.floor(rng() * importedQuestions.length)];
  const pool = importedQuestions.map((q) => q.answer).filter((a) => a !== row.answer);
  const distractors = [...row.distractors];
  for (const cand of [...pool].sort(() => rng() - 0.5)) {
    if (distractors.length >= 3) break;
    if (!distractors.includes(cand)) distractors.push(cand);
  }
  if (!distractors.length) return built;
  const options = [...distractors.slice(0, 3), row.answer].sort(() => rng() - 0.5);
  return {
    ...built, prompt: row.prompt, options, answer: row.answer,
    category: row.category || built.category, difficulty: (row.difficulty >= 1 && row.difficulty <= 3 ? row.difficulty : built.difficulty) as Question['difficulty'],
    why: 'From the admin-imported question bank.', hint: '',
  };
}
const reports: any[] = [];
let gamesPlayed = 0;
const dailyCompetitive = new Map<string, boolean>(); // `${date}:${token}`

// Rooms expire after 2 hours of INACTIVITY (sweep), not 2h after creation.
setInterval(() => {
  const cutoff = now() - 2 * 60 * 60 * 1000;
  for (const room of [...rooms.values()]) {
    if (room.lastActivity < cutoff) {
      io.to(room.code).emit('room:removed', { reason: 'Room expired after 2 hours of inactivity.' });
      clearRoomTimers(room);
      rooms.delete(room.code);
    }
  }
}, 5 * 60 * 1000).unref?.();

function later(room: Room, ms: number, fn: () => void): NodeJS.Timeout {
  const t = setTimeout(() => { room.timers.delete(t); try { fn(); } catch (e) { console.error('[offbeat]', e); } }, ms);
  room.timers.add(t);
  return t;
}
function clearRoomTimers(room: Room) {
  room.timers.forEach((t) => clearTimeout(t));
  room.timers.clear();
  if (room.emptyTimer) clearTimeout(room.emptyTimer);
}
function touch(room: Room) { room.lastActivity = now(); }

function activePlayers(room: Room): Player[] {
  return [...room.players.values()].filter((p) => !p.isSpectator);
}
function humans(room: Room): Player[] {
  return [...room.players.values()].filter((p) => !p.isBot && !p.isSpectator);
}
function bots(room: Room): Player[] {
  return [...room.players.values()].filter((p) => p.isBot);
}
function playerBySocket(room: Room, socketId: string): Player | undefined {
  return [...room.players.values()].find((p) => p.socketId === socketId);
}

function makePlayer(data: any, isBot = false): Player {
  return {
    id: uid(8), token: uid(16), socketId: null,
    name: cleanName(data.name),
    characterId: clamp(Math.round(data.characterId ?? 0), 0, 15),
    color: typeof data.color === 'string' && /^#[0-9a-f]{6}$/i.test(data.color) ? data.color : '#F33B24',
    accessory: cleanText(data.accessory, 30),
    title: cleanText(data.title, 30),
    ready: false, connected: !isBot, isBot, isSpectator: !!data.asSpectator,
    joinedAt: now(), score: 0, lives: 3, eliminated: false,
    powerups: {}, stats: { rounds: 0, correct: 0, uniques: 0, fastestMs: null, answers: 0 },
    dailyPractice: false, lastReactionAt: 0, graceTimer: null,
    team: null, accountId: typeof data.accountId === 'string' && data.accountId ? String(data.accountId).slice(0, 32) : null,
  };
}

// ---------------------------------------------------------------- views
function publicPlayer(p: Player) {
  return {
    id: p.id, name: p.name, characterId: p.characterId, color: p.color, accessory: p.accessory, title: p.title,
    ready: p.ready, connected: p.connected, isBot: p.isBot, isSpectator: p.isSpectator,
    lives: p.lives, eliminated: p.eliminated, score: p.score, team: p.team ?? null,
    powerups: { ...p.powerups }, joinedAt: p.joinedAt, stats: { ...p.stats },
    hotStreak: !!(p.stats as any)?.hotStreak, frozen: ((p as any).frozenUntil || 0) > now(),
  };
}

function publicSettings(s: Settings) {
  const { passwordHash, customPack, ...rest } = s as any;
  return { ...rest, customPack: undefined, packQuestionCount: customPack?.length ?? 0 };
}

function answeredNow(room: Room, viewerId: string): boolean {
  const rs = room.match?.round;
  if (!rs) return false;
  if (rs.mode === 'chain') return (rs.chainByPlayer[viewerId]?.length ?? 0) > 0;
  if (rs.mode === 'pixel') return !!rs.pixelFound[viewerId] || (rs.pixelAttempts[viewerId] ?? 0) >= 4;
  if (rs.mode === 'drawing-disaster') return viewerId === rs.drawerId || !!rs.drawFound[viewerId];
  if (rs.mode === 'speed') return false;
  if (rs.mode === 'who-knows') {
    return rs.stage === 'featured' ? viewerId === rs.featuredId && !!rs.featuredAnswer
      : !!rs.predictions[viewerId];
  }
  if (rs.mode === 'bluff') {
    return rs.stage === 'bluff' ? !!rs.bluffs[viewerId] : !!rs.picks[viewerId];
  }
  if (rs.mode === 'fake-friend') {
    return rs.stage === 'vote' ? !!rs.votes[viewerId] : !!rs.submissions[viewerId];
  }
  if (rs.mode === 'santa-sack' && rs.stage === 'gift') return !!rs.giftPicks[viewerId];
  return !!rs.submissions[viewerId];
}

function publicQuestion(room: Room, viewer: Player): any {
  const m = room.match;
  const q: Question = m.question;
  const rs = m.round;
  const base: any = {
    id: q.id, mode: q.mode === 'survival' && m.kind !== 'survival' ? 'survival' : q.mode,
    category: q.category, prompt: q.prompt, difficulty: q.difficulty,
  };
  if (q.letter) base.letter = q.letter;
  if (q.bridge) base.bridge = q.bridge;
  if (q.shapeId) base.shapeId = q.shapeId;
  if (q.starter) base.starter = q.starter;
  if (q.choices) base.choices = q.choices;
  if ((q as any).subtype) base.subtype = (q as any).subtype;
  if (q.statements) base.statements = q.statements;
  if (q.unit) base.unit = q.unit;
  if (q.isYear) base.isYear = true;
  if (q.categories) base.categories = q.categories;

  switch (q.mode) {
    case 'timeline':
      base.events = rs.presentation; // labels only, never years
      break;
    case 'higher-lower':
      base.pair = { aLabel: q.pair!.aLabel, bLabel: q.pair!.bLabel, unit: q.unit || q.pair!.unit };
      base.options = q.options;
      break;
    case 'chain':
      base.chain = rs.chain; base.nextLetter = rs.nextLetter; base.strikes = rs.strikes[viewer.id] ?? 0;
      break;
    case 'bluff':
      if (rs.stage === 'pick') {
        base.placards = rs.placards
          .filter((pl: any) => pl.authorId !== viewer.id)
          .map((pl: any) => ({ id: pl.id, text: pl.text }));
      }
      break;
    case 'speed': {
      const st = rs.speedState[viewer.id];
      if (st) {
        const cur = st.current;
        base.prompt = cur.prompt; base.options = cur.options; base.category = cur.category;
        base.speed = { index: st.index, correct: st.correct, wrong: st.wrong, score: st.score };
      }
      break;
    }
    default:
      if (q.options) base.options = q.options;
  }
  if ((q as any).scene) base.scene = (q as any).scene;
  if ((q as any).soundKind) base.soundKind = (q as any).soundKind;
  if (q.mode === 'drawing-disaster') {
    base.isDrawer = viewer.id === rs.drawerId;
    base.drawerName = room.players.get(rs.drawerId)?.name || null;
    if (base.isDrawer) base.drawWord = (q as any).drawWord || q.answer;
  }
  if (viewer.isSpectator && rs.audiencePolls) base.audienceCounts = { ...rs.audiencePolls };
  if (q.mode === 'fake-friend') {
    base.fakeStage = rs.stage;
    base.myRole = viewer.id === rs.fakeId ? 'fake' : 'real';
    if (rs.stage === 'vote') { base.prompt = 'Who is the Fake Friend?'; delete base.options; }
  }
  if (q.mode === 'santa-sack') {
    base.santaStage = rs.stage;
    if (rs.stage === 'gift') { base.prompt = 'Gift time! Give double points to a friend — or steal a rival\u2019s gift.'; delete base.options; }
  }
  if (rs.hintsGiven?.[viewer.id] && q.hint) base.hint = q.hint;
  if (q.mode === 'who-knows') {
    base.stageRole = rs.stage === 'featured'
      ? (viewer.id === rs.featuredId ? 'featured' : 'waiting-featured')
      : (viewer.id === rs.featuredId ? 'waiting-predictions' : 'predictor');
    base.featuredId = rs.featuredId;
  }
  if (q.mode === 'bluff') base.bluffStage = rs.stage;
  if (q.mode === 'pixel') base.pixelAttemptsLeft = Math.max(0, 4 - (rs.pixelAttempts[viewer.id] ?? 0));
  return base;
}

function buildView(room: Room, viewer: Player): any {
  const m = room.match;
  const view: any = {
    code: room.code, youId: viewer.id, hostId: room.hostId, status: room.status,
    createdAt: room.createdAt, serverTime: now(),
    players: [...room.players.values()].map(publicPlayer),
    settings: publicSettings(room.settings),
    dailyPractice: viewer.dailyPractice,
  };
  if (m) {
    const standings = activePlayers(room)
      .map((p) => ({ id: p.id, score: p.score, lives: p.lives, eliminated: p.eliminated, delta: m.round?.lastDelta?.[p.id] ?? 0 }))
      .sort((a, b) => b.score - a.score || b.lives - a.lives);
    view.match = {
      kind: m.kind, roundIndex: m.roundIndex, totalRounds: m.questions.length,
      phase: m.phase, phaseEndsAt: m.phaseEndsAt, roundStartedAt: m.roundStartedAt,
      durationMs: m.durationMs, answeredCount: activePlayers(room).filter((p) => !p.eliminated && answeredNow(room, p.id)).length,
      answeredIds: activePlayers(room).filter((p) => answeredNow(room, p.id)).map((p) => p.id),
      myFlags: {
        frozen: ((viewer as any).frozenUntil || 0) > now(),
        double: !!m.round?.doubleUsed?.[viewer.id],
        shield: !!m.round?.shields?.[viewer.id],
        hint: !!m.round?.hintsGiven?.[viewer.id],
      },
      activeCount: activePlayers(room).filter((p) => !p.eliminated).length,
      question: publicQuestion(room, viewer),
      youAnswered: answeredNow(room, viewer.id),
      paused: !!m.paused,
      comebackInfo: (() => {
        if (!room.settings.comebackEnabled || !m.round || m.phase !== 'question') return null;
        if (m.roundIndex < 2) return null;
        const act = activePlayers(room).filter((x) => !x.eliminated).sort((a, b) => b.score - a.score);
        const leader = act[0];
        if (!leader || leader.id === viewer.id) return null;
        const deficit = leader.score - viewer.score;
        if (deficit < 50) return null;
        const acceptedThisRound = m.comeback?.[viewer.id]?.roundIndex === m.roundIndex;
        return {
          deficit, leaderId: leader.id, leaderName: leader.name,
          canAccept: !m.comebackUsed?.[viewer.id] && !acceptedThisRound,
          accepted: acceptedThisRound,
        };
      })(),
      standings,
      reveal: m.phase === 'reveal' || m.phase === 'leaderboard' ? m.round.reveal : null,
      history: m.history,
      finalMultiplier: m.round?.finalMultiplier ?? 1,
      myRole: m.round?.mode === 'fake-friend' ? (viewer.id === m.round.fakeId ? 'fake' : 'real') : undefined,
      myWager: m.wagers?.[viewer.id] ?? 0,
      stealInfo: (() => {
        if (!room.settings.stealEnabled || !m.round || m.phase !== 'question') return null;
        const total = m.questions.length;
        if (total < 3 || m.roundIndex !== total - 2) return null;
        const act = activePlayers(room).filter((x) => !x.eliminated).sort((a, b) => b.score - a.score);
        const leader = act[0]; const last = act[act.length - 1];
        if (!leader || !last || leader.id === last.id || (act[act.length - 2]?.score === last.score)) return null;
        const youAreLast = viewer.id === last.id;
        return {
          leaderId: leader.id, leaderName: leader.name, youAreLast,
          canBet: youAreLast && !m.stealUsed?.[viewer.id] && !m.stealBet,
          betPlaced: !!m.stealBet, betTargetId: m.stealBet?.bettorId === viewer.id ? m.stealBet.targetId : null,
        };
      })(),
      wagerInfo: (() => {
        if (!room.settings.wagersEnabled || !m.round || m.phase !== 'question') return null;
        const total = m.questions.length;
        if (total < 3 || m.roundIndex !== total - 2) return null;
        const stake = m.wagers?.[viewer.id] ?? 0;
        return { stake, maxStake: Math.floor(viewer.score / 2), placed: stake > 0 };
      })(),
    };
    if (room.status === 'finished') view.results = m.results;
  }
  return view;
}

function broadcast(room: Room) {
  touch(room);
  for (const p of room.players.values()) {
    if (p.socketId) io.to(p.socketId).emit('room:state', buildView(room, p));
  }
}
function toastTo(room: Room, player: Player, text: string, kind = 'info') {
  if (player.socketId) io.to(player.socketId).emit('room:toast', { text, kind });
}
function toastAll(room: Room, text: string, kind = 'info') {
  io.to(room.code).emit('room:toast', { text, kind });
}

// ---------------------------------------------------------------- questions
function effectiveDifficulty(room: Room): number {
  if (!room.settings.adaptiveDifficulty) return room.settings.difficulty;
  return clamp(room.settings.difficulty + (room.adaptiveLevel || 0), 1, 3);
}

function buildOneQuestion(room: Room, mode: ModeId, rng: () => number, used: Set<string>, roundIdx: number): Question {
  let attempts = 0;
  while (attempts++ < 12) {
    const q = buildQuestion(mode, rng, {
      used,
      difficulty: effectiveDifficulty(room) + (mode === 'survival' ? Math.floor(roundIdx / 4) : 0),
    });
    if (!used.has(q.id) || attempts >= 12) {
      used.add(q.id);
      q.mode = mode === 'survival' && room.settings.mode !== 'survival' ? 'survival' : q.mode;
      return q;
    }
  }
  return buildQuestion(mode, rng, {});
}

function buildQuestionList(room: Room): Question[] {
  const s = room.settings;
  if (s.daily) {
    const today = istDateKey();
    return dailyQuestions(today, 7);
  }
  const rng = s.challengeSeed
    ? makeRng(hashString('offbeat-challenge-' + s.challengeSeed))
    : makeRng(hashString(room.code + ':' + room.matchNumber + ':' + now()));
  const used = new Set<string>(room.seenQuestions || []);
  const rounds = s.mode === 'survival' ? clamp(s.rounds, 5, 15) : s.mode === 'santa-sack' ? 8 : s.rounds;
  const qs: Question[] = [];

  if (s.tournamentModes?.length) {
    const per = clamp(s.tournamentRounds || 1, 1, 3);
    const modes = s.tournamentModes.filter((m) => m !== 'mind-wars');
    for (let bi = 0; bi < modes.length; bi++) {
      for (let k = 0; k < per; k++) {
        let useMode: ModeId = modes[bi];
        if (useMode === 'fake-friend' && activePlayers(room).length < 3) useMode = 'odd-mind';
        if (useMode === 'bluff' && activePlayers(room).length < 2) useMode = 'brain-bridge';
        qs.push(maybeImported(room, buildOneQuestion(room, useMode, rng, used, qs.length), rng));
      }
    }
    return qs.slice(0, 20);
  }

  if (s.customPack?.length) {
    const pack = s.customPack;
    const relevant = s.mode === 'mind-wars' ? pack : pack.filter((p: any) => p.mode === s.mode);
    const source = relevant.length ? relevant : pack;
    for (let i = 0; i < rounds; i++) {
      const p = source[i % source.length];
      qs.push({
        id: p.id + '-' + i, mode: p.mode, category: p.category, difficulty: 2,
        prompt: p.prompt, accepted: p.accepted?.length ? p.accepted : (p.answer ? [p.answer] : []),
        valid: p.valid?.length ? p.valid : undefined, options: p.options?.length ? p.options : undefined,
        answer: p.answer, numericAnswer: p.numericAnswer, unit: p.unit, isYear: p.isYear,
        why: p.why, hint: p.hint,
      } as Question);
    }
    return qs;
  }

  if (s.mode === 'mind-wars') {
    const pool: ModeId[] = ['odd-mind', 'brain-bridge', 'estimate', 'bluff', 'category-chaos',
      'odd-one', 'higher-lower', 'two-truths', 'timeline', 'pixel', 'speed',
      'emoji-decoder', 'reverse-trivia', 'secret-category', 'memory-mayhem', 'sound-detective', 'boss-battle'];
    if (activePlayers(room).length >= 3) pool.push('who-knows', 'chain');
    if (activePlayers(room).length >= 2) pool.push('story-builder', 'drawing-disaster');
    let last: ModeId | null = null;
    for (let i = 0; i < rounds; i++) {
      if (i === rounds - 1 && rounds > 2) {
        const q = buildOneQuestion(room, 'category-chaos', rng, used, i);
        (q as any).finalMultiplier = s.finalMultiplier; // comeback finale
        qs.push(q); last = 'category-chaos'; continue;
      }
      let mode = pick(pool, rng);
      if (mode === last) mode = pick(pool.filter((x) => x !== last), rng);
      if (mode === 'bluff' && activePlayers(room).length < 2) mode = 'brain-bridge';
      qs.push(maybeImported(room, buildOneQuestion(room, mode, rng, used, i), rng));
      last = mode;
    }
    return qs;
  }

  const mode = s.mode;
  if (mode === 'santa-sack') {
    const kinds: SantaKind[] = ['mcq', 'carol', 'mcq', 'naughty', 'carol', 'naughty', 'mcq'];
    const santaUsed = new Set<string>();
    for (let i = 0; i < rounds; i++) {
      if (i === rounds - 1) {
        const q = buildSantaQuestion(rng, 'mcq', santaUsed);
        q.subtype = 'gift';
        qs.push(q);
      } else {
        qs.push(buildSantaQuestion(rng, kinds[i % kinds.length], santaUsed));
      }
    }
    return qs;
  }
  for (let i = 0; i < rounds; i++) {
    let useMode: ModeId = mode;
    if (mode === 'bluff' && activePlayers(room).length < 2) useMode = 'brain-bridge';
    if (mode === 'fake-friend' && activePlayers(room).length < 3) useMode = 'odd-mind';
    qs.push(maybeImported(room, buildOneQuestion(room, useMode, rng, used, i), rng));
  }
  return qs;
}

// ---------------------------------------------------------------- match flow
function modeDuration(room: Room, q: Question): number {
  if (room.settings.durationSec) return room.settings.durationSec * 1000;
  let ms = (modeMeta(q.mode).duration || 20) * 1000;
  if (room.settings.mode === 'mind-wars' && q.mode === 'survival') ms = 15000;
  return ms;
}

function startMatch(room: Room) {
  room.matchNumber = (room.matchNumber || 0) + 1;
  const questions = buildQuestionList(room);
  room.seenQuestions = new Set([...(room.seenQuestions || []), ...questions.map((q) => q.id)]);
  for (const p of room.players.values()) {
    p.score = 0; p.lives = 3; p.eliminated = false;
    p.stats = { rounds: 0, correct: 0, uniques: 0, fastestMs: null, answers: 0, streak: 0, bestStreak: 0, hotStreak: false };
    p.powerups = room.settings.powerupsEnabled ? { double: 1, hint: 1, 'extra-time': 0, shield: 0, 'second-chance': 0, swap: 0 } : {};
    p.ready = p.isBot;
    if (room.settings.daily && !p.isBot) {
      const key = `${new Date().toISOString().slice(0, 10)}:${p.token}`;
      if (dailyCompetitive.has(key)) p.dailyPractice = true;
      else dailyCompetitive.set(key, true);
    } else if (!room.settings.daily) p.dailyPractice = false;
  }
  if (room.settings.teamsEnabled) {
    const members = [...room.players.values()].filter((p) => !p.isSpectator);
    members.forEach((p, i) => { p.team = i % 2; });
  } else {
    for (const p of room.players.values()) p.team = null;
  }
  room.match = {
    kind: room.settings.mode === 'survival' ? 'survival' : 'points',
    questions, roundIndex: -1, phase: 'mode-intro', phaseEndsAt: 0,
    roundStartedAt: 0, durationMs: 0, round: null, history: [], results: null,
    featuredRotation: 0, tiebreaksUsed: 0, fakeRotation: 0,
    stealUsed: {}, stealBet: null, wagers: {},
    comeback: {}, comebackUsed: {}, paused: false,
  };
  room.status = 'playing';
  for (const p of room.players.values()) if (p.powerups && room.settings.powerupsEnabled && !p.isBot) { /* inventory in view */ }
  startRound(room);
  broadcast(room);
}

function newRoundState(q: Question): any {
  return {
    mode: q.mode, stage: q.mode === 'bluff' ? 'bluff' : q.mode === 'who-knows' ? 'featured' : q.mode === 'drawing-disaster' ? 'draw' : 'main',
    drawerId: null, drawFound: {}, drawFoundAt: {}, drawGuesses: {},
    audiencePolls: {}, audienceVotes: {}, bossDamage: 0,
    submissions: {}, hintsGiven: {}, shields: {}, doubleUsed: {}, secondChanceUsed: {},
    bluffs: {}, picks: {}, placards: [], featuredId: null, featuredAnswer: null, predictions: {},
    chain: q.starter ? [q.starter] : [], chainByPlayer: {}, nextLetter: q.starter ? q.starter.slice(-1).toUpperCase() : null,
    chainUsed: new Set(q.starter ? [normalizeAnswer(q.starter)] : []), strikes: {},
    pixelAttempts: {}, pixelFound: {}, pixelFoundAt: {},
    speedState: {}, lastDelta: {}, reveal: null, finalMultiplier: (q as any).finalMultiplier || 1,
    presentation: q.mode === 'timeline' ? shuffled(q.events!.map((e) => e.event)) : undefined,
    ended: false,
    fakeId: null, votes: {}, giftPicks: {}, santaKind: (q as any).subtype || null,
  };
}

function startRound(room: Room) {
  const m = room.match;
  m.roundIndex += 1;
  const q: Question = m.questions[m.roundIndex];
  m.question = q;
  m.round = newRoundState(q);
  const rs = m.round;
  if (q.mode === 'who-knows') {
    const candidates = activePlayers(room).filter((p) => !p.eliminated);
    const c = candidates[m.featuredRotation % Math.max(1, candidates.length)];
    rs.featuredId = c?.id ?? null;
    m.featuredRotation += 1;
  }
  if (q.mode === 'fake-friend') {
    const candidates = activePlayers(room).filter((x) => !x.eliminated);
    const fake = candidates[(m.fakeRotation || 0) % Math.max(1, candidates.length)];
    rs.fakeId = fake?.id ?? null;
    m.fakeRotation = (m.fakeRotation || 0) + 1;
  }
  if (q.mode === 'speed') {
    const rng = makeRng(hashString(q.id + room.code + m.roundIndex));
    for (const p of activePlayers(room)) {
      rs.speedState[p.id] = { index: 0, correct: 0, wrong: 0, score: 0, current: buildQuestion('speed', rng, {}), currentAt: now(), done: false };
    }
  }
  if (q.mode === 'drawing-disaster') {
    const members = activePlayers(room).filter((p) => !p.eliminated);
    const humansList = members.filter((p) => !p.isBot);
    const poolD = humansList.length ? humansList : members;
    const drawer = poolD[(room.drawRotation || 0) % Math.max(1, poolD.length)];
    rs.drawerId = drawer?.id ?? null;
    room.drawRotation = (room.drawRotation || 0) + 1;
  }
  m.phase = 'mode-intro';
  m.phaseEndsAt = now() + 2600;
  m.roundStartedAt = now();
  m.durationMs = modeDuration(room, q);
  later(room, 2600, () => activateQuestion(room));
  broadcast(room);
}

function activateQuestion(room: Room) {
  const m = room.match;
  if (!m || room.status !== 'playing' || m.phase !== 'mode-intro') return;
  m.phase = 'question';
  m.roundStartedAt = now();
  m.phaseEndsAt = now() + m.durationMs;
  m.round.deadline = m.phaseEndsAt;
  scheduleStageEnd(room, m.durationMs);
  scheduleBots(room);
  broadcast(room);
}

function scheduleStageEnd(room: Room, ms: number) {
  const m = room.match;
  if (m.roundTimer) clearTimeout(m.roundTimer);
  m.roundTimer = later(room, Math.max(50, ms), () => {
    const rs = m.round;
    if (!rs || rs.ended) return;
    if (rs.mode === 'bluff' && rs.stage === 'bluff') return advanceBluffStage(room);
    if (rs.mode === 'who-knows' && rs.stage === 'featured') return advanceWhoStage(room);
    if (rs.mode === 'fake-friend' && rs.stage === 'main') return advanceFakeStage(room);
    if (rs.mode === 'santa-sack' && rs.stage === 'main' && m.roundIndex === m.questions.length - 1) return advanceSantaGiftStage(room);
    endRound(room);
  });
}

function maybeFinishStageEarly(room: Room) {
  const m = room.match;
  if (!m || !m.round) return;
  const rs = m.round;
  if (!m || m.phase !== 'question' || room.status !== 'playing') return;
  const actives = activePlayers(room).filter((p) => !p.eliminated && (p.connected || p.isBot));
  if (!actives.length) return;
  let done = false;
  if (rs.mode === 'bluff') done = rs.stage === 'bluff'
    ? actives.every((p) => !!rs.bluffs[p.id])
    : actives.every((p) => !!rs.picks[p.id]);
  else if (rs.mode === 'who-knows') done = rs.stage === 'featured'
    ? !!rs.featuredAnswer
    : actives.filter((p) => p.id !== rs.featuredId).every((p) => !!rs.predictions[p.id]);
  else if (rs.mode === 'pixel') done = actives.every((p) => !!rs.pixelFound[p.id] || (rs.pixelAttempts[p.id] ?? 0) >= 4);
  else if (rs.mode === 'speed') done = actives.every((p) => !!rs.speedState[p.id]?.done);
  else if (rs.mode === 'fake-friend') done = rs.stage === 'vote'
    ? actives.every((x) => !!rs.votes[x.id])
    : actives.every((x) => !!rs.submissions[x.id]);
  else if (rs.mode === 'santa-sack' && rs.stage === 'gift') {
    // Bots always get scheduled gift picks, so the stage waits for them;
    // humans only need to pick if their finale answer was correct.
    const eligible = actives.filter((x) => {
      if (x.isBot) return true;
      const sub = rs.submissions[x.id];
      if (!sub) return false;
      const raw = String(sub.value ?? '');
      const qq = m.question as Question;
      return qq.subtype === 'carol' ? !!matchAccepted(raw, qq.accepted!) : normalizeAnswer(raw) === normalizeAnswer(qq.answer!);
    });
    done = eligible.length > 0 && eligible.every((x) => !!rs.giftPicks[x.id]);
  }
  else if (rs.mode === 'drawing-disaster') {
    const guessers = actives.filter((p) => p.id !== rs.drawerId);
    done = guessers.length > 0 && guessers.every((p) => !!rs.drawFound[p.id]);
  }
  else if (rs.mode === 'chain') return;
  else done = actives.every((p) => !!rs.submissions[p.id]);

  if (done) {
    if (m.earlyTimer) clearTimeout(m.earlyTimer);
    m.earlyTimer = later(room, 1100, () => {
      if (rs.mode === 'bluff' && rs.stage === 'bluff') advanceBluffStage(room);
      else if (rs.mode === 'who-knows' && rs.stage === 'featured') advanceWhoStage(room);
      else if (rs.mode === 'fake-friend' && rs.stage === 'main') advanceFakeStage(room);
      else if (rs.mode === 'santa-sack' && rs.stage === 'main' && m.roundIndex === m.questions.length - 1) advanceSantaGiftStage(room);
      else endRound(room);
    });
  }
}

function buildPlacards(room: Room) {
  const m = room.match; const rs = m.round; const q = m.question as Question;
  const placards: any[] = [{ id: uid(6), text: q.answer || q.accepted![0], authorId: '__correct__', isCorrect: true }];
  const usedNorm = new Set([normalizeAnswer(q.answer || q.accepted![0])]);
  for (const [pid, text] of Object.entries(rs.bluffs)) {
    let t = String(text);
    if (usedNorm.has(normalizeAnswer(t)) || !t.trim()) {
      const decoy = pick(BLUFFS.map((b) => b.correct).filter((c) => !usedNorm.has(normalizeAnswer(c))));
      t = decoy || 'Something entirely different';
    }
    usedNorm.add(normalizeAnswer(t));
    placards.push({ id: uid(6), text: t, authorId: pid, isCorrect: false });
  }
  rs.placards = shuffled(placards);
}

function advanceBluffStage(room: Room) {
  const m = room.match; const rs = m.round;
  if (!rs || rs.ended || rs.stage !== 'bluff') return;
  buildPlacards(room);
  rs.stage = 'pick';
  m.roundStartedAt = now();
  const dur = Math.min(m.durationMs, 20000);
  m.durationMs = dur;
  m.phaseEndsAt = now() + dur;
  scheduleStageEnd(room, dur);
  scheduleBots(room);
  broadcast(room);
  toastAll(room, 'Bluffs are in. Pick the real answer!', 'info');
}

function advanceWhoStage(room: Room) {
  const m = room.match; const rs = m.round;
  if (!rs || rs.ended || rs.stage !== 'featured') return;
  rs.stage = 'predict';
  m.roundStartedAt = now();
  const dur = Math.min(m.durationMs, 20000);
  m.durationMs = dur;
  m.phaseEndsAt = now() + dur;
  scheduleStageEnd(room, dur);
  scheduleBots(room);
  broadcast(room);
}

// ---------------------------------------------------------------- scoring
function advanceFakeStage(room: Room) {
  const m = room.match; const rs = m.round;
  if (!m || !rs || rs.mode !== 'fake-friend' || rs.stage !== 'main' || rs.ended) return;
  rs.stage = 'vote';
  m.phaseEndsAt = now() + 15000;
  scheduleStageEnd(room, 15000);
  for (const bot of bots(room)) {
    later(room, 1200 + Math.random() * 5000, () => {
      if (room.status !== 'playing' || room.match !== m || m.round !== rs || rs.stage !== 'vote' || rs.votes[bot.id]) return;
      const targets = activePlayers(room).filter((x) => x.id !== bot.id && !x.isSpectator);
      const t = targets[Math.floor(Math.random() * targets.length)];
      if (t) handleSubmission(room, bot, t.id, true);
    });
  }
  broadcast(room);
}

function advanceSantaGiftStage(room: Room) {
  const m = room.match; const rs = m.round;
  if (!m || !rs || rs.mode !== 'santa-sack' || rs.stage !== 'main' || rs.ended) return;
  if (m.roundIndex !== m.questions.length - 1) return;
  rs.stage = 'gift';
  m.phaseEndsAt = now() + 12000;
  scheduleStageEnd(room, 12000);
  for (const bot of bots(room)) {
    later(room, 1500 + Math.random() * 5000, () => {
      if (room.status !== 'playing' || room.match !== m || m.round !== rs || rs.stage !== 'gift' || rs.giftPicks[bot.id]) return;
      const targets = activePlayers(room).filter((x) => x.id !== bot.id && !x.isSpectator);
      const t = targets[Math.floor(Math.random() * targets.length)];
      if (t) handleSubmission(room, bot, { action: 'give', targetId: t.id }, true);
    });
  }
  broadcast(room);
}

function applyPoints(room: Room, pid: string, basePoints: number, rs: any) {
  const p = room.players.get(pid);
  if (!p) return 0;
  let pts = Math.max(0, Math.round(basePoints));
  if (rs.doubleUsed[pid] && pts > 0) pts *= 2;
  if (rs.finalMultiplier > 1 && pts > 0) pts = Math.round(pts * rs.finalMultiplier);
  if (!p.isSpectator && !p.eliminated) p.score += pts;
  rs.lastDelta[pid] = pts;
  p.stats.rounds += 1;
  p.stats.points = (p.stats.points || 0) + pts;
  return pts;
}

function scoreRound(room: Room) {
  const m = room.match; const rs = m.round; const q: Question = m.question;
  const actives = activePlayers(room);
  const entries: any[] = [];
  const dur = m.durationMs;
  const elapsedOf = (pid: string) => {
    const sub = rs.submissions[pid];
    return sub ? sub.at - m.roundStartedAt : dur;
  };

  const commit = (e: any) => {
    const p = room.players.get(e.playerId);
    if (p) { e.name = p.name; e.characterId = p.characterId; e.isBot = p.isBot; }
    entries.push(e);
  };

  switch (q.mode) {
    case 'odd-mind': {
      const groups = new Map<string, string[]>();
      const resolved = new Map<string, { raw: string; canon: string | null }>();
      for (const p of actives) {
        const raw = String(rs.submissions[p.id]?.value ?? '');
        const canon = raw.trim() ? matchBank(raw, q.valid!) : null;
        resolved.set(p.id, { raw, canon });
        const key = canon ? canonicalize(canon) : 'invalid:' + canonicalize(raw);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(p.id);
      }
      for (const p of actives) {
        const { raw, canon } = resolved.get(p.id)!;
        const groupSize = canon ? groups.get(canonicalize(canon))!.length : 0;
        const base = !canon ? 0 : groupSize === 1 ? 100 : groupSize === 2 ? 50 : 20;
        const pts = applyPoints(room, p.id, base, rs);
        if (canon && groupSize === 1) p.stats.uniques += 1;
        if (canon) p.stats.correct += 1;
        p.stats.answers += raw.trim() ? 1 : 0;
        commit({ playerId: p.id, answer: raw, correct: !!canon, points: pts, basePoints: base, groupSize: canon ? groupSize : 0, canonical: canon, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'brain-bridge': {
      for (const p of actives) {
        const raw = String(rs.submissions[p.id]?.value ?? '');
        const hit = raw.trim() ? matchAccepted(raw, q.accepted!) : null;
        const base = hit ? 60 + speedBonus(elapsedOf(p.id), dur) : 0;
        const pts = applyPoints(room, p.id, base, rs);
        if (hit) p.stats.correct += 1;
        p.stats.answers += raw.trim() ? 1 : 0;
        commit({ playerId: p.id, answer: raw, correct: !!hit, points: pts, basePoints: base, matched: hit, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'estimate': {
      for (const p of actives) {
        const raw = rs.submissions[p.id]?.value;
        const guess = parseNumeric(raw);
        const base = guess == null ? 0 : estimateScore(guess, q.numericAnswer!, { year: q.isYear });
        const pts = applyPoints(room, p.id, base, rs);
        if (base >= 80) p.stats.correct += 1;
        p.stats.answers += guess != null ? 1 : 0;
        commit({ playerId: p.id, answer: raw != null ? String(raw) : '', guess, correct: base >= 80, points: pts, basePoints: base, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'bluff': {
      const earned: Record<string, number> = {};
      for (const p of actives) {
        const pickId = rs.picks[p.id];
        const placard = rs.placards.find((pl: any) => pl.id === pickId);
        const correctPick = !!placard?.isCorrect;
        let base = correctPick ? 100 : 0;
        if (placard && !placard.isCorrect && placard.authorId !== p.id) {
          earned[placard.authorId] = (earned[placard.authorId] || 0) + 40;
        }
        (p as any)._bluffBase = base;
        commit({
          playerId: p.id, answer: placard ? placard.text : '', correct: correctPick,
          pickedId: pickId || null, bluffText: rs.bluffs[p.id] || '', elapsedMs: dur,
          _base: base,
        });
      }
      for (const e of entries) {
        const bonus = earned[e.playerId] || 0;
        e.basePoints = e._base + bonus; delete e._base;
        e.foolingBonus = bonus;
        e.points = applyPoints(room, e.playerId, e.basePoints, rs);
        const p = room.players.get(e.playerId)!;
        if (e.correct) p.stats.correct += 1;
        if (e.bluffText) p.stats.answers += 1;
      }
      break;
    }
    case 'category-chaos': {
      const cellRaw: Record<string, Record<string, string>> = {};
      const cellCanon: Record<string, Record<string, string | null>> = {};
      const groupCounts: Record<string, Map<string, number>> = {};
      for (const cat of q.categories!) groupCounts[cat] = new Map();
      for (const p of actives) {
        const ans = (rs.submissions[p.id]?.value ?? {}) as Record<string, string>;
        cellRaw[p.id] = {}; cellCanon[p.id] = {};
        for (const cat of q.categories!) {
          const raw = String(ans[cat] ?? '');
          cellRaw[p.id][cat] = raw;
          const canon = raw.trim() ? matchBank(raw, q.validByCategory![cat]) : null;
          cellCanon[p.id][cat] = canon;
          if (canon) groupCounts[cat].set(canonicalize(canon), (groupCounts[cat].get(canonicalize(canon)) || 0) + 1);
        }
      }
      for (const p of actives) {
        let base = 0; const cells: any = {};
        for (const cat of q.categories!) {
          const canon = cellCanon[p.id][cat];
          const n = canon ? groupCounts[cat].get(canonicalize(canon))! : 0;
          const pts = !canon ? 0 : n === 1 ? 20 : 10;
          base += pts;
          cells[cat] = { answer: cellRaw[p.id][cat], valid: !!canon, canonical: canon, points: pts, unique: canon !== null && n === 1 };
          if (canon && n === 1) p.stats.uniques += 1;
          if (canon) p.stats.correct += 1;
        }
        p.stats.answers += 1;
        const pts = applyPoints(room, p.id, base, rs);
        commit({ playerId: p.id, answer: q.categories!.map((c) => cellRaw[p.id][c] || '—').join(' · '), correct: base >= 50, points: pts, basePoints: base, cells, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'chain': {
      for (const p of actives) {
        const words: string[] = rs.chainByPlayer[p.id] || [];
        const base = words.length * 20;
        const pts = applyPoints(room, p.id, base, rs);
        if (words.length) p.stats.correct += 1;
        p.stats.answers += words.length;
        commit({ playerId: p.id, answer: words.join(' → ') || 'No move', correct: words.length > 0, points: pts, basePoints: base, words, elapsedMs: dur });
      }
      break;
    }
    case 'who-knows': {
      const featuredId = rs.featuredId;
      const featAns = rs.featuredAnswer ? String(rs.featuredAnswer.value ?? '') : '';
      let matches = 0;
      const matchMap: Record<string, boolean> = {};
      for (const p of actives) {
        if (p.id === featuredId) continue;
        const pred = rs.predictions[p.id] ? String(rs.predictions[p.id].value ?? '') : '';
        const ok = featAns.trim() !== '' && normalizeAnswer(pred) === normalizeAnswer(featAns) || (featAns.trim() !== '' && canonicalize(pred) === canonicalize(featAns));
        matchMap[p.id] = ok;
        if (ok) matches += 1;
      }
      for (const p of actives) {
        if (p.id === featuredId) {
          const base = matches * 20 + (featAns.trim() ? 10 : 0);
          const pts = applyPoints(room, p.id, base, rs);
          p.stats.answers += featAns.trim() ? 1 : 0;
          commit({ playerId: p.id, answer: featAns || '(no answer)', correct: featAns.trim() !== '', points: pts, basePoints: base, featured: true, elapsedMs: dur });
        } else {
          const pred = rs.predictions[p.id] ? String(rs.predictions[p.id].value ?? '') : '';
          const ok = matchMap[p.id];
          const base = ok ? 100 : 0;
          const pts = applyPoints(room, p.id, base, rs);
          if (ok) p.stats.correct += 1;
          p.stats.answers += pred.trim() ? 1 : 0;
          commit({ playerId: p.id, answer: pred || '(no prediction)', correct: ok, points: pts, basePoints: base, elapsedMs: dur });
        }
      }
      break;
    }
    case 'pixel': {
      for (const p of actives) {
        const found = !!rs.pixelFound[p.id];
        const frac = found ? clamp((rs.pixelFoundAt[p.id] - m.roundStartedAt) / dur, 0, 1) : 1;
        const base = found ? Math.round(100 - frac * 60) : 0;
        const pts = applyPoints(room, p.id, base, rs);
        if (found) p.stats.correct += 1;
        p.stats.answers += (rs.pixelAttempts[p.id] ?? 0) > 0 ? 1 : 0;
        // store the winning guess text server-side in guesses
        const winning = (rs.pixelGuesses?.[p.id] || []).find((g: any) => g.correct);
        commit({ playerId: p.id, answer: winning?.text || (rs.pixelGuesses?.[p.id]?.slice(-1)[0]?.text ?? ''), correct: found, points: pts, basePoints: base, attempts: rs.pixelAttempts[p.id] ?? 0, elapsedMs: found ? rs.pixelFoundAt[p.id] - m.roundStartedAt : dur });
      }
      break;
    }
    case 'timeline': {
      const correctOrder = q.events!.map((e) => e.event);
      for (const p of actives) {
        const order: string[] = Array.isArray(rs.submissions[p.id]?.value) ? rs.submissions[p.id].value : [];
        let pos = 0;
        correctOrder.forEach((ev, i) => { if (order[i] === ev) pos += 1; });
        let pairs = 0, totalPairs = 0;
        for (let i = 0; i < correctOrder.length; i++) for (let j = i + 1; j < correctOrder.length; j++) {
          totalPairs += 1;
          if (order.indexOf(correctOrder[i]) !== -1 && order.indexOf(correctOrder[i]) < order.indexOf(correctOrder[j])) pairs += 1;
        }
        const base = order.length ? Math.round((pos / correctOrder.length) * 60 + (pairs / totalPairs) * 40) : 0;
        const pts = applyPoints(room, p.id, base, rs);
        if (pos === correctOrder.length) p.stats.correct += 1;
        p.stats.answers += order.length ? 1 : 0;
        commit({ playerId: p.id, answer: order.join(' → ') || '(no order)', correct: pos === correctOrder.length, points: pts, basePoints: base, positionsCorrect: pos, order, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'fake-friend': {
      const fakeId = rs.fakeId;
      const votes: Record<string, string> = {};
      for (const [vid, v] of Object.entries(rs.votes || {})) votes[vid] = (v as any).targetId;
      const voteCounts: Record<string, number> = {};
      for (const t of Object.values(votes)) voteCounts[t] = (voteCounts[t] || 0) + 1;
      const topVoted = Object.entries(voteCounts).sort((a, b) => b[1] - a[1])[0];
      const fakeCaught = !!topVoted && topVoted[0] === fakeId;
      const normCounts = new Map<string, number>();
      for (const p of actives) {
        if (p.id === fakeId) continue;
        const raw = String(rs.submissions[p.id]?.value ?? '');
        if (raw.trim()) normCounts.set(normalizeAnswer(raw), (normCounts.get(normalizeAnswer(raw)) || 0) + 1);
      }
      const majority = [...normCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '';
      for (const p of actives) {
        const raw = String(rs.submissions[p.id]?.value ?? '');
        const correctAns = raw.trim() !== '' && normalizeAnswer(raw) === normalizeAnswer(q.answer!);
        const isFake = p.id === fakeId;
        let base = 0; let fooled = 0;
        if (!isFake) {
          base = correctAns ? 80 : 0;
          if (votes[p.id] === fakeId) base += 100;
        } else {
          if (correctAns) base += 80;
          else if (majority && normalizeAnswer(raw) === majority) base += 40;
          for (const [vid, t] of Object.entries(votes)) { if (vid !== fakeId && t !== fakeId) fooled += 1; }
          base += Math.min(3, fooled) * 20;
          if (!fakeCaught) base += 100;
        }
        const pts = applyPoints(room, p.id, base, rs);
        if (correctAns) p.stats.correct += 1;
        p.stats.answers += raw.trim() ? 1 : 0;
        commit({ playerId: p.id, answer: raw || '(no answer)', correct: correctAns, points: pts, basePoints: base, fakeRole: isFake ? 'fake' : 'real', votedFor: votes[p.id] || null, voteCount: voteCounts[p.id] || 0, fooled, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'santa-sack': {
      for (const p of actives) {
        const raw = String(rs.submissions[p.id]?.value ?? '');
        let correctAns = false;
        if (q.subtype === 'carol') correctAns = raw.trim() !== '' && !!matchAccepted(raw, q.accepted!);
        else correctAns = raw.trim() !== '' && normalizeAnswer(raw) === normalizeAnswer(q.answer!);
        const base = correctAns ? 100 : 0;
        const pts = applyPoints(room, p.id, base, rs);
        if (correctAns) p.stats.correct += 1;
        p.stats.answers += raw.trim() ? 1 : 0;
        commit({ playerId: p.id, answer: raw || '(no answer)', correct: correctAns, points: pts, basePoints: base, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'speed': {
      for (const p of actives) {
        const st = rs.speedState[p.id] || { correct: 0, wrong: 0, score: 0 };
        const pts = applyPoints(room, p.id, st.score, rs);
        p.stats.correct += st.correct;
        p.stats.answers += st.correct + st.wrong;
        commit({ playerId: p.id, answer: `${st.correct} correct · ${st.wrong} wrong`, correct: st.correct >= 3, points: pts, basePoints: st.score, speedCorrect: st.correct, speedWrong: st.wrong, elapsedMs: dur });
      }
      break;
    }
    case 'emoji-decoder': {
      for (const p of actives) {
        const raw = String(rs.submissions[p.id]?.value ?? '');
        const hit = raw.trim() ? matchAccepted(raw, q.accepted!) : null;
        const base = hit ? 60 + speedBonus(elapsedOf(p.id), dur) : 0;
        const pts = applyPoints(room, p.id, base, rs);
        if (hit) p.stats.correct += 1;
        p.stats.answers += raw.trim() ? 1 : 0;
        commit({ playerId: p.id, answer: raw, correct: !!hit, points: pts, basePoints: base, matched: hit, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'drawing-disaster': {
      const drawerId = rs.drawerId;
      const guessers = actives.filter((x) => x.id !== drawerId);
      let foundCount = 0;
      for (const p of actives) {
        if (p.id === drawerId) continue;
        const found = !!rs.drawFound[p.id];
        if (found) foundCount += 1;
        const frac = found ? clamp((rs.drawFoundAt[p.id] - m.roundStartedAt) / dur, 0, 1) : 1;
        const base = found ? Math.round(100 - frac * 60) : 0;
        const pts = applyPoints(room, p.id, base, rs);
        if (found) p.stats.correct += 1;
        p.stats.answers += (rs.drawGuesses?.[p.id]?.length || 0) > 0 ? 1 : 0;
        const winning = (rs.drawGuesses?.[p.id] || []).find((g: any) => g.correct);
        commit({ playerId: p.id, answer: winning?.text || '', correct: found, points: pts, basePoints: base, attempts: rs.drawGuesses?.[p.id]?.length || 0, elapsedMs: found ? rs.drawFoundAt[p.id] - m.roundStartedAt : dur, drew: false });
      }
      const drawer = room.players.get(drawerId);
      if (drawer && actives.some((x) => x.id === drawerId)) {
        const allFound = guessers.length > 0 && foundCount === guessers.length;
        const base = foundCount * 40 + (allFound ? 40 : 0);
        const pts = applyPoints(room, drawerId, base, rs);
        commit({ playerId: drawerId, answer: `Drew: ${q.answer}`, correct: foundCount > 0, points: pts, basePoints: base, elapsedMs: dur, drew: true });
      }
      break;
    }
    case 'story-builder': {
      const texts = new Map(actives.map((x) => [x.id, String(rs.submissions[x.id]?.value ?? '').trim()]));
      const seen = new Map<string, number>();
      for (const t of texts.values()) { const k = normalizeAnswer(t); if (k) seen.set(k, (seen.get(k) || 0) + 1); }
      for (const p of actives) {
        const raw = texts.get(p.id) || '';
        const words = raw.split(/\s+/).filter(Boolean).length;
        const dup = raw && (seen.get(normalizeAnswer(raw)) || 0) > 1;
        const base = words >= 3 ? (dup ? 20 : clamp(words * 6, 20, 100)) : 0;
        const pts = applyPoints(room, p.id, base, rs);
        if (base >= 60) p.stats.correct += 1;
        p.stats.answers += raw ? 1 : 0;
        commit({ playerId: p.id, answer: raw || '(blank page)', correct: base >= 60, points: pts, basePoints: base, elapsedMs: elapsedOf(p.id) });
      }
      break;
    }
    case 'boss-battle': {
      let damage = 0;
      for (const p of actives) {
        const raw = String(rs.submissions[p.id]?.value ?? '');
        const ok = raw !== '' && normalizeAnswer(raw) === normalizeAnswer(q.answer!);
        if (ok) damage += 25;
        const base = ok ? 100 : 0;
        const pts = applyPoints(room, p.id, base, rs);
        if (ok) p.stats.correct += 1;
        p.stats.answers += raw.trim() ? 1 : 0;
        commit({ playerId: p.id, answer: raw || '(no answer)', correct: ok, points: pts, basePoints: base, bossDamage: ok ? 25 : 0, elapsedMs: elapsedOf(p.id) });
      }
      rs.bossDamage = damage;
      break;
    }
    default: { // MCQ family: survival, odd-one, higher-lower, two-truths, reverse-trivia, secret-category, memory-mayhem, sound-detective
      for (const p of actives) {
        const raw = String(rs.submissions[p.id]?.value ?? '');
        let ok = false;
        if (q.mode === 'two-truths') ok = raw !== '' && normalizeAnswer(raw) === normalizeAnswer(q.answer!);
        else ok = raw !== '' && normalizeAnswer(raw) === normalizeAnswer(q.answer!);
        const base = ok ? 100 : 0;
        const practice = m.kind === 'survival' && p.eliminated;
        const pts = practice ? 0 : applyPoints(room, p.id, base, rs);
        if (m.kind === 'survival' && !practice) {
          if (!ok) {
            if (rs.shields[p.id]) { delete rs.shields[p.id]; }
            else { p.lives = Math.max(0, p.lives - 1); if (p.lives === 0) p.eliminated = true; }
          }
        } else if (m.kind === 'survival' && practice && ok) {
          p.stats.correct += 1;
        }
        if (ok && m.kind !== 'survival') p.stats.correct += 1;
        else if (ok && !practice && m.kind === 'survival') p.stats.correct += 1;
        p.stats.answers += raw.trim() ? 1 : 0;
        commit({ playerId: p.id, answer: raw || '(no answer)', correct: ok, points: pts, basePoints: base, practice, elapsedMs: elapsedOf(p.id) });
      }
    }
  }

  // ---- excitement systems: hot streak, steal, wager, santa gifts ----
  let revealSteal: any = null;
  let revealBoss: any = null;
  const comebackWinners: string[] = [];
  {
    const byId = new Map(entries.map((e: any) => [e.playerId, e]));
    const adjust = (pid: string, delta: number) => {
      const p = room.players.get(pid); const e = byId.get(pid);
      if (!p || p.isSpectator || p.eliminated) return;
      const before = p.score;
      p.score = Math.max(0, p.score + delta);
      const applied = p.score - before;
      if (e) { e.points += applied; e.basePoints = (e.basePoints || 0) + applied; }
      rs.lastDelta[pid] = (rs.lastDelta[pid] || 0) + applied;
    };
    const HOT_MODES = ['brain-bridge', 'survival', 'odd-one', 'higher-lower', 'two-truths'];
    if (HOT_MODES.includes(q.mode)) {
      for (const e of entries) {
        const p = room.players.get(e.playerId);
        if (!p || p.isSpectator || p.eliminated) continue;
        p.stats.streak = p.stats.streak || 0;
        if (e.correct) {
          p.stats.streak += 1;
          p.stats.bestStreak = Math.max(p.stats.bestStreak || 0, p.stats.streak);
          if (p.stats.streak >= 3) {
            p.stats.hotStreak = true;
            if (m.kind !== 'survival') { e.hotBonus = 25; adjust(p.id, 25); toastTo(room, p, '\uD83D\uDD25 Hot streak! +25', 'power'); }
          }
        } else { p.stats.streak = 0; p.stats.hotStreak = false; }
      }
    }
    if (q.mode === 'boss-battle') {
      const correctPlayers = entries.filter((e: any) => e.correct).map((e: any) => e.playerId);
      const need = Math.max(1, Math.ceil(actives.filter((x) => !x.isSpectator).length / 2));
      const defeated = correctPlayers.length >= need;
      if (defeated) for (const pid of correctPlayers) { const e = byId.get(pid); e.bossBonus = 50; adjust(pid, 50); }
      revealBoss = { damage: rs.bossDamage || 0, needed: need * 25, defeated, correctCount: correctPlayers.length };
    }
    if (room.settings.comebackEnabled && m.comeback) {
      for (const e of entries) {
        const acc = m.comeback[e.playerId];
        if (!acc || acc.roundIndex !== m.roundIndex) continue;
        m.comebackUsed = m.comebackUsed || {};
        if (!m.comebackUsed[e.playerId]) {
          m.comebackUsed[e.playerId] = true;
          if (e.correct && (e.basePoints || 0) >= 60) { e.comebackBonus = 100; adjust(e.playerId, 100); comebackWinners.push(e.playerId); toastTo(room, room.players.get(e.playerId)!, '\uD83D\uDD25 Comeback challenge smashed! +100 bonus', 'power'); }
        }
      }
    }
    if (room.settings.stealEnabled && m.stealBet && m.roundIndex === m.questions.length - 2) {
      const { bettorId, targetId } = m.stealBet;
      const bPts = byId.get(bettorId)?.points ?? 0;
      const tPts = byId.get(targetId)?.points ?? 0;
      const won = bPts > tPts;
      if (won) { adjust(bettorId, 50); adjust(targetId, -50); } else adjust(bettorId, -25);
      revealSteal = { bettorId, targetId, won, bettorPoints: bPts, targetPoints: tPts };
      m.stealBet = null;
    }
    if (room.settings.wagersEnabled && m.roundIndex === m.questions.length - 1 && m.wagers) {
      for (const [pid, stakeRaw] of Object.entries(m.wagers)) {
        const e = byId.get(pid); if (!e) continue;
        const stake = Math.max(0, Math.floor(Number(stakeRaw) || 0));
        if (!stake) continue;
        const delta = e.correct ? stake : -stake;
        e.wagerStake = stake; e.wagerDelta = delta;
        adjust(pid, delta);
      }
    }
    if (q.mode === 'santa-sack') {
      const isFinal = m.roundIndex === m.questions.length - 1;
      for (const e of entries) {
        const p = room.players.get(e.playerId); if (!p) continue;
        if (!isFinal) {
          if (!e.correct) { e.gift = 'coal'; continue; }
          const roll = Math.random();
          if (roll < 0.5) {
            e.gift = 'double'; e.giftPoints = 100;
            adjust(p.id, 100);
            toastTo(room, p, '\uD83C\uDF81 Santa gift: +100 bonus points!', 'power');
          } else if (roll < 0.8) {
            const rivals = actives.filter((x) => x.id !== p.id && !x.isBot);
            const pool2 = rivals.length ? rivals : actives.filter((x) => x.id !== p.id);
            const rival = pool2.length ? pool2[Math.floor(Math.random() * pool2.length)] : null;
            e.gift = 'freeze'; e.giftTo = rival?.id ?? null;
            if (rival) {
              rival.frozenUntil = now() + 3000;
              toastTo(room, rival, '\u2744 Santa froze you solid for 3s!', 'bad');
              toastTo(room, p, `\uD83C\uDF81 You froze ${rival.name} for 3s!`, 'power');
            }
          } else {
            e.gift = 'coal';
            toastTo(room, p, '\uD83C\uDF81 A lump of coal. Better luck next round!', 'info');
          }
        } else {
          const pickRec = rs.giftPicks?.[p.id];
          if (e.correct && pickRec) {
            const target = room.players.get(pickRec.targetId);
            if (target && target.id !== p.id) {
              if (pickRec.action === 'give') {
                const amount = e.points * 2;
                e.gift = 'give'; e.giftTo = target.id; e.giftPoints = amount;
                adjust(target.id, amount);
              } else {
                // OFFBEAT 2.0 cheer gift: celebrates a rival, takes nothing away.
                e.gift = 'cheer'; e.giftTo = target.id; e.giftPoints = 50;
                adjust(target.id, 50); adjust(p.id, 25);
              }
            }
          } else if (pickRec) e.gift = 'none';
        }
      }
    }
  }

  // earn power-ups for strong rounds (>=80)
  if (room.settings.powerupsEnabled) {
    const kinds = ['double', 'hint', 'extra-time', 'shield', 'second-chance', 'swap'];
    for (const e of entries) {
      const p = room.players.get(e.playerId);
      if (p && !p.isBot && e.basePoints >= 80 && p.score >= 0) {
        const kind = pick(kinds);
        p.powerups[kind] = Math.min(2, (p.powerups[kind] || 0) + 1);
        toastTo(room, p, `Power-up earned: ${kindLabel(kind)}`, 'power');
      }
    }
  }

  const reveal: any = {
    entries,
    explanation: q.why || 'Here is what happened.',
    correctDisplay: correctDisplay(q),
  };
  if (q.mode === 'estimate') { reveal.truth = q.numericAnswer; reveal.truthUnit = q.unit; reveal.isYear = q.isYear; }
  if (q.mode === 'timeline') reveal.correctOrder = q.events!.map((e) => ({ event: e.event, year: e.year }));
  if (q.mode === 'bluff') reveal.placards = rs.placards.map((pl: any) => ({ id: pl.id, text: pl.text, authorId: pl.authorId, isCorrect: pl.isCorrect }));
  if (q.mode === 'who-knows') reveal.featuredAnswer = rs.featuredAnswer ? String(rs.featuredAnswer.value ?? '') : '';
  if (q.mode === 'chain') reveal.chainFinal = rs.chain;
  if (revealSteal) reveal.steal = revealSteal;
  if (revealBoss) reveal.boss = revealBoss;
  if (comebackWinners.length) reveal.comeback = comebackWinners;
  if (q.mode === 'fake-friend') {
    reveal.fakeId = rs.fakeId;
    reveal.votes = {};
    for (const [vid, v] of Object.entries(rs.votes || {})) reveal.votes[vid] = (v as any).targetId;
    const vc2: Record<string, number> = {};
    for (const t of Object.values(reveal.votes)) vc2[t as string] = (vc2[t as string] || 0) + 1;
    const top2 = Object.entries(vc2).sort((a, b) => b[1] - a[1])[0];
    reveal.fakeCaught = !!top2 && top2[0] === rs.fakeId;
  }
  if (q.mode === 'odd-mind') {
    reveal.groups = {};
    for (const e of entries) if (e.canonical) reveal.groups[canonicalize(e.canonical)] = (reveal.groups[canonicalize(e.canonical)] || 0) + 1;
  }
  rs.reveal = reveal;

  m.history.push({
    roundIndex: m.roundIndex, mode: q.mode, prompt: q.prompt, category: q.category,
    explanation: reveal.explanation, correctDisplay: reveal.correctDisplay,
    truth: reveal.truth, truthUnit: reveal.truthUnit, isYear: reveal.isYear,
    correctOrder: reveal.correctOrder, featuredAnswer: reveal.featuredAnswer,
    chainFinal: reveal.chainFinal,
    steal: reveal.steal, fakeId: reveal.fakeId, votes: reveal.votes, fakeCaught: reveal.fakeCaught,
    entries: entries.map((e) => ({
      playerId: e.playerId, name: e.name, characterId: e.characterId, isBot: e.isBot,
      answer: e.answer, correct: e.correct, points: e.points, basePoints: e.basePoints,
      canonical: e.canonical, groupSize: e.groupSize, guess: e.guess, matched: e.matched,
      cells: e.cells, words: e.words, attempts: e.attempts, practice: e.practice,
      featured: e.featured, bluffText: e.bluffText, pickedId: e.pickedId, foolingBonus: e.foolingBonus,
      positionsCorrect: e.positionsCorrect, elapsedMs: e.elapsedMs, speedCorrect: e.speedCorrect,
      gift: e.gift, giftPoints: e.giftPoints, giftTo: e.giftTo, hotBonus: e.hotBonus,
      wagerStake: e.wagerStake, wagerDelta: e.wagerDelta, fakeRole: e.fakeRole, votedFor: e.votedFor, fooled: e.fooled,
      bossBonus: e.bossBonus, bossDamage: e.bossDamage, comebackBonus: e.comebackBonus, drew: e.drew,
    })),
  });
}

function correctDisplay(q: Question): string {
  switch (q.mode) {
    case 'estimate': return `${q.numericAnswer} ${q.unit || ''}`.trim();
    case 'brain-bridge': return q.accepted![0];
    case 'bluff': return q.answer || q.accepted![0];
    case 'pixel': return q.answer || q.accepted![0];
    case 'odd-mind': return `Any valid ${q.category.toLowerCase()} starting with ${q.letter}`;
    case 'category-chaos': return `All five categories needed a “${q.letter}” answer`;
    case 'chain': return 'Keep the chain alive as long as possible';
    case 'who-knows': return 'Match the featured player';
    case 'timeline': return q.events!.map((e) => `${e.year} · ${e.event}`).join(' → ');
    case 'higher-lower': return q.pair ? `${q.pair.aValue} ${q.pair.unit} vs ${q.pair.bValue} ${q.pair.unit} — ${q.answer}` : '';
    case 'emoji-decoder': return q.accepted![0];
    case 'drawing-disaster': return q.answer || '';
    case 'story-builder': return 'One ridiculous collaborative story';
    case 'boss-battle': return q.answer || '';
    case 'fake-friend': return q.answer || '';
    case 'santa-sack': return q.subtype === 'carol' ? `\u201C${q.answer}\u201D` : (q.answer || '');
    default: return q.answer || '';
  }
}

function kindLabel(kind: string): string {
  return ({ double: 'Double Points', hint: 'Hint', 'extra-time': 'Extra Time', shield: 'Shield', 'second-chance': 'Second Chance', swap: 'Swap' } as any)[kind] || kind;
}

function endRound(room: Room) {
  const m = room.match; const rs = m.round;
  if (!m || !rs || rs.ended || room.status !== 'playing') return;
  rs.ended = true;
  if (m.roundTimer) clearTimeout(m.roundTimer);
  if (m.earlyTimer) clearTimeout(m.earlyTimer);
  scoreRound(room);
  m.phase = 'reveal';
  m.phaseEndsAt = now() + 7000;
  broadcast(room);
  const revealMs = rs.mode === 'chain' || rs.mode === 'bluff' || rs.mode === 'fake-friend' || rs.mode === 'santa-sack' ? 9000 : 7000;
  later(room, revealMs, () => {
    if (room.status !== 'playing') return;
    m.phase = 'leaderboard';
    m.phaseEndsAt = now() + 3800;
    broadcast(room);
    later(room, 3800, () => advanceAfterLeaderboard(room));
  });
}

function advanceAfterLeaderboard(room: Room) {
  const m = room.match;
  if (!m || room.status !== 'playing') return;
  if (m.kind === 'survival') {
    const alive = activePlayers(room).filter((p) => !p.eliminated);
    if (alive.length <= 1) return finishMatch(room);
    if (m.roundIndex + 1 >= m.questions.length) {
      // sudden-death tiebreak if tied on lives at the top
      const sorted = [...alive].sort((a, b) => b.lives - a.lives || b.score - a.score);
      const top = sorted[0];
      const tied = sorted.filter((p) => p.lives === top.lives && p.score === top.score);
      if (tied.length > 1 && m.tiebreaksUsed < 3) {
        m.tiebreaksUsed += 1;
        const rng = makeRng(hashString('tie' + now()));
        m.questions.push(buildQuestion('survival', rng, { difficulty: 3 }));
        toastAll(room, 'Sudden death! One question decides it.', 'power');
        return startRound(room);
      }
      return finishMatch(room);
    }
    return startRound(room);
  }
  if (m.roundIndex + 1 >= m.questions.length) return finishMatch(room);
  startRound(room);
}

function computeAwards(room: Room): any[] {
  const m = room.match;
  const awards: any[] = [];
  const nameOf = (pid: string) => room.players.get(pid)?.name || 'Someone';
  let fastestWrong: any = null; let slowestCorrect: any = null;
  const copyCount = new Map<string, number>();
  for (const h of m.history || []) {
    const seen = new Map<string, string>();
    for (const e of h.entries || []) {
      if (!e.correct && e.elapsedMs && e.elapsedMs > 0 && (!fastestWrong || e.elapsedMs < fastestWrong.elapsedMs)) fastestWrong = e;
      if (e.correct && e.elapsedMs && (!slowestCorrect || e.elapsedMs > slowestCorrect.elapsedMs)) slowestCorrect = e;
      if (e.canonical) {
        const key = String(e.canonical).toLowerCase();
        if (seen.has(key) && seen.get(key) !== e.playerId) copyCount.set(e.playerId, (copyCount.get(e.playerId) || 0) + 1);
        seen.set(key, e.playerId);
      }
    }
  }
  const push = (title: string, playerId: string | null, text: string) => { if (playerId) awards.push({ title, playerId, name: nameOf(playerId), text }); };
  if (fastestWrong) push('Confidently Wrong', fastestWrong.playerId, `Wrong in ${(fastestWrong.elapsedMs / 1000).toFixed(1)}s flat. Zero hesitation.`);
  if (slowestCorrect) push('Last-Minute Larry', slowestCorrect.playerId, `Nailed it with ${(slowestCorrect.elapsedMs / 1000).toFixed(0)}s of pure suspense.`);
  let copycat: [string, number] | null = null;
  for (const [pid, n] of copyCount) if (!copycat || n > copycat[1]) copycat = [pid, n];
  if (copycat && copycat[1] >= 1) push('Copycat', copycat[0], `Matched someone else\u2019s answer ${copycat[1]}\u00D7. Great minds... sure.`);
  const humans = [...room.players.values()].filter((x) => !x.isBot && !x.isSpectator);
  if (humans.length >= 2) {
    const quiet = [...humans].sort((a, b) => (a.stats.answers || 0) - (b.stats.answers || 0))[0];
    push('Certified Ghost', quiet.id, `Only ${quiet.stats.answers || 0} answers all match. Spooky.`);
    const hot = [...humans].sort((a, b) => (b.stats.bestStreak || 0) - (a.stats.bestStreak || 0))[0];
    if ((hot.stats.bestStreak || 0) >= 3) push('Hot Hand', hot.id, `${hot.stats.bestStreak} correct in a row. On fire!`);
  }
  return awards;
}

function finishMatch(room: Room) {
  const m = room.match;
  room.status = 'finished';
  gamesPlayed += 1;
  clearRoomTimers(room);
  const standings = [...room.players.values()]
    .map((p) => ({ id: p.id, name: p.name, characterId: p.characterId, color: p.color, isBot: p.isBot, isSpectator: p.isSpectator, score: p.score, lives: p.lives, eliminated: p.eliminated, team: p.team ?? null, stats: { ...p.stats } }))
    .sort((a, b) => (b.eliminated === a.eliminated ? b.score - a.score : a.eliminated ? 1 : -1) || b.lives - a.lives);
  const contenders = standings.filter((s) => !s.isSpectator);
  const topScore = contenders[0]?.score ?? 0;
  // adaptive difficulty for the next match in this room
  {
    const hs = [...room.players.values()].filter((x) => !x.isBot && !x.isSpectator && (x.stats.answers || 0) >= 2);
    if (hs.length) {
      const avg = hs.reduce((sum, x) => sum + (x.stats.correct / Math.max(1, x.stats.answers)), 0) / hs.length;
      room.adaptiveLevel = avg >= 0.75 ? 1 : avg <= 0.4 ? -1 : 0;
    }
  }
  const teamTotals: Record<string, number> = {};
  if (room.settings.teamsEnabled) for (const s2 of standings) if (!s2.isSpectator && s2.team != null) teamTotals[String(s2.team)] = (teamTotals[String(s2.team)] || 0) + s2.score;
  m.results = {
    standings,
    teams: room.settings.teamsEnabled ? { totals: teamTotals, teamSize: room.settings.teamSize } : null,
    winners: contenders.filter((s) => s.score === topScore && !s.eliminated).map((s) => s.id),
    kind: m.kind, mode: room.settings.mode, roundsPlayed: m.history.length,
    daily: room.settings.daily, practiceBots: bots(room).length > 0,
    history: m.history,
    awards: computeAwards(room),
  };
  m.phase = 'leaderboard';
  broadcast(room);
}

// ---------------------------------------------------------------- bots (solo practice only, clearly labelled)
function botDelay() { return 2500 + Math.random() * 5000; }

function botGuessFor(room: Room, m: any, p: Player, q: Question, rs: any): any {
  const rng = Math.random;
  const easy = (room.settings as any).botSkill === 'easy';
  const skill = easy ? 0.38 : 0.65;
  switch (q.mode) {
    case 'odd-mind': {
      const valid = q.valid!;
      return rng() < 0.5 ? valid[Math.floor(rng() * Math.min(5, valid.length))] : valid[Math.floor(rng() * valid.length)];
    }
    case 'brain-bridge':
      return rng() < skill ? pick(q.accepted!) : pick(['Banana', 'Mirror', 'Window', 'Pizza', 'Guitar']);
    case 'estimate': {
      const factor = easy ? 0.45 + rng() * 1.25 : 0.65 + rng() * 0.8;
      return Math.round(q.numericAnswer! * factor * 100) / 100;
    }
    case 'bluff':
      return rs.stage === 'bluff'
        ? pick(BLUFFS.map((b) => b.correct).filter((c) => c !== q.answer))
        : (rs.placards.find((pl: any) => pl.isCorrect && rng() < skill) || pick(rs.placards.filter((pl: any) => pl.authorId !== p.id)))?.id;
    case 'category-chaos': {
      const out: any = {};
      for (const cat of q.categories!) {
        const bank = q.validByCategory![cat];
        out[cat] = rng() < 0.82 && bank.length ? pick(bank) : (q.letter + 'thing');
      }
      return out;
    }
    case 'chain': {
      const bank = q.valid!;
      const options = bank.filter((w) => w.toUpperCase().startsWith(rs.nextLetter) && !rs.chainUsed.has(normalizeAnswer(w)));
      return options.length ? pick(options) : null;
    }
    case 'who-knows':
      return rs.stage === 'featured' ? pick(q.choices!) : (rng() < 0.5 ? String(rs.featuredAnswer?.value ?? pick(q.choices!)) : pick(q.choices!));
    case 'pixel':
      return rng() < 0.55 ? q.answer! : pick(['Banana', 'Rocket', 'Castle', 'Whale', 'Camera']);
    case 'timeline': {
      const correct = q.events!.map((e) => e.event);
      const arr = [...correct];
      const swaps = Math.floor(rng() * 3);
      for (let i = 0; i < swaps; i++) { const a = Math.floor(rng() * 4), b = Math.floor(rng() * 4); [arr[a], arr[b]] = [arr[b], arr[a]]; }
      return arr;
    }
    case 'speed': {
      const st = rs.speedState[p.id];
      if (!st || st.done) return null;
      return rng() < 0.7 ? st.current.answer : pick(st.current.options.filter((o: string) => o !== st.current.answer));
    }
    case 'fake-friend':
      return rng() < 0.65 ? q.answer! : pick((q.options || []).filter((o: string) => o !== q.answer));
    case 'santa-sack': {
      if (q.subtype === 'carol') return rng() < 0.55 ? q.answer! : pick(['Jingle Bells', 'Silent Night']);
      return rng() < 0.6 ? q.answer! : pick((q.options || []).filter((o: string) => o !== q.answer));
    }
    case 'emoji-decoder':
      return rng() < skill ? pick(q.accepted!) : pick(['Movie night', 'Pizza party', 'Beach day']);
    case 'drawing-disaster':
      if (p.id === rs.drawerId) return null;
      return rng() < skill ? q.answer! : pick(['Rocket', 'Banana', 'House', 'Cat', 'Sun']);
    case 'story-builder':
      return pick([
        'Then the penguin ordered tea and everyone applauded politely.',
        'Suddenly a talking mango rolled in and changed everything.',
        'Nobody expected the vending machine to start telling jokes.',
        'It turned out the Moon had been watching all along, quietly judging.',
        'With that, the whole village packed sandwiches and followed along.',
      ]);
    default: // MCQ family
      return rng() < skill ? q.answer! : pick((q.options || q.statements || []).filter((o: string) => o !== q.answer));
  }
}

function scheduleBots(room: Room) {
  const m = room.match;
  if (!m) return;
  const q: Question = m.question; const rs = m.round;
  const botPlayers = bots(room).filter((b) => !b.eliminated);
  for (const bot of botPlayers) {
    const submitOnce = () => {
      if (room.status !== 'playing' || room.match !== m || m.round !== rs || rs.ended) return;
      if (m.phase !== 'question') return;
      if (q.mode === 'chain') {
        const guess = botGuessFor(room, m, bot, q, rs);
        if (guess) handleSubmission(room, bot, guess, true);
        if (room.match === m && !rs.ended) later(room, 5000 + Math.random() * 6000, submitOnce);
        return;
      }
      if (q.mode === 'speed') {
        const st = rs.speedState[bot.id];
        if (!st || st.done) return;
        const guess = botGuessFor(room, m, bot, q, rs);
        if (guess != null) handleSubmission(room, bot, guess, true);
        if (room.match === m && !rs.ended) later(room, 2800 + Math.random() * 3200, submitOnce);
        return;
      }
      if (q.mode === 'pixel') {
        const guess = botGuessFor(room, m, bot, q, rs);
        if (guess) handleSubmission(room, bot, guess, true);
        return;
      }
      if (q.mode === 'drawing-disaster' && bot.id === rs.drawerId) return;
      if (m.paused) return;
      if (answeredNow(room, bot.id)) return;
      const guess = botGuessFor(room, m, bot, q, rs);
      if (guess != null) handleSubmission(room, bot, guess, true);
    };
    later(room, botDelay() + (q.mode === 'pixel' ? 6000 : 0), submitOnce);
    if (q.mode === 'pixel' || q.mode === 'drawing-disaster') later(room, botDelay() + 12000, submitOnce);
  }
}

// ---------------------------------------------------------------- submissions
function handleSubmission(room: Room, player: Player, rawAnswer: any, isBot = false): { ok: boolean; error?: string } {
  const m = room.match;
  if (!m || room.status !== 'playing' || m.phase !== 'question') return { ok: false, error: 'Round is not accepting answers.' };
  const rs = m.round; const q: Question = m.question;
  if (player.isSpectator) return { ok: false, error: 'Spectators watch this round.' };
  if (((player as any).frozenUntil || 0) > now()) return { ok: false, error: 'Frozen solid by Santa! \u2744' };
  if (m.paused) return { ok: false, error: 'Match paused by the host. Hold tight!' };
  const at = now();

  const already = (key: string) => !!rs[key]?.[player.id];
  const lockGeneric = (value: any) => { rs.submissions[player.id] = { value, at }; };

  switch (q.mode) {
    case 'chain': {
      const word = cleanText(rawAnswer, 40);
      if (!word) return { ok: false, error: 'Type a word.' };
      const canon = matchBank(word, q.valid!);
      if (!canon) return { ok: false, error: `“${word}” is not a valid ${q.category.toLowerCase()} in the bank.` };
      if (!canon.toUpperCase().startsWith(rs.nextLetter)) return { ok: false, error: `Must start with ${rs.nextLetter}.` };
      if (rs.chainUsed.has(normalizeAnswer(canon))) return { ok: false, error: 'Already used in this chain.' };
      rs.chain.push(canon);
      rs.chainUsed.add(normalizeAnswer(canon));
      (rs.chainByPlayer[player.id] ||= []).push(canon);
      rs.nextLetter = canon.slice(-1).toUpperCase();
      // dead chain?
      const aliveNext = q.valid!.some((w) => w.toUpperCase().startsWith(rs.nextLetter) && !rs.chainUsed.has(normalizeAnswer(w)));
      broadcast(room);
      if (!aliveNext) later(room, 1200, () => endRound(room));
      return { ok: true };
    }
    case 'pixel': {
      if (rs.pixelFound[player.id]) return { ok: false, error: 'You already found it!' };
      if ((rs.pixelAttempts[player.id] ?? 0) >= 4) return { ok: false, error: 'Out of guesses.' };
      const text = cleanText(rawAnswer, 60);
      rs.pixelGuesses ||= {};
      (rs.pixelGuesses[player.id] ||= []);
      const hit = text.trim() ? matchAccepted(text, q.accepted!) : null;
      rs.pixelAttempts[player.id] = (rs.pixelAttempts[player.id] ?? 0) + 1;
      rs.pixelGuesses[player.id].push({ text, correct: !!hit, at });
      if (hit) {
        rs.pixelFound[player.id] = true;
        rs.pixelFoundAt[player.id] = at;
        toastTo(room, player, 'Found it!', 'good');
        broadcast(room);
        maybeFinishStageEarly(room);
        return { ok: true };
      }
      toastTo(room, player, `Not ${text ? `“${text}”` : 'that'} — ${Math.max(0, 4 - rs.pixelAttempts[player.id])} guesses left.`, 'bad');
      broadcast(room);
      return { ok: true };
    }
    case 'bluff': {
      if (rs.stage === 'bluff') {
        if (already('bluffs')) return { ok: false, error: 'Bluff locked. Use Second Chance to change it.' };
        const text = cleanText(rawAnswer, 80);
        if (text.length < 2) return { ok: false, error: 'Your bluff needs a little more substance.' };
        if (matchAccepted(text, [q.answer || q.accepted![0]])) return { ok: false, error: 'That is actually the correct answer — try a believable lie instead.' };
        if (Object.entries(rs.bluffs).some(([pid, t]) => pid !== player.id && normalizeAnswer(t) === normalizeAnswer(text))) {
          return { ok: false, error: 'Someone already used that bluff. Invent another.' };
        }
        rs.bluffs[player.id] = text;
      } else {
        if (already('picks')) return { ok: false, error: 'Pick locked. Use Second Chance to change it.' };
        const placard = rs.placards.find((pl: any) => pl.id === String(rawAnswer));
        if (!placard) return { ok: false, error: 'That placard is gone.' };
        if (placard.authorId === player.id) return { ok: false, error: 'You cannot pick your own bluff.' };
        rs.picks[player.id] = placard.id;
      }
      broadcast(room);
      maybeFinishStageEarly(room);
      return { ok: true };
    }
    case 'who-knows': {
      if (rs.stage === 'featured') {
        if (player.id !== rs.featuredId) return { ok: false, error: 'Only the featured player answers this part.' };
        if (rs.featuredAnswer) return { ok: false, error: 'Answer locked.' };
        rs.featuredAnswer = { value: cleanText(rawAnswer, 120), at };
      } else {
        if (player.id === rs.featuredId) return { ok: false, error: 'Sit tight — everyone else is predicting you.' };
        if (already('predictions')) return { ok: false, error: 'Prediction locked.' };
        rs.predictions[player.id] = { value: cleanText(rawAnswer, 120), at };
      }
      broadcast(room);
      maybeFinishStageEarly(room);
      return { ok: true };
    }
    case 'speed': {
      const st = rs.speedState[player.id];
      if (!st || st.done) return { ok: false, error: 'Speed round finished for you.' };
      const picked = String(rawAnswer ?? '');
      const isCorrect = normalizeAnswer(picked) === normalizeAnswer(st.current.answer);
      const spent = at - st.currentAt;
      if (isCorrect) {
        st.correct += 1;
        st.score += 100 + speedBonus(spent, 10000);
      } else st.wrong += 1;
      st.index += 1;
      if (st.index >= 8) { st.done = true; }
      else { st.current = buildQuestion('speed', Math.random, {}); st.currentAt = at; }
      broadcast(room);
      return { ok: true };
    }
    case 'drawing-disaster': {
      if (player.id === rs.drawerId) return { ok: true };
      if (rs.drawFound[player.id]) return { ok: false, error: 'You already cracked it!' };
      const text = cleanText(rawAnswer, 60);
      rs.drawGuesses ||= {};
      (rs.drawGuesses[player.id] ||= []);
      if (rs.drawGuesses[player.id].length >= 8) return { ok: false, error: 'Out of swings — watch the canvas!' };
      const hit = text.trim() ? matchAccepted(text, q.accepted!) : null;
      rs.drawGuesses[player.id].push({ text, correct: !!hit, at });
      if (hit) {
        rs.drawFound[player.id] = true;
        rs.drawFoundAt[player.id] = at;
        toastTo(room, player, 'Cracked it! \uD83C\uDFA8', 'good');
        broadcast(room);
        maybeFinishStageEarly(room);
        return { ok: true };
      }
      toastTo(room, player, `Not ${text ? `\u201c${text}\u201d` : 'that'} \u2014 keep looking at the drawing!`, 'bad');
      broadcast(room);
      return { ok: true };
    }
    case 'category-chaos': {
      if (already('submissions')) return { ok: false, error: 'Sheet locked. Use Second Chance to rewrite.' };
      const ans = (rawAnswer && typeof rawAnswer === 'object') ? rawAnswer : {};
      const out: any = {};
      for (const cat of q.categories!) out[cat] = cleanText(ans[cat], 40);
      lockGeneric(out);
      break;
    }
    case 'timeline': {
      if (already('submissions')) return { ok: false, error: 'Order locked. Use Second Chance to rearrange.' };
      const order = Array.isArray(rawAnswer) ? rawAnswer.map((x) => cleanText(x, 90)) : [];
      const validSet = new Set(q.events!.map((e) => e.event));
      if (order.length !== validSet.size || order.some((x) => !validSet.has(x)) || new Set(order).size !== order.length) {
        return { ok: false, error: 'Order every ticket exactly once.' };
      }
      lockGeneric(order);
      break;
    }
    case 'fake-friend': {
      if (rs.stage === 'vote') {
        if (already('votes')) return { ok: false, error: 'Vote locked.' };
        const targetId = String(rawAnswer ?? '');
        const target = room.players.get(targetId);
        if (!target || target.id === player.id || target.isSpectator) return { ok: false, error: 'Vote for another player.' };
        rs.votes[player.id] = { targetId, at };
        if (!isBot) toastTo(room, player, 'Vote cast.', 'good');
        broadcast(room);
        maybeFinishStageEarly(room);
        return { ok: true };
      }
      if (already('submissions')) return { ok: false, error: 'Answer locked.' };
      lockGeneric(typeof rawAnswer === 'object' ? cleanText(rawAnswer?.value ?? '', 120) : cleanText(rawAnswer, 120));
      break;
    }
    case 'santa-sack': {
      if (rs.stage === 'gift') {
        if (already('giftPicks')) return { ok: false, error: 'Gift choice locked.' };
        const action = rawAnswer && typeof rawAnswer === 'object' ? String(rawAnswer.action || '') : '';
        const targetId = rawAnswer && typeof rawAnswer === 'object' ? String(rawAnswer.targetId || '') : '';
        if (action !== 'give' && action !== 'steal' && action !== 'cheer') return { ok: false, error: 'Pick GIVE or CHEER.' };
        const target = room.players.get(targetId);
        if (!target || target.id === player.id || target.isSpectator) return { ok: false, error: 'Pick another player.' };
        rs.giftPicks[player.id] = { action, targetId, at };
        broadcast(room);
        maybeFinishStageEarly(room);
        return { ok: true };
      }
      if (already('submissions')) return { ok: false, error: 'Answer locked.' };
      lockGeneric(typeof rawAnswer === 'object' ? cleanText(rawAnswer?.value ?? '', 120) : cleanText(rawAnswer, 120));
      break;
    }
    default: {
      if (already('submissions')) return { ok: false, error: 'Answer locked. Use Second Chance to change it.' };
      const value = typeof rawAnswer === 'object' ? cleanText(rawAnswer?.value ?? rawAnswer?.text ?? '', 120) : (q.mode === 'estimate' ? Number(rawAnswer) : cleanText(rawAnswer, 120));
      lockGeneric(value);
    }
  }
  if (!isBot) toastTo(room, player, 'Locked in.', 'good');
  broadcast(room);
  maybeFinishStageEarly(room);
  return { ok: true };
}

// ---------------------------------------------------------------- power-ups
function usePowerup(room: Room, player: Player, kind: string): { ok: boolean; error?: string } {
  const m = room.match;
  if (!room.settings.powerupsEnabled) return { ok: false, error: 'Power-ups are off in this room.' };
  if ((player.powerups[kind] ?? 0) <= 0) return { ok: false, error: `No ${kindLabel(kind)} left.` };
  if (!m || room.status !== 'playing') return { ok: false, error: 'Power-ups work during a match.' };
  const rs = m.round; const q: Question = m.question;

  switch (kind) {
    case 'double': {
      if (m.phase !== 'question') return { ok: false, error: 'Double Points must be armed during the round.' };
      if (rs.doubleUsed[player.id]) return { ok: false, error: 'Double Points already armed this round.' };
      player.powerups.double -= 1; rs.doubleUsed[player.id] = true;
      toastTo(room, player, 'Double Points armed — next positive score doubles!', 'power');
      break;
    }
    case 'hint': {
      if (!q.hint) return { ok: false, error: 'No hint for this question.' };
      if (rs.hintsGiven[player.id]) return { ok: false, error: 'Hint already revealed.' };
      player.powerups.hint -= 1; rs.hintsGiven[player.id] = true;
      toastTo(room, player, `Hint: ${q.hint}`, 'power');
      break;
    }
    case 'extra-time': {
      if (m.phase !== 'question') return { ok: false, error: 'Extra Time works while the clock runs.' };
      if (rs.extraTimeUsed?.[player.id]) return { ok: false, error: 'Extra Time already used this round.' };
      player.powerups['extra-time'] -= 1;
      (rs.extraTimeUsed ||= {})[player.id] = true;
      const add = 5000;
      m.durationMs += add; m.phaseEndsAt += add;
      const remaining = Math.max(400, m.phaseEndsAt - now());
      scheduleStageEnd(room, remaining);
      toastAll(room, `${player.name} bought the round 5 more seconds!`, 'power');
      break;
    }
    case 'shield': {
      if (rs.shields[player.id]) return { ok: false, error: 'Shield already up.' };
      player.powerups.shield -= 1; rs.shields[player.id] = true;
      toastTo(room, player, 'Shield up — one penalty blocked this round (Survival).', 'power');
      break;
    }
    case 'second-chance': {
      const locked = (rs.mode === 'bluff' && rs.stage === 'bluff' && rs.bluffs[player.id])
        || (rs.mode === 'bluff' && rs.stage === 'pick' && rs.picks[player.id])
        || (rs.mode === 'who-knows' && rs.stage === 'predict' && rs.predictions[player.id])
        || (!['chain', 'pixel', 'speed', 'bluff', 'who-knows'].includes(rs.mode) && rs.submissions[player.id]);
      if (!locked) return { ok: false, error: 'Nothing locked to redo yet.' };
      if (rs.secondChanceUsed[player.id]) return { ok: false, error: 'Second Chance already spent this round.' };
      player.powerups['second-chance'] -= 1; rs.secondChanceUsed[player.id] = true;
      if (rs.mode === 'bluff') (rs.stage === 'bluff' ? delete rs.bluffs[player.id] : delete rs.picks[player.id]);
      else if (rs.mode === 'who-knows') delete rs.predictions[player.id];
      else delete rs.submissions[player.id];
      toastTo(room, player, 'Second Chance: your answer is unlocked. Go again!', 'power');
      break;
    }
    case 'swap': {
      if (m.phase === 'reveal') return { ok: false, error: 'Too late to swap.' };
      const anySubmitted = Object.keys(rs.submissions).length || Object.keys(rs.bluffs).length;
      if (anySubmitted) return { ok: false, error: 'Swap works before anyone answers.' };
      player.powerups.swap -= 1;
      const rng = makeRng(hashString('swap' + now() + player.id));
      const freshQ = buildQuestion(q.mode === 'speed' ? 'speed' : q.mode, rng, {});
      m.question = freshQ;
      m.round = newRoundState(freshQ);
      if (freshQ.mode === 'who-knows') {
        const c = activePlayers(room).filter((p) => !p.eliminated);
        m.round.featuredId = c[m.featuredRotation % Math.max(1, c.length)]?.id ?? null;
        m.featuredRotation += 1;
      }
      if (freshQ.mode === 'speed') {
        for (const p of activePlayers(room)) {
          m.round.speedState[p.id] = { index: 0, correct: 0, wrong: 0, score: 0, current: buildQuestion('speed', rng, {}), currentAt: now(), done: false };
        }
      }
      m.phase = 'mode-intro'; m.phaseEndsAt = now() + 1800;
      m.durationMs = modeDuration(room, freshQ);
      later(room, 1800, () => activateQuestion(room));
      toastAll(room, `${player.name} swapped the question!`, 'power');
      break;
    }
    default:
      return { ok: false, error: 'Unknown power-up.' };
  }
  broadcast(room);
  return { ok: true };
}

// ---------------------------------------------------------------- room ops
function migrateHost(room: Room) {
  const host = room.players.get(room.hostId);
  if (host && host.connected) return;
  const next = [...room.players.values()].find((p) => p.connected && !p.isSpectator)
    || [...room.players.values()].find((p) => p.connected);
  if (next) {
    room.hostId = next.id;
    toastAll(room, `${next.name} is now the host.`, 'info');
  }
}

function removePlayer(room: Room, player: Player, reason: string) {
  if (player.graceTimer) clearTimeout(player.graceTimer);
  room.players.delete(player.id);
  if (player.socketId) { io.to(player.socketId).emit('room:removed', { reason }); io.sockets.sockets.get(player.socketId)?.leave(room.code); }
  if (room.hostId === player.id) migrateHost(room);
  if (![...room.players.values()].some((p) => p.connected)) {
    room.emptyTimer = setTimeout(() => { clearRoomTimers(room); rooms.delete(room.code); }, 90000);
  }
  broadcast(room);
  maybeFinishStageEarly(room);
}

function attachSocket(room: Room, player: Player, socket: any) {
  // duplicate-session prevention: kick the old socket for this player
  if (player.socketId && player.socketId !== socket.id) {
    const old = io.sockets.sockets.get(player.socketId);
    if (old) { old.emit('room:toast', { text: 'You reconnected in another tab/window — this session ended.', kind: 'bad' }); old.disconnect(true); }
  }
  if (player.graceTimer) { clearTimeout(player.graceTimer); player.graceTimer = null; }
  if (room.emptyTimer) { clearTimeout(room.emptyTimer); room.emptyTimer = null; }
  player.socketId = socket.id;
  player.connected = true;
  socket.join(room.code);
  socket.data.roomCode = room.code;
  socket.data.playerId = player.id;
  touch(room);
  broadcast(room);
}

function addPracticeBots(room: Room, count: number) {
  const names = ['Professor Pebble', 'Captain Chaos', 'Mindy', 'Echo', 'Brackets'];
  const current = bots(room).length;
  for (let i = 0; i < count; i++) {
    const idx = current + i;
    const b = makePlayer({ name: names[idx % names.length] + (idx >= names.length ? ` ${Math.floor(idx / names.length) + 1}` : ''), characterId: (idx * 3 + 2) % 16, color: ['#244BFF', '#52B86A', '#FF91B8', '#FFDA45', '#F33B24'][idx % 5] }, true);
    b.id = 'bot-' + uid(6);
    room.players.set(b.id, b);
  }
}

// ---------------------------------------------------------------- socket API
io.on('connection', (socket) => {
  // Crash-guard: a malformed message must never take the server down.
  const origOn = socket.on.bind(socket);
  (socket as any).on = (event: string, fn: any) => origOn(event, (...args: any[]) => {
    try { return fn(...args); }
    catch (e) {
      console.error('[socket]', event, e);
      const ackFn = args[args.length - 1];
      if (typeof ackFn === 'function') { try { ackFn({ ok: false, error: 'Server error.' }); } catch { /* noop */ } }
    }
  });
  const createRoomFor = (sock: any, data: any, reply: (r: any) => void) => {
    try {
      const settings = defaultSettings(data?.settings || {});
      const room: Room = {
        code: genCode(), hostId: '', players: new Map(), settings,
        status: 'lobby', createdAt: now(), timers: new Set(), match: null,
        emptyTimer: null, lastActivity: now(),
      } as Room;
      (room as any).matchNumber = 0;
      const player = makePlayer(data || {});
      room.hostId = player.id;
      room.players.set(player.id, player);
      rooms.set(room.code, room);
      attachSocket(room, player, sock);
      if (settings.practiceBots > 0 && settings.botsEnabled) addPracticeBots(room, settings.practiceBots);
      broadcast(room);
      reply({ ok: true, code: room.code, playerId: player.id, token: player.token, matched: false });
    } catch (e) { console.error(e); reply({ ok: false, error: 'Could not create room.' }); }
  };

  socket.on('createRoom', (data: any, ack?: (r: any) => void) => {
    createRoomFor(socket, data || {}, ack || (() => {}));
  });

  socket.on('joinRoom', (data: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const code = String(data?.code || '').toUpperCase().trim();
    const room = rooms.get(code);
    if (!room) return reply({ ok: false, error: `Room ${code || '?'} not found. Check the code and try again.` });
    // Returning players (valid id+token) resume BEFORE lock/password/limit checks.
    if (data?.playerId && data?.token) {
      const existing = room.players.get(data.playerId);
      if (existing && existing.token === data.token) {
        attachSocket(room, existing, socket);
        return reply({ ok: true, code: room.code, playerId: existing.id, token: existing.token, resumed: true });
      }
    }
    const s = room.settings;
    if (s.locked) return reply({ ok: false, error: 'This room is locked by the host.' });
    if (s.passwordHash && sha(String(data?.password || '')) !== s.passwordHash) return reply({ ok: false, error: 'Wrong room password.' });
    const humanPlayers = [...room.players.values()].filter((p) => !p.isBot);
    if (!data?.asSpectator && humanPlayers.length >= s.maxPlayers) {
      return reply({ ok: false, error: 'Room is full (max players reached). Join as a spectator instead.' });
    }
    if (data?.asSpectator && !s.spectatorsAllowed) return reply({ ok: false, error: 'Spectators are off in this room.' });
    if (room.status === 'playing' && !data?.asSpectator && !s.allowLateJoin) {
      return reply({ ok: false, error: 'Match in progress and late joining is off. Watch as a spectator!' });
    }
    const player = makePlayer(data || {});
    if (room.status === 'playing' && !data?.asSpectator && s.allowLateJoin) {
      // late joiners watch the current match, then play the rematch
      player.isSpectator = true;
      player.stats.note = 'late';
    }
    room.players.set(player.id, player);
    attachSocket(room, player, socket);
    toastAll(room, `${player.name} joined the room.`, 'good');
    reply({ ok: true, code: room.code, playerId: player.id, token: player.token });
  });

  socket.on('quickMatch', (data: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const room = [...rooms.values()].find((r) =>
      r.status === 'lobby' && r.settings.publicRoom && !r.settings.locked && !r.settings.hasPassword && !r.settings.daily
      && bots(r).length === 0
      && [...r.players.values()].filter((p) => !p.isBot && !p.isSpectator).length < r.settings.maxPlayers
      && [...r.players.values()].some((p) => p.connected));
    if (room) {
      if (data?.playerId && data?.token) {
        const ex = room.players.get(data.playerId);
        if (ex && ex.token === data.token) {
          attachSocket(room, ex, socket);
          return reply({ ok: true, code: room.code, playerId: ex.id, token: ex.token, matched: true, resumed: true });
        }
      }
      const player = makePlayer(data || {});
      room.players.set(player.id, player);
      attachSocket(room, player, socket);
      toastAll(room, `${player.name} joined via Quick Match.`, 'good');
      return reply({ ok: true, code: room.code, playerId: player.id, token: player.token, matched: true });
    }
    // No public room waiting — create one (public) and wait for an opponent.
    createRoomFor(socket, {
      ...(data || {}),
      settings: {
        ...(data?.settings || {}),
        mode: data?.settings?.mode || 'mind-wars',
        rounds: data?.settings?.rounds ?? 5,
        publicRoom: true,
      },
    }, reply);
  });

  socket.on('resume', (data: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const code = String(data?.code || '').toUpperCase();
    const room = rooms.get(code);
    const player = room?.players.get(data?.playerId);
    if (!room || !player || player.token !== data?.token) return reply({ ok: false, error: 'Session not found. Rejoin with the room code.' });
    attachSocket(room, player, socket);
    reply({ ok: true, code: room.code, playerId: player.id, token: player.token });
  });

  const inRoom = () => {
    const room = rooms.get(socket.data.roomCode);
    const player = room?.players.get(socket.data.playerId);
    return { room, player };
  };

  socket.on('updateProfile', (data: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player) return ack?.({ ok: false, error: 'Not in a room.' });
    if (room.status === 'playing') return ack?.({ ok: false, error: 'Profile changes wait until the match ends.' });
    if (data.name) player.name = cleanName(data.name);
    if (data.characterId != null) player.characterId = clamp(Math.round(data.characterId), 0, 15);
    if (data.color && /^#[0-9a-f]{6}$/i.test(data.color)) player.color = data.color;
    if (data.accessory != null) player.accessory = cleanText(data.accessory, 30);
    if (data.title != null) player.title = cleanText(data.title, 30);
    broadcast(room);
    ack?.({ ok: true });
  });

  socket.on('setReady', (data: any) => {
    const { room, player } = inRoom();
    if (!room || !player || player.isBot) return;
    player.ready = !!data?.ready;
    broadcast(room);
  });

  socket.on('setSpectator', (data: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player) return ack?.({ ok: false, error: 'Not in a room.' });
    if (room.status === 'playing') return ack?.({ ok: false, error: 'Spectator changes apply next match.' });
    player.isSpectator = !!data?.asSpectator;
    if (player.isSpectator) player.ready = false;
    broadcast(room);
    ack?.({ ok: true });
  });

  socket.on('updateSettings', (data: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player) return ack?.({ ok: false, error: 'Not in a room.' });
    if (room.hostId !== player.id) return ack?.({ ok: false, error: 'Only the host can change settings.' });
    if (room.status === 'playing') return ack?.({ ok: false, error: 'Settings lock once the match starts.' });
    const prevBots = bots(room).length;
    room.settings = defaultSettings({
      ...data?.settings,
      password: data?.settings?.password ?? undefined,
      practiceBots: data?.settings?.practiceBots ?? prevBots,
      botsEnabled: data?.settings?.botsEnabled ?? prevBots > 0,
      customPack: data?.settings?.customPack ?? room.settings.customPack,
      tournamentModes: data?.settings?.tournamentModes ?? room.settings.tournamentModes,
      tournamentRounds: data?.settings?.tournamentRounds ?? room.settings.tournamentRounds,
      teamsEnabled: data?.settings?.teamsEnabled ?? room.settings.teamsEnabled,
      teamSize: data?.settings?.teamSize ?? room.settings.teamSize,
      comebackEnabled: data?.settings?.comebackEnabled ?? room.settings.comebackEnabled,
    });
    // empty password field means "clear password" in the UI
    if (data?.settings && 'password' in data.settings && !data.settings.password) room.settings.passwordHash = undefined, room.settings.hasPassword = false;
    const wantBots = room.settings.botsEnabled ? room.settings.practiceBots : 0;
    if (wantBots > prevBots) addPracticeBots(room, wantBots - prevBots);
    else if (wantBots < prevBots) {
      for (const b of bots(room).slice(wantBots)) room.players.delete(b.id);
    }
    broadcast(room);
    ack?.({ ok: true });
  });

  socket.on('addBot', (data: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player || room.hostId !== player.id) return ack?.({ ok: false, error: 'Only the host can add practice bots.' });
    if (room.status === 'playing') return ack?.({ ok: false, error: 'Bots join in the lobby.' });
    room.settings.botsEnabled = true;
    room.settings.practiceBots = Math.min(5, (data?.count ?? 1) + bots(room).length);
    addPracticeBots(room, Math.min(5 - bots(room).length, data?.count ?? 1));
    broadcast(room);
    ack?.({ ok: true });
  });

  socket.on('kick', (data: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player || room.hostId !== player.id) return ack?.({ ok: false, error: 'Only the host can remove players.' });
    const target = room.players.get(data?.playerId);
    if (!target || target.id === player.id) return ack?.({ ok: false, error: 'Cannot remove that player.' });
    removePlayer(room, target, 'The host removed you from the room.');
    ack?.({ ok: true });
  });

  socket.on('startMatch', (_: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player) return ack?.({ ok: false, error: 'Not in a room.' });
    if (room.hostId !== player.id) return ack?.({ ok: false, error: 'Only the host can start the match.' });
    if (room.status === 'playing') return ack?.({ ok: false, error: 'Match already running.' });
    const actives = activePlayers(room);
    const humanActives = actives.filter((p) => !p.isBot);
    if (actives.length < 1) return ack?.({ ok: false, error: 'No players ready?' });
    if (humanActives.length === 1 && bots(room).length === 0 && actives.length < 2 && !room.settings.daily) {
      return ack?.({ ok: false, error: 'Add a practice bot (lobby button) or invite a friend with the room code first.' });
    }
    startMatch(room);
    ack?.({ ok: true });
  });

  socket.on('submitAnswer', (data: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player) return ack?.({ ok: false, error: 'Not in a room.' });
    const res = handleSubmission(room, player, data?.answer, false);
    ack?.(res);
  });

  socket.on('stealBet', (data: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const { room, player } = inRoom();
    if (!room || !player) return reply({ ok: false, error: 'Not in a room.' });
    const m = room.match;
    if (!m || room.status !== 'playing' || m.phase !== 'question' || !room.settings.stealEnabled) return reply({ ok: false, error: 'Steal is not open right now.' });
    const total = m.questions.length;
    if (total < 3 || m.roundIndex !== total - 2) return reply({ ok: false, error: 'Steal opens in the round before the finale.' });
    m.stealUsed = m.stealUsed || {};
    if (m.stealUsed[player.id]) return reply({ ok: false, error: 'Steal already used this match.' });
    if (m.stealBet) return reply({ ok: false, error: 'A steal bet is already on the table.' });
    const act = activePlayers(room).filter((x) => !x.eliminated).sort((a, b) => b.score - a.score);
    const leader = act[0]; const last = act[act.length - 1];
    if (!leader || !last || leader.id === last.id || player.id !== last.id || act[act.length - 2]?.score === last.score) {
      return reply({ ok: false, error: 'Only the last-place player can steal.' });
    }
    m.stealBet = { bettorId: player.id, targetId: leader.id };
    m.stealUsed[player.id] = true;
    toastAll(room, `${player.name} dares to STEAL from ${leader.name}!`, 'power');
    broadcast(room);
    reply({ ok: true });
  });

  socket.on('placeWager', (data: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const { room, player } = inRoom();
    if (!room || !player) return reply({ ok: false, error: 'Not in a room.' });
    const m = room.match;
    if (!m || room.status !== 'playing' || m.phase !== 'question' || !room.settings.wagersEnabled) return reply({ ok: false, error: 'Wagers are not open right now.' });
    const total = m.questions.length;
    if (total < 3 || m.roundIndex !== total - 2) return reply({ ok: false, error: 'Wagers open in the round before the finale.' });
    const maxStake = Math.floor(player.score / 2);
    const amount = clamp(Math.floor(Number(data?.amount) || 0), 0, maxStake);
    if (amount <= 0) return reply({ ok: false, error: 'Nothing to wager yet — earn points first.' });
    m.wagers = m.wagers || {};
    m.wagers[player.id] = amount;
    toastTo(room, player, `Wager placed: ${amount} pts on the finale.`, 'power');
    broadcast(room);
    reply({ ok: true, stake: amount, maxStake });
  });

  socket.on('comebackChallenge', (_: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const { room, player } = inRoom();
    if (!room || !player) return reply({ ok: false, error: 'Not in a room.' });
    const m = room.match;
    if (!m || room.status !== 'playing' || m.phase !== 'question' || !room.settings.comebackEnabled) return reply({ ok: false, error: 'Comeback challenges are not open right now.' });
    if (m.roundIndex < 2) return reply({ ok: false, error: 'Comebacks open from round 3 — when the gap is real.' });
    m.comebackUsed = m.comebackUsed || {};
    if (m.comebackUsed[player.id]) return reply({ ok: false, error: 'Comeback already spent this match.' });
    m.comeback = m.comeback || {};
    if (m.comeback[player.id]?.roundIndex === m.roundIndex) return reply({ ok: false, error: 'Already chasing this round!' });
    const act = activePlayers(room).filter((x) => !x.eliminated).sort((a, b) => b.score - a.score);
    const leader = act[0];
    if (!leader || leader.id === player.id || leader.score - player.score < 50) return reply({ ok: false, error: 'You need to be trailing by 50+ to attempt a comeback.' });
    m.comeback[player.id] = { roundIndex: m.roundIndex };
    toastTo(room, player, `Comeback accepted! Score 60+ this round for +100 bonus. No risk if you miss.`, 'power');
    broadcast(room);
    reply({ ok: true });
  });

  socket.on('audienceVote', (data: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const { room, player } = inRoom();
    if (!room || !player || !player.isSpectator) return reply({ ok: false, error: 'Spectators only.' });
    const m = room.match;
    if (!m || room.status !== 'playing' || m.phase !== 'question' || !m.round || !m.question?.options) return reply({ ok: false, error: 'No poll right now.' });
    const opt = String(data?.option || '');
    if (!m.question.options.includes(opt)) return reply({ ok: false, error: 'Pick one of the shown options.' });
    const rs = m.round;
    rs.audienceVotes = rs.audienceVotes || {}; rs.audiencePolls = rs.audiencePolls || {};
    const prev = rs.audienceVotes[player.id];
    if (prev === opt) return reply({ ok: true });
    if (prev) rs.audiencePolls[prev] = Math.max(0, (rs.audiencePolls[prev] || 1) - 1);
    rs.audienceVotes[player.id] = opt;
    rs.audiencePolls[opt] = (rs.audiencePolls[opt] || 0) + 1;
    broadcast(room);
    reply({ ok: true });
  });

  socket.on('drawStroke', (data: any) => {
    const { room, player } = inRoom();
    if (!room || !player) return;
    const m = room.match;
    if (!m || room.status !== 'playing' || m.phase !== 'question' || !m.round || m.round.mode !== 'drawing-disaster') return;
    if (player.id !== m.round.drawerId) return;
    const t = now();
    if (t - (player.lastStrokeAt || 0) < 35) return;
    player.lastStrokeAt = t;
    const pts = Array.isArray(data?.points) ? data.points.slice(0, 24).map((pt: any) => ({
      x: clamp(Number(pt?.x) || 0, 0, 1), y: clamp(Number(pt?.y) || 0, 0, 1),
    })) : [];
    if (!pts.length) return;
    const color = typeof data?.color === 'string' && /^#[0-9a-f]{6}$/i.test(data.color) ? data.color : '#171717';
    io.to(room.code).emit('room:stroke', { playerId: player.id, points: pts, color, width: clamp(Number(data?.width) || 4, 1, 14), kind: data?.kind === 'clear' ? 'clear' : data?.kind === 'tool' ? 'tool' : 'line' });
  });

  socket.on('pauseMatch', (_: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const { room, player } = inRoom();
    if (!room || !player || room.hostId !== player.id) return reply({ ok: false, error: 'Only the host can pause.' });
    const m = room.match;
    if (!m || room.status !== 'playing' || m.phase !== 'question') return reply({ ok: false, error: 'Pause works during a question.' });
    if (!m.paused) {
      m.paused = true;
      m.pausedRemaining = Math.max(500, m.phaseEndsAt - now());
      if (m.roundTimer) clearTimeout(m.roundTimer);
      if (m.earlyTimer) clearTimeout(m.earlyTimer);
      toastAll(room, `${player.name} paused the match.`, 'info');
      broadcast(room);
      return reply({ ok: true, paused: true });
    }
    m.paused = false;
    const rem = Math.max(500, m.pausedRemaining || 5000);
    m.phaseEndsAt = now() + rem;
    if (m.round?.deadline) m.round.deadline = m.phaseEndsAt;
    scheduleStageEnd(room, rem);
    toastAll(room, 'Match resumed — clocks are fair again.', 'good');
    broadcast(room);
    reply({ ok: true, paused: false });
  });

  socket.on('swapNextRounds', (_: any, ack?: (r: any) => void) => {
    const reply = ack || (() => {});
    const { room, player } = inRoom();
    if (!room || !player || room.hostId !== player.id) return reply({ ok: false, error: 'Only the host can rearrange rounds.' });
    const m = room.match;
    if (!m || room.status !== 'playing') return reply({ ok: false, error: 'No match running.' });
    const a = m.roundIndex + 1, b = m.roundIndex + 2;
    if (b >= m.questions.length) return reply({ ok: false, error: 'Not enough rounds left to rearrange.' });
    [m.questions[a], m.questions[b]] = [m.questions[b], m.questions[a]];
    toastAll(room, 'Host rearranged the next two rounds.', 'info');
    broadcast(room);
    reply({ ok: true });
  });

  socket.on('powerup', (data: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player) return ack?.({ ok: false, error: 'Not in a room.' });
    ack?.(usePowerup(room, player, String(data?.kind || '')));
  });

  socket.on('reaction', (data: any) => {
    const { room, player } = inRoom();
    if (!room || !player) return;
    if (now() - player.lastReactionAt < 800) return;
    player.lastReactionAt = now();
    const presets: Record<string, string> = {
      laugh: '😂', wow: '🤯', clap: '👏', thinking: '🤔', fire: '🔥', skull: '💀', love: '❤️', cry: '😭',
    };
    const text = presets[String(data?.preset || '')] || cleanText(data?.text, 4);
    if (text) io.to(room.code).emit('room:reaction', { playerId: player.id, name: player.name, characterId: player.characterId, text });
  });

  socket.on('advancePhase', (_: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player || room.hostId !== player.id) return ack?.({ ok: false, error: 'Only the host can skip ahead.' });
    const m = room.match;
    if (!m || room.status !== 'playing') return ack?.({ ok: false, error: 'No match running.' });
    if (m.phase === 'reveal' || m.phase === 'leaderboard') {
      clearRoomTimers(room);
      room.timers = new Set(room.timers);
      if (m.phase === 'reveal') {
        m.phase = 'leaderboard'; m.phaseEndsAt = now() + 2500; broadcast(room);
        later(room, 2500, () => advanceAfterLeaderboard(room));
      } else advanceAfterLeaderboard(room);
      return ack?.({ ok: true });
    }
    if (m.phase === 'mode-intro') {
      // restart intro timer fast
      ack?.({ ok: true });
      return;
    }
    // question: end now (acts as host-called time)
    endRound(room);
    ack?.({ ok: true });
  });

  socket.on('rematch', (_: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player) return ack?.({ ok: false, error: 'Not in a room.' });
    if (room.hostId !== player.id) return ack?.({ ok: false, error: 'Only the host can call a rematch.' });
    clearRoomTimers(room);
    room.match = null; room.status = 'lobby';
    for (const p of room.players.values()) { p.score = 0; p.lives = 3; p.eliminated = false; p.ready = p.isBot; }
    broadcast(room);
    ack?.({ ok: true });
  });

  socket.on('backToLobby', (_: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (!room || !player) return ack?.({ ok: false, error: 'Not in a room.' });
    if (room.hostId !== player.id && room.status === 'playing') return ack?.({ ok: false, error: 'Only the host can end the match for everyone.' });
    clearRoomTimers(room);
    room.match = null; room.status = 'lobby';
    for (const p of room.players.values()) { p.score = 0; p.lives = 3; p.eliminated = false; p.ready = p.isBot; }
    broadcast(room);
    ack?.({ ok: true });
  });

  socket.on('leaveRoom', (_: any, ack?: (r: any) => void) => {
    const { room, player } = inRoom();
    if (room && player) removePlayer(room, player, 'You left the room.');
    socket.data.roomCode = null; socket.data.playerId = null;
    ack?.({ ok: true });
  });

  socket.on('disconnect', () => {
    const { room, player } = inRoom();
    if (!room || !player) return;
    player.connected = false;
    player.socketId = null;
    if (room.hostId === player.id) migrateHost(room);
    player.graceTimer = setTimeout(() => {
      if (room.players.has(player.id) && !room.players.get(player.id)!.connected) {
        // keep match history intact, but free the seat in lobby
        if (room.status === 'lobby') removePlayer(room, player, 'Disconnected.');
        else broadcast(room);
      }
    }, 60000);
    broadcast(room);
    maybeFinishStageEarly(room);
  });

  socket.on('ping:time', (ack?: (t: number) => void) => ack?.(now()));
});

// ---------------------------------------------------------------- HTTP API
app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'offbeat', time: now() }));

// Challenge Link — async score chase: same seed = same questions for everyone.
const challengeScores = new Map<string, { name: string; score: number; at: number }[]>();
app.post('/api/challenge/score', (req: any, res: any) => {
  try {
    const seed = String(req.body?.seed || '').slice(0, 40);
    const name = cleanText(req.body?.name, 24) || 'Player';
    const score = Math.floor(Number(req.body?.score));
    if (seed.length < 4 || !isFinite(score) || score < 0 || score > 100000) return res.json({ ok: false, error: 'Bad challenge score.' });
    const list = challengeScores.get(seed) || [];
    list.push({ name, score, at: now() });
    list.sort((a, b) => b.score - a.score);
    challengeScores.set(seed, list.slice(0, 50));
    res.json({ ok: true, seed, rank: list.findIndex((e) => e.score === score && e.name === name) + 1, scores: list.slice(0, 10) });
  } catch { res.json({ ok: false, error: 'Could not save that score.' }); }
});
app.get('/api/challenge/scores', (req, res) => {
  const seed = String(req.query.seed || '').slice(0, 40);
  const list = challengeScores.get(seed) || [];
  res.json({ ok: true, seed, scores: list.slice(0, 10), best: list[0] || null });
});

// Today's Odd Question — live, honest counts from this server instance only.
const oddAnswers = new Map<string, Map<string, { display: string; count: number }>>();
app.get('/api/odd-question', (req, res) => {
  const date = String(req.query.date || '').slice(0, 10);
  const m = oddAnswers.get(date);
  const counts: Record<string, number> = {};
  let total = 0;
  if (m) for (const v of m.values()) { counts[v.display] = v.count; total += v.count; }
  res.json({ ok: true, date, total, counts });
});
app.post('/api/odd-question', (req: any, res: any) => {
  try {
    const date = String(req.body?.date || '').slice(0, 10);
    const answer = String(req.body?.answer || '').replace(/[<>&"']/g, '').trim().slice(0, 30);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !answer) return res.json({ ok: false, error: 'Bad date or empty answer.' });
    if (!oddAnswers.has(date)) oddAnswers.set(date, new Map());
    const m = oddAnswers.get(date)!;
    const key = answer.toLowerCase();
    const cur = m.get(key) || { display: answer, count: 0 };
    cur.count += 1;
    m.set(key, cur);
    const total = [...m.values()].reduce((sum, v) => sum + v.count, 0);
    res.json({ ok: true, date, answer: cur.display, yourCount: cur.count, total });
  } catch { res.json({ ok: false, error: 'Could not save that answer.' }); }
});

app.get('/api/stats', (_req, res) => {
  const playersOnline = [...rooms.values()].reduce((s, r) => s + [...r.players.values()].filter((p) => p.connected).length, 0);
  res.json({
    ok: true, activeRooms: rooms.size, playersOnline, gamesPlayed,
    rooms: [...rooms.values()].filter((r) => r.status === 'lobby' && r.settings.publicRoom).slice(0, 20).map((r) => ({
      code: r.code, status: r.status, mode: r.settings.mode,
      players: [...r.players.values()].filter((p) => !p.isSpectator).length,
      maxPlayers: r.settings.maxPlayers,
      spectators: [...r.players.values()].filter((p) => p.isSpectator).length,
      createdAt: r.createdAt, daily: r.settings.daily,
    })),
  });
});

app.get('/api/daily', (_req, res) => {
  res.json({
    ok: true, date: istDateKey(), resetsInMs: istResetInMs(), timezone: 'Asia/Kolkata', resetsAtLabel: '12:00 AM IST',
    questionsCount: 7,
    note: 'Create a room with { daily: true } — the server builds the same 7 questions for everyone today.',
  });
});

function adminGate(req: any, res: any): boolean {
  if (ADMIN_TOKEN && req.header('x-admin-token') !== ADMIN_TOKEN) {
    res.status(401).json({ ok: false, error: 'Admin token required (set ADMIN_TOKEN and send x-admin-token).' });
    return false;
  }
  return true;
}

app.get('/api/admin/imports', (req, res) => {
  if (!adminGate(req, res)) return;
  res.json({ ok: true, count: importedQuestions.length, items: importedQuestions.slice(0, 30) });
});

app.post('/api/admin/imports', (req: any, res: any) => {
  if (!adminGate(req, res)) return;
  try {
    const rows = Array.isArray(req.body?.questions) ? req.body.questions : [];
    const keyOf = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const existing = new Set(importedQuestions.map((q) => keyOf(q.prompt)));
    const errors: { row: number; error: string }[] = [];
    let added = 0; let duplicates = 0;
    rows.slice(0, 2000).forEach((rawRow: any, idx: number) => {
      const rowNo = idx + 2; // CSV row numbers (header is row 1)
      const prompt = cleanText(rawRow?.prompt, 220);
      const answer = cleanText(rawRow?.answer, 80);
      if (prompt.length < 4) { errors.push({ row: rowNo, error: 'Prompt too short (min 4 chars).' }); return; }
      if (!answer) { errors.push({ row: rowNo, error: 'Missing answer.' }); return; }
      const distractors = (Array.isArray(rawRow?.distractors) ? rawRow.distractors : [])
        .map((d: any) => cleanText(d, 80)).filter((d: string) => d && d !== answer).slice(0, 3);
      const key = keyOf(prompt);
      if (existing.has(key)) { duplicates += 1; return; }
      existing.add(key);
      const difficulty = Math.min(3, Math.max(1, Math.round(Number(rawRow?.difficulty) || 2)));
      importedQuestions.push({ prompt, answer, distractors, category: cleanText(rawRow?.category, 40) || 'Imported', difficulty });
      added += 1;
    });
    persistImports();
    res.json({ ok: true, added, duplicates, errors, total: importedQuestions.length });
  } catch (e) { console.error('[imports]', e); res.json({ ok: false, error: 'Import failed on the server.' }); }
});

app.get('/api/admin/stats', (req, res) => {
  if (ADMIN_TOKEN && req.header('x-admin-token') !== ADMIN_TOKEN) {
    return res.status(401).json({ ok: false, error: 'Admin token required (set ADMIN_TOKEN and send x-admin-token).' });
  }
  const pools = poolCounts();
  res.json({
    ok: true, servedAt: now(), gamesPlayed,
    totalBaseItems: pools.reduce((s, p) => s + p.base, 0),
    totalPlayablePrompts: totalPlayableQuestions(),
    activeRooms: [...rooms.values()].map((r) => ({
      code: r.code, status: r.status, mode: r.settings.mode, daily: r.settings.daily,
      players: r.players.size, createdAt: r.createdAt, lastActivity: r.lastActivity,
    })),
    questionPools: pools,
    accounts: accounts.length,
    pendingPacks: pendingPacks.length,
    reports: reports.slice(-50),
    categories: Object.keys(CATEGORY_BANKS),
  });
});

app.post('/api/reports', (req, res) => {
  const { questionId, prompt, reason, type, playerName } = req.body || {};
  reports.push({
    at: now(), type: type === 'player' ? 'player' : 'question',
    questionId: String(questionId || '').slice(0, 80), prompt: String(prompt || '').slice(0, 200),
    playerName: maskProfanity(String(playerName || '')).slice(0, 40),
    reason: maskProfanity(String(reason || '')).slice(0, 200),
  });
  res.json({ ok: true, filed: reports.length });
});

// ---------------------------------------------------------------- accounts, friends, squads (optional, file-persisted)
// Honest scope: accounts live in data/accounts.json on this server's disk
// (survives restarts on the same deployment, like CSV imports). No email,
// no passwords you can forget-forever: a 4+ digit PIN + your friend code.
interface Account {
  id: string; code: string; name: string; pinHash: string; tokenHash: string;
  createdAt: number; updatedAt: number; lastSeen: number; roomCode: string | null;
  friends: string[]; squads: string[]; invites: { fromId: string; fromName: string; code: string; at: number }[];
  summary: { name: string; xp: number; games: number; wins: number; level: number; characterId: number; color: string };
  weekKey: string; weekBaseXp: number;
}
interface Squad { id: string; code: string; name: string; members: string[]; createdAt: number }
const ACCOUNTS_FILE = path.join(process.cwd(), 'data', 'accounts.json');
let accounts: Account[] = [];
let squads: Squad[] = [];
try {
  const raw = fs.readFileSync(ACCOUNTS_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed?.accounts)) accounts = parsed.accounts.filter((a: any) => a?.id && a?.code);
  if (Array.isArray(parsed?.squads)) squads = parsed.squads.filter((x: any) => x?.id && x?.code);
} catch { /* first boot */ }
function persistAccounts() {
  try {
    fs.mkdirSync(path.dirname(ACCOUNTS_FILE), { recursive: true });
    fs.writeFileSync(ACCOUNTS_FILE, JSON.stringify({ accounts, squads }, null, 2));
  } catch (e) { console.error('[accounts] persist failed', e); }
}
function weekKeyOf(ms = now()): string {
  const d = new Date(ms + IST_OFFSET);
  const day = (d.getUTCDay() + 6) % 7; // Monday = 0
  d.setUTCDate(d.getUTCDate() - day);
  return d.toISOString().slice(0, 10);
}
function genFriendCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do {
    code = Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  } while (accounts.some((a) => a.code === code));
  return code;
}
function accountFromToken(req: any): Account | null {
  const tok = String(req.body?.token || req.query?.token || req.header('x-account-token') || '');
  if (!tok) return null;
  const h = sha(tok);
  return accounts.find((a) => a.tokenHash === h) || null;
}
function publicAccount(a: Account) {
  const online = now() - a.lastSeen < 45000;
  // also online if sitting in a live room right now
  let inRoom: string | null = online ? a.roomCode : null;
  if (!inRoom) {
    for (const room of rooms.values()) {
      if ([...room.players.values()].some((pl) => pl.accountId === a.id && pl.connected)) { inRoom = room.code; break; }
    }
  }
  return {
    id: a.id, code: a.code, name: a.name, online: online || !!inRoom, roomCode: inRoom,
    xp: a.summary?.xp || 0, games: a.summary?.games || 0, wins: a.summary?.wins || 0,
    weekXp: Math.max(0, (a.summary?.xp || 0) - (a.weekBaseXp || 0)),
    characterId: a.summary?.characterId ?? 0, color: a.summary?.color || '#F33B24',
    level: Math.floor(Math.sqrt((a.summary?.xp || 0) / 60)) + 1,
  };
}
// Rich self-view for the signed-in owner: friends as profiles + full squad objects.
function accountView(a: Account) {
  const friends = (a.friends || []).map((fid) => accounts.find((x) => x.id === fid)).filter(Boolean).map((x: any) => publicAccount(x));
  const mySquads = squads.filter((sq) => (a.squads || []).includes(sq.id)).map((sq) => ({ ...sq, members: [...sq.members] }));
  return { ...publicAccount(a), friends, squads: mySquads };
}
app.post('/api/account/signup', (req, res) => {
  try {
    const name = cleanName(req.body?.name);
    const pin = String(req.body?.pin || '');
    if (!/^\d{4,8}$/.test(pin)) return res.json({ ok: false, error: 'PIN must be 4\u20138 digits.' });
    if (accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) return res.json({ ok: false, error: 'That name already has an account \u2014 log in instead.' });
    const token = uid(24);
    const acc: Account = {
      id: uid(10), code: genFriendCode(), name, pinHash: sha('pin:' + pin), tokenHash: sha(token),
      createdAt: now(), updatedAt: now(), lastSeen: now(), roomCode: null,
      friends: [], squads: [], invites: [],
      summary: { name, xp: 0, games: 0, wins: 0, level: 1, characterId: 0, color: '#F33B24' },
      weekKey: weekKeyOf(), weekBaseXp: 0,
    };
    accounts.push(acc);
    persistAccounts();
    res.json({ ok: true, token, account: accountView(acc) });
  } catch { res.json({ ok: false, error: 'Could not create that account.' }); }
});
app.post('/api/account/login', (req, res) => {
  try {
    const idOrCode = String(req.body?.code || req.body?.name || '').trim().toUpperCase();
    const pin = String(req.body?.pin || '');
    const acc = accounts.find((a) => a.code === idOrCode || a.name.toUpperCase() === idOrCode);
    if (!acc || acc.pinHash !== sha('pin:' + pin)) return res.json({ ok: false, error: 'Wrong code/name or PIN.' });
    const token = uid(24);
    acc.tokenHash = sha(token); acc.lastSeen = now(); acc.updatedAt = now();
    persistAccounts();
    res.json({ ok: true, token, account: accountView(acc) });
  } catch { res.json({ ok: false, error: 'Login failed.' }); }
});
const accountMeHandler = (req: any, res: any) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, error: 'Not signed in.' });
  const view = accountView(acc);
  res.json({ ok: true, account: view, friends: view.friends });
};
app.get('/api/account/me', accountMeHandler);
app.post('/api/account/me', accountMeHandler);
app.post('/api/account/heartbeat', (req: any, res: any) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false });
  acc.lastSeen = now();
  acc.roomCode = req.body?.roomCode ? String(req.body.roomCode).toUpperCase().slice(0, 8) : null;
  res.json({ ok: true });
});
app.post('/api/account/profile', (req: any, res: any) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, error: 'Not signed in.' });
  const sum = req.body?.summary || {};
  const wk = weekKeyOf();
  if (wk !== acc.weekKey) { acc.weekBaseXp = acc.summary?.xp || 0; acc.weekKey = wk; }
  acc.summary = {
    name: cleanName(sum.name || acc.name),
    xp: clamp(Math.floor(Number(sum.xp) || 0), 0, 100000000),
    games: clamp(Math.floor(Number(sum.games) || 0), 0, 1000000),
    wins: clamp(Math.floor(Number(sum.wins) || 0), 0, 1000000),
    level: clamp(Math.floor(Number(sum.level) || 1), 1, 100),
    characterId: clamp(Math.floor(Number(sum.characterId) || 0), 0, 15),
    color: /^#[0-9a-f]{6}$/i.test(String(sum.color)) ? String(sum.color) : '#F33B24',
  };
  acc.name = acc.summary.name; acc.updatedAt = now(); acc.lastSeen = now();
  persistAccounts();
  res.json({ ok: true, account: accountView(acc) });
});
app.post('/api/account/friend/add', (req: any, res: any) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, error: 'Not signed in.' });
  const code = String(req.body?.code || '').trim().toUpperCase();
  const target = accounts.find((a) => a.code === code);
  if (!target || target.id === acc.id) return res.json({ ok: false, error: 'No account with that friend code.' });
  if (!acc.friends.includes(target.id)) acc.friends.push(target.id);
  if (!target.friends.includes(acc.id)) target.friends.push(acc.id);
  persistAccounts();
  res.json({ ok: true, friend: publicAccount(target) });
});
app.post('/api/account/friend/remove', (req: any, res: any) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, error: 'Not signed in.' });
  const id = String(req.body?.id || '');
  acc.friends = acc.friends.filter((f) => f !== id);
  const t = accounts.find((a) => a.id === id);
  if (t) t.friends = t.friends.filter((f) => f !== acc.id);
  persistAccounts();
  res.json({ ok: true });
});
app.post('/api/account/invite', (req: any, res: any) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, error: 'Not signed in.' });
  const roomCode = String(req.body?.roomCode || '').toUpperCase();
  if (!rooms.has(roomCode)) return res.json({ ok: false, error: 'That room is gone.' });
  const target = accounts.find((a) => a.id === String(req.body?.friendId || '') || a.code === String(req.body?.friendId || '').toUpperCase());
  if (!target) return res.json({ ok: false, error: 'Friend not found.' });
  target.invites = [...(target.invites || []).filter((i) => now() - i.at < 10 * 60000), { fromId: acc.id, fromName: acc.name, code: roomCode, at: now() }].slice(-5);
  persistAccounts();
  res.json({ ok: true });
});
app.get('/api/account/invites', (req, res) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, invites: [] });
  const fresh = (acc.invites || []).filter((i) => now() - i.at < 10 * 60000 && rooms.has(i.code));
  acc.invites = [];
  persistAccounts();
  res.json({ ok: true, invites: fresh });
});
app.get('/api/account/leaderboard', (req, res) => {
  const acc = accountFromToken(req);
  const scope = String(req.query.scope || 'all');
  const byScope = (x: any, y: any) => (scope === 'week' ? (y.weekXp || 0) - (x.weekXp || 0) : y.xp - x.xp);
  if (String(req.query.friends || '') === '1') {
    if (!acc) return res.json({ ok: false, error: 'Not signed in.' });
    const pool = [acc, ...acc.friends.map((fid) => accounts.find((a) => a.id === fid)).filter(Boolean)];
    const rows = pool.map((a: any) => publicAccount(a)).sort(byScope);
    return res.json({ ok: true, scope, rows, accounts: rows, me: acc.id });
  }
  // Global board: public, no auth needed. Friend codes are stripped (except your own).
  const rows = accounts
    .map((a) => { const pub = publicAccount(a); return { ...pub, code: acc && a.id === acc.id ? pub.code : '' }; })
    .sort(byScope).slice(0, 50);
  res.json({ ok: true, scope, rows, accounts: rows, me: acc?.id || null });
});
app.post('/api/account/squad/create', (req: any, res: any) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, error: 'Not signed in.' });
  const name = maskProfanity(String(req.body?.name || '').replace(/[<>&\"']/g, '').trim().slice(0, 32)) || 'Squad';
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  do { code = Array.from({ length: 5 }, () => chars[Math.floor(Math.random() * chars.length)]).join(''); } while (squads.some((x) => x.code === code));
  const sq: Squad = { id: uid(8), code, name, members: [acc.id], createdAt: now() };
  squads.push(sq);
  acc.squads.push(sq.id);
  persistAccounts();
  res.json({ ok: true, squad: sq });
});
app.post('/api/account/squad/join', (req: any, res: any) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, error: 'Not signed in.' });
  const code = String(req.body?.code || '').trim().toUpperCase();
  const sq = squads.find((x) => x.code === code);
  if (!sq) return res.json({ ok: false, error: 'No squad with that code.' });
  if (!sq.members.includes(acc.id)) sq.members.push(acc.id);
  if (!acc.squads.includes(sq.id)) acc.squads.push(sq.id);
  persistAccounts();
  res.json({ ok: true, squad: sq });
});
app.get('/api/account/squads', (req, res) => {
  const acc = accountFromToken(req);
  if (!acc) return res.json({ ok: false, squads: [] });
  const mine = squads.filter((x) => acc.squads.includes(x.id) || x.members.includes(acc.id)).map((sq) => ({
    ...sq,
    members: sq.members.map((mid) => accounts.find((a) => a.id === mid)).filter(Boolean).map((a: any) => publicAccount(a)),
    totalXp: sq.members.reduce((sum, mid) => sum + (accounts.find((a) => a.id === mid)?.summary?.xp || 0), 0),
  }));
  res.json({ ok: true, squads: mine });
});

// ---------------------------------------------------------------- community packs (submit -> moderated -> imported bank)
const COMMUNITY_FILE = path.join(process.cwd(), 'data', 'community-packs.json');
let pendingPacks: any[] = [];
try {
  const raw = fs.readFileSync(COMMUNITY_FILE, 'utf8');
  const parsed = JSON.parse(raw);
  if (Array.isArray(parsed?.pending)) pendingPacks = parsed.pending;
} catch { /* first boot */ }
function persistCommunity() {
  try {
    fs.mkdirSync(path.dirname(COMMUNITY_FILE), { recursive: true });
    fs.writeFileSync(COMMUNITY_FILE, JSON.stringify({ pending: pendingPacks }, null, 2));
  } catch (e) { console.error('[community] persist failed', e); }
}
app.post('/api/packs/submit', (req: any, res: any) => {
  try {
    const name = maskProfanity(String(req.body?.packName || 'Community pack').replace(/[<>&\"']/g, '').trim().slice(0, 40));
    const author = cleanName(req.body?.author);
    const rows = Array.isArray(req.body?.questions) ? req.body.questions.slice(0, 20) : [];
    const questions = rows.map((r: any) => ({ prompt: cleanText(r?.prompt, 220), answer: cleanText(r?.answer, 80), category: cleanText(r?.category, 40) || 'Community' }))
      .filter((q: any) => q.prompt.length >= 4 && q.answer);
    if (questions.length < 3) return res.json({ ok: false, error: 'Send at least 3 usable questions (prompt + answer).' });
    const pack = { id: uid(8), name, author, questions, at: now(), status: 'pending' };
    pendingPacks.push(pack);
    if (pendingPacks.length > 200) pendingPacks = pendingPacks.slice(-200);
    persistCommunity();
    res.json({ ok: true, id: pack.id, count: questions.length, note: 'Pending moderation. An admin approves packs into the live bank.' });
  } catch { res.json({ ok: false, error: 'Could not submit that pack.' }); }
});
app.get('/api/packs/pending', (req, res) => {
  if (!adminGate(req, res)) return;
  res.json({ ok: true, pending: pendingPacks });
});
app.post('/api/packs/approve', (req: any, res: any) => {
  if (!adminGate(req, res)) return;
  const id = String(req.body?.id || '');
  const idx = pendingPacks.findIndex((x) => x.id === id);
  if (idx < 0) return res.json({ ok: false, error: 'Pack not found.' });
  const pack = pendingPacks[idx];
  const existing = new Set(importedQuestions.map((q) => q.prompt.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, ' ').trim()));
  let added = 0;
  for (const q of pack.questions) {
    const key = q.prompt.toLowerCase().replace(/[^a-z0-9\u0900-\u097F]+/g, ' ').trim();
    if (existing.has(key)) continue;
    existing.add(key);
    importedQuestions.push({ prompt: q.prompt, answer: q.answer, distractors: [], category: q.category, difficulty: 2 });
    added += 1;
  }
  pendingPacks.splice(idx, 1);
  persistImports(); persistCommunity();
  res.json({ ok: true, added, total: importedQuestions.length });
});
app.post('/api/packs/reject', (req: any, res: any) => {
  if (!adminGate(req, res)) return;
  const id = String(req.body?.id || '');
  pendingPacks = pendingPacks.filter((x) => x.id !== id);
  persistCommunity();
  res.json({ ok: true });
});

// Offline practice pack: a self-contained MCQ set the client can download
// while online and play with zero connection afterwards.
app.get('/api/practice-pack', (req, res) => {
  const cat = String(req.query.category || '');
  const pool = cat ? FACTS.filter((f) => f.cat.toLowerCase() === cat.toLowerCase()) : FACTS;
  const src = pool.length >= 8 ? pool : FACTS;
  const rng = makeRng(hashString('practice-' + (cat || 'all') + '-' + istDateKey()));
  const picked = shuffled([...src], rng).slice(0, 20).map((f) => {
    const distractors = shuffled(src.filter((x) => x.a !== f.a && x.cat === f.cat), rng).slice(0, 3);
    const fill = shuffled(src.filter((x) => x.a !== f.a && !distractors.includes(x)), rng);
    while (distractors.length < 3 && fill.length) distractors.push(fill.pop()!);
    return { prompt: f.q, options: shuffled([f.a, ...distractors.map((d) => d.a)], rng), answer: f.a, why: f.why, category: f.cat, difficulty: f.diff };
  });
  res.json({ ok: true, category: cat || 'All', count: picked.length, pack: picked, note: 'Downloaded pack — playable fully offline once saved on your device.' });
});


// serve built client (production) + SPA fallback
// dev (tsx): server/ -> ../dist · built (tsc): dist-server/server/ -> ../../dist
const distDir = [
  path.join(__dirname, '..', 'dist'),
  path.join(__dirname, '..', '..', 'dist'),
].find((p) => fs.existsSync(path.join(p, 'index.html'))) || path.join(__dirname, '..', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

httpServer.listen(PORT, HOST, () => {
  console.log(`[offbeat] server listening on http://${HOST}:${PORT} (rooms: in-memory, dist: ${fs.existsSync(distDir) ? 'served' : 'dev mode'})`);
});
