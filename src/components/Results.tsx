import { useEffect, useMemo, useRef, useState } from 'react';
import gsap from 'gsap';
import Character from './Characters';
import { MICROCOPY, pickLine } from '../i18n';
import { sfx } from '../audio';
import { modeMeta } from '../../shared/questions';
import { tierForScore } from '../progression';

interface Props {
  view: any;
  humour: boolean;
  onRematch: () => void;
  onBackLobby: () => void;
  onLeave: () => void;
  notify: (text: string, kind?: string) => void;
  pbInfo?: { oldScore: number; newScore: number; mode: string } | null;
  milestoneInfo?: { streak: number; hats: string[] } | null;
  rivalNames?: string[];
  myBests?: Record<string, { score: number; at: number }>;
}

interface Derived {
  headline: string; dek: string;
  awards: { title: string; playerId: string; name: string; detail: string }[];
  closestFinish: number; biggestComeback: { name: string; amount: number } | null;
  fastest: { name: string; ms: number } | null; mostUnique: { name: string; count: number } | null;
  mvp: { name: string; detail: string } | null;
  mostAccurate: { name: string; detail: string } | null;
  clutch: { name: string; detail: string } | null;
}

function derive(results: any): Derived {
  const standings = results.standings.filter((s: any) => !s.isSpectator);
  const winner = standings[0];
  const history = results.history || [];
  const nameOf = (id: string) => standings.find((s: any) => s.id === id)?.name || results.standings.find((s: any) => s.id === id)?.name || 'Someone';

  // cumulative scores per round
  const cum = new Map<string, number>();
  standings.forEach((s: any) => cum.set(s.id, 0));
  let winnerMaxDeficit = 0;
  const comebackByPlayer = new Map<string, number>();
  for (const round of history) {
    for (const e of round.entries || []) cum.set(e.playerId, (cum.get(e.playerId) || 0) + (e.points || 0));
    const leaderScore = Math.max(...cum.values(), 0);
    for (const [pid, score] of cum) {
      const deficit = leaderScore - score;
      if (pid === winner?.id) winnerMaxDeficit = Math.max(winnerMaxDeficit, deficit);
      comebackByPlayer.set(pid, Math.max(comebackByPlayer.get(pid) || 0, deficit));
    }
  }
  const closestFinish = standings.length > 1 ? standings[0].score - standings[1].score : 0;
  const topComebackEntry = [...comebackByPlayer.entries()].sort((a, b) => b[1] - a[1])[0];
  const biggestComeback = winnerMaxDeficit >= 30 ? { name: winner?.name || '', amount: winnerMaxDeficit } : topComebackEntry && topComebackEntry[1] >= 40 ? { name: nameOf(topComebackEntry[0]), amount: topComebackEntry[1] } : null;

  const allEntries: any[] = history.flatMap((r: any) => (r.entries || []).map((e: any) => ({ ...e, mode: r.mode, category: r.category, prompt: r.prompt })));
  const perPlayer = (fn: (e: any) => boolean) => {
    const m = new Map<string, number>();
    for (const e of allEntries) if (fn(e)) m.set(e.playerId, (m.get(e.playerId) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const correctCounts = perPlayer((e) => e.correct);
  const wrongCounts = perPlayer((e) => !e.correct && e.answer && !String(e.answer).startsWith('(no'));
  const uniqueCounts = perPlayer((e) => e.groupSize === 1 && e.correct);
  const bluffCounts = new Map<string, number>();
  for (const e of allEntries) if (e.foolingBonus) bluffCounts.set(e.playerId, (bluffCounts.get(e.playerId) || 0) + Math.round(e.foolingBonus / 40));
  const estimateBest = new Map<string, number>();
  for (const e of allEntries) if (e.mode === 'estimate') estimateBest.set(e.playerId, Math.max(estimateBest.get(e.playerId) || 0, e.basePoints || 0));
  const geoCounts = perPlayer((e) => e.correct && (e.category === 'Geography' || e.mode === 'estimate'));
  const correctEntries = allEntries.filter((e) => e.correct && typeof e.elapsedMs === 'number' && e.elapsedMs > 0);
  const slowestCorrect = [...correctEntries].sort((a, b) => b.elapsedMs - a.elapsedMs)[0];
  const fastestCorrect = [...correctEntries].sort((a, b) => a.elapsedMs - b.elapsedMs)[0];
  const estimateAce = [...estimateBest.entries()].sort((a, b) => b[1] - a[1])[0];

  const sameAnswerRound = history.find((r: any) => {
    const counts = new Map<string, number>();
    for (const e of r.entries || []) if (e.canonical) counts.set(e.canonical.toLowerCase(), (counts.get(e.canonical.toLowerCase()) || 0) + 1);
    return [...counts.values()].some((n) => n >= 3);
  });
  const nobodyRound = history.find((r: any) => (r.entries || []).length >= 2 && (r.entries || []).every((e: any) => !e.correct));
  const foodLoss = history.find((r: any) =>
    (r.category === 'Food' || /food|eat|pizza|banana/i.test(r.prompt || '')) &&
    (r.entries || []).some((e: any) => e.playerId === winner?.id && !e.correct) &&
    (r.entries || []).some((e: any) => e.correct));

  let headline = `${(winner?.name || 'SOMEONE').toUpperCase()} WINS THE DAY`;
  let dek = 'A thoroughly scientific investigation into who said the weirdest thing, most often.';
  if (closestFinish === 1 && standings.length > 1) { headline = `${winner.name.toUpperCase()} WINS BY ONE POINT`; dek = 'Statisticians are furious. The one-point gap will be studied for generations.'; }
  else if (biggestComeback && winnerMaxDeficit >= 40) { headline = 'LAST-PLACE PLAYER STAGES RIDICULOUS COMEBACK'; dek = `Down by ${winnerMaxDeficit} points at one stage, ${winner.name} simply refused to remain last.`; }
  else if (sameAnswerRound) { headline = 'SEVERAL FRIENDS SHARE EXACTLY ONE BRAIN CELL'; dek = 'Investigators confirm the answers were identical. Telepathy remains unproven but suspicious.'; }
  else if (nobodyRound) { headline = 'NOBODY KNEW THAT ONE. NOBODY.'; dek = `Round ${nobodyRound.roundIndex + 1} defeated the entire panel. The question has been referred to archaeologists.`; }
  else if (foodLoss) { headline = 'LOCAL GENIUS LOSES POINTS OVER DINNER'; dek = `${winner.name} survives the match, but the food round will follow them forever.`; }
  else if (history.length >= 8) { headline = `${winner.name.toUpperCase()} SOMEHOW WINS AGAIN`; dek = 'Experts baffled. Friends demand a rematch. The lever has been oiled.'; }

  const used = new Set<string>();
  const awards: Derived['awards'] = [];
  const award = (title: string, pid: string | undefined, detail: string, min = 1) => {
    if (!pid || used.has(pid)) return;
    used.add(pid);
    awards.push({ title, playerId: pid, name: nameOf(pid), detail });
  };
  award('The Walking Encyclopedia', correctCounts[0]?.[0], `${correctCounts[0]?.[1]} correct answers`);
  award('Confidently Incorrect', wrongCounts[0]?.[0], `${wrongCounts[0]?.[1]} brave wrong answers`);
  if (slowestCorrect && correctEntries.length > 2) award('Last Second Legend', slowestCorrect.playerId, `correct after ${(slowestCorrect.elapsedMs / 1000).toFixed(1)}s of pure suspense`);
  if (estimateAce && estimateAce[1] >= 50) award('The Human Calculator', estimateAce[0], `best estimate: ${estimateAce[1]} pts`);
  const bluffTop = [...bluffCounts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (bluffTop) award('Professional Guesser', bluffTop[0], `fooled ${bluffTop[1]} player${bluffTop[1] > 1 ? 's' : ''} with bluffs`);
  if (biggestComeback) award('Comeback Specialist', standings.find((s: any) => s.name === biggestComeback.name)?.id, `recovered from ${biggestComeback.amount} points down`);
  award('The Unpredictable One', uniqueCounts[0]?.[0], `${uniqueCounts[0]?.[1]} unique answers`);
  award('Geography Department', geoCounts[0]?.[0], `${geoCounts[0]?.[1]} geography/number wins`);
  if (slowestCorrect && slowestCorrect.playerId !== correctCounts[0]?.[0]) award('The Overthinker', slowestCorrect.playerId, 'the long, thoughtful pause paid off once');
  const accidental = uniqueCounts.find(([pid]) => pid !== winner?.id) || uniqueCounts[0];
  if (accidental) award('Accidentally Brilliant', accidental[0], 'uniquely correct when it mattered');

  const statFor = (pid: string) => {
    const es = allEntries.filter((e) => e.playerId === pid);
    const st = standings.find((x: any) => x.id === pid);
    return {
      correct: es.filter((e) => e.correct).length,
      answers: es.filter((e) => e.answer && !String(e.answer).startsWith('(no')).length,
      uniques: st?.stats?.uniques || 0,
      points: st?.score || 0,
    };
  };
  const mvpCand = standings.filter((x: any) => !x.isSpectator)
    .map((x: any) => { const st = statFor(x.id); return { name: x.name, value: st.points + st.correct * 15 + st.uniques * 25, detail: `${st.points} pts · ${st.correct} correct · ${st.uniques} unique` }; })
    .sort((a: any, b: any) => b.value - a.value)[0];
  const accCand = standings.filter((x: any) => !x.isSpectator)
    .map((x: any) => { const st = statFor(x.id); return { name: x.name, answers: st.answers, correct: st.correct, pct: st.answers ? Math.round((st.correct / st.answers) * 100) : 0 }; })
    .filter((c: any) => c.answers >= 3)
    .sort((a: any, b: any) => b.pct - a.pct || b.correct - a.correct)[0];
  const lastRound = history[history.length - 1];
  const wagerWin = allEntries.find((e) => (e.wagerDelta || 0) > 0);
  const lastTop = lastRound ? [...(lastRound.entries || [])].sort((a: any, b: any) => (b.points || 0) - (a.points || 0))[0] : null;
  const clutch = wagerWin
    ? { name: nameOf(wagerWin.playerId), detail: `won the finale wager +${wagerWin.wagerDelta}` }
    : (lastTop && (lastTop.points || 0) > 0 ? { name: nameOf(lastTop.playerId), detail: `top-scored the final round (+${lastTop.points})` } : null);

  return {
    headline, dek, awards, closestFinish, biggestComeback,
    mvp: mvpCand ? { name: mvpCand.name, detail: mvpCand.detail } : null,
    mostAccurate: accCand ? { name: accCand.name, detail: `${accCand.pct}% · ${accCand.correct}/${accCand.answers} correct` } : null,
    clutch,
    fastest: fastestCorrect ? { name: nameOf(fastestCorrect.playerId), ms: fastestCorrect.elapsedMs } : null,
    mostUnique: uniqueCounts[0] ? { name: nameOf(uniqueCounts[0][0]), count: uniqueCounts[0][1] } : null,
  };
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

export default function Results({ view, humour, onRematch, onBackLobby, onLeave, notify, pbInfo, milestoneInfo, rivalNames, myBests }: Props) {
  const results = view.results || view.match?.results;
  const ref = useRef<HTMLDivElement>(null);
  const [includeAnswers, setIncludeAnswers] = useState(false);
  const [flipCount, setFlipCount] = useState(0);
  const winnerQuote = useMemo(() => pickLine(MICROCOPY.winner), []);
  useEffect(() => {
    if (ref.current) gsap.fromTo(ref.current, { scaleY: 0.55, opacity: 0, rotation: -2, transformOrigin: '50% 0%' }, { scaleY: 1, opacity: 1, rotation: -0.4, duration: 0.85, ease: 'power3.out' });
    sfx('paper'); sfx('win');
  }, []);
  const d = useMemo(() => {
    if (!results) return null;
    const derived = derive(results);
    const serverAwards = (results.awards || []).filter((a: any) => a?.title && a?.playerId);
    if (serverAwards.length) {
      derived.awards = serverAwards.map((a: any) => ({
        title: a.title, playerId: a.playerId, name: a.name || 'Someone',
        detail: humour ? (a.text || '') : '',
      }));
    }
    return derived;
  }, [results, humour]);
  if (!results || !d) return <main className="news-wrap"><p>Printing the newspaper…</p></main>;

  const standings = results.standings;
  const contenders = standings.filter((s: any) => !s.isSpectator);
  const winner = contenders[0];
  const lastContenderId = contenders.length > 1 ? contenders[contenders.length - 1]?.id : null;
  const funnyAnswers = (results.history || [])
    .flatMap((r: any) => (r.entries || [])
      .filter((e: any) => !e.correct && e.answer && e.answer !== '(no answer)' && String(e.answer).trim().length >= 8)
      .map((e: any) => ({ name: e.name, answer: String(e.answer).trim().slice(0, 60) })))
    .slice(0, 3);
  const isHost = view.hostId === view.youId;
  const chartColors = ['#F33B24', '#244BFF', '#52B86A', '#FF91B8', '#B8860B', '#171717'];
  const chartSeries = contenders.slice(0, 6).map((pl: any, ci: number) => {
    let run = 0;
    const pts = [0];
    for (const r of results.history || []) {
      const e = (r.entries || []).find((x: any) => x.playerId === pl.id);
      run += e?.points || 0;
      pts.push(run);
    }
    return { player: pl, color: chartColors[ci % chartColors.length], pts };
  });
  const chartMax = Math.max(1, ...chartSeries.flatMap((c: any) => c.pts));
  const chartPoint = (rnd: number, val: number, total: number) => `${Math.round(20 + (rnd / Math.max(1, total)) * 560)},${Math.round(168 - (val / chartMax) * 142)}`;
  const nextReward = (() => {
    const mode = results.mode || view.settings?.mode || 'mind-wars';
    const best = myBests?.[mode]?.score || 0;
    const name = modeMeta(mode as any)?.name || mode;
    if (!best) return `🎯 Set your first score in ${name} — every legend starts at zero.`;
    const next = [150, 400, 650, 900].find((th) => best < th);
    if (!next) return `💎 Diamond tier in ${name} — now defend the crown!`;
    const tier = tierForScore(next);
    return `🎯 ${next - best} pts to ${tier.icon} ${tier.label} in ${name} — one more match?`;
  })();

  const summaryText = () => {
    const podium = contenders.slice(0, 3).map((s: any, i: number) => `${i + 1}. ${s.name} — ${s.score}pts`).join('\n');
    let txt = `OFFBEAT TIMES — ${d.headline}\n${podium}`;
    if (d.awards[0]) txt += `\n🏆 ${d.awards[0].title}: ${d.awards[0].name}`;
    if (includeAnswers) {
      txt += '\n\nHighlights:';
      for (const r of results.history) txt += `\n• ${r.prompt} → ${r.correctDisplay}`;
    }
    return txt;
  };

  const downloadImage = (kind: 'story' | 'square') => {
    const W = 1080, H = kind === 'story' ? 1920 : 1080;
    const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#FFFDF4'; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#171717'; ctx.lineWidth = 10; ctx.strokeRect(24, 24, W - 48, H - 48);
    ctx.fillStyle = '#F33B24'; ctx.fillRect(24, 24, W - 48, 14);
    ctx.textAlign = 'center'; ctx.fillStyle = '#171717';
    ctx.font = '800 86px "Bricolage Grotesque", sans-serif';
    ctx.fillText('THE OFFBEAT TIMES', W / 2, 150);
    ctx.font = '600 30px "IBM Plex Mono", monospace';
    ctx.fillText(new Date().toISOString().slice(0, 10) + ' · ALL THE NEWS THAT\u2019S FIT TO GUESS', W / 2, 200);
    ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(80, 235); ctx.lineTo(W - 80, 235); ctx.stroke();
    ctx.font = '800 74px "Bricolage Grotesque", sans-serif';
    const lines = wrapText(ctx, d.headline, W - 200);
    let y = 340;
    for (const line of lines.slice(0, 4)) { ctx.fillText(line, W / 2, y); y += 86; }
    // winner portrait — simple original mascot drawing
    const cx = W / 2, cy = y + 120;
    ctx.fillStyle = winner?.color || '#F33B24';
    ctx.beginPath(); ctx.arc(cx, cy, 105, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 8; ctx.strokeStyle = '#171717'; ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(cx - 38, cy - 18, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + 38, cy - 18, 20, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#171717';
    ctx.beginPath(); ctx.arc(cx - 38, cy - 16, 9, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 38, cy - 16, 9, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(cx, cy + 26, 42, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
    ctx.font = '800 52px "Bricolage Grotesque", sans-serif';
    ctx.fillText((winner?.name || '').toUpperCase(), cx, cy + 175);
    ctx.font = '600 34px "IBM Plex Mono", monospace';
    let ry = cy + 250;
    contenders.slice(0, 5).forEach((s: any, i: number) => {
      ctx.textAlign = 'left';
      ctx.fillText(`${i + 1}. ${s.name}`, 150, ry);
      ctx.textAlign = 'right';
      ctx.fillText(`${s.score}`, W - 150, ry);
      ctx.textAlign = 'center';
      ry += 54;
    });
    if (H > 1200) {
      ctx.font = '700 34px "DM Sans", sans-serif';
      d.awards.slice(0, 3).forEach((a) => { ctx.fillText(`★ ${a.title}: ${a.name}`, W / 2, ry + 30); ry += 50; });
    }
    ctx.font = '600 32px "IBM Plex Mono", monospace';
    ctx.fillText(`PLAY OFFBEAT · ODD ANSWERS WIN · ROOM ${view.code}`, W / 2, H - 90);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `offbeat-${kind}-${view.code}.png`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      notify('Result image downloaded.', 'good');
    }, 'image/png');
  };

  const copySummary = async () => {
    try { await navigator.clipboard.writeText(summaryText()); notify('Summary copied — paste it anywhere.', 'good'); }
    catch { notify('Copy failed in this browser.', 'bad'); }
  };

  return (
    <main className="news-wrap">
      <div className="newspaper" ref={ref}>
        <div className="news-masthead">
          <div className="nm-name">The OFFBEAT Times</div>
          <div className="nm-sub"><span>{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</span><span>Vol. 1 · No. {results.roundsPlayed || results.history.length}</span><span>Price: one rematch</span></div>
        </div>
        <div className="event-stamps">
          {pbInfo && (
            <div className="pb-stamp" role="status">🏆 NEW PERSONAL BEST! <span className="mono">{pbInfo.oldScore} → {pbInfo.newScore}</span></div>
          )}
          {milestoneInfo && (
            <div className="event-stamp stamp-streak" role="status">🔥 {milestoneInfo.streak}-DAY STREAK{milestoneInfo.hats.length ? ` · 🎩 ${milestoneInfo.hats.join(', ')}` : ''}</div>
          )}
          {results.daily && !view.dailyPractice && <div className="event-stamp stamp-daily" role="status">📅 STREAK SAVED ✓</div>}
          {results.daily && view.dailyPractice && <div className="event-stamp stamp-practice" role="status">🧪 DAILY PRACTICE — streak safe, score unofficial</div>}
          {contenders.length > 1 && d.closestFinish === 0 && <div className="event-stamp stamp-photo" role="status">🤝 DEAD HEAT AT THE TOP!</div>}
          {contenders.length > 1 && d.closestFinish > 0 && d.closestFinish < 50 && (
            <div className="event-stamp stamp-photo" role="status">🏁 PHOTO FINISH — won by {d.closestFinish} pts!</div>
          )}
          {(results as any).teams?.winner != null && (
            <div className="event-stamp stamp-team" role="status">🤝 TEAM {String((results as any).teams.winner) === '0' ? 'A' : 'B'} WINS THE TEAM BATTLE!</div>
          )}
        </div>
        <button type="button" className="news-headline flip-btn" onClick={() => setFlipCount((c) => c + 1)} title="Tap to fold the paper and open it again (page flip)" aria-label="Fold and reopen the newspaper">
          <span key={flipCount} className="headline-flip">{d.headline}</span>
        </button>
        <p className="field-hint" style={{ textAlign: 'center' }}>tap the headline — fold, flip, reopen 🗞️</p>
        <p className="news-dek">{d.dek}</p>

        <div className="stat-strip">
          <div className="stat-box"><div className="sb-v">{d.closestFinish} pt{d.closestFinish === 1 ? '' : 's'}</div><div className="sb-l">Closest finish</div></div>
          {d.biggestComeback && <div className="stat-box"><div className="sb-v">−{d.biggestComeback.amount}</div><div className="sb-l">{d.biggestComeback.name}’s comeback</div></div>}
          {d.fastest && <div className="stat-box"><div className="sb-v">{(d.fastest.ms / 1000).toFixed(1)}s</div><div className="sb-l">Fastest correct · {d.fastest.name}</div></div>}
          {d.mostUnique && <div className="stat-box"><div className="sb-v">{d.mostUnique.count}</div><div className="sb-l">Unique answers · {d.mostUnique.name}</div></div>}
          {d.mvp && <div className="stat-box"><div className="sb-v">⭐ MVP</div><div className="sb-l">{d.mvp.name} — {d.mvp.detail}</div></div>}
          {d.mostAccurate && <div className="stat-box"><div className="sb-v">🎯 Sharpest</div><div className="sb-l">{d.mostAccurate.name} — {d.mostAccurate.detail}</div></div>}
          {d.clutch && <div className="stat-box"><div className="sb-v">🧊 Clutch</div><div className="sb-l">{d.clutch.name} — {d.clutch.detail}</div></div>}
        </div>

        {contenders.length > 1 && (
          <div className="podium" aria-label="Podium">
            {[1, 0, 2].map((idx) => {
              const pl = contenders[idx];
              if (!pl) return null;
              return (
                <div key={pl.id} className={`podium-slot place-${idx + 1} podium-rise`} style={{ animationDelay: `${(2 - idx) * 0.25}s` }}>
                  <span className={idx === 0 ? 'char-dance' : undefined}><Character id={pl.characterId} color={pl.color} size={idx === 0 ? 104 : 82} mood={idx === 0 ? 'celebrating' : idx === 1 ? 'happy' : 'proud'} accessory={idx === 0 ? 'crown' : undefined} /></span>
                  <div className="podium-name">{['🥇', '🥈', '🥉'][idx]} {pl.name}</div>
                  <div className="mono podium-score">{pl.score} pts</div>
                  <div className="podium-step" />
                </div>
              );
            })}
          </div>
        )}

        <div className="news-cols">
          <div>
            {winner && (
              <div className="news-winner">
                <span className="char-dance"><Character id={winner.characterId} color={winner.color} size={128} mood="celebrating" accessory={winner.stats?.uniques > 0 ? 'medal' : undefined} /></span>
                <div className="display" style={{ fontWeight: 800, fontSize: '1.5rem', textTransform: 'uppercase' }}>{winner.name} wins!</div>
                <div className="mono" style={{ fontWeight: 600 }}>{winner.score} points{results.kind === 'survival' ? ` · ${winner.lives} lives left` : ''}</div>
                {humour && <div className="hand-note">“{winnerQuote}”</div>}
              </div>
            )}
            <h3 className="display" style={{ margin: '20px 0 8px' }}>Final rankings</h3>
            {(results as any).teams?.totals && (
              <div className="team-totals" role="status">
                {Object.entries((results as any).teams.totals).sort((a: any, b: any) => b[1] - a[1]).map(([team, tot]: any, ti: number) => (
                  <span key={team} className={`chip team-chip ${ti === 0 ? 'winner' : ''}`}>{ti === 0 ? '🏆 ' : ''}Team {team === '0' ? '🅰️ A' : '🅱️ B'} · {tot} pts</span>
                ))}
              </div>
            )}
            <table className="news-table">
              <thead><tr><th>#</th><th>Player</th><th>Score</th><th>Correct</th><th>Unique</th></tr></thead>
              <tbody>
                {standings.map((s: any, i: number) => (
                  <tr key={s.id} className="rank-row-anim" style={{ animationDelay: `${i * 0.08}s`, ...(results.winners?.includes(s.id) && !s.isSpectator ? { fontWeight: 800 } : {}) }}>
                    <td>{s.isSpectator ? '👁' : i + 1}</td>
                    <td><Character id={s.characterId} color={s.color} size={26} mood={s.isSpectator ? 'waiting' : i === 0 ? 'celebrating' : s.id === lastContenderId ? 'sad' : 'happy'} accessory={s.accessory} /> {s.name}{s.isBot ? ' (practice bot)' : ''}{s.team != null ? ` · Team ${s.team === 0 ? 'A' : 'B'}` : ''}{s.eliminated ? ' · eliminated' : ''}</td>
                    <td className="mono">{s.score}</td>
                    <td>{s.stats?.correct ?? 0}</td>
                    <td>{s.stats?.uniques ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <h3 className="display" style={{ margin: '0 0 10px' }}>Honours &amp; mild embarrassments</h3>
            <div>
              {d.awards.map((a) => (
                <span key={a.title} className="award-chip" title={`${a.name} — ${a.detail}`}>★ {a.title}: <strong>{a.name}</strong></span>
              ))}
            </div>
            {d.awards.map((a) => (
              <p key={a.title} style={{ margin: '10px 0 0', fontSize: '.92rem' }}><strong>{a.title}</strong> — {a.name}: <span style={{ opacity: .8 }}>{a.detail}.</span></p>
            ))}
            <h3 className="display" style={{ marginTop: 18 }}>🃏 Player cards</h3>
            <div className="player-cards">
              {contenders.map((s: any, i: number) => (
                <div key={s.id} className={`player-card-anim ${i === 0 ? 'gold' : ''}`}>
                  <span className={i === 0 ? 'char-dance' : undefined}><Character id={s.characterId} color={s.color} size={64} mood={i === 0 ? 'celebrating' : s.id === lastContenderId ? 'sad' : 'happy'} accessory={s.accessory} /></span>
                  <div className="pc-name">{['🥇', '🥈', '🥉'][i] || `${i + 1}.`} {s.name}{s.isBot ? ' 🤖' : ''}</div>
                  <div className="mono">{s.score} pts</div>
                  <div className="field-hint">
                    {s.stats?.correct ?? 0} correct · {s.stats?.uniques ?? 0} unique{s.team != null ? ` · Team ${s.team === 0 ? 'A' : 'B'}` : ''}
                    {s.stats?.fastestMs ? ` · ⚡ ${(s.stats.fastestMs / 1000).toFixed(1)}s` : ''}
                  </div>
                  {(s.stats as any)?.bossBonus ? <span className="chip">👹 boss +{(s.stats as any).bossBonus}</span> : null}
                  {(s.stats as any)?.comebackBonus ? <span className="chip">🔥 comeback +{(s.stats as any).comebackBonus}</span> : null}
                </div>
              ))}
            </div>
            {funnyAnswers.length > 0 && (
              <>
                <h3 className="display" style={{ marginTop: 18 }}>😂 Hall of funny answers</h3>
                <p className="field-hint" style={{ margin: '2px 0 6px' }}>Wrong, but iconic. The newspaper archives them with love.</p>
                {funnyAnswers.map((f, i) => (
                  <p key={i} style={{ margin: '6px 0', fontSize: '.92rem' }}><strong>{f.name}</strong> wrote <em>“{f.answer}”</em> — confidently incorrect.</p>
                ))}
              </>
            )}
            <p className="hand-note" style={{ marginTop: 16 }}>awards generated from actual match data — no events were invented in the making of this newspaper.</p>
          </div>
        </div>

        {chartSeries.length > 1 && (results.history || []).length > 1 && (
          <div className="news-chart">
            <h3 className="display" style={{ margin: '22px 0 6px' }}>📈 Score race — round by round</h3>
            <svg viewBox="0 0 600 190" className="chart-svg" role="img" aria-label="Cumulative score by round">
              {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1={20} x2={580} y1={168 - f * 142} y2={168 - f * 142} stroke="#171717" strokeOpacity={0.14} strokeDasharray="4 4" />)}
              {chartSeries.map((c: any) => (
                <polyline key={c.player.id} points={c.pts.map((v: number, i: number) => chartPoint(i, v, results.history.length)).join(' ')} fill="none" stroke={c.color} strokeWidth={3.5} strokeLinejoin="round" strokeLinecap="round" />
              ))}
            </svg>
            <div className="chart-legend">
              {chartSeries.map((c: any) => (
                <span key={c.player.id} className="chart-chip"><i style={{ background: c.color }} />{c.player.name} · {c.player.score}</span>
              ))}
            </div>
          </div>
        )}

        <details style={{ marginTop: 22 }}>
          <summary style={{ fontWeight: 800, cursor: 'pointer' }}>Round-by-round breakdown ({results.history.length} rounds)</summary>
          {results.history.map((r: any) => (
            <div key={r.roundIndex} style={{ borderTop: '2px dashed rgba(23,23,23,.25)', padding: '12px 0' }}>
              <div style={{ fontWeight: 800 }}>Round {r.roundIndex + 1} · {r.mode} — {r.prompt}</div>
              <div style={{ fontSize: '.9rem', opacity: .85 }}>Answer: <strong>{r.correctDisplay}</strong>{r.explanation ? ` — ${r.explanation}` : ''}</div>
              <div style={{ fontSize: '.88rem', marginTop: 4 }}>
                {(r.entries || []).map((e: any) => (
                  <div key={e.playerId}>{e.name}: “{e.answer}” <span className="mono">+{e.points}</span></div>
                ))}
              </div>
            </div>
          ))}
        </details>
      </div>

      <p className="next-reward" role="status">{nextReward}</p>

      <div className="paper-card" style={{ padding: 18, marginTop: 22 }}>
        <h3 className="display" style={{ margin: '0 0 10px' }}>Share this match</h3>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontWeight: 600, marginBottom: 12 }}>
          <input type="checkbox" checked={includeAnswers} onChange={(e) => setIncludeAnswers(e.target.checked)} />
          Include answers in the copied summary (off by default — private answers stay private)
        </label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-pink" onClick={() => downloadImage('story')}>📱 Story image (9:16)</button>
          <button type="button" className="btn" onClick={() => downloadImage('square')}>Square image</button>
          <a className="btn btn-grass" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(summaryText() + `\nPlay OFFBEAT: ${window.location.origin}/?room=${view.code}`)}`}>WhatsApp</a>
          <button type="button" className="btn btn-cobalt" onClick={copySummary}>Copy summary</button>
          <button type="button" className="btn btn-ink" onClick={async () => {
            if (navigator.share) { try { await navigator.share({ title: 'OFFBEAT Times', text: summaryText() }); } catch { /* cancelled */ } }
            else void copySummary();
          }}>📤 Share…</button>
          <a className="btn" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer" href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(summaryText())}`}>Post to X</a>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 18, justifyContent: 'center' }}>
        <button type="button" className="btn btn-vermilion" onClick={onRematch}>{isHost ? (winner && (rivalNames || []).includes(winner.name) ? `⚔️ Rematch — beat ${winner.name} back!` : 'Rematch — settle this properly') : 'Rematch (host calls it)'}</button>
        <button type="button" className="btn" onClick={onBackLobby}>Back to lobby</button>
        <button type="button" className="btn btn-text" onClick={onLeave}>Leave room</button>
      </div>
      {!isHost && <p className="footer-note">The host can start a rematch from here — everyone else, start lobbying them in the chat of life.</p>}
    </main>
  );
}
