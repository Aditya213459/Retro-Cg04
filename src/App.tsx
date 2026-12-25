import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import Home from './components/Home';
import Lobby from './components/Lobby';
import GameScreen from './components/GameScreen';
import Results from './components/Results';
import Panels, { type PanelKind } from './components/Panels';
import Character from './components/Characters';
import {
  loadProfile, saveProfile, computeAchievements, ACHIEVEMENTS,
  applyStreakToday, hatsForStreak,
  type Profile,
} from './progression';
import { configureAudio, sfx, buzz } from './audio';

interface Toast { id: number; text: string; kind: string }
interface FloatReaction { id: number; text: string; left: number; characterId: number }

const SESSION_KEY = 'offbeat-session-v1';

export default function App() {
  const [profile, setProfile] = useState<Profile>(() => loadProfile());
  const profileRef = useRef(profile);
  profileRef.current = profile;
  const [view, setView] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<PanelKind | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [reactions, setReactions] = useState<FloatReaction[]>([]);
  const [inviteCode] = useState(() => new URLSearchParams(window.location.search).get('room')?.toUpperCase() || '');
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
    socket.on('room:reaction', (r: any) => {
      const id = Date.now() + Math.random();
      setReactions((x) => [...x.slice(-14), { id, text: r.text, left: 6 + Math.random() * 84, characterId: r.characterId }]);
      setTimeout(() => setReactions((x) => x.filter((y) => y.id !== id)), 2700);
    });
    socket.on('room:removed', (r: any) => {
      notify(r.reason || 'You left the room.', 'bad');
      sessionStorage.removeItem(SESSION_KEY);
      setView(null);
    });
    socket.on('connect', () => {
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
    return () => { socket.disconnect(); socketRef.current = null; };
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
    name: p.name.trim() || 'Player', characterId: p.characterId, color: p.color, accessory: p.accessory,
  });

  const createFlow = async (settings: any, profOverride?: Profile, autoStart = false) => {
    setBusy(true);
    powerupsUsedRef.current = new Set();
    const res = await emitAck('createRoom', { ...identityOf(profOf(profOverride)), settings });
    setBusy(false);
    if (!res?.ok) { notify(res?.error || 'Could not create the room.', 'bad'); return; }
    storeSession(res);
    sfx('join');
    if (autoStart) {
      await emitAck('setReady', { ready: true });
      const started = await emitAck('startMatch', {});
      if (!started?.ok) notify(started?.error || 'Could not start.', 'bad');
    }
  };

  const joinFlow = async (code: string, password?: string, profOverride?: Profile) => {
    setBusy(true);
    const res = await emitAck('joinRoom', { ...identityOf(profOf(profOverride)), code: code.toUpperCase(), password });
    setBusy(false);
    if (!res?.ok) { notify(res?.error || 'Could not join that room.', 'bad'); return res; }
    storeSession(res);
    sfx('join');
    return res;
  };

  const quickFlow = async (profOverride?: Profile) => {
    setBusy(true);
    const res = await emitAck('quickMatch', { ...identityOf(profOf(profOverride)), settings: { mode: 'mind-wars', rounds: 5 } });
    setBusy(false);
    if (!res?.ok) { notify(res?.error || 'Quick match failed.', 'bad'); return; }
    storeSession(res);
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

    const meId = view.youId;
    const meStanding = results.standings.find((s: any) => s.id === meId);
    if (!meStanding || meStanding.isSpectator) return;
    const p = profileRef.current;
    const history = results.history || [];
    let correct = 0, answers = 0, uniques = 0, bluffFools = 0;
    const flags = new Set<string>();
    const categoryStats = { ...p.categoryStats };
    for (const round of history) {
      const cat = round.category || round.mode;
      for (const e of round.entries || []) {
        if (e.playerId !== meId) continue;
        const answered = e.answer && !String(e.answer).startsWith('(no');
        if (answered) answers += 1;
        if (e.correct) correct += 1;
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
    const today = new Date().toISOString().slice(0, 10);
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
    const rivals = { ...(p.rivals || {}) };
    for (const s of results.standings) {
      if (s.id === meId || s.isBot || s.isSpectator) continue;
      const key = String(s.name || 'Player').toLowerCase();
      const prevR = rivals[key] || { name: s.name, characterId: s.characterId, color: s.color, theyBeatMe: 0, iBeatThem: 0, lastAt: 0 };
      rivals[key] = {
        ...prevR, characterId: s.characterId, color: s.color, lastAt: Date.now(),
        theyBeatMe: prevR.theyBeatMe + (s.score > meStanding.score ? 1 : 0),
        iBeatThem: prevR.iBeatThem + (meStanding.score > s.score ? 1 : 0),
      };
    }
    const album = [...(p.album || [])];
    const seenAlbum = new Set(album.map((a) => a.text.toLowerCase()));
    for (const round of history) {
      if (round.mode !== 'odd-mind') continue;
      const myEntry = (round.entries || []).find((e: any) => e.playerId === meId);
      if (myEntry?.canonical && myEntry?.groupSize === 1 && myEntry?.correct) {
        const text = String(myEntry.canonical);
        if (!seenAlbum.has(text.toLowerCase())) {
          album.push({ text, category: round.category || 'Odd Mind', at: Date.now() });
          seenAlbum.add(text.toLowerCase());
        }
      }
    }
    const lastMatch = {
      mode: results.mode || 'mind-wars', code: view.code, won,
      place: contenders.findIndex((x: any) => x.id === meId) + 1 || 0,
      players: contenders.length, winnerName: winner?.name || '', at: Date.now(),
    };

    const xpGain = 20 + correct * 2 + uniques * 5 + history.length * 2 + (won ? 30 : 5);
    const next: Profile = {
      ...p,
      xp: p.xp + xpGain,
      games: p.games + 1,
      wins: p.wins + (won ? 1 : 0),
      roundsPlayed: p.roundsPlayed + history.length,
      correctAnswers: p.correctAnswers + correct,
      totalAnswers: p.totalAnswers + answers,
      uniqueAnswers: p.uniqueAnswers + uniques,
      categoryStats,
      daily, streak, rivals, album: album.slice(-80), lastMatch, hatsUnlocked,
      history: [{
        code: view.code, at: Date.now(), mode: results.mode || 'mind-wars',
        rounds: history.length, place: contenders.findIndex((s: any) => s.id === meId) + 1 || 0,
        players: contenders.length, score: meStanding.score, winnerScore: winner?.score ?? 0,
        correct, answers, uniques,
        perfectRound: flags.has('perfect-like'),
        winByOne: won && margin === 1, comeback,
        lastSecondCorrect: flags.has('lastSecondCorrect'),
        daily: !!results.daily, practiceBots: !!results.practiceBots,
        won,
      }, ...p.history].slice(0, 60),
    };
    const before = new Set(p.achievements);
    next.achievements = computeAchievements(next, { bluffFools, flags: matchFlags });
    const fresh = next.achievements.filter((id) => !before.has(id));
    updateProfile(next);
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
      setTimeout(() => {
        notify(`🏆 Achievement unlocked: ${fresh.map((id) => ACHIEVEMENTS.find((a) => a.id === id)?.name || id).join(', ')}`, 'power');
        sfx('win');
      }, 900);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view?.results]);

  const rootClass = [
    `ts-${profile.settings.textSize}`,
    profile.settings.contrast ? 'contrast' : '',
    profile.settings.reducedMotion ? 'rm' : '',
  ].filter(Boolean).join(' ');

  const inRoom = !!view;
  const showInvite = inviteCode && !inviteDismissed && !inRoom;

  return (
    <div className={`app-shell ${rootClass}`}>
      {inRoom && (
        <header className="topbar">
          <button type="button" className="logo-mini" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} aria-label="OFFBEAT home">
            <span className="o-dot">O</span>FFBEAT
          </button>
          <span className="chip mono" aria-label={`Room ${view.code}`}>ROOM {view.code}</span>
          {view.settings.daily && <span className="chip" style={{ background: 'var(--butter)' }}>DAILY</span>}
          <span className="conn-dot chip" style={{ background: 'var(--grass)' }}>● connected</span>
        </header>
      )}

      {challenge && !inRoom && (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 16px 0' }}>
          <div className="paper-card" style={{ padding: '12px 18px', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }} role="status">
            <Character id={9} color="#F33B24" size={44} mood="confident" />
            <span style={{ fontWeight: 700 }}>🔗 A friend challenged you — same questions, same chaos. Beat their score!</span>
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

      {!inRoom && (
        <Home
          profile={profile}
          onSaveProfile={updateProfile}
          busy={busy}
          onCreate={(settings, prof) => void createFlow(settings, prof)}
          onJoin={(code, password, prof) => void joinFlow(code, password, prof)}
          onQuick={(prof) => void quickFlow(prof)}
          onDaily={(prof) => void createFlow({ mode: 'mind-wars', rounds: 7, daily: true }, prof, true)}
          onSolo={(prof) => void createFlow({ mode: 'mind-wars', rounds: 5, botsEnabled: true, practiceBots: 3 }, prof, true)}
          onOpenPanel={(kind) => setPanel(kind as PanelKind)}
        />
      )}

      {inRoom && view.status === 'lobby' && (
        <Lobby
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
          onStealBet={async () => emitAck('stealBet', {})}
          onWager={async (amount: number) => emitAck('placeWager', { amount })}
        />
      )}

      {inRoom && view.status === 'finished' && (
        <Results
          view={view}
          humour={profile.settings.humour}
          notify={notify}
          onRematch={async () => { const r = await emitAck('rematch', {}); if (r?.ok === false) notify(r.error, 'bad'); }}
          onBackLobby={async () => { const r = await emitAck('backToLobby', {}); if (r?.ok === false) notify(r.error, 'bad'); }}
          onLeave={() => void leaveFlow()}
        />
      )}

      {panel && (
        <Panels
          kind={panel}
          profile={profile}
          onSaveProfile={updateProfile}
          onClose={() => setPanel(null)}
          notify={notify}
          onPlayPack={(pack) => { void createFlow({ mode: 'mind-wars', rounds: Math.min(10, pack.questions.length || 5), customPack: pack }, undefined, false); }}
        />
      )}

      <div className="float-reactions" aria-hidden="true">
        {reactions.map((r) => (
          <span key={r.id} className="float-reaction" style={{ left: `${r.left}%` }}>{r.text}</span>
        ))}
      </div>
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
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
