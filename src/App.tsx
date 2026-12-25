import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import Home from './components/Home';
import Lobby from './components/Lobby';
import GameScreen from './components/GameScreen';
import type { PanelKind } from './components/Panels';
const Results = lazy(() => import('./components/Results'));
const Panels = lazy(() => import('./components/Panels'));
import Character from './components/Characters';
import {
  loadProfile, saveProfile, computeAchievements, ACHIEVEMENTS,
  applyStreakToday, hatsForStreak, localDateKey, daysBetweenKeys, istDateKey, STREAK_HATS,
  loadAccountToken, loadAccountId, levelFromXp,
  type Profile,
} from './progression';
import { configureAudio, sfx, buzz } from './audio';

interface Toast { id: number; text: string; kind: string }
interface FloatReaction { id: number; text: string; left: number; characterId: number }

const SESSION_KEY = 'offbeat-session-v1';

function ConfettiBurst() {
  const pieces = useMemo(() => Array.from({ length: 42 }, (_, i) => ({
    left: (i * 97.3) % 100, delay: (i % 14) * 0.09, dur: 2.1 + (i % 7) * 0.25,
    size: 6 + (i % 5) * 3, color: ['#F33B24', '#244BFF', '#FFDA45', '#52B86A', '#FF91B8'][i % 5],
  })), []);
  return (
    <div className="confetti-layer" aria-hidden="true">
      {pieces.map((pc, i) => (
        <span key={i} className="confetti-piece" style={{ left: `${pc.left}%`, background: pc.color, width: pc.size, height: Math.round(pc.size * 0.55), animationDelay: `${pc.delay}s`, animationDuration: `${pc.dur}s` }} />
      ))}
    </div>
  );
}

export default function App() {
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [view, setView] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<PanelKind | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [reactions, setReactions] = useState<FloatReaction[]>([]);
  const [booted, setBooted] = useState(false);
  const [bootGone, setBootGone] = useState(false);
  const [bootMsg, setBootMsg] = useState('Connecting to the party server…');
  const [freshAchs, setFreshAchs] = useState<string[]>([]);
  const [milestone, setMilestone] = useState<{ streak: number; hats: string[] } | null>(null);
  const [pbInfo, setPbInfo] = useState<{ oldScore: number; newScore: number; mode: string } | null>(null);
  const [stickerPack, setStickerPack] = useState<{ text: string; category: string } | null>(null);
  const [milestoneInfo, setMilestoneInfo] = useState<{ streak: number; hats: string[] } | null>(null);
  const [offline, setOffline] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [confettiKey, setConfettiKey] = useState(0);
  const [challengeTop, setChallengeTop] = useState<any[]>([]);
  const [inviteCode] = useState(() => new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '');
  const [tvCode] = useState(() => new URLSearchParams(window.location.search).get('tv')?.toUpperCase() || '');
  const [friendInvite, setFriendInvite] = useState<{ fromName: string; code: string } | null>(null);
  const tvJoiningRef = useRef(false);
  const [challenge, setChallenge] = useState<{ seed: string; mode: string } | null>(() => {
    const raw = new URLSearchParams(window.location.search).get('challenge');
    if (!raw) return null;
    const [seed, mode] = raw.split('.');
    if (!seed) return null;
    const okModes = ['mind-wars', 'survival', 'odd-mind', 'brain-bridge', 'fake-friend', 'santa-sack', 'timeline', 'pixel'];
    return { seed: seed.slice(0, 40), mode: okModes.includes(mode) ? mode : 'mind-wars' };
  });
  const [inviteDismissed, setInviteDismissed] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const savedMatchRef = useRef('');
  const powerupsUsedRef = useRef<Set<string>>(new Set());
  // Server-clock offset: phones with skewed clocks still see true countdowns.
  const clockOffsetRef = useRef(0);
  const wasOfflineRef = useRef(false);
  const serverNow = useCallback(() => Date.now() + clockOffsetRef.current, []);

  const notify = useCallback((text: string, kind = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3800);
    if (kind === 'good') { sfx('correct'); }
    if (kind === 'bad') buzz(60);
  }, []);

  const updateProfile = useCallback((p: Profile) => {
    setProfile(p);
    profileRef.current = p;
    saveProfile(p);
    configureAudio({ enabled: p.settings.sound, volume: p.settings.volume });
  }, []);

  // socket lifecycle
  useEffect(() => {
    configureAudio({ enabled: profileRef.current.settings.sound, volume: profileRef.current.settings.volume });
    const socket = io({ transports: ['websocket', 'polling'] });
    socketRef.current = socket;

    socket.on('room:state', (v: any) => {
      if (typeof v?.serverTime === 'number') clockOffsetRef.current = v.serverTime - Date.now();
      setView(v); setBusy(false);
    });
    socket.on('room:toast', (t: any) => {
      notify(t.text, t.kind || 'info');
      if (t.kind === 'power') sfx('power');
    });
    socket.on('room:stroke', (st: any) => {
      try { window.dispatchEvent(new CustomEvent('offbeat-stroke', { detail: st })); } catch { /* noop */ }
    });
    socket.on('room:reaction', (r: any) => {
      const blocked = profileRef.current.blockedNames || [];
      if (blocked.some((n) => n.toLowerCase() === String(r.name || '').toLowerCase())) return;
      const id = Date.now() + Math.random();
      setReactions((x) => [...x.slice(-14), { id, text: r.text, left: 6 + Math.random() * 84, characterId: r.characterId }]);
      setTimeout(() => setReactions((x) => x.filter((y) => y.id !== id)), 2700);
    });
    socket.on('room:removed', (r: any) => {
      notify(r.reason || 'You left the room.', 'bad');
      sessionStorage.removeItem(SESSION_KEY);
      setView(null);
    });
    const bootTimer = setTimeout(() => setBooted(true), 900);
    socket.on('disconnect', () => { setOffline(true); wasOfflineRef.current = true; setBootMsg('Connection lost — reconnecting to the party server…'); });
    socket.on('connect', () => {
      setOffline(false);
      setBootMsg('Connected! Shuffling the odd questions…');
      setBooted(true);
      if (wasOfflineRef.current) { wasOfflineRef.current = false; notify('Back online — your room seat is saved.', 'good'); }
      try {
        const raw = sessionStorage.getItem(SESSION_KEY);
        if (raw) {
          const s = JSON.parse(raw);
          socket.emit('resume', s, (res: any) => {
            if (!res?.ok) sessionStorage.removeItem(SESSION_KEY);
          });
        }
      } catch { /* ignore */ }
    });
    return () => { clearTimeout(bootTimer); socket.disconnect(); socketRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emitAck = useCallback((event: string, data?: any): Promise<any> => {
    const socket = socketRef.current;
    return new Promise((resolve) => {
      if (!socket) return resolve({ ok: false, error: 'Not connected to the game server yet.' });
      const timer = setTimeout(() => resolve({ ok: false, error: 'Server took too long — check your connection and try again.' }), 9000);
      socket.emit(event, data ?? {}, (res: any) => { clearTimeout(timer); resolve(res ?? { ok: true }); });
    });
  }, []);

  const storeSession = (res: any) => {
    if (res?.ok && res.code) sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code: res.code, playerId: res.playerId, token: res.token }));
  };

  const profOf = (override?: Profile) => override || profileRef.current;
  const identityOf = (p: Profile) => ({
    name: p.name.trim() || 'Player', characterId: p.characterId, color: p.color, accessory: p.accessory, title: p.title || '',
    accountId: loadAccountId() || undefined,
  });

  const rememberRoom = (code: string, mode: string) => {
    if (!code) return;
    updateProfile({ ...profileRef.current, lastRoom: { code, mode, at: Date.now() } });
  };

  const createFlow = async (settings: any, profOverride?: Profile, autoStart = false) => {
    setBusy(true);
    powerupsUsedRef.current = new Set();
    const res = await emitAck('createRoom', { ...identityOf(profOf(profOverride)), settings });
    setBusy(false);
    if (!res?.ok) { notify(res?.error || 'Could not create the room.', 'bad'); return; }
    storeSession(res);
    rememberRoom(res.code, (settings as any)?.mode || 'mind-wars');
    sfx('join');
    if (autoStart) {
      await emitAck('setReady', { ready: true });
      const started = await emitAck('startMatch', {});
      if (!started?.ok) notify(started?.error || 'Could not start.', 'bad');
    }
  };

  const joinFlow = async (code: string, password?: string, profOverride?: Profile, asSpectator = false) => {
    setBusy(true);
    const res = await emitAck('joinRoom', { ...identityOf(profOf(profOverride)), code: code.toUpperCase(), password, asSpectator });
    setBusy(false);
    if (!res?.ok) { notify(res?.error || 'Could not join that room.', 'bad'); return res; }
    storeSession(res);
    rememberRoom(res.code, '');
    sfx('join');
    return res;
  };

  const quickFlow = async (profOverride?: Profile) => {
    setBusy(true);
    const res = await emitAck('quickMatch', { ...identityOf(profOf(profOverride)), settings: { mode: 'mind-wars', rounds: 5 } });
    setBusy(false);
    if (!res?.ok) { notify(res?.error || 'Quick match failed.', 'bad'); return; }
    storeSession(res);
    rememberRoom(res.code, 'mind-wars');
    if (res.matched) notify('Matched into an open room — say hello!', 'good');
    else notify('No open room right now — we started one for you. Share the code!', 'info');
  };

  const leaveFlow = async () => {
    await emitAck('leaveRoom', {});
    sessionStorage.removeItem(SESSION_KEY);
    setView(null);
    savedMatchRef.current = '';
  };

  // ---- save progression once per finished match ----
  useEffect(() => {
    const results = view?.results;
    if (!results || !view) return;
    const signature = [view.code, (results.history || []).length, results.standings.map((s: any) => `${s.id}:${s.score}`).join(',')].join('|');
    if (savedMatchRef.current === signature) return;
    savedMatchRef.current = signature;
    setPbInfo(null); setMilestoneInfo(null);

    const meId = view.youId;
    const meStanding = results.standings.find((s: any) => s.id === meId);
    if (!meStanding || meStanding.isSpectator) return;
    const p = profileRef.current;
    const history = results.history || [];
    let correct = 0, answers = 0, uniques = 0, bluffFools = 0;
    let reactionTotal = 0, reactionCount = 0;
    let fastestCand: { ms: number; at: number; answer: string; category: string } | null = null;
    const flags = new Set<string>();
    const categoryStats = { ...p.categoryStats };
    for (const round of history) {
      const cat = round.category || round.mode;
      for (const e of round.entries || []) {
        if (e.playerId !== meId) continue;
        const answered = e.answer && !String(e.answer).startsWith('(no');
        if (answered) answers += 1;
        if (e.correct) correct += 1;
        if (e.correct && typeof e.elapsedMs === 'number' && e.elapsedMs > 0) { reactionTotal += e.elapsedMs; reactionCount += 1; }
        if (e.comebackBonus) flags.add('comeback-ace');
        if ((e as any).bossBonus) flags.add('boss-slayer');
        if (round.mode === 'emoji-decoder' && e.correct) flags.add('decoder');
        if ((e as any).drew && e.correct) flags.add('artist');
        if (round.mode === 'story-builder' && (e.basePoints || 0) >= 60) flags.add('storyteller');
        if (e.correct && typeof e.elapsedMs === 'number' && e.elapsedMs > 0 && (!fastestCand || e.elapsedMs < fastestCand.ms)) {
          fastestCand = { ms: Math.round(e.elapsedMs), at: Date.now(), answer: String(e.answer || '').slice(0, 40), category: cat };
        }
        if (e.groupSize === 1 && e.correct) uniques += 1;
        if (e.foolingBonus) bluffFools += Math.round(e.foolingBonus / 40);
        if ((e.basePoints || 0) >= 100) flags.add('perfect-like');
        if (e.mode === 'estimate' && (e.basePoints || 0) >= 90) flags.add('estimator');
        if (e.mode === 'pixel' && e.correct && typeof e.elapsedMs === 'number' && e.elapsedMs <= 10000) flags.add('pixel-eye');
        if (e.mode === 'chain' && (e.words?.length || 0) >= 5) flags.add('chain-5');
        if (e.mode === 'timeline' && e.positionsCorrect === 4) flags.add('timeline-perfect');
        if (e.correct && typeof e.elapsedMs === 'number' && e.elapsedMs >= 17000 && !['chain', 'bluff', 'who-knows', 'speed'].includes(e.mode)) flags.add('lastSecondCorrect');
        if (answered || e.correct) {
          const cur = categoryStats[cat] || { a: 0, c: 0 };
          categoryStats[cat] = { a: cur.a + (answered ? 1 : 0), c: cur.c + (e.correct ? 1 : 0) };
        }
      }
    }
    // comeback detection for the winner
    const contenders = results.standings.filter((s: any) => !s.isSpectator);
    const winner = contenders[0];
    const won = (results.winners || []).includes(meId);
    let comeback = false;
    if (won && winner) {
      const cum = new Map<string, number>();
      let maxDeficit = 0;
      for (const round of history) {
        for (const e of round.entries || []) cum.set(e.playerId, (cum.get(e.playerId) || 0) + (e.points || 0));
        const leader = Math.max(...cum.values(), 0);
        maxDeficit = Math.max(maxDeficit, leader - (cum.get(meId) || 0));
      }
      comeback = maxDeficit >= 30;
    }
    const margin = contenders.length > 1 ? contenders[0].score - contenders[1].score : 0;
    const today = localDateKey();
    const daily = { ...p.daily };
    if (results.daily) {
      if (!daily.playedDates.includes(today)) daily.playedDates = [...daily.playedDates, today];
      daily.lastDate = today;
      daily.bestScore = Math.max(daily.bestScore || 0, meStanding.score);
      daily.streak = daily.playedDates.length;
    }
    const matchFlags = [...flags].filter((f) => f !== 'perfect-like');
    if (won && powerupsUsedRef.current.size === 0) matchFlags.push('no-power-win');

    // ---- revamp: daily streak (any finished match), rare-answer album, rivals ----
    const streak = applyStreakToday(p.streak);
    const hatsUnlocked = hatsForStreak(streak.current, p.hatsUnlocked || []);
    const newHatLines = hatsUnlocked.filter((h) => !(p.hatsUnlocked || []).includes(h))
      .map((h) => STREAK_HATS.find((x) => x.id === h)?.label || h);
    const rivals = { ...(p.rivals || {}) };
    for (const s of results.standings) {
      if (s.id === meId || s.isBot || s.isSpectator) continue;
      const key = String(s.name || 'Player').toLowerCase();
      const prevR = rivals[key] || { name: s.name, characterId: s.characterId, color: s.color, theyBeatMe: 0, iBeatThem: 0, lastAt: 0 };
      rivals[key] = {
        ...prevR, characterId: s.characterId, color: s.color, lastAt: Date.now(), lastMargin: s.score - meStanding.score,
        theyBeatMe: prevR.theyBeatMe + (s.score > meStanding.score ? 1 : 0),
        iBeatThem: prevR.iBeatThem + (meStanding.score > s.score ? 1 : 0),
      };
    }
    const album = [...(p.album || [])];
    const newStickers: { text: string; category: string }[] = [];
    const seenAlbum = new Set(album.map((a) => a.text.toLowerCase()));
    for (const round of history) {
      if (round.mode !== 'odd-mind') continue;
      const myEntry = (round.entries || []).find((e: any) => e.playerId === meId);
      if (myEntry?.canonical && myEntry?.groupSize === 1 && myEntry?.correct) {
        const text = String(myEntry.canonical);
        if (!seenAlbum.has(text.toLowerCase())) {
          album.push({ text, category: round.category || 'Odd Mind', at: Date.now() });
          newStickers.push({ text, category: round.category || 'Odd Mind' });
          seenAlbum.add(text.toLowerCase());
        }
      }
    }
    const lastMatch = {
      mode: results.mode || 'mind-wars', code: view.code, won,
      place: contenders.findIndex((x: any) => x.id === meId) + 1 || 0,
      players: contenders.length, winnerName: winner?.name || '', at: Date.now(),
    };

    const modeKey = results.mode || view.settings?.mode || 'mind-wars';
    const oldBest = p.bestByMode?.[modeKey]?.score || 0;
    const isPB = meStanding.score > oldBest && meStanding.score > 0;
    const bestByMode = { ...(p.bestByMode || {}) };
    if (isPB) bestByMode[modeKey] = { score: meStanding.score, at: Date.now() };
    const gapDays = p.streak.lastPlayedDate ? daysBetweenKeys(p.streak.lastPlayedDate, localDateKey()) : 0;
    const xpGain = Math.round((20 + correct * 2 + uniques * 5 + history.length * 2 + (won ? 30 : 5)) * (gapDays >= 2 ? 2 : 1)) + (isPB ? 100 : 0);
    const nowMs = Date.now();
    const fastestCorrect = fastestCand && (!p.fastestCorrect || fastestCand.ms < p.fastestCorrect.ms) ? fastestCand : (p.fastestCorrect || null);
    const weekAlive = !!(p.fastestWeek && nowMs - p.fastestWeek.at <= 7 * 86400000);
    const fastestWeek = fastestCand && (!weekAlive || fastestCand.ms < (p.fastestWeek as any).ms) ? fastestCand : (weekAlive ? p.fastestWeek : null);
    const teamWon = !!(results as any).teams && (() => {
      const totals = (results as any).teams.totals || {};
      const myTeam = meStanding.team;
      if (myTeam == null) return false;
      const entries2 = Object.entries(totals);
      const best = Math.max(...entries2.map(([, v]) => v as number), 0);
      return totals[String(myTeam)] === best && entries2.length > 1;
    })();
    const mastery = { ...(p.characterMastery || {}) };
    const mKey = String(p.characterId);
    mastery[mKey] = { plays: (mastery[mKey]?.plays || 0) + 1, xp: (mastery[mKey]?.xp || 0) + xpGain };
    const albumUnlocked = [...(p.characterAlbumUnlocked || [])];
    if ((mastery[mKey]?.plays || 0) >= 3 && !albumUnlocked.includes(mKey)) albumUnlocked.push(mKey);
    const next: Profile = {
      ...p,
      reactionMsTotal: (p.reactionMsTotal || 0) + reactionTotal,
      reactionCount: (p.reactionCount || 0) + reactionCount,
      characterMastery: mastery,
      characterAlbumUnlocked: albumUnlocked,
      xp: p.xp + xpGain,
      games: p.games + 1,
      wins: p.wins + (won ? 1 : 0),
      roundsPlayed: p.roundsPlayed + history.length,
      correctAnswers: p.correctAnswers + correct,
      totalAnswers: p.totalAnswers + answers,
      uniqueAnswers: p.uniqueAnswers + uniques,
      categoryStats,
      daily, streak, rivals, album: album.slice(-80), lastMatch, hatsUnlocked, bestByMode, fastestCorrect, fastestWeek,
      history: [{
        code: view.code, at: Date.now(), mode: results.mode || 'mind-wars',
        rounds: history.length, place: contenders.findIndex((s: any) => s.id === meId) + 1 || 0,
        players: contenders.length, score: meStanding.score, winnerScore: winner?.score ?? 0,
        correct, answers, uniques,
        perfectRound: flags.has('perfect-like'),
        winByOne: won && margin === 1, comeback,
        lastSecondCorrect: flags.has('lastSecondCorrect'),
        daily: !!results.daily, practiceBots: !!results.practiceBots,
        won, teamWon,
      }, ...p.history].slice(0, 60),
    };
    const before = new Set(p.achievements);
    next.achievements = computeAchievements(next, { bluffFools, flags: matchFlags });
    const fresh = next.achievements.filter((id) => !before.has(id));
    updateProfile(next);
    if (isPB) setPbInfo({ oldScore: oldBest, newScore: meStanding.score, mode: modeKey });
    if (won || isPB) setConfettiKey(Date.now());
    if ((streak.current !== p.streak.current && [3, 7, 14, 30, 100].includes(streak.current)) || newHatLines.length) {
      setMilestone({ streak: streak.current, hats: newHatLines });
      setMilestoneInfo({ streak: streak.current, hats: newHatLines });
    }
    if (won && newStickers.length) setStickerPack(newStickers[newStickers.length - 1]);
    // Daily leaderboard: post to today's IST daily seed so Home can show the Top 5.
    if (results.daily && !view.dailyPractice) {
      fetch('/api/challenge/score', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ seed: `daily-${istDateKey()}`, name: p.name.trim() || 'Player', score: meStanding.score }),
      }).catch(() => { /* offline */ });
    }
    // Cloud profile sync (optional account): keep the server copy fresh.
    {
      const tok = loadAccountToken();
      if (tok) {
        fetch('/api/account/profile', {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ token: tok, summary: { name: p.name.trim() || 'Player', xp: p.xp + xpGain, games: p.games + 1, wins: p.wins + (won ? 1 : 0), level: levelFromXp(p.xp + xpGain), characterId: p.characterId, color: p.color } }),
        }).catch(() => { /* offline sync retries next match */ });
      }
    }
    // Challenge Link: post this run's score to the shared seed leaderboard.
    const chSeed = (view.settings as any)?.challengeSeed as string | undefined;
    if (chSeed) {
      fetch('/api/challenge/score', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ seed: chSeed, name: p.name.trim() || 'Player', score: meStanding.score }),
      }).then((r) => r.json()).then((j: any) => {
        if (j?.ok) {
          const target = Number(sessionStorage.getItem('offbeat-challenge-target') || 0);
          if (target > 0 && meStanding.score > target) notify(`🔗 Challenge crushed! ${meStanding.score} beats ${target}.`, 'power');
          else if (j.rank === 1) notify(`🔗 You top the challenge board with ${meStanding.score}!`, 'power');
          else notify(`🔗 Challenge score saved: ${meStanding.score} (rank #${j.rank}).`, 'good');
        }
      }).catch(() => { /* offline */ });
    }
    if (fresh.length) {
      setFreshAchs(fresh);
      sfx('win');
      setTimeout(() => setFreshAchs([]), 6500);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.results]);

  useEffect(() => {
    const h = (e: any) => { e.preventDefault(); setInstallPrompt(e); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);

  useEffect(() => {
    if (!challenge?.seed) { setChallengeTop([]); return; }
    let alive = true;
    fetch(`/api/challenge/scores?seed=${encodeURIComponent(challenge.seed)}`)
      .then((r) => r.json())
      .then((j) => { if (alive && Array.isArray(j?.scores)) setChallengeTop(j.scores); })
      .catch(() => { /* offline */ });
    return () => { alive = false; };
  }, [challenge?.seed]);

  const installApp = async () => {
    if (!installPrompt) return;
    try { installPrompt.prompt(); await installPrompt.userChoice; } catch { /* dismissed */ }
    setInstallPrompt(null);
  };

  useEffect(() => {
    if (!booted || bootGone) return;
    const t = setTimeout(() => setBootGone(true), 300);
    return () => clearTimeout(t);
  }, [booted, bootGone]);

  // TV mode: open ?tv=CODE on the big screen -> join as a read-only spectator.
  useEffect(() => {
    if (!tvCode || !booted || view || tvJoiningRef.current) return;
    tvJoiningRef.current = true;
    const tvProfile = { ...profileRef.current, name: 'TV Display' };
    void joinFlow(tvCode, undefined, tvProfile, true).then((r: any) => {
      if (!r?.ok) tvJoiningRef.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tvCode, booted, view]);

  // Friend invites + presence heartbeat for signed-in accounts.
  useEffect(() => {
    const tok = loadAccountToken();
    if (!tok) return;
    let alive = true;
    const tick = async () => {
      try {
        await fetch('/api/account/heartbeat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: tok, roomCode: view?.code || '' }) });
        if (!view) {
          const j = await (await fetch(`/api/account/invites?token=${encodeURIComponent(tok)}`)).json();
          if (alive && j?.invites?.length) setFriendInvite(j.invites[0]);
        }
      } catch { /* offline */ }
    };
    void tick();
    const id = setInterval(tick, 15000);
    return () => { alive = false; clearInterval(id); };
  }, [view?.code]); // eslint-disable-line react-hooks/exhaustive-deps

  // rem-based components scale from <html>, so mirror the text-size
  // setting there (shell classes alone only affect em/inherited text)
  useEffect(() => {
    const px = profile.settings.textSize === 'l' ? '18.5px' : profile.settings.textSize === 'xl' ? '21px' : '16px';
    document.documentElement.style.fontSize = px;
  }, [profile.settings.textSize]);

  const rootClass = [
    `ts-${profile.settings.textSize}`,
    profile.settings.contrast ? 'contrast' : '',
    profile.settings.reducedMotion ? 'rm' : '',
    (profile.settings as any).dark ? 'dark-paper' : '',
    profile.settings.theme && profile.settings.theme !== 'classic' ? `theme-${profile.settings.theme}` : '',
    tvCode ? 'tv-mode' : '',
  ].filter(Boolean).join(' ');

  const inRoom = !!view;
  const showInvite = inviteCode && !inviteDismissed && !inRoom;

  return (
    <div className={`app-shell ${rootClass}`}>
      <div className="living-bg" aria-hidden="true">
        <span style={{ left: '4%', top: '12%', animationDelay: '0s' }}>✎</span>
        <span style={{ left: '88%', top: '18%', animationDelay: '1.2s' }}>★</span>
        <span style={{ left: '12%', top: '72%', animationDelay: '2s' }}>✦</span>
        <span style={{ left: '92%', top: '66%', animationDelay: '0.6s' }}>?</span>
        <span style={{ left: '55%', top: '8%', animationDelay: '2.8s' }}>♪</span>
        <span style={{ left: '70%', top: '85%', animationDelay: '1.6s' }}>✿</span>
      </div>
      <div className="screen-flip" key={`${view?.status || 'home'}:${view?.code || ''}`}>
      {inRoom && (
        <header className="topbar">
          <button type="button" className="logo-mini" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="OFFBEAT home">
            <span className="o-dot">O</span>FFBEAT
          </button>
          <span className="chip mono" aria-label={`Room ${view.code}`}>ROOM {view.code}</span>
          {view.settings.daily && <span className="chip" style={{ background: 'var(--butter)' }}>DAILY</span>}
          {profile.title && <span className="chip title-chip">{profile.title}</span>}
          <span className="conn-dot chip" style={{ background: offline ? 'var(--vermilion)' : 'var(--grass)', color: offline ? '#fff' : '' }}>{offline ? '● reconnecting…' : '● connected'}</span>
          <button type="button" className="icon-btn topbar-sound" aria-label={profile.settings.sound ? 'Mute sound' : 'Unmute sound'}
            onClick={() => { updateProfile({ ...profile, settings: { ...profile.settings, sound: !profile.settings.sound } }); if (!profile.settings.sound) sfx('click'); }}>
            {profile.settings.sound ? '🔊' : '🔇'}
          </button>
        </header>
      )}

      {challenge && !inRoom && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 16px 0' }}>
          <div className="paper-card" style={{ padding: '12px 18px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }} role="status">
            <Character id={9} color="#F33B24" size={44} mood="confident" />
            <span style={{ fontWeight: 700 }}>🔗 A friend challenged you — same questions, same chaos. Beat their score!</span>
            {challengeTop.length > 0 && (
              <span className="challenge-top" role="status">🏆 Top scores: {challengeTop.slice(0, 3).map((r: any) => `${r.name} ${r.score}`).join(' · ')}</span>
            )}
            <button type="button" className="btn btn-sm btn-vermilion" onClick={async () => {
              const seed = challenge.seed;
              setChallenge(null);
              try {
                const res = await fetch(`/api/challenge/scores?seed=${encodeURIComponent(seed)}`);
                const json = await res.json();
                if (json?.best) sessionStorage.setItem('offbeat-challenge-target', String(json.best.score));
              } catch { /* ignore */ }
              void createFlow({ mode: challenge.mode, rounds: challenge.mode === 'santa-sack' ? 8 : 5, challengeSeed: seed, botsEnabled: true, practiceBots: 2 }, undefined, true);
            }}>Accept challenge</button>
            <button type="button" className="btn btn-sm btn-text" onClick={() => setChallenge(null)}>Dismiss</button>
          </div>
        </div>
      )}

      {showInvite && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 16px 0' }}>
          <div className="paper-card" style={{ padding: '12px 18px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }} role="status">
            <Character id={13} color="#244BFF" size={44} mood="surprised" />
            <span style={{ fontWeight: 700 }}>You&apos;ve been invited to room <span className="mono">{inviteCode}</span></span>
            <button type="button" className="btn btn-sm btn-vermilion" onClick={async () => { setInviteDismissed(true); await joinFlow(inviteCode); }}>Join room</button>
            <button type="button" className="btn btn-sm btn-text" onClick={() => setInviteDismissed(true)}>Dismiss</button>
          </div>
        </div>
      )}

      {friendInvite && !inRoom && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 16px 0' }}>
          <div className="paper-card" style={{ padding: '12px 18px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }} role="status">
            <Character id={5} color="#FFDA45" size={44} mood="surprised" />
            <span style={{ fontWeight: 700 }}>👋 <strong>{friendInvite.fromName}</strong> invited you to room <span className="mono">{friendInvite.code}</span></span>
            <button type="button" className="btn btn-sm btn-vermilion" onClick={async () => { const c = friendInvite.code; setFriendInvite(null); await joinFlow(c); }}>Join now</button>
            <button type="button" className="btn btn-sm btn-text" onClick={() => setFriendInvite(null)}>Later</button>
          </div>
        </div>
      )}

      {offline && (
        <div className="offline-banner" role="alert">📡 Connection lost — reconnecting… your room seat auto-resumes when you are back.</div>
      )}

      {!inRoom && installPrompt && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 16px 0' }}>
          <div className="paper-card install-banner" role="status">
            <span>📱 <strong>Add OFFBEAT to your home screen</strong> — full-screen, one tap to play.</span>
            <button type="button" className="btn btn-sm btn-vermilion" onClick={() => void installApp()}>Install</button>
            <button type="button" className="btn btn-sm btn-text" onClick={() => setInstallPrompt(null)}>Not now</button>
          </div>
        </div>
      )}

      {!bootGone && (
        <div className={`loading-screen ${booted ? 'fade-out' : ''}`} role="status" aria-label="Loading OFFBEAT">
          <div className="load-word" aria-hidden="true">{'OFFBEAT'.split('').map((l, i) => <span key={i} style={{ animationDelay: `${i * 0.12}s` }}>{l}</span>)}</div>
          <Character id={3} color="#F33B24" size={84} mood="celebrating" />
          <div className="load-bar" aria-hidden="true"><span /></div>
          <p aria-live="polite">{bootMsg}</p>
        </div>
      )}

      {freshAchs.length > 0 && (
        <div className="ach-stamps" role="status" aria-live="polite">
          {freshAchs.map((id) => (
            <div key={id} className="ach-stamp">
              <strong>🏆 {ACHIEVEMENTS.find((a) => a.id === id)?.name || id}</strong>
              <small>{ACHIEVEMENTS.find((a) => a.id === id)?.desc || ''}</small>
            </div>
          ))}
        </div>
      )}

      {confettiKey > 0 && <ConfettiBurst key={confettiKey} />}

      {milestone && (
        <div className="modal-backdrop stamp-backdrop" onClick={() => setMilestone(null)} role="presentation">
          <div className="modal-card stamp-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Streak milestone">
            <div className="stamp-big">🔥 {milestone.streak}</div>
            <h2 className="modal-title" style={{ textAlign: 'center' }}>{milestone.streak}-day streak!</h2>
            <p style={{ textAlign: 'center', fontWeight: 700 }}>
              {milestone.hats.length ? <>🎩 New hat unlocked: {milestone.hats.join(', ')}</> : 'Your streak keeps burning. The hats get shinier from here.'}
            </p>
            <button type="button" className="btn btn-vermilion" style={{ width: '100%' }} onClick={() => setMilestone(null)}>Keep burning →</button>
          </div>
        </div>
      )}

      {stickerPack && (
        <div className="modal-backdrop stamp-backdrop" onClick={() => setStickerPack(null)} role="presentation">
          <div className="modal-card stamp-card sticker-pack-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="New rare answer sticker">
            <p className="hand-note" style={{ textAlign: 'center' }}>mystery sticker pack! ✦</p>
            <div className="pack-sticker">🏷️ “{stickerPack.text}”</div>
            <p style={{ textAlign: 'center', fontWeight: 700 }}>A brand-new rare answer for your album ({stickerPack.category}). Nobody else in that room said it.</p>
            <button type="button" className="btn btn-cobalt" style={{ width: '100%' }} onClick={() => setStickerPack(null)}>Collect it →</button>
          </div>
        </div>
      )}

      {!inRoom && (
        <Home
          profile={profile}
          onSaveProfile={updateProfile}
          busy={busy}
          onCreate={(settings, prof, auto) => void createFlow(settings, prof, auto)}
          onJoin={(code, password, prof) => void joinFlow(code, password, prof)}
          onQuick={(prof) => void quickFlow(prof)}
          onDaily={(prof) => void createFlow({ mode: 'mind-wars', rounds: 7, daily: true }, prof, true)}
          onSolo={(prof) => void createFlow({ mode: 'mind-wars', rounds: 5, botsEnabled: true, practiceBots: 3 }, prof, true)}
          onOpenPanel={(kind) => setPanel(kind as PanelKind)}
        />
      )}

      {inRoom && view.status === 'lobby' && (
        <Lobby
          tvMode={!!tvCode}
          view={view}
          notify={notify}
          onReady={(ready) => { void emitAck('setReady', { ready }); if (ready) sfx('ready'); }}
          onSettings={async (settings) => { const r = await emitAck('updateSettings', { settings }); if (r?.ok === false) notify(r.error, 'bad'); }}
          onStart={async () => { powerupsUsedRef.current = new Set(); const r = await emitAck('startMatch', {}); if (r?.ok === false) notify(r.error, 'bad'); }}
          onLeave={() => void leaveFlow()}
          onKick={async (id) => { const r = await emitAck('kick', { playerId: id }); if (r?.ok === false) notify(r.error, 'bad'); }}
          onProfileChange={(patch) => {
            void emitAck('updateProfile', patch);
            const local = { ...profileRef.current };
            if (patch.characterId != null) local.characterId = patch.characterId;
            if (patch.color) local.color = patch.color;
            if (patch.name) local.name = patch.name;
            if (patch.accessory != null) local.accessory = patch.accessory;
            if (patch.title != null) local.title = patch.title;
            updateProfile(local);
          }}
          onReaction={(preset) => socketRef.current?.emit('reaction', { preset })}
        />
      )}

      {inRoom && view.status === 'playing' && view.match && (
        <GameScreen
          view={view}
          humour={profile.settings.humour}
          notify={notify}
          onSubmit={async (answer) => emitAck('submitAnswer', { answer })}
          onPowerup={async (kind) => { const r = await emitAck('powerup', { kind }); if (r?.ok) powerupsUsedRef.current.add(kind); return r; }}
          onAdvance={() => { void emitAck('advancePhase', {}); }}
          onLeave={() => void leaveFlow()}
          nowFn={serverNow}
          myBestScore={(profile.bestByMode?.[view.settings?.mode || 'mind-wars']?.score) || 0}
          onStealBet={async () => emitAck('stealBet', {})}
          onWager={async (amount: number) => emitAck('placeWager', { amount })}
          onComeback={async () => emitAck('comebackChallenge', {})}
          onAudienceVote={async (option: string) => emitAck('audienceVote', { option })}
          onDrawStroke={(stroke: any) => socketRef.current?.emit('drawStroke', stroke)}
          onPauseToggle={async () => { const r = await emitAck('pauseMatch', {}); if (r?.ok) notify(r.paused ? 'Paused — host controls the clock.' : 'Resumed!', 'info'); else if (r) notify(r.error, 'bad'); return r; }}
          onSwapRounds={async () => { const r = await emitAck('swapNextRounds', {}); if (r?.ok) notify('Next two rounds swapped.', 'good'); else if (r) notify(r.error, 'bad'); return r; }}
          onKickPlayer={async (id: string) => { const r = await emitAck('kick', { playerId: id }); if (r?.ok === false) notify(r.error, 'bad'); }}
          tvMode={!!tvCode}
        />
      )}

      {inRoom && view.status === 'finished' && (
        <Suspense fallback={<div className="panel-loading">Printing the newspaper…</div>}>
        <Results
          view={view}
          humour={profile.settings.humour}
          notify={notify}
          onRematch={async () => { const r = await emitAck('rematch', {}); if (r?.ok === false) notify(r.error, 'bad'); }}
          onBackLobby={async () => { const r = await emitAck('backToLobby', {}); if (r?.ok === false) notify(r.error, 'bad'); }}
          onLeave={() => void leaveFlow()}
          pbInfo={pbInfo}
          milestoneInfo={milestoneInfo}
          rivalNames={Object.values(profile.rivals || {}).filter((r) => r.theyBeatMe > r.iBeatThem).map((r) => r.name)}
          myBests={profile.bestByMode || {}}
        />
        </Suspense>
      )}

      {panel && (
        <Suspense fallback={<div className="panel-loading">Loading…</div>}>
        <Panels
          kind={panel}
          profile={profile}
          onSaveProfile={updateProfile}
          onClose={() => setPanel(null)}
          notify={notify}
          onPlayPack={(pack) => { void createFlow({ mode: 'mind-wars', rounds: Math.min(10, pack.questions.length || 5), customPack: pack }, undefined, false); }}
        />
        </Suspense>
      )}

      <div className="float-reactions" aria-hidden="true">
        {reactions.map((r) => (
          <span key={r.id} className="float-reaction" style={{ left: `${r.left}%` }}>{r.text}</span>
        ))}
      </div>
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
      </div>
      {busy && !inRoom && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(247,247,245,.8)', zIndex: 150, display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 10 }}>
          <Character id={7} color="#244BFF" size={90} mood="thinking" />
          <strong className="display">Connecting to the game…</strong>
          <span className="hand-note">setting up your room</span>
        </div>
      )}
    </div>
  );
}
