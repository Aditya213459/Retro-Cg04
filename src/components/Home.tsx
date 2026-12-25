import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Character, { CHARACTER_META } from './Characters';
import type { Profile } from '../progression';
import {
  localDateKey, shiftDateKey, isHolidaySeason, topRival, STREAK_HATS,
  daysBetweenKeys, istDateKey, levelFromXp, xpForLevel, overallBest, tierForScore, albumRarity,
  recommendMode, skillRank, currentSeason, seasonGames, weeklyMissions, performanceAnalytics,
} from '../progression';
import { MODES, modeMeta } from '../../shared/questions';
import { t } from '../i18n';
import { sfx, buzz } from '../audio';

const COLORS = ['#F33B24', '#244BFF', '#52B86A', '#FFDA45', '#FF91B8', '#171717'];
const ACCESSORIES = [
  { id: 'none', label: 'None' }, { id: 'cap', label: 'Cap' }, { id: 'bow', label: 'Bow' },
  { id: 'shades', label: 'Shades' }, { id: 'star', label: 'Star' }, { id: 'medal', label: 'Medal' },
  { id: 'headphones', label: '🎧 Headphones' }, { id: 'tiara', label: '👑 Tiara' }, { id: 'flower', label: '🌸 Flower' },
  { id: 'wizard', label: '🧙 Wizard hat' }, { id: 'scarf', label: '🧣 Scarf' }, { id: 'mohawk', label: '💙 Mohawk' },
  { id: 'glasses', label: '👓 Glasses' }, { id: 'party', label: '🎉 Party hat' },
];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SPEECH: Record<number, string[]> = {
  0: ['I counted the letters. Twice.', 'What if we lose? …Kidding. (Sort of.)', 'Four sides. Zero doubts.'],
  1: ['I have opinions about spoons.', 'Round is a lifestyle.'],
  2: ['*determined pencil noises*', 'I carried the T. The T is heavy.', 'Write it down, frame it.'],
  3: ['I was born ready.', 'That question? Easy. Next.', 'Third time lucky? I am the third time.'],
  4: ['I have five tips and no chill.', 'Point at the answer and win.'],
  5: ['Ask me anything. I dare you.', 'Curiosity is my cardio.'],
  6: ['Page 1 of my brain says: hello.', 'I read about this yesterday.', 'Footnote: you are doing great.'],
  7: ['I measured the room. Vibes: excellent.', 'Precision is a party trick.'],
  8: ['I am basically a trophy with legs.', 'Shine bright, answer faster.'],
  9: ['I have seen things. Most were answers.', 'My memory is a beautiful attic.'],
  10: ['I see you hovering.', 'All eyes on the room code.', 'Blink and you miss the point. Literally.'],
  11: ['I run on pure drama.', 'THE PLOT TWISTS, DARLING.'],
  12: ['I think in questions.', 'Answer me this: ready?'],
  13: ['Who? What? Where?', 'Excellent question. Next?', 'I have one more question. Obviously.'],
  14: ['Small notes, giant brain.', 'I remember everything you forget.'],
  15: ['Class is in session, tiny geniuses.', 'Homework: have fun.'],
};
const ODD_PROMPTS = [
  'Name a fruit.', 'Name a snack you could eat right now.', 'Name a city you dream of visiting.',
  'Name a pet you wish you had.', 'Name a song everyone knows.', 'Name a superpower (short!).',
  'Name a breakfast food.', 'Name a place to hide a treasure.', 'Name a one-word movie review.',
  'Name a colour of socks.', 'Name a thing you shout at traffic.', 'Name a shortcut to happiness.',
  'Name a dinosaur (real or not).', 'Name a thing in your pocket right now.', 'Name a vegetable you actually like.',
  'Name a rain sound.', 'Name a cartoon villain.', 'Name a word for your mood today.',
  'Name a snack from your childhood.', 'Name a place you never want to visit.', 'Name a musical instrument.',
  'Name a lie everyone tells.', 'Name a thing that is always lost.', 'Name a flavour of ice cream.',
  'Name a superhero sidekick.', 'Name a gadget you badly need.', 'Name a sound that wakes you up.',
  'Name a fictional school subject.',
];
const THEMES = ['Bollywood Night', 'Cricket Fever', 'Space Oddities', 'Foodie Week', 'Chhattisgarh Pride', 'Brain Teasers'];
const MODE_DIFFICULTY: Record<string, number> = {
  'odd-mind': 2, 'brain-bridge': 2, estimate: 2, bluff: 3, 'category-chaos': 2, survival: 3,
  chain: 2, 'who-knows': 1, pixel: 3, timeline: 2, 'odd-one': 1, 'higher-lower': 1,
  'two-truths': 2, speed: 2, 'mind-wars': 2, 'fake-friend': 3, 'santa-sack': 1,
  'emoji-decoder': 2, 'reverse-trivia': 2, 'secret-category': 2, 'drawing-disaster': 1,
  'memory-mayhem': 2, 'boss-battle': 1, 'story-builder': 1, 'sound-detective': 1,
};
const MODE_EMOJI: Record<string, string> = {
  'odd-mind': '💬', 'brain-bridge': '🌉', estimate: '🎯', bluff: '🤥', 'category-chaos': '🌀',
  survival: '🏝️', chain: '🔗', 'who-knows': '🧠', pixel: '🖼️', timeline: '🕰️', 'odd-one': '👀',
  'higher-lower': '⬆️', 'two-truths': '🤐', speed: '⚡', 'mind-wars': '⭐', 'fake-friend': '👺', 'santa-sack': '🎅',
  'emoji-decoder': '🔤', 'reverse-trivia': '🔁', 'secret-category': '🕵️', 'drawing-disaster': '🎨',
  'memory-mayhem': '🧩', 'boss-battle': '👹', 'story-builder': '📖', 'sound-detective': '👂',
};
const SPOTLIGHT_MODES = ['fake-friend', 'speed', 'survival', 'pixel', 'timeline', 'odd-one', 'boss-battle', 'emoji-decoder', 'drawing-disaster'];
const CHALLENGE_MSGS = [
  'Arre, beat my OFFBEAT score if you can 😏 Same questions, same chaos:',
  'Same questions, same chaos — prove you are smarter than me 🔗',
  'Yeh lo challenge! Jeet ke dikhao 😤',
];
function diffDots(mode: string): string {
  const n = MODE_DIFFICULTY[mode] || 2;
  return '●'.repeat(n) + '○'.repeat(3 - n);
}
function seasonSkin(d: Date = new Date()): { id: string; label: string } {
  const md = (d.getMonth() + 1) * 100 + d.getDate();
  if (md >= 1220 || md <= 102) return { id: 'holiday', label: "Santa's Sack Season" };
  if (md >= 1015 && md <= 1115) return { id: 'festive', label: 'Festive Lights' };
  if (md >= 328 && md <= 531) return { id: 'cricket', label: 'Cricket Season' };
  if (md >= 615 && md <= 930) return { id: 'monsoon', label: 'Monsoon' };
  return { id: 'classic', label: '' };
}
const ODD_KEY = 'offbeat-odd-v1';
const VOTE_KEY = 'offbeat-theme-vote-v1';

function oddPromptFor(dateKey: string): string {
  let h = 0;
  for (let i = 0; i < dateKey.length; i++) h = (h * 31 + dateKey.charCodeAt(i)) >>> 0;
  return ODD_PROMPTS[h % ODD_PROMPTS.length];
}
function loadOddRecord(): Record<string, { prompt: string; answer: string }> {
  try { return JSON.parse(localStorage.getItem(ODD_KEY) || '{}'); } catch { return {}; }
}
function saveOddRecord(rec: Record<string, { prompt: string; answer: string }>) {
  try { localStorage.setItem(ODD_KEY, JSON.stringify(rec)); } catch { /* private mode */ }
}

interface HomeProps {
  profile: Profile;
  onSaveProfile: (p: Profile) => void;
  onCreate: (settings: any, profile?: Profile, autoStart?: boolean) => void;
  onJoin: (code: string, password: string | undefined, profile?: Profile) => void;
  onQuick: (profile?: Profile) => void;
  onDaily: (profile?: Profile) => void;
  onSolo: (profile?: Profile) => void;
  onOpenPanel: (kind: string) => void;
  busy: boolean;
}

type Intent = 'friends' | 'join' | 'daily' | 'solo' | 'quick' | 'santa' | 'fake' | 'spotlight' | 'game' | 'game-room' | null;

export function SetupModal({ profile, title, cta, busy, onClose, onConfirm }: {
  profile: Profile; title: string; cta: string; busy?: boolean;
  onClose: () => void; onConfirm: (p: Profile) => void;
}) {
  const [draft, setDraft] = useState<Profile>(profile);
  const extraAccessories = (profile.hatsUnlocked || []).map((id) => ({
    id, label: STREAK_HATS.find((h) => h.id === id)?.label || id,
  }));
  const allAccessories = [...ACCESSORIES, ...extraAccessories.filter((a) => !ACCESSORIES.some((b) => b.id === a.id))];
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <p className="hand-note" style={{ float: 'right' }}>no account needed ✎</p>
        <h2 className="modal-title">{title}</h2>
        <p className="modal-sub">Pick a name and a character. We&apos;ll remember it on this device.</p>
        <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div style={{ flex: '0 0 auto' }}>
            <Character id={draft.characterId} color={draft.color} accessory={draft.accessory} mood="happy" size={118} />
            <div style={{ textAlign: 'center', fontWeight: 800 }}>{CHARACTER_META[draft.characterId].name}</div>
            <div style={{ textAlign: 'center', fontSize: '.78rem', opacity: .75, maxWidth: 150 }}>{CHARACTER_META[draft.characterId].trait}</div>
          </div>
          <div style={{ flex: 1, minWidth: 230 }}>
            <div className="field">
              <label htmlFor="setup-name">Display name</label>
              <input id="setup-name" className="input" value={draft.name} maxLength={24} placeholder="e.g. Aditya" onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
            </div>
            <div className="field">
              <span className="field-label">Colour</span>
              <div className="swatch-row">
                {COLORS.map((c) => (
                  <button key={c} type="button" aria-label={`Colour ${c}`} className={`swatch ${draft.color === c ? 'selected' : ''}`} style={{ background: c }} onClick={() => setDraft({ ...draft, color: c })} />
                ))}
              </div>
            </div>
            <div className="field">
              <span className="field-label">Accessory</span>
              <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
                {allAccessories.map((a) => (
                  <button key={a.id} type="button" className={`chip ${draft.accessory === a.id ? 'selected' : ''}`} style={draft.accessory === a.id ? { background: 'var(--butter)' } : undefined} onClick={() => setDraft({ ...draft, accessory: a.id })}>{a.label}</button>
                ))}
              </div>
              <span className="field-hint">Cosmetics only — zero gameplay advantage, forever. Streak hats unlock at 3/7/30 days.</span>
            </div>
          </div>
        </div>
        <div className="field" style={{ marginTop: 8 }}>
          <span className="field-label">Character</span>
          <div className="char-grid">
            {CHARACTER_META.map((m, i) => (
              <button key={m.name} type="button" className={`char-cell ${draft.characterId === i ? 'selected' : ''}`} onClick={() => { setDraft({ ...draft, characterId: i }); sfx('click'); }} aria-pressed={draft.characterId === i}>
                <Character id={i} color={draft.color} size={52} mood={i === draft.characterId ? 'celebrating' : 'idle'} />
                <span className="char-name">{i + 1}. {m.name}</span>
              </button>
            ))}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className={`btn btn-vermilion ${busy ? 'is-busy' : ''}`} style={{ flex: 1 }} disabled={busy} onClick={() => onConfirm({ ...draft, name: draft.name.trim() || 'Player' })}>{busy ? '⏳ Connecting…' : cta}</button>
          <button type="button" className="btn" onClick={onClose}>Back</button>
        </div>
      </div>
    </div>
  );
}

function useDailyCountdown() {
  const [left, setLeft] = useState('');
  useEffect(() => {
    const tick = () => {
      const nowMs = Date.now();
      const ist = new Date(nowMs + 330 * 60000);
      const next = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + 1) - 330 * 60000;
      const diff = Math.max(0, next - nowMs);
      const h = Math.floor(diff / 3600000), mi = Math.floor(diff / 60000) % 60, sec = Math.floor(diff / 1000) % 60;
      setLeft(`${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}:${String(sec).padStart(2, '0')}`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);
  return left;
}

function SnowLayer({ count = 26 }: { count?: number }) {
  const flakes = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: (i * 37.7) % 100,
    delay: (i % 9) * 1.7,
    duration: 9 + (i % 5) * 3,
    size: 11 + (i % 4) * 5,
  })), [count]);
  return (
    <div className="snow-layer" aria-hidden="true">
      {flakes.map((f, i) => (
        <span key={i} className="snow-flake" style={{ left: `${f.left}%`, animationDelay: `${f.delay}s`, animationDuration: `${f.duration}s`, fontSize: f.size }}>❄</span>
      ))}
    </div>
  );
}

export default function Home({ profile, onSaveProfile, onCreate, onJoin, onQuick, onDaily, onSolo, onOpenPanel, busy }: HomeProps) {
  const lang = profile.settings.language;
  const [intent, setIntent] = useState<Intent>(null);
  const [code, setCode] = useState<string[]>(['', '', '', '', '', '']);
  const [codeErr, setCodeErr] = useState(false);
  const [speech, setSpeech] = useState<{ id: number; text: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [oddDraft, setOddDraft] = useState('');
  const [oddBusy, setOddBusy] = useState(false);
  const [oddRecord, setOddRecord] = useState(loadOddRecord);
  const [oddCounts, setOddCounts] = useState<{ today: any; yesterday: any }>({ today: null, yesterday: null });
  const [openRooms, setOpenRooms] = useState<any[]>([]);
  const [votePick, setVotePick] = useState<string | null>(null);
  const [challengeLink, setChallengeLink] = useState('');
  const [challengeCopied, setChallengeCopied] = useState(false);
  const [tickIdx, setTickIdx] = useState(0);
  const [dailyScores, setDailyScores] = useState<any[]>([]);
  const [dailyLoading, setDailyLoading] = useState(true);
  const [gamesQuery, setGamesQuery] = useState('');
  const [gameMode, setGameMode] = useState('mind-wars');
  const [freshCount, setFreshCount] = useState(0);
  const [msgCopied, setMsgCopied] = useState(false);
  const [modeVote, setModeVote] = useState<string | null>(() => {
    try { return localStorage.getItem('offbeat-mode-vote-v1'); } catch { return null; }
  });
  const [burst, setBurst] = useState(0);
  const [recPlayers, setRecPlayers] = useState(2);
  const [recMinutes, setRecMinutes] = useState(10);
  const [guidedSeen, setGuidedSeen] = useState(() => { try { return !!localStorage.getItem('offbeat-guided-v1'); } catch { return true; } });
  const [spotMode] = useState(() => {
    try {
      const saved = localStorage.getItem('offbeat-mode-vote-v1');
      if (saved && MODES.some((m) => m.id === saved)) return saved;
    } catch { /* ignore */ }
    return SPOTLIGHT_MODES[Math.abs([...localDateKey()].reduce((a, c) => a + c.charCodeAt(0), 0)) % SPOTLIGHT_MODES.length];
  });
  const [introDone, setIntroDone] = useState(() => {
    if (typeof window === 'undefined') return true;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return reduced || !!sessionStorage.getItem('offbeat-seen');
  });
  const introRef = useRef<HTMLDivElement>(null);
  const dailyLeft = useDailyCountdown();
  const codeRefs = useRef<(HTMLInputElement | null)[]>([]);

  const todayKey = localDateKey();
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const holiday = isHolidaySeason();
  const streakNow = profile.streak?.current || 0;
  const playedToday = profile.streak?.lastPlayedDate === todayKey;
  const rival = topRival(profile);
  const recentRivals = Object.values(profile.rivals || {}).sort((a, b) => b.lastAt - a.lastAt);
  const lastMatch = profile.lastMatch;
  const stamps = useMemo(() => {
    const days = profile.streak?.days || [];
    return Array.from({ length: 7 }, (_, i) => {
      const key = shiftDateKey(todayKey, i - 6);
      const d = new Date(`${key}T12:00:00`);
      return { key, inked: days.includes(key), label: 'SMTWTFS'[d.getDay()], today: i === 6 };
    });
  }, [profile.streak?.days, todayKey]);

  const season = seasonSkin();
  const overall = overallBest(profile);
  const lvl = levelFromXp(profile.xp || 0);
  const xpPct = Math.min(100, Math.max(0, (((profile.xp || 0) - xpForLevel(lvl)) / Math.max(1, xpForLevel(lvl + 1) - xpForLevel(lvl))) * 100));
  const goldCount = Object.values(profile.bestByMode || {}).filter((b) => b.score >= 650).length;
  const topBests = Object.entries(profile.bestByMode || {}).sort((a, b) => b[1].score - a[1].score).slice(0, 3);
  const monthInfo = useMemo(() => {
    const parts = todayKey.split('-').map(Number);
    const y = parts[0], m = parts[1];
    const first = new Date(y, m - 1, 1);
    const blanks = first.getDay();
    const lastDay = new Date(y, m, 0).getDate();
    const daysSet = new Set(profile.streak?.days || []);
    const arr = Array.from({ length: lastDay }, (_, i) => {
      const key = `${y}-${String(m).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`;
      return { key, day: i + 1, inked: daysSet.has(key), today: key === todayKey };
    });
    return { blanks, arr, inkedCount: arr.filter((d) => d.inked).length, monthName: first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) };
  }, [profile.streak?.days, todayKey]);
  const freezeRem = streakNow % 7;
  const freezeIn = profile.streak?.freezeAvailable ? 0 : (freezeRem === 0 ? 7 : 7 - freezeRem);
  const freezePct = profile.streak?.freezeAvailable ? 100 : Math.min(100, (freezeRem / 7) * 100);
  const ladder = [
    { d: 1, icon: '🌱', label: 'XP boost' }, { d: 3, icon: '🎉', label: 'Party Hat' },
    { d: 7, icon: '👑', label: 'Crown' }, { d: 14, icon: '🏷️', label: 'Title' }, { d: 30, icon: '😇', label: 'Halo' },
  ];
  const achProgress = [
    { label: 'Daily Debut', cur: Math.min(1, profile.daily?.playedDates?.length || 0), goal: 1 },
    { label: 'Three-Day Streak', cur: Math.min(3, streakNow), goal: 3 },
    { label: 'Week of Wonders', cur: Math.min(7, streakNow), goal: 7 },
    { label: 'Daily Champion 400+', cur: Math.min(400, profile.daily?.bestScore || 0), goal: 400 },
  ];
  const comebackPending = !!profile.streak?.lastPlayedDate && daysBetweenKeys(profile.streak.lastPlayedDate, todayKey) >= 2 && !playedToday;
  const oddStreakDays = (() => {
    const keys = new Set(Object.keys(oddRecord));
    let cur: string | null = keys.has(todayKey) ? todayKey : (keys.has(yesterdayKey) ? yesterdayKey : null);
    let n = 0;
    while (cur && keys.has(cur)) { n += 1; cur = shiftDateKey(cur, -1); }
    return n;
  })();
  const themeToday = THEMES[[...todayKey].reduce((a, c) => a + c.charCodeAt(0), 0) % THEMES.length];
  const tickerMessages = [
    `🎨 Today's theme: ${themeToday}`,
    dailyScores[0] ? `🏆 Daily leader: ${dailyScores[0].name} · ${dailyScores[0].score}` : `📅 Daily resets in ${dailyLeft} IST`,
    streakNow > 0 ? (playedToday ? `🔥 ${streakNow}-day streak — today inked ✓` : `🔥 ${streakNow}-day streak — play today to keep it!`) : '✨ New here? Tap the characters, they talk.',
    openRooms.length > 0 ? `🏠 ${openRooms.length} public room${openRooms.length === 1 ? '' : 's'} waiting below` : '⚡ Quick Match finds you a room in seconds',
    season.label ? `${season.id === 'holiday' ? '🎄' : '✨'} ${season.label} is on` : '🎮 17 modes · 5,172 questions · zero downloads',
  ];
  const greeting = profile.name.trim()
    ? `Hey ${profile.name.trim()} 👋${playedToday ? ' — streak inked today ✓' : streakNow > 0 ? ' — your streak is waiting 👀' : ' — ready for chaos?'}`
    : 'Hey, player 👋 — ready for chaos?';
  const isMonday = new Date().getDay() === 1;
  const weekAgo = shiftDateKey(todayKey, -6);
  const mondayPlayed = (profile.streak?.days || []).filter((d) => d >= weekAgo).length;
  const albumLast7 = (profile.album || []).filter((a) => Date.now() - a.at <= 7 * 86400000).length;
  const rc: Record<string, number> = { Epic: 0, Rare: 0, Common: 0 };
  (profile.album || []).forEach((st) => { rc[albumRarity(st.text, st.category)] += 1; });
  const albumRarityLine = `${rc.Epic} Epic ✦ ${rc.Rare} Rare ✦ ${rc.Common} Common`;
  const dailyLeadMine = !!dailyScores[0] && (profile.daily?.bestScore || 0) > 0
    && dailyScores[0].name === (profile.name.trim() || 'Player') && dailyScores[0].score === profile.daily.bestScore;
  const recentRoom = profile.lastRoom && profile.lastRoom.code && Date.now() - profile.lastRoom.at < 2 * 3600000 ? profile.lastRoom : null;
  const recentMins = recentRoom ? Math.max(1, Math.round((Date.now() - recentRoom.at) / 60000)) : 0;
  const spotlightMeta = modeMeta(spotMode as any);
  const seasonalBanner = (() => {
    const nowD = new Date();
    const todayUtc = Date.UTC(nowD.getFullYear(), nowD.getMonth(), nowD.getDate());
    const daysUntil = (mo: number, day: number) => {
      let diff = Math.round((Date.UTC(nowD.getFullYear(), mo - 1, day) - todayUtc) / 86400000);
      if (diff < 0) diff += 365;
      return diff;
    };
    if (season.id === 'festive' || season.id === 'cricket' || season.id === 'monsoon') {
      const ends: Record<string, [number, number]> = { festive: [11, 15], cricket: [5, 31], monsoon: [9, 30] };
      const e = ends[season.id];
      const diff = Math.round((Date.UTC(nowD.getFullYear(), e[0] - 1, e[1]) - todayUtc) / 86400000);
      const icons: Record<string, string> = { festive: '🪔', cricket: '🏏', monsoon: '🌧️' };
      return { icon: icons[season.id], title: `${season.label} is live!`, sub: `Ends in ${diff} day${diff === 1 ? '' : 's'} — play it with your crew.`, action: 'friends' };
    }
    const cands = [
      { d: daysUntil(10, 15), label: 'Festive Lights', icon: '🪔', action: 'friends' },
      { d: daysUntil(3, 28), label: 'Cricket Season', icon: '🏏', action: 'friends' },
      { d: daysUntil(6, 15), label: 'Monsoon', icon: '🌧️', action: 'friends' },
      { d: daysUntil(12, 20), label: "Santa's Sack returns", icon: '🎅', action: 'santa' },
    ].sort((a, b) => a.d - b.d);
    const c = cands[0];
    return c && c.d <= 30 ? { icon: c.icon, title: `${c.label} in ${c.d} day${c.d === 1 ? '' : 's'}`, sub: 'Get your crew ready.', action: c.action } : null;
  })();

  // Friday theme vote (stored on this device)
  const isFriday = new Date().getDay() === 5;
  const mondayKey = shiftDateKey(todayKey, -((new Date().getDay() + 6) % 7));
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(VOTE_KEY) || 'null');
      if (saved?.mondayKey === mondayKey) setVotePick(saved.pick);
    } catch { /* ignore */ }
  }, [mondayKey]);

  // Today's Odd Question: live counts from this server
  const loadOdd = async () => {
    try {
      const [tRes, yRes] = await Promise.all([
        fetch(`/api/odd-question?date=${todayKey}`), fetch(`/api/odd-question?date=${yesterdayKey}`),
      ]);
      setOddCounts({ today: await tRes.json().catch(() => null), yesterday: await yRes.json().catch(() => null) });
    } catch { /* offline — card still answers locally */ }
  };
  useEffect(() => { void loadOdd(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  useEffect(() => {
    const id = setInterval(() => setTickIdx((v) => v + 1), 4000);
    return () => clearInterval(id);
  }, []);

  // Today's daily leaderboard (IST seed, shared with the match-save post)
  useEffect(() => {
    let alive = true;
    fetch(`/api/challenge/scores?seed=${encodeURIComponent('daily-' + istDateKey())}`)
      .then((r) => r.json())
      .then((j) => { if (alive && Array.isArray(j?.scores)) setDailyScores(j.scores); })
      .catch(() => { /* offline */ })
      .finally(() => { if (alive) setDailyLoading(false); });
    return () => { alive = false; };
  }, []);

  // Fresh admin-imported questions badge (real count from this server)
  useEffect(() => {
    let alive = true;
    fetch('/api/admin/imports')
      .then((r) => r.json())
      .then((j) => { if (alive && typeof j?.count === 'number') setFreshCount(j.count); })
      .catch(() => { /* no badge offline */ });
    return () => { alive = false; };
  }, []);

  // Classifieds: real public lobby rooms from this server
  useEffect(() => {
    let alive = true;
    const pull = async () => {
      try {
        const res = await fetch('/api/stats');
        const json = await res.json();
        if (alive && res.ok) setOpenRooms(Array.isArray(json.rooms) ? json.rooms : []);
      } catch { /* keep last list */ }
    };
    void pull();
    const id = setInterval(pull, 30000);
    return () => { alive = false; clearInterval(id); };
  }, []);

  useEffect(() => {
    if (introDone || profile.settings.reducedMotion) return;
    const letters = introRef.current?.querySelectorAll('.intro-letter');
    const carrier = introRef.current?.querySelector('.intro-carrier');
    const overlay = introRef.current;
    if (!letters?.length || !overlay) { setIntroDone(true); return; }
    const tl = gsap.timeline({ onComplete: () => { sessionStorage.setItem('offbeat-seen', '1'); setIntroDone(true); } });
    tl.fromTo(letters[0], { y: -320, rotation: -24, opacity: 0 }, { y: 0, rotation: 0, opacity: 1, duration: 0.55, ease: 'bounce.out' })
      .fromTo(letters[1], { scale: 0, rotation: 260 }, { scale: 1, rotation: 0, duration: 0.5, ease: 'back.out(2.2)' }, '-=0.25')
      .fromTo(letters[2], { y: 240, scaleY: 0.3 }, { y: 0, scaleY: 1, duration: 0.45, ease: 'elastic.out(1,0.5)' }, '-=0.2')
      .fromTo(Array.from(letters).slice(3, 6), { y: -160, opacity: 0 }, { y: 0, opacity: 1, duration: 0.4, stagger: 0.09, ease: 'power2.out' }, '-=0.2')
      .fromTo(carrier, { x: -220, opacity: 0 }, { x: 0, opacity: 1, duration: 0.5, ease: 'power2.out' }, '-=0.25')
      .fromTo(letters[6], { y: -60, rotation: 30 }, { y: 8, rotation: -8, duration: 0.35, ease: 'power2.in' }, '-=0.1')
      .to(letters[6], { y: 0, rotation: 0, duration: 0.3, ease: 'bounce.out' })
      .to(overlay, { opacity: 0, duration: 0.3, delay: 0.25 });
    return () => { tl.kill(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [introDone]);

  const fullCode = useMemo(() => code.join(''), [code]);
  const setCell = (i: number, v: string) => {
    const clean = v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(-1);
    const next = [...code];
    next[i] = clean;
    setCode(next);
    setCodeErr(false);
    if (clean && i < 5) codeRefs.current[i + 1]?.focus();
  };
  const cycleCell = (i: number, dir: 1 | -1) => {
    const cur = code[i] || 'A';
    let idx = CODE_ALPHABET.indexOf(cur);
    if (idx < 0) idx = 0;
    const nextCh = CODE_ALPHABET[(idx + dir + CODE_ALPHABET.length) % CODE_ALPHABET.length];
    setCell(i, nextCh);
    sfx('tick');
  };

  const openIntent = (i: Exclude<Intent, null>) => {
    if (busy) return;
    sfx('click'); buzz(15);
    if (i === 'join' && fullCode.length < 6) { setCodeErr(true); buzz(60); return; }
    setIntent(i);
  };

  const playGame = (mode: string, solo: boolean) => {
    if (busy) return;
    sfx('click'); buzz(15);
    if (!profile.name.trim()) {
      setGameMode(mode);
      setIntent(solo ? 'game' : 'game-room');
      return;
    }
    const rounds = mode === 'santa-sack' ? 8 : 5;
    if (solo) onCreate({ mode, rounds, botsEnabled: true, practiceBots: 3 }, profile, true);
    else onCreate({ mode, rounds }, profile);
  };

  const castModeVote = (id: string) => {
    setModeVote(id);
    try { localStorage.setItem('offbeat-mode-vote-v1', id); } catch { /* ignore */ }
    sfx('power'); buzz(20);
  };

  const confirmSetup = (p: Profile) => {
    onSaveProfile(p);
    const it = intent;
    setIntent(null);
    if (it === 'friends') onCreate({ mode: 'mind-wars', rounds: 10 }, p);
    else if (it === 'join') onJoin(fullCode, undefined, p);
    else if (it === 'daily') onDaily(p);
    else if (it === 'solo') onSolo(p);
    else if (it === 'quick') onQuick(p);
    else if (it === 'santa') onCreate({ mode: 'santa-sack', rounds: 8 }, p);
    else if (it === 'game') onCreate({ mode: gameMode, rounds: gameMode === 'santa-sack' ? 8 : 5, botsEnabled: true, practiceBots: 3 }, p, true);
    else if (it === 'game-room') onCreate({ mode: gameMode, rounds: gameMode === 'santa-sack' ? 8 : 5 }, p);
    else if (it === 'spotlight') onCreate({ mode: spotMode, rounds: 5 }, p);
    else if (it === 'fake') onCreate({ mode: 'fake-friend', rounds: 5 }, p);
  };

  const intentTitle = intent === 'friends' ? 'Create your room' : intent === 'join' ? `Join room ${fullCode}` : intent === 'daily' ? "Today's daily challenge" : intent === 'solo' ? 'Solo practice' : intent === 'santa' ? "Santa's Sack 🎄" : (intent === 'game' || intent === 'game-room') ? `${MODE_EMOJI[gameMode] || '🎮'} ${modeMeta(gameMode as any).name}` : intent === 'spotlight' ? `Tonight's Spotlight — ${modeMeta(spotMode as any).name}` : intent === 'fake' ? 'Fake Friend 👺' : 'Quick match';
  const intentCta = intent === 'friends' ? 'Create room' : intent === 'join' ? 'Join room' : intent === 'daily' ? 'Play today’s daily' : intent === 'solo' ? 'Start practicing' : intent === 'santa' ? 'Ho ho ho — create!' : intent === 'game' ? '▶ Play solo vs bots →' : intent === 'game-room' ? 'Create room — share the code →' : intent === 'spotlight' ? `Play ${modeMeta(spotMode as any).name} →` : intent === 'fake' ? 'Create (needs 3+ players!)' : 'Find a match';

  const lastSpeechRef = useRef<Record<number, number>>({});
  const pokeChar = (id: number) => {
    const lines = SPEECH[id] || ['Hello!'];
    let idx = Math.floor(Math.random() * lines.length);
    if (lines.length > 1 && lastSpeechRef.current[id] === idx) idx = (idx + 1) % lines.length;
    lastSpeechRef.current[id] = idx;
    setSpeech({ id, text: lines[idx] });
    setBurst(Date.now());
    sfx('join'); buzz(12);
  };

  const submitOdd = async () => {
    const answer = oddDraft.trim().slice(0, 30);
    if (!answer || oddBusy) return;
    setOddBusy(true);
    const rec = { ...oddRecord, [todayKey]: { prompt: oddPromptFor(todayKey), answer } };
    saveOddRecord(rec);
    setOddRecord(rec);
    setOddDraft('');
    try {
      await fetch('/api/odd-question', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ date: todayKey, answer }) });
      await loadOdd();
    } catch { /* local save still counts */ }
    sfx('correct'); buzz(20);
    setOddBusy(false);
  };

  const myOddToday = oddRecord[todayKey]?.answer;
  const myOddYesterday = oddRecord[yesterdayKey]?.answer;
  const todayCounts: Record<string, number> = oddCounts.today?.counts || {};
  const todayTotal: number = oddCounts.today?.total || 0;
  const myTodayCount = myOddToday ? (todayCounts[Object.keys(todayCounts).find((k) => k.toLowerCase() === myOddToday.toLowerCase()) || ''] || 0) : 0;
  const yCounts: Record<string, number> = oddCounts.yesterday?.counts || {};
  const yTotal: number = oddCounts.yesterday?.total || 0;
  const myYCount = myOddYesterday ? (yCounts[Object.keys(yCounts).find((k) => k.toLowerCase() === myOddYesterday.toLowerCase()) || ''] || 0) : 0;

  const castVote = (theme: string) => {
    setVotePick(theme);
    try { localStorage.setItem(VOTE_KEY, JSON.stringify({ mondayKey, pick: theme })); } catch { /* ignore */ }
    sfx('power'); buzz(25);
  };

  const heroAccessory = holiday ? 'santa' : (profile.hatsUnlocked?.includes('crown') ? 'crown' : profile.accessory);
  const sulking = !playedToday && profile.streak?.lastPlayedDate && shiftDateKey(profile.streak.lastPlayedDate, 2) < todayKey;

  const menuItem = (label: string, action: () => void) => (
    <button type="button" className="menu-item" onClick={() => { setMenuOpen(false); action(); }}>{label}</button>
  );

  return (
    <div>
      {!introDone && (
        <div className="intro-overlay" ref={introRef} onClick={() => { sessionStorage.setItem('offbeat-seen', '1'); setIntroDone(true); }} aria-hidden="true">
          <div className="intro-word" style={{ position: 'relative' }}>
            {['O', 'F', 'F', 'B', 'E', 'A'].map((l, i) => (
              <span key={i} className="intro-letter" style={{ color: ['#F33B24', '#171717', '#244BFF', '#171717', '#F33B24', '#52B86A'][i] }}>{l}</span>
            ))}
            <span className="intro-letter" style={{ color: '#171717' }}>T</span>
            <span className="intro-carrier" style={{ position: 'absolute', right: '-64px', bottom: '-8px' }}>
              <Character id={2} color="#FF91B8" size={56} mood="confident" />
            </span>
          </div>
          <div className="intro-hint">tap to skip the drama ↓</div>
        </div>
      )}

      {holiday && <SnowLayer />}

      <main className="home-wrap revamp-home">
        {/* ---------- top bar ---------- */}
        <header className="home-topbar">
          <div className="topbar-left">
            <button type="button" className="avatar-menu-btn" onClick={() => { setMenuOpen((v) => !v); sfx('click'); }} aria-haspopup="menu" aria-expanded={menuOpen}>
              <Character id={profile.characterId} color={profile.color} accessory={profile.accessory} glasses={profile.glasses} size={38} mood={(profile.signatureMood || 'happy') as any} />
              <span className="avatar-name">{profile.name.trim() || 'Player'}</span>
              {profile.title && <span className="chip title-chip">{profile.title}</span>}
              <span aria-hidden>▾</span>
            </button>
            {streakNow > 0 && <span className="chip streak-chip" title={`${t(lang, 'bestStreak')} ${profile.streak.best}`}>🔥 {streakNow}</span>}
          </div>
          <div className="topbar-right">
            <button type="button" className="icon-btn" aria-label={profile.settings.sound ? 'Mute sound' : 'Unmute sound'}
              onClick={() => { onSaveProfile({ ...profile, settings: { ...profile.settings, sound: !profile.settings.sound } }); if (!profile.settings.sound) sfx('click'); }}>
              {profile.settings.sound ? '🔊' : '🔇'}
            </button>
            <button type="button" className="icon-btn" aria-label="Settings" onClick={() => onOpenPanel('settings')}>⚙️</button>
          </div>
          {menuOpen && (
            <>
              <button type="button" className="menu-backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
              <nav className="home-menu" aria-label="Player menu">
                {menuItem('📊 ' + t(lang, 'stats'), () => onOpenPanel('stats'))}
                {menuItem('🎭 ' + t(lang, 'characters'), () => onOpenPanel('characters'))}
                {menuItem('📦 Question packs', () => onOpenPanel('packs'))}
                {menuItem('👥 Friends & squads', () => onOpenPanel('social'))}
                {menuItem('🎒 Offline practice & adventure', () => onOpenPanel('practice'))}
                {menuItem('🛠 Admin & question pool', () => onOpenPanel('admin'))}
                {menuItem('⚙️ ' + t(lang, 'settings'), () => onOpenPanel('settings'))}
                <label className="menu-item menu-lang">
                  🌐 Language
                  <select aria-label="Language" value={lang} onChange={(e) => onSaveProfile({ ...profile, settings: { ...profile.settings, language: e.target.value as any } })}>
                    <option value="en">English</option>
                    <option value="hi">हिन्दी</option>
                    <option value="hinglish">Hinglish</option>
                  </select>
                </label>
              </nav>
            </>
          )}
        </header>

        {holiday && (
          <div className="holiday-banner" role="status">
            <span>🎄 <strong>Holiday Edition!</strong> Santa&apos;s Sack is live until New Year — gifts, coal and emoji carols.</span>
            <button type="button" className="btn btn-sm btn-vermilion" onClick={() => openIntent('santa')} disabled={busy}>🎅 Play Santa&apos;s Sack</button>
          </div>
        )}

        {seasonalBanner && !holiday && (
          <div className="season-banner" role="status">
            <span>{seasonalBanner.icon} <strong>{seasonalBanner.title}</strong> {seasonalBanner.sub}</span>
            <button type="button" className="btn btn-sm btn-cobalt" disabled={busy}
              onClick={() => seasonalBanner.action === 'santa' ? openIntent('santa') : openIntent('friends')}>Get ready →</button>
          </div>
        )}

        {comebackPending && (
          <div className="comeback-banner" role="status">
            <span>👋 <strong>Welcome back!</strong> Your next finished match earns <strong>2× XP</strong> — shake off the rust, hero.</span>
          </div>
        )}

        {streakNow > 0 && !playedToday && new Date().getHours() >= 20 && (
          <div className="atrisk-banner" role="alert">
            <span>⚠️ <strong>Streak at risk!</strong> Play one game before midnight or lose your {streakNow}-day streak.</span>
            <button type="button" className="btn btn-sm btn-vermilion" disabled={busy} onClick={() => openIntent('daily')}>Save it — today's daily</button>
          </div>
        )}

        {/* ---------- hero ---------- */}
        <section className={`home-hero season-${season.id}`}>
          <span className="doodle d1" aria-hidden="true">★</span>
          <span className="doodle d2" aria-hidden="true">?</span>
          <span className="doodle d3" aria-hidden="true">🔥</span>
          <h1 className="wordmark" aria-label="OFFBEAT">
            {'OFFBEAT'.split('').map((l, i) => <span key={i} className="wm-letter">{l}</span>)}
          </h1>
          <p className="home-greeting">{greeting}</p>
          <p className="home-tagline">Think different. Beat your friends.</p>
          <div className="hero-ticker" role="status"><span key={tickIdx} className="ticker-item">{tickerMessages[tickIdx % tickerMessages.length]}</span></div>
          <div className="hero-ribbon" aria-label="Your records">
            {overall && <span className="chip ribbon-chip">🏆 PB {overall.score} · {modeMeta(overall.mode as any).name}</span>}
            <span className="chip ribbon-chip">⭐ Lv {lvl}<span className="xp-mini" aria-hidden="true"><i style={{ width: `${xpPct}%` }} /></span></span>
            {streakNow > 0 && <span className="chip ribbon-chip">🔥 {streakNow} day{streakNow === 1 ? '' : 's'}</span>}
            {goldCount > 0 && <span className="chip ribbon-chip">🥇 {goldCount} Gold best{goldCount === 1 ? '' : 's'}</span>}
            {freshCount > 0 && <span className="chip ribbon-chip fresh-chip">🆕 {freshCount} fresh questions</span>}
            <span className="chip ribbon-chip" title="Skill-based rank from accuracy, wins and XP — cosmetics never affect it">{skillRank(profile).icon} {skillRank(profile).label}</span>
            <span className="chip ribbon-chip">{currentSeason().icon} {currentSeason().label.split(' Season')[0]}</span>
          </div>
          <div className="hero-stage" aria-hidden="false">
            <button type="button" className="home-char bob-a" onClick={() => pokeChar(0)} aria-label="Squarelet says hello">
              <Character id={0} color={profile.characterId === 0 ? profile.color : '#244BFF'} size={84} mood={sulking ? 'sad' : 'nervous'} accessory={profile.characterId === 0 ? heroAccessory : undefined} />
            </button>
            <button type="button" className="home-char bob-b" onClick={() => pokeChar(3)} aria-label="Tri says hello">
              <Character id={3} color="#F33B24" size={92} mood={playedToday ? 'celebrating' : 'confident'} accessory={holiday ? 'santa' : undefined} />
            </button>
            <button type="button" className="home-char bob-c" onClick={() => pokeChar(2)} aria-label="Pencillo says hello">
              <Character id={2} color="#FF91B8" size={76} mood="confident" />
            </button>
            {speech && <div className="home-speech">{speech.text}</div>}
            {burst > 0 && <span key={burst} className="char-burst" aria-hidden="true">✨💥⭐</span>}
          </div>
          <p className="hand-note">psst — tap the characters. they talk.</p>
          <div className="playground" aria-hidden="true">
            <button type="button" className="walker w1" onClick={() => pokeChar(6)} aria-label="Bookworm says hello">
              <Character id={6} color="#52B86A" size={46} mood="thinking" />
            </button>
            <button type="button" className="walker w2" onClick={() => pokeChar(13)} aria-label="Query says hello">
              <Character id={13} color="#244BFF" size={42} mood="surprised" />
            </button>
            <button type="button" className="walker w3" onClick={() => pokeChar(10)} aria-label="Eyeball says hello">
              <Character id={10} color="#FF91B8" size={44} mood="happy" />
            </button>
            <button type="button" className="walker w4" onClick={() => pokeChar(15)} aria-label="Prof Tiny says hello">
              <Character id={15} color="#171717" size={40} mood="proud" />
            </button>
          </div>
        </section>

        {/* ---------- grid: phone = play → odd → streak → headline/wanted → album → classifieds; PC = 3 columns ---------- */}
        <div className="home-grid">
          <section className="hg-center" aria-label="Play">
            <button type="button" className="big-action ba-friends revamp-play" onClick={() => openIntent('friends')} disabled={busy}>
              <span className="ba-title">{t(lang, 'playFriends')}</span>
              <span className="ba-sub">Create a room → share the 6-letter code → everyone&apos;s in. No account, no downloads. <span className="daily-chip">📅 Daily resets in <span key={dailyLeft} className="flip-num mono">{dailyLeft}</span> IST</span></span>
            </button>

            <div className="big-action ba-join revamp-join" >
              <span className="ba-title">{t(lang, 'joinRoom')}</span>
              <div className={`code-boxes ${codeErr ? 'shake' : ''}`} role="group" aria-label="Room code">
                {code.map((ch, i) => (
                  <span key={i} className="code-slot">
                    <button type="button" className="code-arrow" aria-label={`Next letter for position ${i + 1}`} onClick={() => cycleCell(i, 1)}>▲</button>
                    <input
                      ref={(el) => { codeRefs.current[i] = el; }}
                      className="code-cell" value={ch} inputMode="text" autoComplete="off" maxLength={1}
                      aria-label={`Room code letter ${i + 1}`}
                      onChange={(e) => setCell(i, e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'ArrowUp') { e.preventDefault(); cycleCell(i, 1); } if (e.key === 'ArrowDown') { e.preventDefault(); cycleCell(i, -1); } if (e.key === 'Backspace' && !ch && i > 0) codeRefs.current[i - 1]?.focus(); }}
                      onPaste={(e) => { e.preventDefault(); const txt = e.clipboardData.getData('text').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); if (txt) { const arr = txt.split(''); while (arr.length < 6) arr.push(''); setCode(arr); codeRefs.current[Math.min(5, txt.length)]?.focus(); } }}
                    />
                    <button type="button" className="code-arrow" aria-label={`Previous letter for position ${i + 1}`} onClick={() => cycleCell(i, -1)}>▼</button>
                  </span>
                ))}
              </div>
              <button type="button" className="btn btn-ink btn-sm join-btn" onClick={() => openIntent('join')} disabled={busy}>
                {fullCode.length === 6 ? `Join ${fullCode}` : t(lang, 'joinRoom')}
              </button>
              {codeErr && <span style={{ fontWeight: 700, color: 'var(--vermilion)', fontSize: '.85rem' }}>Enter all 6 characters of the code first.</span>}
            </div>

            <div className="quick-icons" role="group" aria-label="More ways to play">
              <button type="button" className="quick-icon daily" onClick={() => openIntent('daily')} disabled={busy}>
                <span className="qi-emoji" aria-hidden>📅</span>
                <span className="qi-title">{t(lang, 'daily')}</span>
                <span className="qi-sub mono"><span key={dailyLeft} className="flip-num">{dailyLeft}</span> IST</span>
              </button>
              <button type="button" className="quick-icon quick" onClick={() => openIntent('quick')} disabled={busy}>
                <span className="qi-emoji" aria-hidden>⚡</span>
                <span className="qi-title">{t(lang, 'quick')}</span>
                <span className="qi-sub">open room → in!</span>
              </button>
              <button type="button" className="quick-icon solo" onClick={() => openIntent('solo')} disabled={busy}>
                <span className="qi-emoji" aria-hidden>🎧</span>
                <span className="qi-title">{t(lang, 'solo')}</span>
                <span className="qi-sub">vs labelled bots</span>
              </button>
            </div>

            <section className="paper-card daily-board" aria-label="Today's daily top scores">
              <h2 className="card-title">🏆 {t(lang, 'dailyTop5')} · {themeToday}</h2>
              {dailyLeadMine && <p className="defend-line" role="status">🥇 Your {profile.daily.bestScore} leads today — defend it!</p>}
              {dailyScores.length > 0 ? (
                <ol className="daily-top">
                  {dailyScores.slice(0, 5).map((r: any, i: number) => (
                    <li key={i}><span>{['🥇', '🥈', '🥉', '4.', '5.'][i]} {r.name}</span><strong className="mono">{r.score}</strong></li>
                  ))}
                </ol>
              ) : dailyLoading ? (
                <div className="shimmer-stack" aria-hidden="true"><span /><span /><span /></div>
              ) : <p className="field-hint">No daily scores on this server yet today — set the bar!</p>}
              <p className="field-hint">{t(lang, 'yourDailyBest')}: <strong>{profile.daily?.bestScore || '—'}</strong> · resets 12:00 AM IST</p>
            </section>

            {recentRoom && (
              <div className="recent-room" role="status">
                <span>↩️ <strong>Room {recentRoom.code}</strong>{recentRoom.mode ? ` · ${modeMeta(recentRoom.mode as any)?.name || recentRoom.mode}` : ''} · {recentMins} min ago</span>
                <button type="button" className="btn btn-sm btn-cobalt" disabled={busy} onClick={() => { sfx('click'); void onJoin(recentRoom.code, undefined, profile); }}>Rejoin</button>
              </div>
            )}

            {profile.games === 0 && !guidedSeen && (
              <section className="paper-card guided-card" aria-label="Guided first match">
                <h2 className="card-title">🎓 New here? Start with a guided match</h2>
                <p style={{ fontWeight: 600, margin: '4px 0 10px' }}>17+ games is a lot — so don&apos;t pick one yet. Mind Wars in 3 gentle rounds vs friendly bots teaches every mechanic. You can&apos;t break anything.</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-vermilion btn-sm" disabled={busy}
                    onClick={() => { try { localStorage.setItem('offbeat-guided-v1', '1'); } catch { /* ignore */ } setGuidedSeen(true); if (!profile.name.trim()) { setGameMode('mind-wars'); setIntent('game'); } else onCreate({ mode: 'mind-wars', rounds: 3, botsEnabled: true, practiceBots: 2, difficulty: 1 }, profile, true); }}>
                    ▶ Guided first match (3 rounds)
                  </button>
                  <button type="button" className="btn btn-text btn-sm" onClick={() => { try { localStorage.setItem('offbeat-guided-v1', '1'); } catch { /* ignore */ } setGuidedSeen(true); }}>I know my way around</button>
                </div>
              </section>
            )}

            <section className="paper-card recommend-card" aria-label="Recommended for your group">
              <h2 className="card-title">🧭 For your group</h2>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'end', marginTop: 6 }}>
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="rec-players">Players</label>
                  <select id="rec-players" className="select" style={{ width: 90 }} value={recPlayers} onChange={(e) => setRecPlayers(Number(e.target.value))}>
                    {[1, 2, 3, 4, 6, 8, 12].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div className="field" style={{ margin: 0 }}>
                  <label htmlFor="rec-mins">Minutes</label>
                  <select id="rec-mins" className="select" style={{ width: 100 }} value={recMinutes} onChange={(e) => setRecMinutes(Number(e.target.value))}>
                    {[5, 10, 15, 20, 30].map((n) => <option key={n} value={n}>{n} min</option>)}
                  </select>
                </div>
                {(() => {
                  const rec = recommendMode(profile, recPlayers, recMinutes);
                  const meta = modeMeta(rec.mode as any);
                  return (
                    <span role="status" style={{ fontWeight: 700 }}>
                      {MODE_EMOJI[rec.mode] || '🎮'} <strong>{meta.name}</strong> — <span style={{ opacity: .8 }}>{rec.why}</span>
                    </span>
                  );
                })()}
                <button type="button" className="btn btn-sm btn-cobalt" disabled={busy}
                  onClick={() => { const rec = recommendMode(profile, recPlayers, recMinutes); playGame(rec.mode, recPlayers === 1); }}>
                  Play it →
                </button>
              </div>
              <p className="field-hint" style={{ marginTop: 6 }}>Based on your best scores and honest heuristics — solo-with-bots when it&apos;s just you, a room when friends are coming.</p>
            </section>

            <section className="paper-card missions-card" aria-label="Weekly missions">
              <h2 className="card-title">🎯 This week&apos;s missions <span className="field-hint">· {currentSeason().label} · {seasonGames(profile)} games this season</span></h2>
              <div className="mission-list">
                {weeklyMissions(profile).map((m) => (
                  <div key={m.id} className={`mission-row ${m.done ? 'done' : ''}`}>
                    <span aria-hidden>{m.icon}</span>
                    <span style={{ flex: 1, fontWeight: 700 }}>{m.label}</span>
                    <span className="mono">{m.cur}/{m.goal} {m.done ? '✓' : ''}</span>
                  </div>
                ))}
              </div>
            </section>

            <div className="special-modes mode-cards">
              {holiday && (
                <button type="button" className="mode-card" style={{ '--mc': '#F33B24' } as any} onClick={() => openIntent('santa')} disabled={busy}>
                  <span className="mc-icon" aria-hidden>🎅</span>
                  <span className="mc-text"><strong>Santa&apos;s Sack</strong><small>Gifts · coal · emoji carols · 8 rounds</small></span>
                  <span className="mc-dots" aria-label="Difficulty 1 of 3">{diffDots('santa-sack')}</span>
                </button>
              )}
              <button type="button" className="mode-card" style={{ '--mc': '#171717' } as any} onClick={() => openIntent('fake')} disabled={busy}>
                <span className="mc-icon" aria-hidden>👺</span>
                <span className="mc-text"><strong>Fake Friend</strong><small>Spot the saboteur · 3+ players</small></span>
                <span className="mc-dots" aria-label="Difficulty 3 of 3">{diffDots('fake-friend')}</span>
              </button>
            </div>
            <button type="button" className="spotlight-card" style={{ '--mc': spotlightMeta.color } as any} onClick={() => openIntent('spotlight')} disabled={busy}>
              <span className="spot-chip">✨ Tonight&apos;s Spotlight</span>
              <span className="spot-main">
                <span className="mc-icon" aria-hidden>{MODE_EMOJI[spotMode] || '🎮'}</span>
                <span className="mc-text"><strong>{spotlightMeta.name}</strong><small>{spotlightMeta.tagline} · ⏱ {spotlightMeta.duration}s a round</small></span>
                <span className="mc-dots" aria-label={`Difficulty ${MODE_DIFFICULTY[spotMode] || 2} of 3`}>{diffDots(spotMode)}</span>
              </span>
            </button>
            <button type="button" className="btn challenge-btn" disabled={busy} onClick={() => {
              const seed = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
              setChallengeLink(`${window.location.origin}${window.location.pathname}?challenge=${seed}.mind-wars`);
              setChallengeCopied(false);
              sfx('power'); buzz(25);
            }}>🔗 Challenge Link — same questions, beat my score</button>
            {challengeLink && (
              <div className="challenge-link-box" role="status">
                <input className="input mono" readOnly value={challengeLink} aria-label="Your challenge link" onFocus={(e) => e.target.select()} />
                <button type="button" className="btn btn-sm btn-cobalt" onClick={async () => {
                  try { await navigator.clipboard.writeText(challengeLink); setChallengeCopied(true); sfx('correct'); }
                  catch { setChallengeCopied(false); }
                }}>{challengeCopied ? 'Copied ✓' : 'Copy link'}</button>
                <button type="button" className="btn btn-sm btn-vermilion" disabled={busy} onClick={() => {
                  const seed = challengeLink.split('challenge=')[1]?.split('.')[0];
                  if (seed) onCreate({ mode: 'mind-wars', rounds: 5, challengeSeed: seed, botsEnabled: true, practiceBots: 2 }, profile);
                }}>🎮 Play it now</button>
                <span className="field-hint">Send the link to a friend — they get identical questions and chase your score.</span>
                <div className="challenge-share">
                  <a className="btn btn-sm btn-grass" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer"
                    href={`https://wa.me/?text=${encodeURIComponent(`🔗 I challenged you on OFFBEAT — same questions, beat my score: ${challengeLink}`)}`}>WhatsApp</a>
                  <a className="btn btn-sm" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer"
                    href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`Beat my OFFBEAT challenge score 🔗 ${challengeLink}`)}`}>X / Twitter</a>
                  <button type="button" className="btn btn-sm btn-cobalt" onClick={async () => {
                    const msg = `${CHALLENGE_MSGS[Date.now() % CHALLENGE_MSGS.length]} ${challengeLink}`;
                    try { await navigator.clipboard.writeText(msg); setMsgCopied(true); sfx('correct'); setTimeout(() => setMsgCopied(false), 2000); } catch { /* ignore */ }
                  }}>{msgCopied ? 'Message copied ✓' : 'Copy challenge message'}</button>
                </div>
              </div>
            )}

            {/* Today's Odd Question */}
            <section className="paper-card odd-card" aria-label={t(lang, 'oddToday')}>
              <h2 className="card-title">💬 {t(lang, 'oddToday')} {oddStreakDays > 1 && <span className="chip streak-chip">🔥 {oddStreakDays}-day odd streak</span>}</h2>
              <p className="odd-prompt display">{oddPromptFor(todayKey)}</p>
              <p className="field-hint">{t(lang, 'oddSub')}</p>
              {myOddToday ? (
                <p role="status" style={{ fontWeight: 700, marginTop: 8 }}>
                  You said: <span className="mono">“{myOddToday}”</span>
                  {todayTotal > 0 && myTodayCount > 0 ? ` — ${myTodayCount} of ${todayTotal} on this server said the same.` : todayTotal > 0 ? ' — nobody else has yet. Trendsetter!' : ' — saved! First answer on this server today.'}
                </p>
              ) : (
                <form className="odd-form" onSubmit={(e) => { e.preventDefault(); void submitOdd(); }}>
                  <input className="input" value={oddDraft} onChange={(e) => setOddDraft(e.target.value)} placeholder="Your one-word-ish answer…" maxLength={30} aria-label="Your odd answer" disabled={oddBusy} />
                  <button type="submit" className="btn btn-cobalt btn-sm" disabled={oddBusy || !oddDraft.trim()}>{oddBusy ? '…' : 'Say it →'}</button>
                </form>
              )}
              {myOddToday && todayTotal > 0 && (
                <div className="odd-same-bar" role="img" aria-label={`${Math.round((myTodayCount / Math.max(1, todayTotal)) * 100)}% said the same`}>
                  <span className="prog-bar odd-bar"><i style={{ width: `${Math.max(3, Math.round((myTodayCount / Math.max(1, todayTotal)) * 100))}%` }} /></span>
                  <span className="field-hint">{Math.round((myTodayCount / Math.max(1, todayTotal)) * 100)}% said “{myOddToday}”</span>
                </div>
              )}
              {myOddYesterday && (
                <p className="field-hint" style={{ marginTop: 8 }}>
                  Yesterday you said <strong>“{myOddYesterday}”</strong>
                  {yTotal > 0 ? ` — ${myYCount} of ${yTotal} people on this server said the same.` : ' — nobody else answered it on this server.'}
                </p>
              )}
            </section>
          </section>

          <aside className="hg-left">
            {isMonday && (
              <section className="paper-card recap-card" aria-label="Weekly recap">
                <h2 className="card-title">🗓️ Weekly recap</h2>
                <p style={{ fontWeight: 700, margin: '4px 0' }}>You played <strong>{mondayPlayed}/7</strong> days last week{profile.daily?.bestScore ? ` · daily best ${profile.daily.bestScore}` : ''}{albumLast7 > 0 ? ` · ${albumLast7} new rare answer${albumLast7 === 1 ? '' : 's'} found 🏷️` : ''}</p>
                <p className="field-hint">New week, new streak. Day 1 starts with any finished match.</p>
              </section>
            )}

            {topBests.length > 0 && (
              <section className="paper-card bests-card" aria-label="Personal bests">
                <h2 className="card-title">🏆 Personal Bests</h2>
                {topBests.map(([mode, b]) => (
                  <div key={mode} className="best-row">
                    <span>{MODE_EMOJI[mode] || '🎮'} {modeMeta(mode as any)?.name || mode}</span>
                    <span className="tier-chip">{tierForScore(b.score).icon} {tierForScore(b.score).label}</span>
                    <strong className="mono">{b.score}</strong>
                  </div>
                ))}
                <button type="button" className="btn btn-text btn-sm" onClick={() => onOpenPanel('stats')}>View all bests →</button>
              </section>
            )}
            {(streakNow > 0 || (profile.streak?.days?.length ?? 0) > 0) && (
              <section className="paper-card streak-card" aria-label="Streak stamps">
                <h2 className="card-title">🔥 {streakNow} {t(lang, 'streak')} <span className="field-hint">· {t(lang, 'bestStreak')} {profile.streak.best}</span></h2>
                <div className="streak-month" role="img" aria-label={`${monthInfo.monthName}: ${monthInfo.inkedCount} days played`}>
                  <div className="sm-head"><strong>{monthInfo.monthName}</strong><span>{monthInfo.inkedCount} played</span></div>
                  <div className="sm-grid">
                    {Array.from({ length: monthInfo.blanks }, (_, i) => <span key={`b${i}`} className="sm-blank" />)}
                    {monthInfo.arr.map((d) => (
                      <span key={d.key} className={`sm-day ${d.inked ? 'inked' : ''} ${d.today ? 'today' : ''}`} title={`${d.key}${d.inked ? ' — played ✓' : ''}`}>{d.day}{d.inked ? '✓' : ''}</span>
                    ))}
                  </div>
                </div>
                <div className="reward-ladder" aria-label="Streak reward ladder">
                  {ladder.map((r) => (
                    <span key={r.d} className={streakNow >= r.d ? 'reached' : ''}>{r.icon} Day {r.d}<small>{r.label}</small></span>
                  ))}
                </div>
                <div className="freeze-row">
                  <span className="freeze-ring" style={{ '--p': `${freezePct}%` } as any} aria-hidden="true">{profile.streak?.freezeAvailable ? '🧊' : '❄️'}</span>
                  <span>{profile.streak?.freezeAvailable ? 'Freeze ready — one missed day forgiven.' : `${freezeIn} day${freezeIn === 1 ? '' : 's'} to your next freeze 🧊`}</span>
                </div>
                <div className="ach-progress">
                  {achProgress.map((r) => (
                    <div key={r.label} className="prog-row">
                      <span>{r.label}</span>
                      <span className="prog-bar" role="img" aria-label={`${Math.min(r.cur, r.goal)} of ${r.goal}`}><i style={{ width: `${Math.min(100, (r.cur / r.goal) * 100)}%` }} /></span>
                      <strong className="mono">{r.cur}/{r.goal}</strong>
                    </div>
                  ))}
                </div>
                {!playedToday && streakNow > 0 && <p className="streak-warn" role="status">⚠️ {t(lang, 'streakWarn')}</p>}
                {profile.streak.freezeAvailable && <p className="field-hint">🧊 {t(lang, 'freezeReady')} — one missed day forgiven per 7-day run.</p>}
                {profile.hatsUnlocked?.length > 0 && (
                  <p className="field-hint">Unlocked hats: {profile.hatsUnlocked.map((h) => STREAK_HATS.find((x) => x.id === h)?.label || h).join(' · ')}</p>
                )}
              </section>
            )}

            {(profile.album?.length ?? 0) > 0 && (
              <section className="paper-card album-card" aria-label={t(lang, 'album')}>
                <h2 className="card-title">🏷️ {t(lang, 'album')} <span className="field-hint">({profile.album.length})</span></h2>
                <p className="field-hint">Answers nobody else in the room gave. Pure, collectible oddness.</p>
                <p className="field-hint">✦ {albumRarityLine}</p>
                <div className="sticker-row">
                  {profile.album.slice(-8).map((st, i) => (
                    <span key={i} className={`sticker rarity-${albumRarity(st.text, st.category).toLowerCase()}`} title={`${st.category} · ${albumRarity(st.text, st.category)} · ${new Date(st.at).toLocaleDateString()}`}>{st.text}</span>
                  ))}
                </div>
              </section>
            )}
          </aside>

          <aside className="hg-right">
            {lastMatch && (
              <section className="paper-card headline-card" aria-label={t(lang, 'headline')}>
                <h2 className="card-title">📰 {t(lang, 'headline')}</h2>
                <p className="headline-text display">
                  {lastMatch.won
                    ? `“${profile.name.trim() || 'You'} wins ${modeMeta(lastMatch.mode as any).name}!”`
                    : `“${lastMatch.winnerName || 'Someone'} beats ${profile.name.trim() || 'you'} at ${modeMeta(lastMatch.mode as any).name}.”`}
                </p>
                <p className="field-hint">
                  Room {lastMatch.code} · placed #{lastMatch.place} of {lastMatch.players} · {new Date(lastMatch.at).toLocaleDateString()}
                </p>
                <button type="button" className="btn btn-vermilion btn-sm" disabled={busy}
                  onClick={() => { sfx('click'); onCreate({ mode: lastMatch.mode, rounds: lastMatch.mode === 'santa-sack' ? 8 : 5 }, profile); }}>
                  ↻ {t(lang, 'rematch')}
                </button>
              </section>
            )}

            {rival && (
              <section className="paper-card wanted-card" aria-label="Wanted poster">
                <h2 className="card-title wanted-title">{t(lang, 'wanted')}!</h2>
                <div className="wanted-body">
                  <Character id={rival.characterId} color={rival.color} size={92} mood="confident" accessory={holiday ? 'santa' : undefined} />
                  <div>
                    <p className="display" style={{ fontSize: '1.15rem', margin: 0 }}>{rival.name}</p>
                    <p className="field-hint">has beaten you {rival.theyBeatMe}× on this device{profile.settings.humour ? ' · crime: being smug about it' : ''}</p>
                    <div className="rival-bar" role="img" aria-label={`Head to head: you ${rival.iBeatThem}, ${rival.name} ${rival.theyBeatMe}`}>
                      <span className="rb-me" style={{ width: `${(rival.iBeatThem + rival.theyBeatMe) ? Math.round((rival.iBeatThem / (rival.iBeatThem + rival.theyBeatMe)) * 100) : 50}%` }} />
                      <span className="rb-them" style={{ flex: 1 }} />
                    </div>
                    <p className="field-hint">You {rival.iBeatThem} · {rival.name} {rival.theyBeatMe}{rival.lastMargin != null ? ` · last time: ${rival.lastMargin > 0 ? `lost by ${rival.lastMargin}` : rival.lastMargin < 0 ? `won by ${-rival.lastMargin}` : 'dead heat'}` : ''}</p>
                  </div>
                </div>
                <button type="button" className="btn btn-ink btn-sm" disabled={busy}
                  onClick={() => { sfx('power'); onCreate({ mode: 'mind-wars', rounds: 5 }, profile); }}>
                  ⚔️ {t(lang, 'challenge')} {rival.name}
                </button>
                <p className="field-hint">Creates a room — share the code to issue the challenge.</p>
                {recentRivals.length > 1 && (
                  <div className="recent-rivals">
                    <span className="field-hint">Recent challengers:</span>
                    {recentRivals.slice(0, 4).map((r) => (
                      <button key={r.name} type="button" className="chip rival-chip" disabled={busy}
                        onClick={() => { sfx('power'); onCreate({ mode: 'mind-wars', rounds: 5 }, profile); }}>⚔️ {r.name}</button>
                    ))}
                  </div>
                )}
              </section>
            )}

            {openRooms.length > 0 && (
              <section className="paper-card classifieds" aria-label={t(lang, 'classifieds')}>
                <h2 className="card-title">🗞️ {t(lang, 'classifieds')}</h2>
                <ul className="room-cards">
                  {openRooms.slice(0, 5).map((r: any) => {
                    const meta = modeMeta(r.mode as any);
                    const mins = Math.max(0, Math.round((Date.now() - r.createdAt) / 60000));
                    return (
                      <li key={r.code} className="room-card" style={{ '--mc': meta?.color || '#171717' } as any}>
                        <span className="room-live-dot" aria-hidden="true" />
                        <span className="room-icon" aria-hidden="true">{MODE_EMOJI[r.mode] || '🏠'}</span>
                        <span className="room-text">
                          <strong>{meta?.name || r.mode}</strong>
                          <small>{r.players}/{r.maxPlayers || 12} in · code <span className="mono">{r.code}</span> · {mins === 0 ? 'just now' : `${mins}m ago`}{r.daily ? ' · 📅 daily' : ''}</small>
                        </span>
                        <button type="button" className="btn btn-sm btn-cobalt" disabled={busy} onClick={() => {
                          const arr = r.code.padEnd(6, ' ').split('').slice(0, 6);
                          setCode(arr.map((c: string) => (c === ' ' ? '' : c)));
                          setCodeErr(false);
                          sfx('click'); buzz(15);
                          setIntent('join');
                        }}>Join</button>
                      </li>
                    );
                  })}
                </ul>
                <p className="field-hint">Real open rooms on this server — refreshed every 30 seconds.</p>
              </section>
            )}

            <section className="paper-card theme-card" aria-label="This week's theme">
              <h2 className="card-title">🎨 This week&apos;s theme</h2>
              <p className="display" style={{ fontSize: '1.25rem', margin: '2px 0' }}>{themeToday}</p>
              <p className="field-hint">The daily pack carries the theme — resets 12:00 AM IST.</p>
            </section>

            <section className="paper-card mode-vote-card" aria-label="Vote next spotlight">
              <h2 className="card-title">🗳️ Vote next spotlight</h2>
              <p className="field-hint">Your pick becomes tomorrow&apos;s Tonight&apos;s Spotlight (saved on this device).</p>
              <div className="theme-row">
                {['bluff', 'chain', 'timeline', 'who-knows'].map((mid) => (
                  <button key={mid} type="button" className={`chip theme-chip ${modeVote === mid ? 'selected' : ''}`} aria-pressed={modeVote === mid}
                    style={modeVote === mid ? { background: 'var(--butter)' } : undefined} onClick={() => castModeVote(mid)}>
                    {MODE_EMOJI[mid]} {modeMeta(mid as any).name}
                  </button>
                ))}
              </div>
              {modeVote && <p role="status" style={{ fontWeight: 700, marginTop: 8 }}>Spotlight pick: {modeMeta(modeVote as any)?.name} ✓</p>}
            </section>

            {isFriday && (
              <section className="paper-card vote-card" aria-label={t(lang, 'themeVote')}>
                <h2 className="card-title">🗳️ {t(lang, 'themeVote')}</h2>
                <p className="field-hint">Pick next week&apos;s theme (saved on this device — results drop Monday).</p>
                <div className="theme-row">
                  {THEMES.map((th) => (
                    <button key={th} type="button" className={`chip theme-chip ${votePick === th ? 'selected' : ''}`} aria-pressed={votePick === th}
                      style={votePick === th ? { background: 'var(--butter)' } : undefined} onClick={() => castVote(th)}>
                      {th}
                    </button>
                  ))}
                </div>
                {votePick && <p role="status" style={{ fontWeight: 700, marginTop: 8 }}>Your pick: {votePick} ✓</p>}
              </section>
            )}
          </aside>
        </div>

        {/* ---------- games library: every mode, individually playable ---------- */}
        <section className="games-library" aria-label={t(lang, 'gamesLibrary')}>
          <div className="games-head">
            <h2 className="display">🎮 {t(lang, 'gamesLibrary')} <span className="field-hint">— all {MODES.length} games below. Play any solo vs labelled bots instantly, or open a room for friends.</span></h2>
            <input className="input games-search" value={gamesQuery} onChange={(e) => setGamesQuery(e.target.value)} placeholder="Search games… (try “bluff”)" aria-label="Search games" />
          </div>
          <div className="games-grid">
            {[...MODES]
              .sort((a, b) => (a.id === 'mind-wars' ? -1 : b.id === 'mind-wars' ? 1 : (a.id === 'santa-sack' && holiday ? -1 : b.id === 'santa-sack' && holiday ? 1 : 0)))
              .filter((m) => !gamesQuery.trim() || `${m.name} ${m.tagline}`.toLowerCase().includes(gamesQuery.trim().toLowerCase()))
              .map((m) => {
                const best = profile.bestByMode?.[m.id];
                return (
                  <article key={m.id} className="game-lib-card" style={{ '--mc': m.color } as any}>
                    <div className="gl-top">
                      <span className="gl-icon" aria-hidden="true">{MODE_EMOJI[m.id] || '🎮'}</span>
                      {m.id === 'mind-wars' && <span className="spot-chip">⭐ Flagship</span>}
                      {m.id === 'santa-sack' && holiday && <span className="spot-chip">🎄 Live now</span>}
                      {m.id === 'fake-friend' && <span className="spot-chip">👺 3+ players</span>}
                    </div>
                    <h3>{m.name}</h3>
                    <p className="gl-tag">{m.tagline}</p>
                    <div className="gl-meta">
                      <span>⏱ {m.duration}s / round</span>
                      <span className="mc-dots" aria-label={`Difficulty ${MODE_DIFFICULTY[m.id] || 2} of 3`}>{diffDots(m.id)}</span>
                    </div>
                    <div className="gl-best">
                      {best ? <>🏆 <strong className="mono">{best.score}</strong> <span className="tier-chip">{tierForScore(best.score).icon} {tierForScore(best.score).label}</span></> : <span className="field-hint">No score yet — set one!</span>}
                    </div>
                    <div className="gl-actions">
                      <button type="button" className="btn btn-vermilion btn-sm" disabled={busy} onClick={() => playGame(m.id, true)}>▶ Solo vs bots</button>
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => playGame(m.id, false)}>👥 Room</button>
                    </div>
                  </article>
                );
              })}
          </div>
          {gamesQuery.trim() && (() => { const n = MODES.filter((m) => `${m.name} ${m.tagline}`.toLowerCase().includes(gamesQuery.trim().toLowerCase())).length; return n === 0 ? <p className="field-hint" role="status">No game matches “{gamesQuery.trim()}” — try “speed”, “pixel” or “bluff”.</p> : null; })()}
        </section>

        <nav className="home-secondary" aria-label="More">
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('how')}>{t(lang, 'howto')}</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('stats')}>{t(lang, 'stats')}</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('characters')}>{t(lang, 'characters')}</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('packs')}>Question packs</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('social')}>👥 Friends</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('practice')}>🎒 Practice offline</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('admin')}>Admin &amp; question pool</button>
          <button type="button" className="btn btn-text" onClick={() => onOpenPanel('settings')}>{t(lang, 'settings')}</button>
        </nav>
        <div className="honesty-badges" aria-label="Fair play promises">
          <span className="chip">✅ Real players only — no fake counts</span>
          <span className="chip">📅 Daily resets 12:00 AM IST</span>
          <span className="chip">🤖 Bots always labelled</span>
        </div>
        <p className="footer-note">OFFBEAT · 2–12 players · no sign-up · works on budget phones · sound is synthesized live, no downloads</p>
      </main>

      {intent && (
        <SetupModal profile={profile} title={intentTitle} cta={intentCta} busy={busy} onClose={() => setIntent(null)} onConfirm={confirmSetup} />
      )}
    </div>
  );
}
