// Local player profile, progression, achievements and match history.
// In this release guest profiles persist in localStorage; the SQL schema
// (database/schema.sql) defines the same shapes for cloud accounts later.

export interface Settings {
  sound: boolean; volume: number; humour: boolean; vibration: boolean;
  reducedMotion: boolean; contrast: boolean; dark?: boolean; textSize: 'm' | 'l' | 'xl';
  language: 'en' | 'hi' | 'hinglish';
  theme?: string;
  tvSize?: boolean;
}

export interface MatchRecord {
  code: string; at: number; mode: string; rounds: number;
  place: number; players: number; score: number; winnerScore: number;
  correct: number; answers: number; uniques: number;
  perfectRound: boolean; winByOne: boolean; comeback: boolean;
  lastSecondCorrect: boolean; daily: boolean; practiceBots: boolean;
  won: boolean;
  teamWon?: boolean;
}

export interface StreakState {
  current: number; best: number; lastPlayedDate: string;
  freezeAvailable: boolean; days: string[];
}
export interface RivalRecord {
  name: string; characterId: number; color: string;
  theyBeatMe: number; iBeatThem: number; lastAt: number;
  lastMargin?: number; // their score minus mine in the most recent meeting (+ = they won)
}
export interface AlbumSticker { text: string; category: string; at: number }
export interface LastMatch {
  mode: string; code: string; won: boolean; place: number;
  players: number; winnerName: string; at: number;
}

export interface Profile {
  name: string; characterId: number; color: string; accessory: string;
  xp: number; games: number; wins: number; roundsPlayed: number;
  correctAnswers: number; totalAnswers: number; uniqueAnswers: number;
  categoryStats: Record<string, { a: number; c: number }>;
  achievements: string[];
  history: MatchRecord[];
  daily: { streak: number; lastDate: string; bestScore: number; playedDates: string[] };
  settings: Settings;
  streak: StreakState;
  rivals: Record<string, RivalRecord>;
  album: AlbumSticker[];
  lastMatch: LastMatch | null;
  hatsUnlocked: string[];
  /* batch-1 revamp */
  title?: string;
  bestByMode?: Record<string, { score: number; at: number }>;
  fastestCorrect?: { ms: number; at: number; answer: string; category: string } | null;
  fastestWeek?: { ms: number; at: number; answer: string; category: string } | null;
  lastRoom?: { code: string; mode: string; at: number } | null;
  // ---- OFFBEAT 2.0 (Batch 3) ----
  glasses?: boolean;
  signatureMood?: string;
  outfit?: string;
  reactionMsTotal?: number;
  reactionCount?: number;
  characterMastery?: Record<string, { plays: number; xp: number }>;
  characterAlbumUnlocked?: string[];
  adventure?: { world: number; cleared: number[] };
  blockedNames?: string[];
  weeklyClaimed?: string[];
  seenQuestions?: string[];
}

export const defaultProfile = (): Profile => ({
  name: '', characterId: 0, color: '#F33B24', accessory: 'none',
  xp: 0, games: 0, wins: 0, roundsPlayed: 0, correctAnswers: 0, totalAnswers: 0, uniqueAnswers: 0,
  categoryStats: {}, achievements: [], history: [],
  daily: { streak: 0, lastDate: '', bestScore: 0, playedDates: [] },
  streak: { current: 0, best: 0, lastPlayedDate: '', freezeAvailable: true, days: [] },
  rivals: {}, album: [], lastMatch: null, hatsUnlocked: [],
  title: '', bestByMode: {}, fastestCorrect: null, fastestWeek: null, lastRoom: null,
  glasses: false, signatureMood: 'happy', outfit: 'classic',
  reactionMsTotal: 0, reactionCount: 0, characterMastery: {}, characterAlbumUnlocked: [],
  adventure: { world: 0, cleared: [] }, blockedNames: [], weeklyClaimed: [], seenQuestions: [],
  settings: {
    sound: true, volume: 0.6, humour: true, vibration: true,
    reducedMotion: false, contrast: false, dark: false, textSize: 'm', language: 'en',
  },
});

const KEY = 'offbeat-profile-v1';
export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultProfile();
    const parsed = JSON.parse(raw);
    const base = defaultProfile();
    return {
      ...base, ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      streak: { ...base.streak, ...(parsed.streak || {}) },
      rivals: parsed.rivals || {},
      album: Array.isArray(parsed.album) ? parsed.album : [],
      hatsUnlocked: Array.isArray(parsed.hatsUnlocked) ? parsed.hatsUnlocked : [],
      title: typeof parsed.title === 'string' ? parsed.title : '',
      bestByMode: parsed.bestByMode && typeof parsed.bestByMode === 'object' ? parsed.bestByMode : {},
      fastestCorrect: parsed.fastestCorrect || null,
      fastestWeek: parsed.fastestWeek || null,
      lastRoom: parsed.lastRoom || null,
      glasses: !!parsed.glasses,
      signatureMood: typeof parsed.signatureMood === 'string' ? parsed.signatureMood : 'happy',
      outfit: typeof parsed.outfit === 'string' ? parsed.outfit : 'classic',
      reactionMsTotal: Number(parsed.reactionMsTotal) || 0,
      reactionCount: Number(parsed.reactionCount) || 0,
      characterMastery: parsed.characterMastery && typeof parsed.characterMastery === 'object' ? parsed.characterMastery : {},
      characterAlbumUnlocked: Array.isArray(parsed.characterAlbumUnlocked) ? parsed.characterAlbumUnlocked : [],
      adventure: parsed.adventure && typeof parsed.adventure === 'object' ? parsed.adventure : { world: 0, cleared: [] },
      blockedNames: Array.isArray(parsed.blockedNames) ? parsed.blockedNames : [],
      weeklyClaimed: Array.isArray(parsed.weeklyClaimed) ? parsed.weeklyClaimed : [],
      seenQuestions: Array.isArray(parsed.seenQuestions) ? parsed.seenQuestions.slice(-400) : [],
    };
  } catch { return defaultProfile(); }
}
export function saveProfile(p: Profile) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* private mode */ }
}

export const levelFromXp = (xp: number) => Math.floor(Math.sqrt(xp / 60)) + 1;
export const xpForLevel = (lvl: number) => 60 * (lvl - 1) * (lvl - 1);

export interface Achievement { id: string; name: string; desc: string }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-game', name: 'First Steps', desc: 'Finish your first match' },
  { id: 'first-win', name: 'Hello, Winner', desc: 'Win a match' },
  { id: 'win-5', name: 'Regular Champion', desc: 'Win 5 matches' },
  { id: 'win-10', name: 'Trophy Shelf', desc: 'Win 10 matches' },
  { id: 'games-10', name: 'Ten-Match Milestone', desc: 'Complete 10 matches' },
  { id: 'games-25', name: 'Quarter-Century Club', desc: 'Complete 25 matches' },
  { id: 'games-50', name: 'Offbeat Veteran', desc: 'Complete 50 matches' },
  { id: 'correct-10', name: 'Warming Up', desc: 'Answer 10 questions correctly' },
  { id: 'correct-50', name: 'Book Smart', desc: 'Answer 50 questions correctly' },
  { id: 'correct-150', name: 'Walking Encyclopedia', desc: 'Answer 150 questions correctly' },
  { id: 'unique-1', name: 'Certified Odd Mind', desc: 'Submit a unique valid Odd Mind answer' },
  { id: 'unique-5', name: 'Beautifully Alone', desc: 'Submit 5 unique answers' },
  { id: 'unique-20', name: 'Professional Contrarian', desc: 'Submit 20 unique answers' },
  { id: 'perfect-round', name: 'Suspiciously Intelligent', desc: 'Score a perfect round' },
  { id: 'win-by-one', name: 'By One Point!', desc: 'Win a match by a single point' },
  { id: 'comeback', name: 'Ridiculous Comeback', desc: 'Win after being last partway through' },
  { id: 'last-second', name: 'Last Second Legend', desc: 'Answer correctly in the final moments' },
  { id: 'no-power-win', name: 'Pure Brain', desc: 'Win a match without using a power-up' },
  { id: 'big-score', name: 'Score Machine', desc: 'Score 500+ points in one match' },
  { id: 'big-score-1000', name: 'Four Figures', desc: 'Score 1000+ points in one match' },
  { id: 'rounds-100', name: 'Century of Rounds', desc: 'Play 100 rounds' },
  { id: 'rounds-500', name: 'Marathon Mind', desc: 'Play 500 rounds' },
  { id: 'accuracy-60', name: 'Sharp Shooter', desc: 'Reach 60% accuracy over 30+ answers' },
  { id: 'accuracy-80', name: 'Surgical Precision', desc: 'Reach 80% accuracy over 50+ answers' },
  { id: 'category-master', name: 'Category Master', desc: 'Hit 80% in any category (5+ answers)' },
  { id: 'two-cats-master', name: 'Double Specialist', desc: 'Hit 80% in two categories (5+ answers each)' },
  { id: 'daily-1', name: 'Daily Debut', desc: 'Play a daily challenge' },
  { id: 'daily-streak-3', name: 'Three-Day Streak', desc: 'Play daily challenges on 3 different days' },
  { id: 'daily-streak-7', name: 'Week of Wonders', desc: 'Play daily challenges on 7 different days' },
  { id: 'daily-best', name: 'Daily Champion', desc: 'Score 400+ in a daily challenge' },
  { id: 'multiplayer-2', name: 'Party Starter', desc: 'Finish a match with 2+ humans' },
  { id: 'crowd-6', name: 'Full House', desc: 'Finish a match with 6+ players' },
  { id: 'bluff-fool-3', name: 'Master of Deception', desc: 'Fool 3+ players with your bluffs (tracked over matches)' },
  { id: 'survivor', name: 'Last Brain Standing', desc: 'Win a Knowledge Survival match' },
  { id: 'estimator', name: 'Human Calculator', desc: 'Score 90+ on an Estimate round' },
  { id: 'pixel-eye', name: 'Eagle Eye', desc: 'Solve a Pixel Panic picture in the first third' },
  { id: 'chain-5', name: 'Chain Link', desc: 'Make 5+ chain contributions in one round' },
  { id: 'timeline-perfect', name: 'Time Traveller', desc: 'Order a Timeline round perfectly' },
  { id: 'level-5', name: 'Level 5', desc: 'Reach level 5' },
  { id: 'level-10', name: 'Level 10 Legend', desc: 'Reach level 10' },
  { id: 'comeback-ace', name: 'Comeback Ace', desc: 'Succeed a comeback challenge (+100 bonus)' },
  { id: 'boss-slayer', name: 'Boss Slayer', desc: 'Help defeat a Boss Battle boss' },
  { id: 'decoder', name: 'Emoji Decoder', desc: 'Decode an Emoji Decoder puzzle' },
  { id: 'artist', name: 'Drawing Disaster Artist', desc: 'Get guessed in Drawing Disaster' },
  { id: 'storyteller', name: 'Storyteller', desc: 'Write a 60+ point Story Builder sentence' },
  { id: 'team-player', name: 'Team Player', desc: 'Win a team match' },
  { id: 'legend-rank', name: 'OFFBEAT Legend', desc: 'Reach the Legend skill rank' },
];

/** Re-derive earned achievements from aggregate stats + match history.
 *  `extra` carries strike-counters that only the live match knows. */
export function computeAchievements(p: Profile, extra?: { bluffFools?: number; flags?: string[] }): string[] {
  const have = new Set(p.achievements);
  const add = (id: string) => have.add(id);
  const h = p.history;
  if (p.games >= 1) add('first-game');
  if (p.wins >= 1) add('first-win');
  if (p.wins >= 5) add('win-5');
  if (p.wins >= 10) add('win-10');
  if (p.games >= 10) add('games-10');
  if (p.games >= 25) add('games-25');
  if (p.games >= 50) add('games-50');
  if (p.correctAnswers >= 10) add('correct-10');
  if (p.correctAnswers >= 50) add('correct-50');
  if (p.correctAnswers >= 150) add('correct-150');
  if (p.uniqueAnswers >= 1) add('unique-1');
  if (p.uniqueAnswers >= 5) add('unique-5');
  if (p.uniqueAnswers >= 20) add('unique-20');
  if (h.some((m) => m.perfectRound)) add('perfect-round');
  if (h.some((m) => m.winByOne)) add('win-by-one');
  if (h.some((m) => m.comeback)) add('comeback');
  if (h.some((m) => m.lastSecondCorrect)) add('last-second');
  if (h.some((m) => m.score >= 500)) add('big-score');
  if (h.some((m) => m.score >= 1000)) add('big-score-1000');
  if (p.roundsPlayed >= 100) add('rounds-100');
  if (p.roundsPlayed >= 500) add('rounds-500');
  const acc = p.totalAnswers > 0 ? p.correctAnswers / p.totalAnswers : 0;
  if (p.totalAnswers >= 30 && acc >= 0.6) add('accuracy-60');
  if (p.totalAnswers >= 50 && acc >= 0.8) add('accuracy-80');
  const masters = Object.values(p.categoryStats).filter((s) => s.a >= 5 && s.c / s.a >= 0.8);
  if (masters.length >= 1) add('category-master');
  if (masters.length >= 2) add('two-cats-master');
  if (p.daily.playedDates.length >= 1) add('daily-1');
  if (p.daily.playedDates.length >= 3) add('daily-streak-3');
  if (p.daily.playedDates.length >= 7) add('daily-streak-7');
  if (p.daily.bestScore >= 400) add('daily-best');
  if (h.some((m) => m.players >= 2)) add('multiplayer-2');
  if (h.some((m) => m.players >= 6)) add('crowd-6');
  if (h.some((m) => m.mode === 'survival' && m.won)) add('survivor');
  if (extra?.bluffFools && extra.bluffFools >= 3) add('bluff-fool-3');
  if (extra?.flags?.includes('no-power-win') && p.wins >= 1) add('no-power-win');
  if (extra?.flags?.includes('estimator')) add('estimator');
  if (extra?.flags?.includes('pixel-eye')) add('pixel-eye');
  if (extra?.flags?.includes('chain-5')) add('chain-5');
  if (extra?.flags?.includes('timeline-perfect')) add('timeline-perfect');
  if (extra?.flags?.includes('comeback-ace')) add('comeback-ace');
  if (extra?.flags?.includes('boss-slayer')) add('boss-slayer');
  if (extra?.flags?.includes('decoder')) add('decoder');
  if (extra?.flags?.includes('artist')) add('artist');
  if (extra?.flags?.includes('storyteller')) add('storyteller');
  if (h.some((m) => (m as any).teamWon)) add('team-player');
  if (skillRank(p).id === 'legend') add('legend-rank');
  if (levelFromXp(p.xp) >= 5) add('level-5');
  if (levelFromXp(p.xp) >= 10) add('level-10');
  return ACHIEVEMENTS.filter((a) => have.has(a.id)).map((a) => a.id);
}


/* ---------------- revamp: streaks, album, rivals ---------------- */

/** Local calendar date (YYYY-MM-DD) — streaks run on the player's local day. */
export function localDateKey(d: Date = new Date()): string {
  const y = d.getFullYear(), mo = String(d.getMonth() + 1).padStart(2, '0'), da = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}
export function shiftDateKey(key: string, deltaDays: number): string {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + deltaDays);
  return localDateKey(d);
}
export function daysBetweenKeys(a: string, b: string): number {
  const da = new Date(`${a}T12:00:00`).getTime(), db = new Date(`${b}T12:00:00`).getTime();
  return Math.round((db - da) / 86400000);
}

/** Advance the daily streak for a finished match today. One freeze per 7-day run. */
export function applyStreakToday(prev: StreakState, today: string = localDateKey()): StreakState {
  if (prev.lastPlayedDate === today) return prev;
  let { current, freezeAvailable } = prev;
  if (prev.lastPlayedDate) {
    const gap = daysBetweenKeys(prev.lastPlayedDate, today);
    if (gap === 1) current += 1;
    else if (gap === 2 && freezeAvailable) { freezeAvailable = false; current += 1; }
    else current = 1;
  } else current = 1;
  if (current > 0 && current % 7 === 0) freezeAvailable = true;
  const days = [...prev.days.filter((d) => d !== today), today].slice(-120);
  return { current, best: Math.max(prev.best, current), lastPlayedDate: today, freezeAvailable, days };
}

/** Hats earned at streak milestones 3 / 7 / 30 days. */
export const STREAK_HATS: { days: number; id: string; label: string }[] = [
  { days: 3, id: 'party', label: 'Party Hat (3-day streak)' },
  { days: 7, id: 'crown', label: 'Streak Crown (7-day streak)' },
  { days: 30, id: 'halo', label: 'Halo (30-day streak)' },
];
export function hatsForStreak(current: number, already: string[]): string[] {
  const earned = STREAK_HATS.filter((h) => current >= h.days).map((h) => h.id);
  return [...new Set([...already, ...earned])];
}

/** The friend who has beaten you the most times on this device. */
export function topRival(p: Profile): RivalRecord | null {
  const list = Object.values(p.rivals).filter((r) => r.theyBeatMe > 0);
  if (!list.length) return null;
  return list.sort((a, b) => b.theyBeatMe - a.theyBeatMe || b.lastAt - a.lastAt)[0];
}

/** Holiday season window (Dec 20 – Jan 2, local): Santa mode + snow. */
export function isHolidaySeason(d: Date = new Date()): boolean {
  const mo = d.getMonth(), day = d.getDate();
  return (mo === 11 && day >= 20) || (mo === 0 && day <= 2);
}

/* ---------------- batch 1: bests, titles, tiers, IST daily ---------------- */

/** India Standard Time calendar date (YYYY-MM-DD) for any instant. */
export function istDateKey(d: Date = new Date()): string {
  return new Date(d.getTime() + 330 * 60000).toISOString().slice(0, 10);
}

export interface TierDef { id: string; label: string; icon: string; min: number }
export function tierForScore(score: number): TierDef {
  if (score >= 900) return { id: 'diamond', label: 'Diamond', icon: '💎', min: 900 };
  if (score >= 650) return { id: 'gold', label: 'Gold', icon: '🥇', min: 650 };
  if (score >= 400) return { id: 'silver', label: 'Silver', icon: '🥈', min: 400 };
  if (score >= 150) return { id: 'bronze', label: 'Bronze', icon: '🥉', min: 150 };
  if (score > 0) return { id: 'rookie', label: 'Rookie', icon: '🌱', min: 1 };
  return { id: 'none', label: 'Unplayed', icon: '○', min: 0 };
}

/** Highest single-match score across every mode. */
export function overallBest(p: Profile): { mode: string; score: number; at: number } | null {
  const entries = Object.entries(p.bestByMode || {});
  if (!entries.length) return null;
  const [mode, b] = entries.sort((a, b2) => b2[1].score - a[1].score)[0];
  return { mode, score: b.score, at: b.at };
}

export interface TitleDef { id: string; label: string }
export const TITLES: TitleDef[] = [
  { id: 'first-steps', label: 'First Steps 🌱' },
  { id: 'hot-streak', label: 'Hot Streak 🔥' },
  { id: 'daily-demon', label: "Daily Demon 📅" },
  { id: 'rival-slayer', label: 'Rival Slayer ⚔️' },
  { id: 'gold-bests', label: 'Gold Bests 🥇' },
  { id: 'odd-legend', label: 'Odd Legend 🏷️' },
  { id: 'speedster', label: 'Speedster ⚡' },
  { id: 'daily-champion', label: 'Daily Champion 👑' },
  { id: 'level-10', label: 'Level 10 Legend ⭐' },
];
export function earnedTitles(p: Profile): TitleDef[] {
  const has = new Set<string>();
  if (p.games >= 1) has.add('first-steps');
  if ((p.streak?.current || 0) >= 3) has.add('hot-streak');
  if ((p.daily?.playedDates?.length || 0) >= 7) has.add('daily-demon');
  if (Object.values(p.rivals || {}).some((r) => r.iBeatThem >= 3)) has.add('rival-slayer');
  if (Object.values(p.bestByMode || {}).some((b) => b.score >= 650)) has.add('gold-bests');
  if ((p.album?.length || 0) >= 10) has.add('odd-legend');
  if (p.fastestCorrect && p.fastestCorrect.ms < 3000) has.add('speedster');
  if ((p.daily?.bestScore || 0) >= 400) has.add('daily-champion');
  if (levelFromXp(p.xp || 0) >= 10) has.add('level-10');
  return TITLES.filter((t) => has.has(t.id));
}

/** Deterministic album rarity from the answer text itself. */
export function albumRarity(text: string, category = ''): 'Epic' | 'Rare' | 'Common' {
  const key = `${category}:${text.toLowerCase()}`;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  const r = h % 100;
  return r < 10 ? 'Epic' : r < 40 ? 'Rare' : 'Common';
}


/* ---------------- OFFBEAT 2.0: themes, ranks, missions, seasons ---------------- */

export interface ThemeDef { id: string; label: string; icon: string; minLevel: number }
export const THEMES_LIST: ThemeDef[] = [
  { id: 'classic', label: 'Classic Paper', icon: '📰', minLevel: 1 },
  { id: 'classroom', label: 'Classroom', icon: '🏫', minLevel: 2 },
  { id: 'comic', label: 'Comic Book', icon: '💥', minLevel: 3 },
  { id: 'retro', label: 'Retro Arcade', icon: '🕹️', minLevel: 5 },
  { id: 'space', label: 'Deep Space', icon: '🚀', minLevel: 6 },
  { id: 'midnight', label: 'Midnight Ink', icon: '🌙', minLevel: 8 },
];
export function themeUnlocked(p: Profile, themeId: string): boolean {
  const t = THEMES_LIST.find((x) => x.id === themeId);
  if (!t) return true;
  if (p.settings?.dark && themeId === 'midnight') return true;
  return levelFromXp(p.xp || 0) >= t.minLevel;
}

export interface SkillRank { id: string; label: string; icon: string; next: number | null }
export function skillScore(p: Profile): number {
  const acc = p.totalAnswers > 0 ? p.correctAnswers / p.totalAnswers : 0;
  return Math.round(levelFromXp(p.xp || 0) * 10 + p.wins * 8 + p.correctAnswers * 0.4 + acc * 60 + p.uniqueAnswers * 1.5);
}
export function skillRank(p: Profile): SkillRank {
  const s = skillScore(p);
  if (s >= 320) return { id: 'legend', label: 'OFFBEAT Legend', icon: '👑', next: null };
  if (s >= 220) return { id: 'mastermind', label: 'Mastermind', icon: '🧠', next: 320 };
  if (s >= 130) return { id: 'genius', label: 'Genius', icon: '🔬', next: 220 };
  if (s >= 55) return { id: 'thinker', label: 'Thinker', icon: '💡', next: 130 };
  return { id: 'rookie', label: 'Rookie', icon: '🌱', next: 55 };
}

export interface Mission { id: string; label: string; icon: string; cur: number; goal: number; done: boolean }
export function weeklyMissions(p: Profile, todayKeyStr?: string): Mission[] {
  const today = todayKeyStr || localDateKey();
  const since = shiftDateKey(today, -6);
  const week = (p.history || []).filter((m) => new Date(m.at).toISOString().slice(0, 10) >= since || m.at >= Date.now() - 7 * 86400000);
  const weekUniques = week.reduce((s2, m) => s2 + (m.uniques || 0), 0);
  const weekWins = week.filter((m) => m.won).length;
  const weekTeamWins = week.filter((m) => (m as any).teamWon).length;
  const newCats = Object.values(p.categoryStats || {}).filter((c) => c.a >= 3 && c.c / Math.max(1, c.a) >= 0.6).length;
  return [
    { id: 'week-play-3', label: 'Play 3 matches this week', icon: '🎮', cur: Math.min(3, week.length), goal: 3, done: week.length >= 3 },
    { id: 'week-win-2', label: 'Win 2 matches this week', icon: '🏆', cur: Math.min(2, weekWins), goal: 2, done: weekWins >= 2 },
    { id: 'week-unique-3', label: 'Find 3 unique answers this week', icon: '🏷️', cur: Math.min(3, weekUniques), goal: 3, done: weekUniques >= 3 },
    { id: 'week-team-1', label: 'Win a team match this week', icon: '🤝', cur: Math.min(1, weekTeamWins), goal: 1, done: weekTeamWins >= 1 },
    { id: 'week-master-cat', label: 'Be sharp (60%+) in 2 categories', icon: '🎯', cur: Math.min(2, newCats), goal: 2, done: newCats >= 2 },
  ];
}

export interface SeasonDef { id: string; label: string; icon: string }
export function currentSeason(d: Date = new Date()): SeasonDef {
  const m = d.getMonth() + 1;
  if (m === 12 || m === 1) return { id: 'winter-lights', label: 'Winter Lights Season', icon: '❄️' };
  if (m >= 3 && m <= 5) return { id: 'cricket-heat', label: 'Cricket Heat Season', icon: '🏏' };
  if (m >= 6 && m <= 9) return { id: 'monsoon-mind', label: 'Monsoon Mind Season', icon: '🌧️' };
  return { id: 'festive-autumn', label: 'Festive Autumn Season', icon: '🪔' };
}
export function seasonGames(p: Profile): number {
  const season = currentSeason();
  const nowMs = Date.now();
  const seasonStartYear = new Date().getFullYear();
  const start = season.id === 'winter-lights' ? new Date(seasonStartYear, 11, 1).getTime() : 0;
  return (p.history || []).filter((m) => season.id === 'winter-lights' ? m.at >= start : nowMs - m.at <= 92 * 86400000).length;
}

/** Performance analytics derived from lifetime stats + recent form. */
export function performanceAnalytics(p: Profile) {
  const acc = p.totalAnswers > 0 ? Math.round((p.correctAnswers / p.totalAnswers) * 100) : 0;
  const avgReaction = p.reactionCount ? Math.round(p.reactionMsTotal / p.reactionCount) : null;
  const cats = Object.entries(p.categoryStats || {}).filter(([, s]) => s.a >= 3)
    .map(([cat, s]) => ({ cat, pct: Math.round((s.c / s.a) * 100), a: s.a })).sort((a, b) => b.pct - a.pct);
  const originality = p.totalAnswers > 0 ? Math.round((p.uniqueAnswers / p.totalAnswers) * 100) : 0;
  const recent = (p.history || []).slice(0, 10);
  const prior = (p.history || []).slice(10, 20);
  const accOf = (arr: typeof recent) => {
    const a = arr.reduce((s2, m) => s2 + (m.answers || 0), 0);
    const c = arr.reduce((s2, m) => s2 + (m.correct || 0), 0);
    return a ? Math.round((c / a) * 100) : null;
  };
  const trend = accOf(recent) != null && accOf(prior) != null ? (accOf(recent) as number) - (accOf(prior) as number) : null;
  return { accuracy: acc, avgReactionMs: avgReaction, strongest: cats[0] || null, weakest: cats[cats.length - 1] || null, originalityPct: originality, trend };
}

/** Mode recommendation for a desired group size + time budget (honest, local heuristics). */
export function recommendMode(p: Profile, players: number, minutes: number): { mode: string; why: string } {
  const played = Object.keys(p.bestByMode || {});
  const favourite = played.length ? Object.entries(p.bestByMode || {}).sort((a, b) => b[1].score - a[1].score)[0][0] : 'mind-wars';
  if (p.games === 0) return { mode: 'mind-wars', why: 'First time? Mind Wars tours every mechanic in 5 friendly rounds.' };
  if (players >= 4 && minutes >= 10) return { mode: 'fake-friend', why: `${players} players and ${minutes} minutes is perfect chaos for a Fake Friend hunt.` };
  if (players >= 3 && minutes >= 10) return { mode: 'boss-battle', why: 'With a crew this size, beat the boss together — everyone scores.' };
  if (players === 1 && minutes <= 5) return { mode: 'speed', why: 'Five minutes solo? Speed Round is pure reflex training.' };
  if (minutes <= 5) return { mode: 'emoji-decoder', why: 'Quick to explain, quick to finish — ideal for a short break.' };
  if (minutes >= 15) return { mode: 'mind-wars', why: 'Long session: the mixed tournament earns its keep.' };
  return { mode: favourite, why: `Your best score so far is in this one — defend the crown (${favourite}).` };
}

export const ACCOUNT_KEY = 'offbeat-account-v1';
export function loadAccountToken(): string {
  try { return localStorage.getItem(ACCOUNT_KEY) || ''; } catch { return ''; }
}
export function saveAccountToken(tok: string) {
  try { tok ? localStorage.setItem(ACCOUNT_KEY, tok) : localStorage.removeItem(ACCOUNT_KEY); } catch { /* private mode */ }
}

export const ACCOUNT_ID_KEY = 'offbeat-account-id-v1';
export function loadAccountId(): string {
  try { return localStorage.getItem(ACCOUNT_ID_KEY) || ''; } catch { return ''; }
}
export function saveAccountId(id: string) {
  try { id ? localStorage.setItem(ACCOUNT_ID_KEY, id) : localStorage.removeItem(ACCOUNT_ID_KEY); } catch { /* private mode */ }
}
