// Question generation for every OFFBEAT mode.
// Questions are built at match time from the curated datasets in data.ts
// using a seeded RNG, so the server can honour "no repeats this session"
// and daily challenges stay reproducible per date.

import {
  COUNTRIES, ANIMALS, FOODS, CITIES, SPORTS, FRUITS, ELEMENTS, FACTS,
  ESTIMATES, BRIDGES, BLUFFS, TIMELINE_EVENTS, WHO_PROMPTS, ODD_GROUPS,
  PIXEL_SHAPES, INDIA_STATES, SANTA_MCQS, SANTA_CAROLS, SANTA_NAUGHTY, uniq,
  EMOJI_DECODES, SECRET_CATEGORIES, DRAW_WORDS, MEMORY_SCENES, SOUND_KINDS,
} from './data';
import { makeRng, shuffled, pick, hashString } from './validation';

export type ModeId =
  | 'odd-mind' | 'brain-bridge' | 'estimate' | 'bluff' | 'category-chaos'
  | 'survival' | 'chain' | 'who-knows' | 'pixel' | 'timeline'
  | 'odd-one' | 'higher-lower' | 'two-truths' | 'speed' | 'mind-wars'
  | 'fake-friend' | 'santa-sack'
  | 'emoji-decoder' | 'reverse-trivia' | 'secret-category' | 'drawing-disaster'
  | 'memory-mayhem' | 'boss-battle' | 'story-builder' | 'sound-detective';

export interface ModeMeta {
  id: ModeId; name: string; tagline: string; how: string; color: string; duration: number;
}

export const MODES: ModeMeta[] = [
  { id: 'odd-mind', name: 'Odd Mind', tagline: 'Same question, rare answers win', how: 'Answer the prompt. Unique valid answers score most — copies split the points.', color: '#F33B24', duration: 25 },
  { id: 'brain-bridge', name: 'Brain Bridge', tagline: 'Two concepts, one connecting word', how: 'Type the word or idea that links both concepts. Faster pays better.', color: '#244BFF', duration: 25 },
  { id: 'estimate', name: 'Estimate It', tagline: 'Closest guess takes the crown', how: 'Type a number. The closer to the truth, the bigger the score.', color: '#FFDA45', duration: 20 },
  { id: 'bluff', name: 'Bluff Master', tagline: 'Invent a believable lie', how: 'Stage 1: invent a fake answer. Stage 2: pick the real one. Fooling people pays.', color: '#FF91B8', duration: 30 },
  { id: 'category-chaos', name: 'Category Chaos', tagline: 'Five categories, one letter', how: 'Fill every category with something starting with the letter. Unique answers bonus.', color: '#52B86A', duration: 30 },
  { id: 'survival', name: 'Knowledge Survival', tagline: 'Three lives. Rising difficulty.', how: 'Wrong answers cost a life. Last brain standing wins.', color: '#171717', duration: 15 },
  { id: 'chain', name: 'Chain Reaction', tagline: 'End letter starts the next word', how: 'Submit a word starting with the last letter of the chain. Keep it alive!', color: '#244BFF', duration: 45 },
  { id: 'who-knows', name: 'Who Knows Me', tagline: 'Predict the featured player', how: 'One player answers privately; everyone else predicts them. Match the mind, win points.', color: '#FF91B8', duration: 20 },
  { id: 'pixel', name: 'Pixel Panic', tagline: 'Name that blurry picture', how: 'The picture sharpens over time. Guess early for maximum points — wrong guesses cost you guesses.', color: '#52B86A', duration: 30 },
  { id: 'timeline', name: 'Timeline', tagline: 'Put history in order', how: 'Drag the tickets (or use arrow keys) into chronological order.', color: '#F33B24', duration: 25 },
  { id: 'odd-one', name: 'Odd One Out', tagline: 'One of these is not like the others', how: 'Pick the item that does not belong.', color: '#FFDA45', duration: 15 },
  { id: 'higher-lower', name: 'Higher or Lower', tagline: 'Which number is bigger?', how: 'Compare the two quantities and pick the larger.', color: '#244BFF', duration: 12 },
  { id: 'two-truths', name: 'Two Truths & a Lie', tagline: 'Spot the fib', how: 'Two statements are true, one is invented. Find the lie.', color: '#FF91B8', duration: 18 },
  { id: 'speed', name: 'Speed Round', tagline: 'As many as you can, fast', how: 'Answer rapid-fire questions for 45 seconds. Correct = points, wrong = time lost.', color: '#F33B24', duration: 45 },
  { id: 'mind-wars', name: 'Mind Wars', tagline: 'The flagship mixed tournament', how: 'Ten rounds, every mechanic, power-ups and a comeback finale.', color: '#171717', duration: 20 },
  { id: 'fake-friend', name: 'Fake Friend', tagline: 'One faker hides among you', how: 'Answer quick questions about the featured player. One secret saboteur tries to blend in — unmask them at the vote!', color: '#FF91B8', duration: 20 },
  { id: 'santa-sack', name: "Santa's Sack", tagline: 'Christmas gifts, coal and carols', how: 'Answer Christmas questions, guess emoji carols and judge naughty-or-nice. Correct answers win mystery gifts!', color: '#F33B24', duration: 25 },
  { id: 'emoji-decoder', name: 'Emoji Decoder', tagline: 'Read the emoji, name the thing', how: 'An emoji sequence hides a movie, phrase or place. Decode it and type the answer.', color: '#FF91B8', duration: 25 },
  { id: 'reverse-trivia', name: 'Reverse Trivia', tagline: 'Given the answer, find the question', how: 'We give you the answer. Pick the question it belongs to.', color: '#244BFF', duration: 20 },
  { id: 'secret-category', name: 'Secret Category', tagline: 'Spot the hidden connection', how: 'Three examples share a secret category. Discover it from the options.', color: '#52B86A', duration: 20 },
  { id: 'drawing-disaster', name: 'Drawing Disaster', tagline: 'Sketch it, friends guess it', how: 'One player draws in secret while everyone else guesses. Fast guesses and a readable sketch both score.', color: '#FFDA45', duration: 45 },
  { id: 'memory-mayhem', name: 'Memory Mayhem', tagline: 'See the scene, remember the details', how: 'A picture flashes for a few seconds, then vanishes. Answer from memory!', color: '#F33B24', duration: 25 },
  { id: 'boss-battle', name: 'Boss Battle', tagline: 'Team up to beat the boss', how: 'Everyone answers together: each correct answer damages the boss. Defeat it for a team bonus — nobody loses points.', color: '#171717', duration: 20 },
  { id: 'story-builder', name: 'Story Builder', tagline: 'One sentence each, one ridiculous story', how: 'Continue the starter sentence with your own line. Longer, unique sentences score more.', color: '#FF91B8', duration: 30 },
  { id: 'sound-detective', name: 'Sound Detective', tagline: 'Hear it, name it', how: 'Listen to an original synthesized sound and identify what made it.', color: '#52B86A', duration: 20 },
];

export const modeMeta = (id: ModeId) => MODES.find((m) => m.id === id) ?? MODES[0];

/** Word banks per category (used by Odd Mind, Category Chaos, Chain). */
export const CATEGORY_BANKS: Record<string, string[]> = {
  Country: uniq(COUNTRIES.map((c) => c[0])),
  Animal: uniq(ANIMALS),
  Food: uniq(FOODS),
  City: uniq(CITIES),
  Sport: uniq(SPORTS),
  Fruit: uniq(FRUITS),
  Element: uniq(ELEMENTS.map((e) => e[1])),
  'Indian State': uniq(INDIA_STATES.map((st) => st[0])),
};

export function bankForLetter(bank: string[], letter: string): string[] {
  const L = letter.toUpperCase();
  return bank.filter((w) => w.toUpperCase().startsWith(L));
}

function lettersWith(bank: string[], min: number): string[] {
  return 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((L) => bankForLetter(bank, L).length >= min);
}

export interface Question {
  id: string;
  mode: ModeId;
  category: string;
  difficulty: 1 | 2 | 3 | 4;
  prompt: string;
  // mode-specific payloads
  letter?: string;
  valid?: string[];                 // odd-mind / chain bank
  validByCategory?: Record<string, string[]>;
  categories?: string[];
  accepted?: string[];              // brain-bridge / pixel / bluff correct
  why?: string;
  hint?: string;
  options?: string[];               // MCQ modes
  answer?: string;
  numericAnswer?: number;
  unit?: string;
  isYear?: boolean;
  bridge?: { a: string; b: string };
  shapeId?: string;
  events?: { event: string; year: number }[]; // timeline (server keeps years; client view strips)
  pair?: { aLabel: string; aValue: number; bLabel: string; bValue: number; unit: string };
  statements?: string[];
  lieIndex?: number;
  starter?: string;
  choices?: string[];               // who-knows
  subtype?: string;                 // santa-sack / fake-friend round kinds
  scene?: string[];                 // memory-mayhem flash scene
  soundKind?: string;               // sound-detective synthesized sound id
  drawWord?: string;                // drawing-disaster secret word (server only)
}

const FALSE_STATEMENTS = [
  'The Great Wall of India can be seen from the Moon.',
  'Fish sleep with their eyes wide open and never rest.',
  'Humans evolved from chimpanzees directly (chimps turned into humans).',
  'Lightning always strikes the tallest tree first.',
  'Goldfish bowls are the natural habitat of goldfish.',
  'The Sun revolves around the Earth once a day.',
  'Bats are completely blind and navigate only by sound.',
  'Sharks must swim constantly or they instantly die.',
  'Humans use only ten percent of their brains, always.',
  'Water is blue because it reflects the sky like a mirror.',
  'Coriolis force decides which way bathwater drains in your sink.',
  'A penny dropped from a skyscraper will crack the pavement.',
  'Mice love cheese above all other foods.',
  'Ostriches bury their heads in sand when scared.',
  'Glass is a liquid that flows measurably over a century.',
  'Albert Einstein failed mathematics badly at school.',
  'Vikings wore horned helmets into battle.',
  'The Great Wall of China is a single continuous wall.',
  'Bullfighting bulls charge because they hate the colour red.',
  'Humans have exactly five senses and no more.',
  'Seasons happen because Earth is closer to the Sun in summer.',
  'A goldfish has a three-second memory.',
  'Thomas Edison single-handedly invented the light bulb from scratch.',
  'Hair and fingernails keep growing for weeks after death.',
];

function mcqFromFact(rng: () => number, maxDiff = 3): Question {
  const pool = FACTS.filter((f) => f.diff <= maxDiff);
  const fact = pick(pool, rng);
  const distractors = shuffled(pool.filter((f) => f.a !== fact.a && f.cat === fact.cat), rng)
    .slice(0, 3);
  const filler = shuffled(pool.filter((f) => f.a !== fact.a && !distractors.includes(f)), rng);
  while (distractors.length < 3 && filler.length) distractors.push(filler.pop()!);
  const options = shuffled([fact.a, ...distractors.map((d) => d.a)], rng);
  return {
    id: `fact-${hashString(fact.q)}`, mode: 'survival', category: fact.cat,
    difficulty: fact.diff, prompt: fact.q, options, answer: fact.a,
    why: fact.why, hint: `Think ${fact.cat.toLowerCase()}…`,
  };
}

export type SantaKind = 'mcq' | 'carol' | 'naughty';

/** Builds one Santa's Sack question of the requested kind (server cycles kinds per round). */
export function buildSantaQuestion(rng: () => number, kind: SantaKind, used: Set<string> = new Set()): Question {
  if (kind === 'carol') {
    const avail = SANTA_CAROLS.filter((c) => !used.has(c.emoji));
    const c = pick(avail.length ? avail : SANTA_CAROLS, rng);
    used.add(c.emoji);
    return {
      id: `santa-carol-${hashString(c.emoji)}`, mode: 'santa-sack', category: 'Christmas carol',
      difficulty: 2, prompt: c.emoji, accepted: c.answers, answer: c.answers[0],
      why: c.why, hint: 'Name that carol from the emoji clue.', subtype: 'carol',
    };
  }
  if (kind === 'naughty') {
    const avail = SANTA_NAUGHTY.filter((n) => !used.has(n.statement));
    const n = pick(avail.length ? avail : SANTA_NAUGHTY, rng);
    used.add(n.statement);
    return {
      id: `santa-nn-${hashString(n.statement)}`, mode: 'santa-sack', category: 'Naughty or nice',
      difficulty: 2, prompt: n.statement, options: ['True', 'False'],
      answer: n.isTrue ? 'True' : 'False', why: n.why,
      hint: 'True or false — judge it like Santa would.', subtype: 'naughty',
    };
  }
  const avail = SANTA_MCQS.filter((f) => !used.has(f.q));
  const fact = pick(avail.length ? avail : SANTA_MCQS, rng);
  used.add(fact.q);
  const distractors = shuffled(SANTA_MCQS.filter((f) => f.a !== fact.a && f.cat === fact.cat), rng).slice(0, 3);
  const filler = shuffled(SANTA_MCQS.filter((f) => f.a !== fact.a && !distractors.includes(f)), rng);
  while (distractors.length < 3 && filler.length) distractors.push(filler.pop()!);
  const options = shuffled([fact.a, ...distractors.map((d) => d.a)], rng);
  return {
    id: `santa-mcq-${hashString(fact.q)}`, mode: 'santa-sack', category: fact.cat,
    difficulty: fact.diff, prompt: fact.q, options, answer: fact.a,
    why: fact.why, hint: 'A Christmas brain-teaser.', subtype: 'mcq',
  };
}

const CATEGORIES_FOR_CHAOS = ['Country', 'Animal', 'Food', 'City', 'Sport'];

export function buildQuestion(
  mode: ModeId,
  rng: () => number,
  opts: { difficulty?: number; used?: Set<string>; featuredName?: string } = {},
): Question {
  const used = opts.used ?? new Set<string>();
  const fresh = <T,>(arr: T[], key: (x: T) => string): T => {
    const avail = arr.filter((x) => !used.has(key(x)));
    return pick(avail.length ? avail : arr, rng);
  };

  switch (mode) {
    case 'odd-mind': {
      const cats = Object.keys(CATEGORY_BANKS).filter((c) => lettersWith(CATEGORY_BANKS[c], 3).length >= 5);
      const category = pick(cats, rng);
      const letter = pick(lettersWith(CATEGORY_BANKS[category], opts.difficulty && opts.difficulty >= 3 ? 3 : 4), rng);
      const valid = bankForLetter(CATEGORY_BANKS[category], letter);
      return {
        id: `odd-${category}-${letter}-${valid.length}`, mode, category,
        difficulty: (opts.difficulty ?? 2) as any,
        prompt: `Name ${/^[aeiou]/i.test(category) ? 'an' : 'a'} ${category.toLowerCase()} beginning with ${letter}.`,
        letter, valid,
        hint: `Begins with ${letter}. There are ${valid.length} in our bank… how many can you think of?`,
        why: `${valid.length} valid ${category.toLowerCase()}s start with ${letter} in the OFFBEAT bank.`,
      };
    }
    case 'brain-bridge': {
      const b = fresh(BRIDGES, (x) => x.a + x.b);
      return {
        id: `bridge-${hashString(b.a + b.b)}`, mode, category: 'Wordplay', difficulty: 2,
        prompt: 'Find the connecting word or idea.', bridge: { a: b.a, b: b.b },
        accepted: b.answers, why: b.why, hint: b.answers[0] ? `One link: “${b.answers[0]}”.` : '',
      };
    }
    case 'estimate': {
      const e = fresh(ESTIMATES, (x) => x.q);
      return {
        id: `est-${hashString(e.q)}`, mode, category: e.year ? 'Year' : 'Number',
        difficulty: 2, prompt: e.q, numericAnswer: e.value, unit: e.unit,
        isYear: !!e.year, why: e.why, hint: e.year ? 'Think about the era, then narrow it down.' : 'Order of magnitude first, then refine.',
      };
    }
    case 'bluff': {
      const b = fresh(BLUFFS, (x) => x.q);
      return {
        id: `bluff-${hashString(b.q)}`, mode, category: b.cat, difficulty: 3,
        prompt: b.q, accepted: [b.correct], answer: b.correct, why: b.why,
        hint: `The category is ${b.cat}. Make your lie sound boringly plausible.`,
      };
    }
    case 'category-chaos': {
      const goodLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((L) =>
        CATEGORIES_FOR_CHAOS.every((c) => bankForLetter(CATEGORY_BANKS[c], L).length >= 2));
      const letter = pick(goodLetters.length ? goodLetters : ['A'], rng);
      const validByCategory: Record<string, string[]> = {};
      for (const c of CATEGORIES_FOR_CHAOS) validByCategory[c] = bankForLetter(CATEGORY_BANKS[c], letter);
      return {
        id: `chaos-${letter}`, mode, category: 'Mixed', difficulty: 2,
        prompt: `Five answers, all beginning with ${letter}.`,
        letter, categories: CATEGORIES_FOR_CHAOS, validByCategory,
        hint: 'Country and city are the usual bottlenecks — think capitals first.',
        why: `Every category had a ${letter} answer in the bank this time.`,
      };
    }
    case 'survival': {
      const maxDiff = Math.min(3, Math.max(1, (opts.difficulty ?? 1)));
      const q = mcqFromFact(rng, difficultyCapWithEscalation(maxDiff, used));
      q.mode = 'survival';
      return q;
    }
    case 'speed': {
      const q = mcqFromFact(rng, 1);
      q.mode = 'speed';
      return q;
    }
    case 'chain': {
      const cats = ['Country', 'Animal', 'City', 'Fruit', 'Food'];
      const category = pick(cats, rng);
      const bank = CATEGORY_BANKS[category];
      const starter = pick(bank.filter((w) => bankForLetter(bank, w.slice(-1)).length >= 3), rng);
      return {
        id: `chain-${category}-${starter}`, mode, category,
        difficulty: 2,
        prompt: `Chain with ${category.toLowerCase()}s — each answer starts with the last letter of the previous one.`,
        starter, valid: bank, hint: `Starter: ${starter}. Next must start with “${starter.slice(-1).toUpperCase()}”.`,
        why: 'The chain lives or dies by its last letters.',
      };
    }
    case 'who-knows': {
      const p = fresh(WHO_PROMPTS, (x) => x.q);
      return {
        id: `who-${hashString(p.q)}`, mode, category: 'Personal', difficulty: 1,
        prompt: p.q, choices: p.choices,
        hint: opts.featuredName ? `What would ${opts.featuredName} really pick?` : 'Match the featured player\u2019s mind.',
        why: 'Points go to everyone who predicted the featured player correctly.',
      };
    }
    case 'pixel': {
      const s = fresh(PIXEL_SHAPES, (x) => x.id);
      return {
        id: `pixel-${s.id}`, mode, category: s.cat, difficulty: 2,
        prompt: `What is this picture? Category: ${s.cat}.`,
        shapeId: s.id, accepted: s.answers, hint: s.hint, answer: s.answers[0],
        why: `It was a ${s.answers[0]}.`,
      };
    }
    case 'timeline': {
      const takeDistinctYears = (src: typeof TIMELINE_EVENTS, n: number) => {
        const out: typeof TIMELINE_EVENTS = [];
        const ys = new Set<number>();
        for (const e of src) {
          if (!ys.has(e.year)) { out.push(e); ys.add(e.year); }
          if (out.length === n) break;
        }
        return out;
      };
      let events = takeDistinctYears(shuffled(TIMELINE_EVENTS.filter((e) => !used.has(e.event)), rng), 4);
      if (events.length < 4) events = takeDistinctYears([...events, ...shuffled(TIMELINE_EVENTS, rng)], 4);
      events.forEach((e) => used.add(e.event));
      return {
        id: `time-${hashString(events.map((e) => e.event).join('|'))}`, mode,
        category: 'History', difficulty: 2,
        prompt: 'Put these events in chronological order (oldest first).',
        events: [...events].sort((a, b) => a.year - b.year),
        hint: 'Anchor the oldest and newest first, then place the middles.',
        why: events.map((e) => `${e.event} (${e.year})`).sort((a, b) => 0).join(' · '),
      };
    }
    case 'odd-one': {
      const group = pick(ODD_GROUPS, rng);
      const other = pick(ODD_GROUPS.filter((g) => g.name !== group.name), rng);
      const members = shuffled(uniq(group.items), rng).slice(0, 3);
      const intruder = pick(uniq(other.items).filter((i) => !members.includes(i)), rng);
      const options = shuffled([...members, intruder], rng);
      return {
        id: `oddone-${hashString(group.name + intruder)}`, mode, category: group.name,
        difficulty: 1, prompt: 'Which one does NOT belong?',
        options, answer: intruder,
        why: `${members.join(', ')} are ${group.name.toLowerCase()}; ${intruder} is not.`,
        hint: `Three share a secret category. ${intruder} doesn\u2019t.`,
      };
    }
    case 'higher-lower': {
      const pool = ESTIMATES.filter((e) => !e.year && e.base && e.base !== 'billion' && e.value > 1);
      const byUnit = new Map<string, typeof pool>();
      for (const e of pool) { const arr = byUnit.get(e.unit) || []; arr.push(e); byUnit.set(e.unit, arr); }
      const groups = [...byUnit.values()].filter((g) => g.length >= 2);
      const group = groups.length ? pick(groups, rng) : pool;
      const a = pick(group, rng);
      let b = pick(group.filter((x) => x.q !== a.q && Math.abs(Math.log10(x.value) - Math.log10(a.value)) > 0.3), rng);
      if (!b) b = pick(group.filter((x) => x.q !== a.q), rng) || ESTIMATES.find((e) => e.q !== a.q)!;
      const [first, second] = rng() < 0.5 ? [a, b] : [b, a];
      const bigger = first.value >= second.value ? 0 : 1;
      return {
        id: `hl-${hashString(first.q + second.q)}`, mode, category: 'Numbers', difficulty: 2,
        prompt: 'Which is bigger?',
        pair: { aLabel: first.q, aValue: first.value, bLabel: second.q, bValue: second.value, unit: first.unit },
        options: ['The first one', 'The second one'],
        answer: bigger === 0 ? 'The first one' : 'The second one',
        hint: 'Compare the units before the numbers!',
        why: `${first.q} — ${first.value} ${first.unit}. ${second.q} — ${second.value} ${second.unit}.`,
      };
    }
    case 'two-truths': {
      const truths = shuffled(FACTS, rng).slice(0, 2).map((f) => f.s);
      const lie = pick(FALSE_STATEMENTS, rng);
      const statements = shuffled([...truths, lie], rng);
      return {
        id: `tt-${hashString(statements.join('|'))}`, mode, category: 'Mixed', difficulty: 2,
        prompt: 'Two are true, one is a lie. Which is the lie?',
        statements, lieIndex: statements.indexOf(lie),
        answer: lie,
        why: `The lie was: “${lie}” The other two are true.`,
        hint: 'Absolutes like "always" and "never" are suspicious…',
      };
    }
    case 'fake-friend': {
      const q = mcqFromFact(rng, 3);
      q.mode = 'fake-friend';
      q.id = 'ff-' + q.id;
      q.subtype = 'mcq';
      return q;
    }
    case 'santa-sack': {
      return buildSantaQuestion(rng, 'mcq', used);
    }
    case 'emoji-decoder': {
      const e = fresh(EMOJI_DECODES, (x) => x.emoji);
      return {
        id: `emoji-${hashString(e.emoji)}`, mode, category: e.cat, difficulty: 2,
        prompt: e.emoji, accepted: e.answers, answer: e.answers[0],
        why: e.why, hint: 'Read the emojis left to right, literally.',
      };
    }
    case 'reverse-trivia': {
      const fact = pick(FACTS.filter((f) => f.diff <= 2), rng);
      const others = shuffled(FACTS.filter((f) => f.a !== fact.a && f.q !== fact.q), rng).slice(0, 3).map((f) => f.q);
      const options = shuffled([fact.q, ...others], rng);
      return {
        id: `rev-${hashString(fact.q)}`, mode, category: fact.cat, difficulty: 2,
        prompt: `The answer is \u201c${fact.a}\u201d. Which question was it answering?`,
        options, answer: fact.q, why: `${fact.q} Answer: ${fact.a}.`, hint: 'Match the answer to its question.',
      };
    }
    case 'secret-category': {
      const g = fresh(SECRET_CATEGORIES, (x) => x.items.join(','));
      const cats = [g.category, ...shuffled(SECRET_CATEGORIES.filter((x) => x.category !== g.category), rng).slice(0, 3).map((x) => x.category)];
      return {
        id: `secret-${hashString(g.items.join(','))}`, mode, category: 'Connections', difficulty: 2,
        prompt: `These three share a secret category: ${g.items.join(' \u00b7 ')}. What is it?`,
        options: shuffled(cats, rng), answer: g.category, why: g.why, hint: 'What do all three have in common?',
      };
    }
    case 'drawing-disaster': {
      const d = fresh(DRAW_WORDS, (x) => x.word);
      return {
        id: `draw-${hashString(d.word)}`, mode, category: d.cat, difficulty: 2,
        prompt: `Guess the drawing! Category: ${d.cat}.`,
        accepted: [d.word], answer: d.word, drawWord: d.word,
        hint: d.hint, why: `The drawing was supposed to be a ${d.word}.`,
      };
    }
    case 'memory-mayhem': {
      const sc = fresh(MEMORY_SCENES, (x) => x.question);
      return {
        id: `mem-${hashString(sc.question)}`, mode, category: sc.cat, difficulty: 2,
        prompt: sc.question, scene: sc.scene, options: sc.options, answer: sc.answer,
        why: sc.why, hint: 'Picture flashes for 6 seconds — burn it into memory!',
      };
    }
    case 'boss-battle': {
      const q = mcqFromFact(rng, 2);
      q.mode = 'boss-battle';
      return q;
    }
    case 'sound-detective': {
      const sk = fresh(SOUND_KINDS, (x) => x.id);
      return {
        id: `sound-${sk.id}`, mode, category: 'Sounds', difficulty: 2,
        prompt: 'Listen closely… what made that sound?',
        soundKind: sk.id, options: sk.options, answer: sk.answer,
        why: sk.why, hint: 'Use the replay button if you missed it.',
      };
    }
    case 'story-builder': {
      const starters = [
        'The cat who refused to pay taxes',
        'A robot opened a tea stall',
        'The train that went to the Moon',
        'A dragon with stage fright',
        'The last mango in the village',
        'A penguin at the beach party',
        'The library that books itself',
        'A monkey who found Wi-Fi',
      ];
      const st = pick(starters, rng);
      return {
        id: `story-${hashString(st)}`, mode, category: 'Creativity', difficulty: 1,
        prompt: `Continue the story: \u201c${st}…\u201d Write one great sentence.`,
        answer: st, why: 'The full ridiculous story unfolds in the reveal!',
        hint: 'Specific beats generic. Weird beats boring.',
      };
    }
    default: {
      const q = mcqFromFact(rng, 2);
      q.mode = mode;
      return q;
    }
  }
}

function difficultyCapWithEscalation(base: number, used: Set<string>): number {
  // Survival ramps: as the deck of used questions grows, allow harder facts.
  return Math.min(3, base + Math.floor(used.size / 6));
}

/** Deterministic daily question set (same for everyone, resets server-side by date). */
export function dailyQuestions(dateISO: string, count = 7): Question[] {
  const rng = makeRng(hashString('offbeat-daily-' + dateISO));
  const modes: ModeId[] = ['odd-mind', 'estimate', 'survival', 'brain-bridge', 'timeline', 'odd-one', 'bluff'];
  const used = new Set<string>();
  return modes.slice(0, count).map((m) => {
    const q = buildQuestion(m, rng, { used });
    used.add(q.id);
    return q;
  });
}

export interface PoolStat { mode: ModeId; base: number; playable: number; note: string }

export function poolCounts(): PoolStat[] {
  const oddCombos = Object.values(CATEGORY_BANKS).reduce(
    (sum, bank) => sum + lettersWith(bank, 3).length, 0);
  const chaosLetters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').filter((L) =>
    CATEGORIES_FOR_CHAOS.every((c) => bankForLetter(CATEGORY_BANKS[c], L).length >= 2)).length;
  const timelineCombos = (n: number, k: number) => {
    let r = 1; for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1); return Math.round(r);
  };
  return ([
    { mode: 'odd-mind', base: Object.values(CATEGORY_BANKS).reduce((s, b) => s + b.length, 0), playable: oddCombos, note: 'category × letter prompts from verified word banks' },
    { mode: 'brain-bridge', base: BRIDGES.length, playable: BRIDGES.length, note: 'hand-curated concept pairs (multiple answers accepted where defensible)' },
    { mode: 'estimate', base: ESTIMATES.length, playable: ESTIMATES.length, note: 'curated numerical facts with explanations' },
    { mode: 'bluff', base: BLUFFS.length, playable: BLUFFS.length, note: 'obscure facts; players supply the decoys' },
    { mode: 'category-chaos', base: Object.values(CATEGORY_BANKS).reduce((s, b) => s + b.length, 0), playable: chaosLetters, note: 'letters with a full five-category bank' },
    { mode: 'survival', base: FACTS.length, playable: FACTS.length, note: 'curated facts; distractors drawn from the same category pool' },
    { mode: 'chain', base: isChainBase(), playable: isChainBase(), note: 'starter words with a viable continuation in each bank' },
    { mode: 'who-knows', base: WHO_PROMPTS.length, playable: WHO_PROMPTS.length, note: 'friendly personal prompts + generated choices (non-sensitive only)' },
    { mode: 'pixel', base: PIXEL_SHAPES.length, playable: PIXEL_SHAPES.length, note: 'original procedurally drawn pictures (no external imagery)' },
    { mode: 'timeline', base: TIMELINE_EVENTS.length, playable: timelineCombos(TIMELINE_EVENTS.length, 4), note: '4-event orderings from the dated event dataset' },
    { mode: 'odd-one', base: ODD_GROUPS.reduce((s, g) => s + g.items.length, 0), playable: 9999, note: 'group/intruder combinations (see admin for exact formula inputs)' },
    { mode: 'higher-lower', base: ESTIMATES.filter((e) => !e.year).length, playable: 0, note: 'pairwise comparisons of numeric facts' },
    { mode: 'two-truths', base: FACTS.length + FALSE_STATEMENTS.length, playable: 0, note: '2 true statements + 1 curated false statement' },
    { mode: 'speed', base: FACTS.filter((f) => f.diff === 1).length, playable: FACTS.filter((f) => f.diff === 1).length, note: 'easy curated facts under time pressure' },
    { mode: 'fake-friend', base: FACTS.length, playable: FACTS.length, note: 'text questions anyone can attempt; roles change the stakes' },
    { mode: 'santa-sack', base: SANTA_MCQS.length + SANTA_CAROLS.length + SANTA_NAUGHTY.length, playable: SANTA_MCQS.length + SANTA_CAROLS.length + SANTA_NAUGHTY.length, note: 'seasonal Christmas set: MCQs + emoji carols + naughty-or-nice' },
    { mode: 'emoji-decoder', base: EMOJI_DECODES.length, playable: EMOJI_DECODES.length, note: 'emoji sequences hiding movies, phrases and places' },
    { mode: 'reverse-trivia', base: FACTS.length, playable: FACTS.length, note: 'answer-first: pick which question the answer belongs to' },
    { mode: 'secret-category', base: SECRET_CATEGORIES.length, playable: SECRET_CATEGORIES.length, note: 'three examples, one hidden category' },
    { mode: 'drawing-disaster', base: DRAW_WORDS.length, playable: DRAW_WORDS.length, note: 'one human draws, everyone guesses (server-relayed strokes)' },
    { mode: 'memory-mayhem', base: MEMORY_SCENES.length, playable: MEMORY_SCENES.length, note: '6-second flash scenes, then recall questions' },
    { mode: 'boss-battle', base: FACTS.length, playable: FACTS.length, note: 'cooperative: every correct answer damages the boss' },
    { mode: 'story-builder', base: 8, playable: 8, note: 'collaborative one-sentence stories from starter prompts' },
    { mode: 'sound-detective', base: SOUND_KINDS.length, playable: SOUND_KINDS.length, note: 'original synthesized sounds via Web Audio' },
  ] as PoolStat[]).map((p) => {
    if (p.mode === 'higher-lower') {
      const n = p.base; p.playable = (n * (n - 1)) / 2;
    }
    if (p.mode === 'two-truths') {
      const t = FACTS.length; p.playable = ((t * (t - 1)) / 2) * FALSE_STATEMENTS.length;
    }
    if (p.mode === 'odd-one') {
      p.playable = ODD_GROUPS.reduce((sum, g) => {
        const others = ODD_GROUPS.filter((o) => o.name !== g.name).reduce((s, o) => s + o.items.length, 0);
        const choose3 = (g.items.length * (g.items.length - 1) * (g.items.length - 2)) / 6;
        return sum + choose3 * others;
      }, 0);
    }
    return p;
  });
}

function isChainBase(): number {
  return ['Country', 'Animal', 'City', 'Fruit', 'Food'].reduce(
    (s, c) => s + CATEGORY_BANKS[c].filter((w) => bankForLetter(CATEGORY_BANKS[c], w.slice(-1)).length >= 3).length, 0);
}

export const totalPlayableQuestions = () => poolCounts().reduce((s, p) => s + p.playable, 0);
export const totalBaseQuestions = () => poolCounts().reduce((s, p) => s + p.base, 0);
