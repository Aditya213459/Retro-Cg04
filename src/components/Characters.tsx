import { useEffect, useRef, useState } from 'react';

export type Mood =
  | 'idle' | 'thinking' | 'typing' | 'waiting' | 'impatient' | 'confident'
  | 'nervous' | 'panicking' | 'happy' | 'laughing' | 'confused' | 'celebrating'
  | 'sad' | 'sleepy' | 'surprised' | 'proud';

export const CHARACTER_META: { name: string; trait: string }[] = [
  { name: 'Squarelet', trait: 'Nervous square. Long legs, longer worries.' },
  { name: 'Snoozy', trait: 'Sleepy oval in oversized glasses. May nap mid-round.' },
  { name: 'Pencillo', trait: 'Tiny. Carries a huge pencil everywhere. Determined.' },
  { name: 'Tri', trait: 'Competitive triangle. Eyebrows permanently raised at you.' },
  { name: 'Stretch', trait: 'A circle with unusually long arms. Great at reaching answers.' },
  { name: 'Bighat', trait: 'Small person, enormous hat. The hat has opinions.' },
  { name: 'Bookworm', trait: 'A curious walking book. Reads during other people\u2019s turns.' },
  { name: 'Nimbus', trait: 'A dramatic little cloud. Feels everything at weather scale.' },
  { name: 'Calc', trait: 'A confused mechanical calculator. Division is hard.' },
  { name: 'Boss', trait: 'Confident rectangle. Has never doubted anything, ever.' },
  { name: 'Eyeball', trait: 'A floating eyeball with shoes. Sees all, judges gently.' },
  { name: 'Boxxy', trait: 'A small character inside a cardboard costume. Cozy.' },
  { name: 'Prop', trait: 'Wears a spinning propeller. Impatient by design.' },
  { name: 'Query', trait: 'A walking punctuation mark. Mostly asks questions.' },
  { name: 'Packrat', trait: 'Oversized backpack. Packed for answers that may never come.' },
  { name: 'Prof. Tiny', trait: 'Tiny professor. Enormous spectacles. Peer-reviewed.' },
];

export const CHARACTER_BIOS: string[] = [
  'Squarelet counts exits, letters and worries — usually in that order. Secret talent: remembering every room code ever spoken near them.',
  'Snoozy has slept through drills, lectures and one entire wedding reception. Dreams in multiple-choice.',
  'Pencillo carries a pencil bigger than their body because every great answer starts as a rough sketch.',
  'Tri has never lost an argument recorded in their head. Eyebrows pre-raised for maximum scepticism.',
  'Stretch once reached a top shelf, a stray Frisbee and the remote — simultaneously. Long arms, longer patience.',
  'Bighat\u2019s hat has its own opinions and a small fan club. It has never once blown away. Witnesses remain suspicious.',
  'Bookworm annotates menus, bus tickets and other people\u2019s answers. Margin notes are a love language.',
  'Nimbus feels weather at full volume — sunny with a chance of dramatic monologues. Umbrella optional, feelings mandatory.',
  'Calc believes every problem is arithmetic-shaped. Division is hard; humility is harder.',
  'Boss has never doubted anything, ever, including several obviously wrong answers. Confidence is their cardio.',
  'Eyeball sees all, judges gently, and keeps excellent score of who blinked first.',
  'Boxxy lives in a cardboard costume because cosy beats cool. Rated 10/10 for structural naps.',
  'Prop spins when excited, impatient, or Tuesdays happen. Motion sickness: everyone else\u2019s problem.',
  'Query the punctuation mark asks \u2018Who? What? Where?\u2019 professionally — and\u2019s answers questions with questions.',
  'Packrat packs for answers that may never come: snacks, spare snacks, and an emergency second lunch.',
  'Prof. Tiny peer-reviews fun itself. Spectacles: enormous. Standards: higher. Snacks: accepted.',
];
export const moodOptions = ['happy', 'confident', 'thinking', 'proud', 'surprised', 'laughing', 'sleepy'] as const;

const INK = '#171717';

interface Props {
  id: number;
  color?: string;
  mood?: Mood;
  accessory?: string;
  lookX?: number; // -1..1 (cursor tracking when provided)
  lookY?: number;
  fire?: boolean; // hot-streak flames behind the character
  glasses?: boolean; // round spectacles overlay (wardrobe customization)
  size?: number | string;
  className?: string;
  style?: React.CSSProperties;
}

/** Original layered-SVG OFFBEAT characters. Eyes blink on randomised
 *  per-character timers; pupils can follow the cursor. */
export default function Character({ id, color = '#F33B24', mood = 'idle', accessory, lookX = 0, lookY = 0, fire = false, glasses = false, size = 72, className, style }: Props) {
  const [blink, setBlink] = useState(false);
  const timers = useRef<number[]>([]);
  useEffect(() => {
    let alive = true;
    const loop = () => {
      const t = window.setTimeout(() => {
        if (!alive) return;
        setBlink(true);
        const t2 = window.setTimeout(() => { if (alive) setBlink(false); }, 130);
        timers.current.push(t2);
        loop();
      }, 1800 + Math.random() * 3600 + (id % 16) * 140);
      timers.current.push(t);
    };
    loop();
    return () => { alive = false; timers.current.forEach(clearTimeout); };
  }, [id]);

  const closed = blink || mood === 'sleepy' || mood === 'laughing';
  const lx = Math.max(-1, Math.min(1, lookX)) * 3;
  const ly = Math.max(-1, Math.min(1, lookY)) * 2.2;

  const eyes = (cx: number, cy: number, spread = 9, r = 4.6) => closed ? (
    <g stroke={INK} strokeWidth={2.4} strokeLinecap="round">
      <path d={`M ${cx - spread - r} ${cy} Q ${cx - spread} ${cy + 3} ${cx - spread + r} ${cy}`} fill="none" />
      <path d={`M ${cx + spread - r} ${cy} Q ${cx + spread} ${cy + 3} ${cx + spread + r} ${cy}`} fill="none" />
    </g>
  ) : (
    <g>
      <ellipse cx={cx - spread} cy={cy} rx={r + 1.6} ry={r + 1.6} fill="#F7F7F5" stroke={INK} strokeWidth={1.6} />
      <ellipse cx={cx + spread} cy={cy} rx={r + 1.6} ry={r + 1.6} fill="#F7F7F5" stroke={INK} strokeWidth={1.6} />
      <g transform={`translate(${lx} ${ly})`}>
        <circle cx={cx - spread} cy={cy} r={r * 0.62} fill={INK} />
        <circle cx={cx + spread} cy={cy} r={r * 0.62} fill={INK} />
      </g>
    </g>
  );

  const brows = (cx: number, cy: number, spread = 9) => {
    const y = cy - 8;
    const common = { stroke: INK, strokeWidth: 2.4, strokeLinecap: 'round' as const, fill: 'none' };
    if (mood === 'nervous' || mood === 'panicking' || mood === 'worried' as any) {
      return <g {...common}><path d={`M ${cx - spread - 4} ${y + 2} L ${cx - spread + 4} ${y - 2}`} /><path d={`M ${cx + spread - 4} ${y - 2} L ${cx + spread + 4} ${y + 2}`} /></g>;
    }
    if (mood === 'confused' || mood === 'thinking') {
      return <g {...common}><path d={`M ${cx - spread - 4} ${y - 1} L ${cx - spread + 4} ${y - 3}`} /><path d={`M ${cx + spread - 4} ${y + 2} L ${cx + spread + 4} ${y}`} /></g>;
    }
    if (mood === 'confident' || mood === 'proud') {
      return <g {...common}><path d={`M ${cx - spread - 4} ${y - 3} L ${cx - spread + 4} ${y - 2}`} /><path d={`M ${cx + spread - 4} ${y} L ${cx + spread + 4} ${y - 1}`} /></g>;
    }
    return <g {...common}><path d={`M ${cx - spread - 4} ${y} L ${cx - spread + 4} ${y}`} /><path d={`M ${cx + spread - 4} ${y} L ${cx + spread + 4} ${y}`} /></g>;
  };

  const mouth = (cx: number, cy: number) => {
    const c = { stroke: INK, strokeWidth: 2.4, strokeLinecap: 'round' as const, fill: 'none' };
    switch (mood) {
      case 'happy': case 'proud': case 'confident': return <path {...c} d={`M ${cx - 6} ${cy} Q ${cx} ${cy + 6} ${cx + 6} ${cy}`} />;
      case 'celebrating': case 'laughing': return <g><path d={`M ${cx - 7} ${cy - 1} Q ${cx} ${cy + 10} ${cx + 7} ${cy - 1} Z`} fill={INK} /><path d={`M ${cx - 4} ${cy + 3} Q ${cx} ${cy + 7} ${cx + 4} ${cy + 3}`} stroke="#F7F7F5" strokeWidth={2} fill="none" /></g>;
      case 'sad': case 'sleepy': return <path {...c} d={`M ${cx - 5} ${cy + 4} Q ${cx} ${cy - 1} ${cx + 5} ${cy + 4}`} />;
      case 'surprised': case 'panicking': return <ellipse cx={cx} cy={cy + 3} rx={3.4} ry={4.6} fill={INK} />;
      case 'nervous': return <path {...c} d={`M ${cx - 6} ${cy + 2} q 3 -3 6 0 q 3 3 6 0`} />;
      case 'confused': return <path {...c} d={`M ${cx - 5} ${cy + 3} q 5 -4 10 0`} />;
      case 'thinking': case 'waiting': return <path {...c} d={`M ${cx - 4} ${cy + 3} L ${cx + 3} ${cy + 3}`} />;
      default: return <path {...c} d={`M ${cx - 5} ${cy} Q ${cx} ${cy + 4} ${cx + 5} ${cy}`} />;
    }
  };

  const face = (cx = 50, cy = 46, spread = 9) => (<>{brows(cx, cy, spread)}{eyes(cx, cy, spread)}{mouth(cx, cy + 9)}</>);
  const legs = (x1: number, x2: number, y = 86, len = 10) => (
    <g stroke={INK} strokeWidth={3} strokeLinecap="round">
      <path className="char-leg-a" d={`M ${x1} ${y} L ${x1 - 2} ${y + len}`} />
      <path className="char-leg-b" d={`M ${x2} ${y} L ${x2 + 2} ${y + len}`} />
    </g>
  );
  const armsUp = mood === 'celebrating';
  const armL = (x: number, y: number, len = 14) => armsUp
    ? <path className="char-arm-l" d={`M ${x} ${y} L ${x - len - 3} ${y - len - 4}`} stroke={INK} strokeWidth={3.2} strokeLinecap="round" fill="none" />
    : <path className="char-arm-l" d={`M ${x} ${y} L ${x - len} ${y + len * 0.5}`} stroke={INK} strokeWidth={3.2} strokeLinecap="round" fill="none" />;
  const armR = (x: number, y: number, len = 14) => armsUp
    ? <path className="char-arm-r" d={`M ${x} ${y} L ${x + len + 3} ${y - len - 4}`} stroke={INK} strokeWidth={3.2} strokeLinecap="round" fill="none" />
    : <path className="char-arm-r" d={`M ${x} ${y} L ${x + len} ${y + len * 0.5}`} stroke={INK} strokeWidth={3.2} strokeLinecap="round" fill="none" />;

  const body = () => {
    switch (id % 16) {
      case 0: return (<>
        {legs(42, 58, 74, 18)}
        <rect x={30} y={34} width={40} height={42} rx={7} fill={color} stroke={INK} strokeWidth={3} />
        {armL(31, 52, 11)}{armR(69, 52, 11)}{face(50, 50)}
      </>);
      case 1: return (<>
        <ellipse cx={50} cy={56} rx={26} ry={34} fill={color} stroke={INK} strokeWidth={3} />
        <g stroke={INK} strokeWidth={2.6} fill="none">
          <circle cx={40} cy={46} r={10} /><circle cx={60} cy={46} r={10} /><path d="M50 46 L50 46 M40 44 L30 40 M60 44 L70 40" />
        </g>
        {eyes(50, 46, 10, 3.4)}{mouth(50, 64)}
        <path d="M74 26 q10 -8 16 2 q-8 8 -15 4" fill="#FFDA45" stroke={INK} strokeWidth={2.4} />
        <text x={66} y={24} fontFamily="Caveat, cursive" fontSize={13} fill={INK}>z Z</text>
      </>);
      case 2: return (<>
        {legs(44, 56, 76, 8)}
        <g transform="rotate(38 72 30)">
          <rect x={63} y={6} width={10} height={44} fill="#FFDA45" stroke={INK} strokeWidth={2.6} />
          <path d="M63 50 L68 62 L73 50 Z" fill="#F7E8C9" stroke={INK} strokeWidth={2.6} />
          <path d="M66 57 L68 62 L70 57 Z" fill={INK} />
          <rect x={63} y={6} width={10} height={7} fill="#FF91B8" stroke={INK} strokeWidth={2} />
        </g>
        <circle cx={42} cy={64} r={17} fill={color} stroke={INK} strokeWidth={3} />
        {face(42, 62, 7)}{armL(27, 68, 8)}
      </>);
      case 3: return (<>
        {legs(42, 58, 80, 10)}
        <polygon points="50,20 78,78 22,78" fill={color} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        {brows(50, 58, 8)}{eyes(50, 62, 8)}{mouth(50, 74)}
      </>);
      case 4: return (<>
        <path className="char-arm-l" d="M28 56 Q8 66 10 84" stroke={INK} strokeWidth={3.4} fill="none" strokeLinecap="round" />
        <path className="char-arm-r" d="M72 56 Q92 64 90 82" stroke={INK} strokeWidth={3.4} fill="none" strokeLinecap="round" />
        <circle cx={50} cy={54} r={26} fill={color} stroke={INK} strokeWidth={3} />
        {legs(42, 58, 78, 9)}{face(50, 50)}
      </>);
      case 5: return (<>
        {legs(43, 57, 80, 9)}
        <rect x={38} y={52} width={24} height={30} rx={8} fill={color} stroke={INK} strokeWidth={3} />
        <rect x={16} y={36} width={68} height={10} rx={5} fill="#244BFF" stroke={INK} strokeWidth={3} />
        <rect x={30} y={10} width={40} height={28} rx={6} fill="#244BFF" stroke={INK} strokeWidth={3} />
        <rect x={30} y={30} width={40} height={7} fill="#F33B24" stroke={INK} strokeWidth={2} />
        {face(50, 64, 7)}
      </>);
      case 6: return (<>
        {legs(40, 60, 82, 9)}
        <rect x={28} y={26} width={44} height={58} rx={4} fill={color} stroke={INK} strokeWidth={3} />
        <path d="M28 30 L50 38 L72 30" fill="none" stroke={INK} strokeWidth={2.4} />
        <path d="M50 38 L50 84" stroke={INK} strokeWidth={2} />
        {face(50, 52, 8)}
        <path d="M36 76 h9 M55 78 h9" stroke={INK} strokeWidth={2.2} strokeLinecap="round" />
      </>);
      case 7: return (<>
        <g fill={color} stroke={INK} strokeWidth={3}>
          <circle cx={36} cy={52} r={15} /><circle cx={54} cy={42} r={19} /><circle cx={68} cy={54} r={14} />
          <rect x={30} y={50} width={44} height={18} rx={9} stroke="none" fill={color} />
          <path d="M30 60 Q52 74 74 60" fill={color} stroke={INK} strokeWidth={3} />
        </g>
        {face(52, 52, 9)}
        <path d="M40 80 l-3 8 M52 84 l-3 8 M64 80 l-3 8" stroke="#244BFF" strokeWidth={3} strokeLinecap="round" />
      </>);
      case 8: return (<>
        {legs(40, 60, 84, 8)}
        <rect x={28} y={22} width={44} height={64} rx={8} fill={color} stroke={INK} strokeWidth={3} />
        <rect x={35} y={29} width={30} height={16} rx={3} fill="#B8F1CC" stroke={INK} strokeWidth={2.4} />
        <text x={62} y={41} textAnchor="end" fontFamily="'IBM Plex Mono', monospace" fontSize={10} fill={INK}>4?</text>
        <g fill="#F7F7F5" stroke={INK} strokeWidth={2}>
          {[0, 1, 2].map((r) => [0, 1, 2].map((c) => (
            <rect key={`${r}${c}`} x={35 + c * 11} y={52 + r * 10} width={8} height={7} rx={1.5} />
          )))}
        </g>
        {eyes(50, 66, 8, 3.4)}{mouth(50, 76)}
      </>);
      case 9: return (<>
        {legs(40, 60, 80, 10)}
        <rect x={26} y={32} width={48} height={50} rx={6} fill={color} stroke={INK} strokeWidth={3} />
        <rect x={30} y={44} width={16} height={9} fill={INK} /><rect x={54} y={44} width={16} height={9} fill={INK} />
        <rect x={44} y={46} width={12} height={3} fill={INK} />
        {mouth(50, 64)}
        {armL(27, 58, 10)}{armR(73, 58, 10)}
      </>);
      case 10: return (<>
        <g className="char-float">
          <circle cx={50} cy={46} r={28} fill="#F7F7F5" stroke={INK} strokeWidth={3} />
          <circle cx={50} cy={46} r={16} fill="#244BFF" stroke={INK} strokeWidth={2.6} />
          <g transform={`translate(${lx * 1.6} ${ly * 1.3})`}><circle cx={50} cy={46} r={8} fill={INK} /><circle cx={47} cy={43} r={2.6} fill="#F7F7F5" /></g>
          <path d="M36 78 l-6 10 M64 78 l6 10" stroke={INK} strokeWidth={3} strokeLinecap="round" />
          <ellipse cx={27} cy={90} rx={8} ry={4} fill="#F33B24" stroke={INK} strokeWidth={2.2} transform="rotate(-14 27 90)" />
          <ellipse cx={73} cy={90} rx={8} ry={4} fill="#F33B24" stroke={INK} strokeWidth={2.2} transform="rotate(14 73 90)" />
        </g>
      </>);
      case 11: return (<>
        {legs(42, 58, 84, 8)}
        <rect x={26} y={28} width={48} height={58} rx={3} fill="#D9A05B" stroke={INK} strokeWidth={3} />
        <path d="M26 44 L74 44" stroke={INK} strokeWidth={2.4} />
        <circle cx={50} cy={62} r={13} fill="#F7F7F5" stroke={INK} strokeWidth={2.6} />
        {eyes(50, 60, 6, 3)}{mouth(50, 68)}
        <path d="M26 28 L40 14 L60 14 L74 28" fill="none" stroke={INK} strokeWidth={2.4} />
      </>);
      case 12: return (<>
        <g className="char-propeller">
          <ellipse cx={30} cy={22} rx={22} ry={5} fill={INK} />
          <ellipse cx={70} cy={22} rx={22} ry={5} fill={INK} />
        </g>
        <rect x={47} y={24} width={6} height={12} fill={INK} />
        {legs(42, 58, 80, 10)}
        <circle cx={50} cy={58} r={24} fill={color} stroke={INK} strokeWidth={3} />
        {armL(28, 62, 10)}{armR(72, 62, 10)}{face(50, 54)}
      </>);
      case 13: return (<>
        {legs(42, 58, 82, 9)}
        <path d="M62 20 C74 20 80 28 80 37 C80 50 66 54 58 60 C54 63 52 66 52 70" fill="none" stroke={color} strokeWidth={11} strokeLinecap="round" />
        <path d="M62 20 C74 20 80 28 80 37 C80 50 66 54 58 60 C54 63 52 66 52 70" fill="none" stroke={INK} strokeWidth={2} strokeLinecap="round" opacity={0} />
        <circle cx={52} cy={82} r={6} fill={color} stroke={INK} strokeWidth={2.6} />
        {eyes(50, 44, 1, 3.2)}{mouth(50, 56)}
      </>);
      case 14: return (<>
        {legs(40, 60, 82, 10)}
        <rect x={30} y={34} width={34} height={48} rx={10} fill={color} stroke={INK} strokeWidth={3} />
        <rect x={60} y={28} width={26} height={52} rx={9} fill="#FFDA45" stroke={INK} strokeWidth={3} />
        <path d="M60 48 L86 48 M60 62 L86 62" stroke={INK} strokeWidth={2.2} />
        <rect x={66} y={34} width={14} height={10} rx={3} fill="#F33B24" stroke={INK} strokeWidth={2} />
        {face(47, 52, 8)}{armL(31, 58, 10)}
      </>);
      default: return (<>
        {legs(43, 57, 80, 8)}
        <ellipse cx={50} cy={62} rx={17} ry={20} fill={color} stroke={INK} strokeWidth={3} />
        <g stroke={INK} strokeWidth={2.6} fill="#F7F7F5" fillOpacity={0.35}>
          <circle cx={41} cy={54} r={11} /><circle cx={59} cy={54} r={11} /><path d="M52 54 L48 54 M41 52 L30 48 M59 52 L70 48" />
        </g>
        {eyes(50, 54, 9, 3.6)}
        <path d="M42 68 q8 5 16 0 q-8 7 -16 0" fill={INK} />
        <path d="M38 44 q12 -7 24 0" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />
      </>);
    }
  };

  const accessoryEl = () => {
    if (accessory === 'cap') return (<g transform="translate(50 18)"><path d="M-16 6 Q0 -14 16 6 Z" fill="#244BFF" stroke={INK} strokeWidth={2.6} /><rect x={8} y={2} width={22} height={6} rx={3} fill="#244BFF" stroke={INK} strokeWidth={2.4} /></g>);
    if (accessory === 'bow') return (<g transform="translate(70 22)"><polygon points="0,0 -12,-7 -12,7" fill="#FF91B8" stroke={INK} strokeWidth={2.2} /><polygon points="0,0 12,-7 12,7" fill="#FF91B8" stroke={INK} strokeWidth={2.2} /><circle r={3.4} fill={INK} /></g>);
    if (accessory === 'shades') return (<g><rect x={28} y={38} width={18} height={10} fill={INK} /><rect x={54} y={38} width={18} height={10} fill={INK} /><rect x={44} y={41} width={12} height={3} fill={INK} /></g>);
    if (accessory === 'star') return (<g transform="translate(76 16)"><polygon points="0,-11 3,-3 11,-3 4.5,2 7,10 0,5 -7,10 -4.5,2 -11,-3 -3,-3" fill="#FFDA45" stroke={INK} strokeWidth={2} /></g>);
    if (accessory === 'medal') return (<g transform="translate(50 88)"><path d="M-6 -12 L0 0 L6 -12" stroke="#F33B24" strokeWidth={4} fill="none" /><circle cy={6} r={8} fill="#FFDA45" stroke={INK} strokeWidth={2.4} /><text y={10} textAnchor="middle" fontSize={10} fill={INK} fontWeight="bold">1</text></g>);
    if (accessory === 'santa') return (<g transform="translate(46 16)"><path d="M-20 8 Q-16 -16 8 -14 Q24 -12 26 -2 Q27 4 20 7" fill="#F33B24" stroke={INK} strokeWidth={2.6} /><rect x={-22} y={4} width={46} height={8} rx={4} fill="#fff" stroke={INK} strokeWidth={2.4} /><circle cx={25} cy={2} r={6} fill="#fff" stroke={INK} strokeWidth={2.2} /></g>);
    if (accessory === 'party') return (<g transform="translate(64 14)"><polygon points="0,-18 9,4 -9,4" fill="#244BFF" stroke={INK} strokeWidth={2.2} /><circle cy={-19} r={4.5} fill="#FFDA45" stroke={INK} strokeWidth={2} /><path d="M-6 -6 L6 -9 M-4 0 L6 -2" stroke="#FFDA45" strokeWidth={2.4} /></g>);
    if (accessory === 'crown') return (<g transform="translate(50 14)"><path d="M-17 8 L-15 -8 L-6 0 L0 -12 L6 0 L15 -8 L17 8 Z" fill="#FFDA45" stroke={INK} strokeWidth={2.4} /><circle cx={0} cy={-13} r={3} fill="#F33B24" stroke={INK} strokeWidth={1.8} /></g>);
    if (accessory === 'halo') return (<g transform="translate(50 6)"><ellipse rx={15} ry={5} fill="none" stroke="#FFDA45" strokeWidth={3.4} /></g>);
    if (accessory === 'headphones') return (<g transform="translate(50 34)"><path d="M-22 4 Q-22 -18 0 -18 Q22 -18 22 4" fill="none" stroke="#171717" strokeWidth={4} /><rect x={-27} y={-2} width={9} height={14} rx={3} fill="#F33B24" stroke={INK} strokeWidth={2} /><rect x={18} y={-2} width={9} height={14} rx={3} fill="#F33B24" stroke={INK} strokeWidth={2} /></g>);
    if (accessory === 'tiara') return (<g transform="translate(50 20)"><path d="M-15 4 L-12 -8 L-5 0 L0 -11 L5 0 L12 -8 L15 4 Z" fill="#FFDA45" stroke={INK} strokeWidth={2} /><circle cx={0} cy={-8} r={2.6} fill="#FF91B8" stroke={INK} strokeWidth={1.6} /></g>);
    if (accessory === 'flower') return (<g transform="translate(68 20)">{[0, 72, 144, 216, 288].map((a) => (<ellipse key={a} cx={0} cy={-7} rx={4} ry={7} fill="#FF91B8" stroke={INK} strokeWidth={1.6} transform={`rotate(${a})`} />))}<circle r={3.6} fill="#FFDA45" stroke={INK} strokeWidth={1.6} /></g>);
    if (accessory === 'wizard') return (<g transform="translate(50 18)"><path d="M-16 6 L4 -20 L20 6 Z" fill="#244BFF" stroke={INK} strokeWidth={2.4} transform="rotate(8)" /><rect x={-18} y={4} width={38} height={6} rx={3} fill="#FFDA45" stroke={INK} strokeWidth={2} /></g>);
    if (accessory === 'scarf') return (<g transform="translate(50 78)"><rect x={-16} y={-4} width={32} height={9} rx={4} fill="#52B86A" stroke={INK} strokeWidth={2} /><path d="M10 4 l4 14 M16 4 l2 13" stroke={INK} strokeWidth={2} /></g>);
    if (accessory === 'mohawk') return (<g transform="translate(50 14)">{[-10, -4, 2, 8].map((x) => (<path key={x} d={`M${x} 6 Q${x + 3} -12 ${x + 7} 4`} fill="#244BFF" stroke={INK} strokeWidth={1.8} />))}</g>);
    if (accessory === 'glasses') return (<g><circle cx={41} cy={46} r={9} fill="none" stroke={INK} strokeWidth={2.2} /><circle cx={59} cy={46} r={9} fill="none" stroke={INK} strokeWidth={2.2} /><path d="M50 46 L50 46 M41 44 L31 40 M59 44 L69 40" stroke={INK} strokeWidth={2.2} /></g>);
    return null;
  };

  const moodClass = mood === 'sleepy' ? 'char-sleepy' : mood === 'celebrating' ? 'char-celebrating' : mood === 'impatient' ? 'char-impatient' : mood === 'panicking' ? 'char-panicking' : mood === 'nervous' ? 'char-nervous' : '';

  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={`${moodClass} ${className || ''}`} style={{ display: 'block', overflow: 'visible', ...style }} role="img" aria-label={CHARACTER_META[id % 16].name}>
      <ellipse cx={50} cy={94} rx={24} ry={4} fill={INK} opacity={0.14} />
      {fire && (
        <g className="char-fire" aria-hidden="true">
          <path d="M22 78 Q12 52 28 34 Q26 50 34 46 Q30 28 48 12 Q50 28 58 36 Q74 24 72 48 Q84 56 78 78 Q50 88 22 78 Z" fill="#F33B24" opacity={0.85} />
          <path d="M34 76 Q30 58 42 48 Q44 60 50 54 Q52 42 60 46 Q66 58 62 76 Q48 82 34 76 Z" fill="#FFDA45" opacity={0.9} />
        </g>
      )}
      {body()}
      {accessoryEl()}
      {glasses && accessory !== 'shades' && accessory !== 'glasses' && (
        <g><circle cx={41} cy={46} r={8.5} fill="none" stroke={INK} strokeWidth={2} /><circle cx={59} cy={46} r={8.5} fill="none" stroke={INK} strokeWidth={2} /><path d="M32 44 L41 44 M59 44 L68 44 M49.5 46 L50.5 46" stroke={INK} strokeWidth={2} /></g>
      )}
    </svg>
  );
}
