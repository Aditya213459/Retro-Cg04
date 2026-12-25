import { useEffect, useMemo, useRef, useState } from 'react';
import Character, { CHARACTER_META, CHARACTER_BIOS, moodOptions } from './Characters';
import {
  ACHIEVEMENTS, levelFromXp, xpForLevel, overallBest, tierForScore, albumRarity,
  earnedTitles, TITLES, STREAK_HATS, istDateKey, type Profile,
  skillRank, skillScore, performanceAnalytics, THEMES_LIST, themeUnlocked,
  loadAccountToken, saveAccountToken, loadAccountId, saveAccountId,
} from '../progression';
import { MODES, buildQuestion, poolCounts, type ModeId } from '../../shared/questions';
import { FACTS } from '../../shared/data';
import { sfx } from '../audio';
import { t } from '../i18n';

export type PanelKind = 'how' | 'stats' | 'characters' | 'settings' | 'packs' | 'admin' | 'social' | 'practice';

function Modal({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <button type="button" className="btn btn-sm" style={{ float: 'right' }} onClick={onClose} aria-label="Close">✕ Close</button>
        <h2 className="modal-title">{title}</h2>
        {sub && <p className="modal-sub">{sub}</p>}
        {children}
      </div>
    </div>
  );
}

function ToggleRow({ label, hint, on, onChange }: any) {
  return (
    <div className="toggle-row">
      <span>{label}{hint && <span className="field-hint" style={{ display: 'block', fontWeight: 400 }}>{hint}</span>}</span>
      <button type="button" className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={!!on} aria-label={label} onClick={() => onChange(!on)} />
    </div>
  );
}

interface PanelProps {
  kind: PanelKind;
  profile: Profile;
  onSaveProfile: (p: Profile) => void;
  onClose: () => void;
  notify: (text: string, kind?: string) => void;
  onPlayPack?: (pack: any) => void;
}

export default function Panels({ kind, profile, onSaveProfile, onClose, notify, onPlayPack }: PanelProps) {
  const s = profile.settings;
  const setSettings = (patch: Partial<Profile['settings']>) => onSaveProfile({ ...profile, settings: { ...s, ...patch } });

  if (kind === 'how') {
    return (
      <Modal title="How to play OFFBEAT" sub="No tutorial levels. No 40-page manual. Pick a mode, answer in the time given, odd answers win." onClose={onClose}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {MODES.filter((m) => m.id !== 'mind-wars').map((m) => (
            <div key={m.id} className="mode-how-row">
              <div className="mode-swatch" style={{ background: m.color }} />
              <div>
                <strong className="display" style={{ fontSize: '1.05rem' }}>{m.name}</strong>
                <div style={{ fontWeight: 700, fontSize: '.88rem', opacity: .8 }}>{m.tagline}</div>
                <div style={{ fontSize: '.92rem', marginTop: 2 }}>{m.how}</div>
              </div>
            </div>
          ))}
          <div className="mode-how-row">
            <div className="mode-swatch" style={{ background: 'var(--ink)' }} />
            <div>
              <strong className="display" style={{ fontSize: '1.05rem' }}>Mind Wars ⭐</strong>
              <div style={{ fontSize: '.88rem', opacity: .8, fontWeight: 700 }}>The flagship mixed tournament</div>
              <div style={{ fontSize: '.92rem', marginTop: 2 }}>Different mechanics every round, power-ups earned by strong rounds, and a Category Chaos finale with doubled points. Comebacks encouraged.</div>
            </div>
          </div>
          <div className="explain-box">
            <strong>Power-ups:</strong> ×2 Double Points · 💡 Hint · +5s Extra Time · ⛨ Shield (Survival) · ↺ Second Chance · ⇄ Swap question. Earn more by scoring 80+ in a round. No pay-to-win, ever.
          </div>
          <div className="explain-box">
            <strong>Odd Mind scoring:</strong> unique valid answer 100 · shared by two 50 each · shared by 3+ 20 each · invalid 0. Spelling wobbles and aliases (USA / United States) are forgiven by the validation engine.
          </div>
        </div>
      </Modal>
    );
  }

  if (kind === 'settings') {
    return (
      <Modal title={t(s.language, 'settings')} sub="Preferences are saved on this device and apply instantly." onClose={onClose}>
        <ToggleRow label="Sound" hint="Synthesized clicks, paper, ticks and fanfares — no audio files." on={s.sound} onChange={(v: boolean) => setSettings({ sound: v })} />
        {s.sound && (
          <div className="field" style={{ marginTop: 12 }}>
            <label htmlFor="vol">Volume: <span className="mono">{Math.round(s.volume * 100)}%</span></label>
            <input id="vol" type="range" min={0} max={1} step={0.05} value={s.volume} onChange={(e) => setSettings({ volume: Number(e.target.value) })} />
          </div>
        )}
        <ToggleRow label="Humorous commentary" hint="Snarky lines in reveals (“Two minds. One brain cell.”)." on={s.humour} onChange={(v: boolean) => setSettings({ humour: v })} />
        <ToggleRow label="Vibration (mobile)" on={s.vibration} onChange={(v: boolean) => setSettings({ vibration: v })} />
        <ToggleRow label="Reduced motion" hint="Calms character and transition animation." on={s.reducedMotion} onChange={(v: boolean) => setSettings({ reducedMotion: v })} />
        <ToggleRow label="High contrast" on={s.contrast} onChange={(v: boolean) => setSettings({ contrast: v })} />
        <ToggleRow label={t(s.language, 'darkTheme')} hint="Evening-newspaper dark paper — easier on the eyes after sunset. The print edition stays cream." on={!!(s as any).dark} onChange={(v: boolean) => setSettings({ dark: v } as any)} />
        <div className="field" style={{ marginTop: 10 }}>
          <label htmlFor="settings-theme">Dynamic theme <span className="field-hint">(unlocks as you level up — pure looks, zero gameplay effect{loadAccountToken() ? '; your cloud profile syncs progress, theme stays on this device' : ''})</span></label>
          <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 6 }}>
            {THEMES_LIST.map((th) => {
              const unlocked = themeUnlocked(profile, th.id);
              const active = (s.theme || ((s as any).dark ? 'midnight' : 'classic')) === th.id;
              return (
                <button key={th.id} type="button" className={`chip ${active ? 'selected' : ''} ${unlocked ? '' : 'locked'}`}
                  style={active ? { background: 'var(--butter)' } : undefined}
                  disabled={!unlocked}
                  title={unlocked ? th.label : `Reach level ${th.minLevel}`}
                  onClick={() => setSettings({ theme: th.id, dark: th.id === 'midnight' || th.id === 'space' ? true : (s as any).dark && th.id !== 'midnight' ? (s as any).dark : false } as any)}>
                  {unlocked ? `${th.icon} ${th.label}` : `🔒 ${th.label} · Lv ${th.minLevel}`}
                </button>
              );
            })}
          </div>
        </div>
        <div className="explain-box" style={{ marginTop: 10 }}>
          ☁️ <strong>Optional account:</strong> {loadAccountToken() ? 'signed in on this device — progress syncs to the server after each match (Friends panel to manage).' : 'not signed in. Guest play is fully local forever; sign up in 👥 Friends & squads to sync across devices on this server.'}
        </div>
        <div className="field" style={{ marginTop: 10 }}>
          <button type="button" className="btn btn-sm" onClick={() => { sfx('click'); setTimeout(() => sfx('correct'), 180); setTimeout(() => sfx('win'), 420); }}>🔊 Test sounds</button>
          <span className="field-hint"> Plays the click, correct and win fanfare in sequence.</span>
        </div>
        <div className="field" style={{ marginTop: 12 }}>
          <span className="field-label">Text size</span>
          <div style={{ display: 'flex', gap: 8 }}>
            {(['m', 'l', 'xl'] as const).map((z) => (
              <button key={z} type="button" className={`chip ${s.textSize === z ? '' : ''}`} style={s.textSize === z ? { background: 'var(--butter)' } : undefined} onClick={() => setSettings({ textSize: z })}>{z === 'm' ? 'Standard' : z === 'l' ? 'Large' : 'Extra large'}</button>
            ))}
          </div>
        </div>
        <div className="field">
          <label htmlFor="lang">Language (interface)</label>
          <select id="lang" className="select" value={s.language} onChange={(e) => setSettings({ language: e.target.value as any })}>
            <option value="en">English</option>
            <option value="hi">हिन्दी (Hindi)</option>
            <option value="hinglish">Hinglish</option>
          </select>
          <span className="field-hint">Questions currently ship in English; translated content packs are a roadmap item (see README known limitations).</span>
        </div>
        <button type="button" className="btn btn-vermilion" style={{ width: '100%' }} onClick={() => { sfx('correct'); onClose(); }}>Done</button>
      </Modal>
    );
  }

  if (kind === 'stats') return <StatsPanel profile={profile} onClose={onClose} />;
  if (kind === 'characters') return <CharactersPanel profile={profile} onSaveProfile={onSaveProfile} onClose={onClose} />;
  if (kind === 'packs') return <PacksPanel notify={notify} onClose={onClose} onPlayPack={onPlayPack} profile={profile} />;
  if (kind === 'social') return <SocialPanel profile={profile} onSaveProfile={onSaveProfile} onClose={onClose} notify={notify} />;
  if (kind === 'practice') return <PracticePanel profile={profile} onSaveProfile={onSaveProfile} onClose={onClose} notify={notify} />;
  return <AdminPanel onClose={onClose} notify={notify} />;
}

function StatsPanel({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const lvl = levelFromXp(profile.xp);
  const cur = xpForLevel(lvl), next = xpForLevel(lvl + 1);
  const progress = Math.min(100, ((profile.xp - cur) / Math.max(1, next - cur)) * 100);
  const acc = profile.totalAnswers ? Math.round((profile.correctAnswers / profile.totalAnswers) * 100) : 0;
  const winPct = profile.games ? Math.round((profile.wins / profile.games) * 100) : 0;
  const catEntries = Object.entries(profile.categoryStats).sort((a, b) => b[1].a - a[1].a).slice(0, 8);
  const overall = overallBest(profile);
  const perfectRounds = profile.history.filter((h) => h.perfectRound).length;
  const scoreDays = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const h of profile.history) {
      const d = new Date(h.at);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      byDay.set(key, Math.max(byDay.get(key) || 0, h.score));
    }
    const out: { key: string; score: number }[] = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      out.push({ key, score: byDay.get(key) || 0 });
    }
    return out;
  }, [profile.history]);
  const maxDayScore = Math.max(1, ...scoreDays.map((d) => d.score));
  const rarityCounts = { Epic: 0, Rare: 0, Common: 0 } as Record<string, number>;
  (profile.album || []).forEach((st) => { rarityCounts[albumRarity(st.text, st.category)] += 1; });
  const weekFastestLive = !!(profile.fastestWeek && Date.now() - profile.fastestWeek.at <= 7 * 86400000);
  const [board, setBoard] = useState<any[]>([]);
  useEffect(() => {
    let alive = true;
    fetch(`/api/challenge/scores?seed=${encodeURIComponent('daily-' + istDateKey())}`)
      .then((r) => r.json())
      .then((j) => { if (alive && Array.isArray(j?.scores)) setBoard(j.scores); })
      .catch(() => { /* offline */ });
    return () => { alive = false; };
  }, []);
  const days = useMemo(() => {
    const out: { date: string; n: number }[] = [];
    for (let i = 34; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      out.push({ date: key, n: profile.history.filter((h) => new Date(h.at).toISOString().slice(0, 10) === key).length });
    }
    return out;
  }, [profile.history]);

  const radar = useMemo(() => {
    const top = catEntries.slice(0, 6);
    if (top.length < 3) return null;
    const cx = 70, cy = 70, R = 52;
    const pt = (i: number, frac: number) => {
      const ang = (Math.PI * 2 * i) / top.length - Math.PI / 2;
      return `${cx + Math.cos(ang) * R * frac},${cy + Math.sin(ang) * R * frac}`;
    };
    const poly = top.map(([_, st], i) => pt(i, st.a ? st.c / st.a : 0)).join(' ');
    const grid = [0.33, 0.66, 1].map((f) => top.map((_, i) => pt(i, f)).join(' '));
    return (
      <svg viewBox="0 0 140 150" width={170} height={180} role="img" aria-label="Category accuracy radar">
        {grid.map((g, i) => <polygon key={i} points={g} fill="none" stroke="#171717" strokeOpacity={0.25} />)}
        <polygon points={poly} fill="#F33B24" fillOpacity={0.45} stroke="#171717" strokeWidth={2} />
        {top.map(([name], i) => { const [x, y] = pt(i, 1.22).split(','); return <text key={name} x={x} y={y} fontSize={8.5} textAnchor="middle" fontWeight={700}>{name.slice(0, 9)}</text>; })}
      </svg>
    );
  }, [catEntries]);

  return (
    <Modal title="Your OFFBEAT statistics" sub="Stored on this device. Cloud profiles will sync the same stats when accounts ship." onClose={onClose}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <Character id={profile.characterId} color={profile.color} accessory={profile.accessory} size={72} mood="proud" />
        <div style={{ flex: 1, minWidth: 200 }}>
          <div className="display" style={{ fontWeight: 800, fontSize: '1.3rem' }}>{profile.name || 'Player'} · Level {lvl}</div>
          <div className="stat-bar" style={{ marginTop: 6 }}><div style={{ width: `${progress}%` }} /></div>
          <div className="field-hint">{profile.xp} XP · {next - profile.xp} XP to level {lvl + 1}</div>
          <div style={{ marginTop: 4 }}><span className="chip" style={{ background: 'var(--butter)' }}>{skillRank(profile).icon} {skillRank(profile).label}</span> <span className="field-hint">skill score {skillScore(profile)}{skillRank(profile).next ? ` · next rank at ${skillRank(profile).next}` : ' · top rank!'}</span></div>
        </div>
      </div>
      <div className="panel-grid" style={{ marginBottom: 16 }}>
        {[
          ['Matches', profile.games], ['Wins', `${profile.wins} (${winPct}%)`], ['Rounds', profile.roundsPlayed],
          ['Accuracy', `${acc}%`], ['Correct', profile.correctAnswers], ['Unique answers', profile.uniqueAnswers],
          ['Daily streak', `${profile.daily.playedDates.length} day(s)`], ['Daily best', profile.daily.bestScore || '—'],
          ['Perfect rounds', perfectRounds], ['Overall best', overall ? overall.score : '—'],
          ['Fastest correct', profile.fastestCorrect ? `${(profile.fastestCorrect.ms / 1000).toFixed(1)}s` : '—'],
        ].map(([l, v]) => (
          <div key={l as string} className="mini-card"><div className="mono" style={{ fontSize: '1.3rem', fontWeight: 600 }}>{v}</div><div style={{ fontWeight: 700, fontSize: '.78rem', textTransform: 'uppercase', opacity: .7 }}>{l}</div></div>
        ))}
      </div>

      {profile.history.length > 0 && (
        <div className="form-row" aria-label="Recent form">
          <span className="form-label">Last 5 matches</span>
          {profile.history.slice(0, 5).map((h, i) => (
            <span key={i} className={`form-dot ${h.won ? 'w' : 'l'}`} title={`${h.mode} · ${new Date(h.at).toLocaleDateString()} · ${h.score} pts`}>{h.won ? 'W' : 'L'}</span>
          ))}
        </div>
      )}

      <h3 className="display" style={{ marginTop: 6 }}>🏆 Best score by mode</h3>
      <div className="best-wall">
        {MODES.map((m) => {
          const b = profile.bestByMode?.[m.id];
          const tier = b ? tierForScore(b.score) : null;
          return (
            <div key={m.id} className="best-cell">
              <span className="best-mode" style={{ borderColor: m.color }}>{m.name}</span>
              <strong className="mono">{b ? b.score : '—'}</strong>
              {b && tier ? <span className="tier-chip">{tier.icon} {tier.label}</span> : <span className="field-hint">not played yet</span>}
              {b && <small>{new Date(b.at).toLocaleDateString()}</small>}
            </div>
          );
        })}
      </div>
      {profile.fastestCorrect && (
        <p className="fastest-line" role="status">
          ⚡ Fastest correct: <strong>{(profile.fastestCorrect.ms / 1000).toFixed(1)}s</strong> — “{profile.fastestCorrect.answer}” ({profile.fastestCorrect.category}, {new Date(profile.fastestCorrect.at).toLocaleDateString()})
          {weekFastestLive && profile.fastestWeek ? ` · this week: ${(profile.fastestWeek.ms / 1000).toFixed(1)}s ⚡` : ''}
        </p>
      )}

      {profile.bestByMode?.survival && (
        <p className="fastest-line" role="status">🏆 Survival personal best: <strong>{profile.bestByMode.survival.score}</strong> {tierForScore(profile.bestByMode.survival.score).icon} {tierForScore(profile.bestByMode.survival.score).label} · set {new Date(profile.bestByMode.survival.at).toLocaleDateString()}</p>
      )}

      <h3 className="display">{t(profile.settings.language, 'todayBoard')}</h3>
      {board.length > 0 ? (
        <ol className="daily-top" style={{ marginBottom: 16 }}>
          {board.slice(0, 5).map((r: any, i: number) => (
            <li key={i}><span>{['🥇', '🥈', '🥉', '4.', '5.'][i]} {r.name}</span><strong className="mono">{r.score}</strong></li>
          ))}
        </ol>
      ) : <p className="field-hint" style={{ marginBottom: 16 }}>No daily scores on this server yet today — finish a daily and claim the front page.</p>}

      {(() => {
        const an = performanceAnalytics(profile);
        return (
          <>
            <h3 className="display">📊 Performance analytics</h3>
            <div className="panel-grid" style={{ marginBottom: 12 }}>
              <div className="mini-card"><div className="mono" style={{ fontSize: '1.2rem', fontWeight: 600 }}>{an.avgReactionMs ? `${(an.avgReactionMs / 1000).toFixed(1)}s` : '—'}</div><div style={{ fontWeight: 700, fontSize: '.75rem', textTransform: 'uppercase', opacity: .7 }}>Avg correct reaction</div></div>
              <div className="mini-card"><div className="mono" style={{ fontSize: '1.2rem', fontWeight: 600 }}>{an.originalityPct}%</div><div style={{ fontWeight: 700, fontSize: '.75rem', textTransform: 'uppercase', opacity: .7 }}>Answer originality</div></div>
              <div className="mini-card"><div className="mono" style={{ fontSize: '1.2rem', fontWeight: 600 }}>{an.strongest ? `${an.strongest.cat} ${an.strongest.pct}%` : '—'}</div><div style={{ fontWeight: 700, fontSize: '.75rem', textTransform: 'uppercase', opacity: .7 }}>Strongest category</div></div>
              <div className="mini-card"><div className="mono" style={{ fontSize: '1.2rem', fontWeight: 600 }}>{an.trend == null ? '—' : `${an.trend > 0 ? '▲ +' : an.trend < 0 ? '▼ ' : ''}${an.trend}%`}</div><div style={{ fontWeight: 700, fontSize: '.75rem', textTransform: 'uppercase', opacity: .7 }}>Form trend (last 10 vs prior 10)</div></div>
            </div>
            {an.weakest && an.strongest && <p className="field-hint">Accuracy {an.accuracy}% lifetime · watch-out: {an.weakest.cat} at {an.weakest.pct}% over {an.weakest.a} answers.</p>}
          </>
        );
      })()}

      <h3 className="display">🏆 Trophy room</h3>
      <div className="trophy-room" role="status">
        <span className="chip">🏆 {profile.achievements.length} achievements</span>
        <span className="chip">🎩 {profile.hatsUnlocked?.length || 0} streak hats</span>
        <span className="chip">🏷️ {profile.album?.length || 0} rare stickers</span>
        <span className="chip">🎭 {(profile.characterAlbumUnlocked || []).length}/16 character bios</span>
        <span className="chip">{skillRank(profile).icon} {skillRank(profile).label}</span>
        {earnedTitles(profile).map((t) => <span key={t.id} className="chip title-chip">{t.label}</span>)}
      </div>

      <h3 className="display">Knowledge strengths</h3>
      {catEntries.length ? (
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 220px' }}>
            {catEntries.map(([cat, st]) => (
              <div key={cat} style={{ marginBottom: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, fontSize: '.88rem' }}><span>{cat}</span><span className="mono">{st.c}/{st.a} · {st.a ? Math.round((st.c / st.a) * 100) : 0}%</span></div>
                <div className="stat-bar"><div style={{ width: `${st.a ? (st.c / st.a) * 100 : 0}%` }} /></div>
              </div>
            ))}
          </div>
          {radar}
        </div>
      ) : <p className="field-hint">Play a match or two — your category strengths will appear here.</p>}

      <h3 className="display" style={{ marginTop: 18 }}>📈 Score — last 30 days</h3>
      <div className="score-graph" role="img" aria-label="Best score per day for the last 30 days">
        {scoreDays.map((d) => (
          <span key={d.key} className="sg-barwrap" title={`${d.key}: ${d.score ? d.score + ' pts' : 'no matches'}`}>
            <i className="sg-bar" style={{ height: d.score ? `${Math.max(10, (d.score / maxDayScore) * 100)}%` : '5%' }} />
          </span>
        ))}
      </div>
      <p className="field-hint">Best score each day (bars). Empty slot = no matches that day.</p>

      <h3 className="display" style={{ marginTop: 18 }}>Activity — last 35 days</h3>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }} aria-label="Activity calendar">
        {days.map((d) => (
          <span key={d.date} title={`${d.date}: ${d.n} match(es)`} style={{ width: 22, height: 22, borderRadius: 5, border: '2px solid var(--ink)', background: d.n ? 'var(--grass)' : '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '.62rem', fontWeight: 800 }}>{d.n || ''}</span>
        ))}
      </div>

      {(profile.album?.length || 0) > 0 && (
        <p className="field-hint" style={{ marginTop: 14 }}>🏷️ Rare-answer album: <strong>{rarityCounts.Epic} Epic ✦ {rarityCounts.Rare} Rare ✦ {rarityCounts.Common} Common</strong> ({profile.album.length} total)</p>
      )}

      <h3 className="display" style={{ marginTop: 18 }}>Achievements ({profile.achievements.length}/{ACHIEVEMENTS.length})</h3>
      <div className="ach-grid">
        {ACHIEVEMENTS.map((a) => (
          <div key={a.id} className={`ach-cell ${profile.achievements.includes(a.id) ? 'unlocked' : ''}`}>
            <div className="ach-name">{profile.achievements.includes(a.id) ? '🏆 ' : '🔒 '}{a.name}</div>
            <div className="ach-desc">{a.desc}</div>
          </div>
        ))}
      </div>

      <h3 className="display" style={{ marginTop: 18 }}>Recent matches</h3>
      {profile.history.length === 0 ? <p className="field-hint">No matches yet. The lever awaits.</p> : (
        <table className="plain"><thead><tr><th>When</th><th>Mode</th><th>Place</th><th>Score</th><th /></tr></thead>
          <tbody>{profile.history.slice(0, 12).map((h, i) => (
            <tr key={i}><td>{new Date(h.at).toLocaleDateString()}</td><td>{h.mode}{h.daily ? ' · daily' : ''}{h.practiceBots ? ' · bots' : ''}</td><td>#{h.place}/{h.players}</td><td className="mono">{h.score}</td><td>{h.won ? '🏆' : ''}</td></tr>
          ))}</tbody></table>
      )}
    </Modal>
  );
}

function CharactersPanel({ profile, onSaveProfile, onClose }: { profile: Profile; onSaveProfile: (p: Profile) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(profile);
  const save = () => { onSaveProfile(draft); sfx('ready'); onClose(); };
  const COLORS = ['#F33B24', '#244BFF', '#52B86A', '#FFDA45', '#FF91B8', '#171717'];
  const BASE_ACC = [
    { id: 'none', label: 'None' }, { id: 'cap', label: 'Cap' }, { id: 'bow', label: 'Bow' },
    { id: 'shades', label: 'Shades' }, { id: 'star', label: 'Star' }, { id: 'medal', label: 'Medal' },
    { id: 'santa', label: 'Santa 🎅' }, { id: 'headphones', label: '🎧 Headphones' }, { id: 'tiara', label: '👑 Tiara' },
    { id: 'flower', label: '🌸 Flower' }, { id: 'wizard', label: '🧙 Wizard' }, { id: 'scarf', label: '🧣 Scarf' },
    { id: 'mohawk', label: '💙 Mohawk' }, { id: 'glasses', label: '👓 Glasses' }, { id: 'party', label: '🎉 Party' },
  ];
  const OUTFIT_PRESETS = [
    { id: 'classic', label: '📰 Classic', color: '#F33B24', accessory: 'none' },
    { id: 'gamer', label: '🎧 Gamer', color: '#244BFF', accessory: 'headphones' },
    { id: 'royal', label: '👑 Royal', color: '#FFDA45', accessory: 'tiara' },
    { id: 'professor', label: '🧙 Professor', color: '#52B86A', accessory: 'wizard' },
    { id: 'cozy', label: '🧣 Cozy', color: '#FF91B8', accessory: 'scarf' },
  ];
  const unlockedHats = STREAK_HATS.filter((h) => (profile.hatsUnlocked || []).includes(h.id));
  const lockedHats = STREAK_HATS.filter((h) => !(profile.hatsUnlocked || []).includes(h.id));
  const earned = earnedTitles(profile);
  const lockedTitles = TITLES.filter((t) => !earned.some((e) => e.id === t.id));
  const lvl = levelFromXp(profile.xp || 0);
  return (
    <Modal title="Characters & wardrobe" sub="Sixteen originals. Pick a favourite, dress it up, earn a title — purely decorative, zero gameplay edges, forever." onClose={onClose}>
      <div className="wardrobe-preview">
        <Character id={draft.characterId} color={draft.color} accessory={draft.accessory} glasses={draft.glasses} size={118} mood={(draft.signatureMood || 'happy') as any} />
        <div>
          <div className="display" style={{ fontWeight: 800, fontSize: '1.25rem' }}>{draft.name.trim() || 'Player'} · Lv {lvl}</div>
          {draft.title && <div><span className="chip title-chip">{draft.title}</span></div>}
          <div className="field-hint">{CHARACTER_META[draft.characterId].name} · {CHARACTER_META[draft.characterId].trait}</div>
          <div className="field-hint">Colour</div>
          <div className="swatch-row">
            {COLORS.map((c) => (
              <button key={c} type="button" aria-label={`Colour ${c}`} className={`swatch ${draft.color === c ? 'selected' : ''}`} style={{ background: c }} onClick={() => setDraft({ ...draft, color: c })} />
            ))}
          </div>
        </div>
      </div>

      <div className="field">
        <span className="field-label">Accessory & hats</span>
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
          {BASE_ACC.map((a) => (
            <button key={a.id} type="button" className={`chip ${draft.accessory === a.id ? 'selected' : ''}`} style={draft.accessory === a.id ? { background: 'var(--butter)' } : undefined} onClick={() => setDraft({ ...draft, accessory: a.id })}>{a.label}</button>
          ))}
          {unlockedHats.map((h) => (
            <button key={h.id} type="button" className={`chip ${draft.accessory === h.id ? 'selected' : ''}`} style={draft.accessory === h.id ? { background: 'var(--butter)' } : undefined} onClick={() => setDraft({ ...draft, accessory: h.id })}>🎩 {h.label}</button>
          ))}
          {lockedHats.map((h) => (
            <button key={h.id} type="button" className="chip locked" disabled title={`Unlock at a ${h.days}-day streak`}>🔒 {h.label}</button>
          ))}
        </div>
        <span className="field-hint">Streak hats unlock at 3 / 7 / 30 days and show up on you in every lobby and match.</span>
      </div>

      <div className="field">
        <span className="field-label">Outfit presets <span className="field-hint">(colour + accessory combos — every preset is free, zero gameplay effect)</span></span>
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
          {OUTFIT_PRESETS.map((o) => (
            <button key={o.id} type="button" className={`chip ${draft.outfit === o.id ? 'selected' : ''}`} style={draft.outfit === o.id ? { background: 'var(--butter)' } : undefined}
              onClick={() => setDraft({ ...draft, outfit: o.id, color: o.color, accessory: o.accessory })}>{o.label}</button>
          ))}
          <button type="button" className={`chip ${draft.glasses ? 'selected' : ''}`} style={draft.glasses ? { background: 'var(--butter)' } : undefined}
            onClick={() => setDraft({ ...draft, glasses: !draft.glasses })} aria-pressed={!!draft.glasses}>👓 Round glasses {draft.glasses ? 'on' : 'off'}</button>
        </div>
        <span className="field-label" style={{ marginTop: 10 }}>Signature expression <span className="field-hint">(your home-avatar mood)</span></span>
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap', marginTop: 6 }}>
          {moodOptions.map((mo) => (
            <button key={mo} type="button" className={`chip ${draft.signatureMood === mo ? 'selected' : ''}`} style={draft.signatureMood === mo ? { background: 'var(--butter)' } : undefined}
              onClick={() => setDraft({ ...draft, signatureMood: mo })}>{mo}</button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="field-label">🎭 Character album & mastery <span className="field-hint">(bios unlock after playing a character in 3 matches — mastery XP is per-character)</span></span>
        <div className="album-grid">
          {CHARACTER_META.map((m, i) => {
            const unlocked = (profile.characterAlbumUnlocked || []).includes(String(i));
            const mast = profile.characterMastery?.[String(i)];
            return (
              <div key={m.name} className={`album-cell ${unlocked ? 'unlocked' : ''}`}>
                <Character id={i} color={draft.color} size={44} mood={unlocked ? 'happy' : 'sleepy'} />
                <strong>{m.name}</strong>
                <span className="field-hint">{unlocked ? CHARACTER_BIOS[i] : `🔒 Play ${m.name} in ${Math.max(0, 3 - (mast?.plays || 0))} more match(es) to unlock the bio`}</span>
                {mast && <span className="mono" style={{ fontSize: '.72rem' }}>{mast.plays} match(es) · {mast.xp} mastery XP · Lv {1 + Math.floor(Math.sqrt((mast.xp || 0) / 60))}</span>}
              </div>
            );
          })}
        </div>
      </div>

      <div className="field">
        <span className="field-label">Title flair</span>
        <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
          <button type="button" className={`chip ${!draft.title ? 'selected' : ''}`} style={!draft.title ? { background: 'var(--butter)' } : undefined} onClick={() => setDraft({ ...draft, title: '' })}>No title</button>
          {earned.map((t) => (
            <button key={t.id} type="button" className={`chip ${draft.title === t.label ? 'selected' : ''}`} style={draft.title === t.label ? { background: 'var(--butter)' } : undefined} onClick={() => setDraft({ ...draft, title: t.label })}>{t.label}</button>
          ))}
        </div>
        {lockedTitles.length > 0 && <span className="field-hint">Still to earn: {lockedTitles.map((t) => t.label).join(' · ')}</span>}
      </div>

      <div className="field" style={{ marginTop: 8 }}>
        <span className="field-label">Character</span>
        <div className="char-grid">
          {CHARACTER_META.map((m, i) => (
            <button key={m.name} type="button" className={`char-cell ${draft.characterId === i ? 'selected' : ''}`} onClick={() => setDraft({ ...draft, characterId: i })} aria-pressed={draft.characterId === i}>
              <Character id={i} color={draft.color} accessory={draft.accessory} size={58} mood={draft.characterId === i ? 'happy' : 'idle'} />
              <span className="char-name">{i + 1}. {m.name}</span>
              <span style={{ fontSize: '.66rem', opacity: .75, textAlign: 'center', lineHeight: 1.15 }}>{m.trait}</span>
            </button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-vermilion" style={{ flex: 1 }} onClick={save}>Save character</button>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  );
}

interface PackQuestion { mode: string; prompt: string; accepted: string[]; valid: string[]; options: string[]; answer: string; numericAnswer?: number; unit?: string; isYear?: boolean; why: string; hint: string }
interface Pack { id: string; name: string; questions: PackQuestion[] }

function loadPacks(): Pack[] { try { return JSON.parse(localStorage.getItem('offbeat-packs-v1') || '[]'); } catch { return []; } }
function savePacks(p: Pack[]) { try { localStorage.setItem('offbeat-packs-v1', JSON.stringify(p)); } catch { /* noop */ } }

function PacksPanel({ notify, onClose, onPlayPack, profile }: { notify: (t: string, k?: string) => void; onClose: () => void; onPlayPack?: (p: any) => void; profile?: Profile }) {
  const [packs, setPacks] = useState<Pack[]>(loadPacks);
  const [name, setName] = useState('Friday Night Pack');
  const [qs, setQs] = useState<PackQuestion[]>([]);
  const [draft, setDraft] = useState({ mode: 'brain-bridge' as ModeId, prompt: '', accepted: '', valid: '', options: '', answer: '', numericAnswer: '', unit: '', why: '', hint: '' });
  const fileRef = useRef<HTMLInputElement>(null);

  const csv = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean);
  const addQ = () => {
    if (!draft.prompt.trim()) { notify('A question needs text first.', 'bad'); return; }
    const q: PackQuestion = {
      mode: draft.mode, prompt: draft.prompt.trim(),
      accepted: csv(draft.accepted), valid: csv(draft.valid), options: csv(draft.options),
      answer: draft.answer.trim(), why: draft.why.trim() || 'From your custom pack.',
      hint: draft.hint.trim(), unit: draft.unit.trim(),
      numericAnswer: draft.numericAnswer ? Number(draft.numericAnswer) : undefined,
      isYear: draft.mode === 'estimate' && draft.unit.toLowerCase().includes('year'),
    };
    if (q.mode === 'odd-mind' && !q.valid.length) { notify('Odd Mind needs a valid-answer bank (comma list).', 'bad'); return; }
    if (q.mode === 'brain-bridge' && !q.accepted.length) { notify('Bridge needs at least one accepted answer.', 'bad'); return; }
    if (q.mode === 'survival' && (q.options.length < 2 || !q.answer)) { notify('MCQ needs 2+ options and the correct answer.', 'bad'); return; }
    if (q.mode === 'estimate' && q.numericAnswer == null) { notify('Estimate needs a numeric answer.', 'bad'); return; }
    setQs([...qs, q]);
    setDraft({ mode: draft.mode, prompt: '', accepted: '', valid: '', options: '', answer: '', numericAnswer: '', unit: '', why: '', hint: '' });
    sfx('paper');
  };
  const persist = (next: Pack[]) => { setPacks(next); savePacks(next); };
  const savePack = () => {
    if (!qs.length) { notify('Add at least one question.', 'bad'); return; }
    persist([...packs, { id: 'pack-' + Date.now(), name: name.trim() || 'Untitled pack', questions: qs }]);
    setQs([]); notify('Pack saved on this device.', 'good'); sfx('correct');
  };
  const exportPack = (p: Pack) => {
    const blob = new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${p.name.replace(/\s+/g, '-').toLowerCase()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };
  const importPack = async (file: File) => {
    try {
      const data = JSON.parse(await file.text());
      const pack: Pack = { id: 'pack-' + Date.now(), name: String(data.name || 'Imported pack').slice(0, 50), questions: Array.isArray(data.questions) ? data.questions.slice(0, 50) : [] };
      if (!pack.questions.length) throw new Error('empty');
      persist([...packs, pack]); notify('Pack imported.', 'good');
    } catch { notify('That file is not a valid OFFBEAT pack.', 'bad'); }
  };

  return (
    <Modal title="Custom question packs" sub="Private packs for your room. Public distribution would need moderation review (not enabled in this build)." onClose={onClose}>
      <div className="field"><label htmlFor="pack-name">Pack name</label><input id="pack-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={50} /></div>
      <div className="settings-grid">
        <div className="field"><label htmlFor="pq-mode">Mode</label>
          <select id="pq-mode" className="select" value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as ModeId })}>
            <option value="brain-bridge">Brain Bridge</option><option value="odd-mind">Odd Mind</option><option value="survival">Quiz (MCQ)</option><option value="estimate">Estimate It</option>
          </select></div>
        <div className="field"><label htmlFor="pq-prompt">Question / prompt</label><input id="pq-prompt" className="input" value={draft.prompt} onChange={(e) => setDraft({ ...draft, prompt: e.target.value })} placeholder="e.g. Linking word for Tea + Pot?" /></div>
      </div>
      {draft.mode === 'brain-bridge' && <div className="field"><label>Accepted answers (comma separated)</label><input className="input" value={draft.accepted} onChange={(e) => setDraft({ ...draft, accepted: e.target.value })} placeholder="Teapot, kettle" /></div>}
      {draft.mode === 'odd-mind' && <div className="field"><label>Valid answer bank (comma separated)</label><input className="input" value={draft.valid} onChange={(e) => setDraft({ ...draft, valid: e.target.value })} placeholder="Apple, Apricot, Avocado…" /></div>}
      {draft.mode === 'survival' && (<>
        <div className="field"><label>Options (comma separated, 2–4)</label><input className="input" value={draft.options} onChange={(e) => setDraft({ ...draft, options: e.target.value })} /></div>
        <div className="field"><label>Correct answer (must match one option)</label><input className="input" value={draft.answer} onChange={(e) => setDraft({ ...draft, answer: e.target.value })} /></div>
      </>)}
      {draft.mode === 'estimate' && (<div style={{ display: 'flex', gap: 10 }}>
        <div className="field" style={{ flex: 1 }}><label>Numeric answer</label><input className="input" type="number" value={draft.numericAnswer} onChange={(e) => setDraft({ ...draft, numericAnswer: e.target.value })} /></div>
        <div className="field" style={{ flex: 1 }}><label>Unit</label><input className="input" value={draft.unit} onChange={(e) => setDraft({ ...draft, unit: e.target.value })} placeholder="km / year / °C" /></div>
      </div>)}
      <div style={{ display: 'flex', gap: 10 }}>
        <div className="field" style={{ flex: 1 }}><label>Explanation (optional)</label><input className="input" value={draft.why} onChange={(e) => setDraft({ ...draft, why: e.target.value })} /></div>
        <div className="field" style={{ flex: 1 }}><label>Hint (optional)</label><input className="input" value={draft.hint} onChange={(e) => setDraft({ ...draft, hint: e.target.value })} /></div>
      </div>
      <button type="button" className="btn btn-cobalt" onClick={addQ}>+ Add question</button>

      {qs.length > 0 && (
        <div style={{ marginTop: 16 }}>
          <strong>Draft pack ({qs.length})</strong>
          {qs.map((q, i) => (
            <div key={i} className="pack-q-row">
              <span><strong>{i + 1}. [{MODES.find((m) => m.id === q.mode)?.name || q.mode}]</strong> {q.prompt}</span>
              <span style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-sm" aria-label="Move up" onClick={() => { if (i > 0) { const n = [...qs]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setQs(n); } }}>↑</button>
                <button type="button" className="btn btn-sm" aria-label="Move down" onClick={() => { if (i < qs.length - 1) { const n = [...qs]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setQs(n); } }}>↓</button>
                <button type="button" className="btn btn-sm" aria-label="Delete question" onClick={() => setQs(qs.filter((_, j) => j !== i))}>✕</button>
              </span>
            </div>
          ))}
          <button type="button" className="btn btn-vermilion" onClick={savePack}>Save pack</button>
        </div>
      )}

      <h3 className="display" style={{ marginTop: 22 }}>Saved packs</h3>
      {packs.length === 0 ? <p className="field-hint">None yet — teachers and friend groups: your masterpiece belongs here.</p> : packs.map((p) => (
        <div key={p.id} className="mini-card" style={{ marginBottom: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <strong>{p.name}</strong><span className="chip">{p.questions.length} questions</span>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 7, flexWrap: 'wrap' }}>
            {onPlayPack && <button type="button" className="btn btn-sm btn-grass" onClick={() => { onClose(); onPlayPack(p); }}>Play this pack</button>}
            <button type="button" className="btn btn-sm" onClick={() => exportPack(p)}>Export</button>
            <button type="button" className="btn btn-sm" onClick={async () => {
              try {
                const r = await fetch('/api/packs/submit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ packName: p.name, author: profile?.name || 'Player', questions: p.questions.map((q: any) => ({ prompt: q.prompt, answer: q.answer || (q.accepted && q.accepted[0]) || '', category: q.mode })) }) });
                const j = await r.json();
                if (j.ok) notify(`Submitted for moderation (${j.count} questions). Admins approve packs into the live bank — you'll see them via the fresh-questions badge once live.`, 'good');
                else notify(j.error || 'Could not submit.', 'bad');
              } catch { notify('Submission failed — are you online?', 'bad'); }
            }}>Submit to community 🌍</button>
            <button type="button" className="btn btn-sm" onClick={() => persist(packs.filter((x) => x.id !== p.id))}>Delete</button>
          </span>
        </div>
      ))}
      <div style={{ marginTop: 12 }}>
        <input ref={fileRef} type="file" accept="application/json" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importPack(f); e.target.value = ''; }} />
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Import pack JSON</button>
      </div>
    </Modal>
  );
}


function SocialPanel({ profile, onSaveProfile, onClose, notify }: { profile: Profile; onSaveProfile: (p: Profile) => void; onClose: () => void; notify: (t: string, k?: string) => void }) {
  const [token, setToken] = useState(() => loadAccountToken());
  const [me, setMe] = useState<any>(null);
  const [name, setName] = useState(profile.name.trim() || 'Player');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [friendCode, setFriendCode] = useState('');
  const [boardScope, setBoardScope] = useState<'all' | 'week'>('all');
  const [friendsBoard, setFriendsBoard] = useState<any[]>([]);
  const [globalBoard, setGlobalBoard] = useState<any[]>([]);
  const [squadCode, setSquadCode] = useState('');
  const [mySquads, setMySquads] = useState<any[]>([]);
  const [blocked, setBlocked] = useState<string[]>(profile.blockedNames || []);
  const [inviteFor, setInviteFor] = useState<string | null>(null);
  const [inviteRoom, setInviteRoom] = useState('');
  const [blockDraft, setBlockDraft] = useState('');
  const [reportDraft, setReportDraft] = useState('');
  const [meLoadFailed, setMeLoadFailed] = useState(false);

  const api = async (path: string, body?: any) => {
    const res = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: body ? { 'content-type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    return res.json();
  };

  const refresh = async (tok = token) => {
    if (!tok) { setMe(null); return; }
    try {
      const j = await api('/api/account/me', { token: tok });
      if (j.ok) { setMe(j.account); setMySquads(j.account.squads || []); setMeLoadFailed(false); }
      else { // stale token (server data reset) — clear it so the sign-in form is honest
        saveAccountToken(''); saveAccountId(''); setToken(''); setMe(null); setMeLoadFailed(false);
      }
    } catch { setMeLoadFailed(true); /* offline: keep the token, show recovery UI */ }
  };

  useEffect(() => { void refresh(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const g = await api(`/api/account/leaderboard?scope=${boardScope}`);
        if (alive && g.accounts) setGlobalBoard(g.accounts);
        if (token) {
          const f = await api(`/api/account/leaderboard?scope=${boardScope}&token=${encodeURIComponent(token)}&friends=1`);
          if (alive && f.accounts) setFriendsBoard(f.accounts);
        }
      } catch { /* offline */ }
    })();
    return () => { alive = false; };
  }, [boardScope, token]);

  const auth = async (mode: 'signup' | 'login') => {
    if (!name.trim()) { notify('Pick a display name first.', 'bad'); return; }
    if (!/^\d{4,8}$/.test(pin)) { notify('PIN must be 4–8 digits (your password — keep it secret, never share it).', 'bad'); return; }
    setBusy(true);
    try {
      const j = await api(`/api/account/${mode === 'signup' ? 'signup' : 'login'}`, mode === 'signup'
        ? { name: name.trim(), pin }
        : { name: name.trim(), pin });
      if (!j.ok) throw new Error(j.error || 'Auth failed');
      saveAccountToken(j.token); saveAccountId(j.account.id);
      setToken(j.token); setMe(j.account);
      notify(mode === 'signup' ? `Welcome aboard, ${j.account.name}! Your friend code is ${j.account.code}.` : `Welcome back, ${j.account.name}!`, 'good');
      sfx('correct');
    } catch (e: any) { notify(e.message || 'Could not sign in — is the server reachable?', 'bad'); }
    setBusy(false);
  };

  const addFriend = async () => {
    const code = friendCode.trim().toUpperCase();
    if (!token || code.length !== 6) { notify('Enter a 6-character friend code.', 'bad'); return; }
    const j = await api('/api/account/friend/add', { token, code });
    if (j.ok) { notify(`Added ${j.friend.name} — they're in your friends list.`, 'good'); setFriendCode(''); void refresh(); }
    else notify(j.error || 'Friend not found (check the code).', 'bad');
  };

  const invite = async (friendId: string) => {
    if (!token) return;
    const roomCode = inviteRoom.trim().toUpperCase();
    if (!roomCode) { notify('Type the 6-letter room code from your lobby first.', 'bad'); return; }
    const j = await api('/api/account/invite', { token, friendId, roomCode });
    if (j.ok) { notify(`Invite sent! ${j.to} sees it in their app within ~15s.`, 'good'); setInviteFor(null); setInviteRoom(''); }
    else notify(j.error || 'Could not send invite.', 'bad');
  };

  const squad = async (action: 'create' | 'join') => {
    if (!token) return;
    const j = action === 'create'
      ? await api('/api/account/squad/create', { token, name: `${name.trim() || 'Player'}'s Squad` })
      : await api('/api/account/squad/join', { token, code: squadCode.trim().toUpperCase() });
    if (j.ok) { notify(action === 'create' ? `Squad created! Code ${j.squad.code} — share it with your crew.` : `Joined ${j.squad.name}!`, 'good'); void refresh(); }
    else notify(j.error || 'Squad action failed.', 'bad');
  };

  const persistBlocked = (next: string[]) => {
    setBlocked(next);
    onSaveProfile({ ...profile, blockedNames: next });
  };
  const blockName = () => {
    const n = blockDraft.trim();
    if (!n) { notify('Type the player name to block first.', 'bad'); return; }
    persistBlocked([...new Set([...blocked, n])]);
    setBlockDraft('');
    notify(`Blocked "${n}" — their reactions and invites are filtered on this device.`, 'info');
  };
  const unblockName = (n: string) => { persistBlocked(blocked.filter((x) => x !== n)); notify(`Unblocked "${n}".`, 'info'); };
  const report = async () => {
    const reason = reportDraft.trim();
    if (!reason) { notify('Describe what happened first (who/what), then file.', 'bad'); return; }
    try {
      const j = await api('/api/reports', { type: 'player', prompt: reason.slice(0, 120), reason: reason.slice(0, 200) });
      if (j.ok) { notify('Report filed for the moderators (they see it in Admin). Thank you.', 'good'); setReportDraft(''); }
      else notify('Report could not be filed.', 'bad');
    } catch { notify('Could not reach the server.', 'bad'); }
  };

  return (
    <Modal title="Friends, squads & account" sub="Accounts are optional — guest play works forever offline. An account syncs progress on this server and unlocks friends, presence and invitations. PINs never travel in plain text to the browser after first entry; keep yours secret." onClose={onClose}>
      {!me && token && meLoadFailed && (
        <div className="mini-card" role="status" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, flex: 1, minWidth: 200 }}>📡 You're signed in on this device, but the server didn't answer just now. Your account is safe — this is just a connection hiccup.</span>
          <button type="button" className="btn btn-sm btn-cobalt" onClick={() => void refresh()}>Retry connection</button>
          <button type="button" className="btn btn-sm" onClick={() => { saveAccountToken(''); saveAccountId(''); setToken(''); setMeLoadFailed(false); notify('Signed out on this device. Guest play continues.', 'info'); }}>Sign out here</button>
        </div>
      )}
      {!me && !(token && meLoadFailed) ? (
        <div>
          <div className="settings-grid">
            <div className="field"><label htmlFor="acc-name">Display name</label><input id="acc-name" className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={24} /></div>
            <div className="field"><label htmlFor="acc-pin">PIN (4–8 digits)</label><input id="acc-pin" className="input" type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value.replace(/[^0-9]/g, '').slice(0, 8))} placeholder="••••" /></div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
            <button type="button" className="btn btn-vermilion btn-sm" disabled={busy} onClick={() => void auth('signup')}>Create account</button>
            <button type="button" className="btn btn-cobalt btn-sm" disabled={busy} onClick={() => void auth('login')}>Sign in (name or friend code + PIN)</button>
          </div>
          <p className="field-hint" style={{ marginTop: 8 }}>No email, no tracking. Your friend code is how friends find you; the PIN is how you prove it's you.</p>
        </div>
      ) : (
        <div>
          <div className="mini-card" style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            <Character id={profile.characterId} color={profile.color} accessory={profile.accessory} size={52} mood="happy" />
            <div style={{ flex: 1, minWidth: 180 }}>
              <strong>{me.name}</strong> <span className="chip">{me.online ? '🟢 online' : '⚪ offline'}</span>
              <div className="field-hint">Friend code <strong className="mono">{me.code}</strong> · Lv {me.level} · {me.xp} XP · {skillRank({ ...profile, xp: me.xp, games: me.games, wins: me.wins, correctAnswers: me.correctAnswers ?? profile.correctAnswers, uniqueAnswers: me.uniqueAnswers ?? profile.uniqueAnswers } as any).icon} {skillRank({ ...profile, xp: me.xp, games: me.games, wins: me.wins, correctAnswers: me.correctAnswers ?? profile.correctAnswers, uniqueAnswers: me.uniqueAnswers ?? profile.uniqueAnswers } as any).label}</div>
              <div className="field-hint">Share your friend code — anyone with it can add you (no requests needed, block them here anytime).</div>
            </div>
            <button type="button" className="btn btn-sm" onClick={async () => { try { await navigator.clipboard.writeText(me.code); notify('Friend code copied!', 'good'); } catch { notify(`Your code: ${me.code}`, 'info'); } }}>Copy code</button>
            <button type="button" className="btn btn-sm" onClick={() => { saveAccountToken(''); saveAccountId(''); setToken(''); setMe(null); notify('Signed out on this device. Guest play continues.', 'info'); }}>Sign out</button>
          </div>

          <h3 className="display" style={{ marginTop: 16 }}>Add a friend</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input className="input" style={{ maxWidth: 180, textTransform: 'uppercase' }} value={friendCode} onChange={(e) => setFriendCode(e.target.value.toUpperCase().slice(0, 6))} placeholder="6-char code" maxLength={6} aria-label="Friend code" />
            <button type="button" className="btn btn-sm btn-grass" onClick={() => void addFriend()}>Add friend</button>
          </div>

          <h3 className="display" style={{ marginTop: 16 }}>Your friends ({(me.friends || []).length})</h3>
          {(me.friends || []).length === 0 ? <p className="field-hint">No friends yet — trade codes and add each other above.</p> : (me.friends || []).map((f: any) => (
            <div key={f.id} className="mini-card" style={{ marginBottom: 8, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <span>{f.online ? '🟢' : '⚪'} <strong>{f.name}</strong> <span className="field-hint">Lv {f.level} · {f.xp} XP</span></span>
              <span style={{ marginLeft: 'auto', display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {inviteFor === f.id ? (
                  <>
                    <input className="input" style={{ width: 130, textTransform: 'uppercase', minHeight: 38 }} value={inviteRoom} onChange={(e) => setInviteRoom(e.target.value.toUpperCase().slice(0, 6))} placeholder="Room code" maxLength={6} aria-label={`Room code to invite ${f.name}`} autoFocus />
                    <button type="button" className="btn btn-sm btn-vermilion" onClick={() => void invite(f.id)}>Send invite</button>
                    <button type="button" className="btn btn-sm" onClick={() => { setInviteFor(null); setInviteRoom(''); }}>Cancel</button>
                  </>
                ) : (
                  <button type="button" className="btn btn-sm btn-vermilion" disabled={!f.online} title={f.online ? 'Invite to a room you are hosting' : 'Offline friends get the invite when they return'} onClick={() => { setInviteFor(f.id); setInviteRoom(''); }}>Invite</button>
                )}
              </span>
            </div>
          ))}

          <h3 className="display" style={{ marginTop: 16 }}>Squads <span className="field-hint">(permanent crews — share the code, play together)</span></h3>
          {mySquads.map((sq: any) => (
            <div key={sq.id} className="mini-card" style={{ marginBottom: 8, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <strong>{sq.name}</strong><span className="chip mono">{sq.code}</span><span className="field-hint">{(sq.members || []).length} members</span>
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-sm" onClick={() => void squad('create')}>Create squad</button>
            <input className="input" style={{ maxWidth: 140, textTransform: 'uppercase' }} value={squadCode} onChange={(e) => setSquadCode(e.target.value.toUpperCase().slice(0, 5))} placeholder="Squad code" maxLength={5} aria-label="Squad code" />
            <button type="button" className="btn btn-sm" onClick={() => void squad('join')}>Join squad</button>
          </div>
        </div>
      )}

      <h3 className="display" style={{ marginTop: 18 }}>Leaderboards {token ? '(private friends + global)' : '(global — sign in for your friends board)'}</h3>
      <div style={{ display: 'flex', gap: 6, marginBottom: 8 }} role="group" aria-label="Leaderboard scope">
        <button type="button" className={`chip ${boardScope === 'all' ? 'selected' : ''}`} style={boardScope === 'all' ? { background: 'var(--butter)' } : undefined} onClick={() => setBoardScope('all')}>All time</button>
        <button type="button" className={`chip ${boardScope === 'week' ? 'selected' : ''}`} style={boardScope === 'week' ? { background: 'var(--butter)' } : undefined} onClick={() => setBoardScope('week')}>This week</button>
      </div>
      {token && friendsBoard.length > 0 && (
        <>
          <strong style={{ fontSize: '.85rem' }}>👥 Friends board</strong>
          <ol className="daily-top" style={{ margin: '4px 0 10px' }}>
            {friendsBoard.slice(0, 10).map((a: any, i: number) => <li key={a.id}><span>{['🥇', '🥈', '🥉'][i] || `${i + 1}.`} {a.name}{a.id === me?.id ? ' (you)' : ''}</span><strong className="mono">{a.xp} XP · Lv{a.level}</strong></li>)}
          </ol>
        </>
      )}
      <strong style={{ fontSize: '.85rem' }}>🌍 Global board</strong>
      {globalBoard.length ? (
        <ol className="daily-top" style={{ marginTop: 4 }}>
          {globalBoard.slice(0, 10).map((a: any, i: number) => <li key={a.id}><span>{['🥇', '🥈', '🥉'][i] || `${i + 1}.`} {a.name}{me && a.id === me.id ? ' (you)' : ''}</span><strong className="mono">{a.xp} XP · Lv{a.level}</strong></li>)}
        </ol>
      ) : <p className="field-hint">No accounts on this server yet. Be the first legend.</p>}

      <h3 className="display" style={{ marginTop: 16 }}>Safety</h3>
      <p className="field-hint">Communication is stickers, preset reactions and expressions only — plus profanity masking on names and answers. Blocked names are filtered locally; reports go to the admin queue.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="input" style={{ maxWidth: 190 }} value={blockDraft} onChange={(e) => setBlockDraft(e.target.value)} placeholder="Player name to block" maxLength={30} aria-label="Player name to block" />
        <button type="button" className="btn btn-sm" onClick={blockName}>Block name</button>
        <input className="input" style={{ maxWidth: 280 }} value={reportDraft} onChange={(e) => setReportDraft(e.target.value)} placeholder="What happened? (report)" maxLength={200} aria-label="Report details" />
        <button type="button" className="btn btn-sm" onClick={() => void report()}>File report</button>
      </div>
      {blocked.length > 0 && (
        <p className="field-hint" style={{ marginTop: 6 }}>Blocked on this device:{' '}
          {blocked.map((n) => (
            <span key={n} className="chip" style={{ margin: '2px 3px' }}>{n}
              <button type="button" className="btn btn-sm btn-text" style={{ minHeight: 0, padding: '0 4px' }} aria-label={`Unblock ${n}`} onClick={() => unblockName(n)}>×</button>
            </span>
          ))}
        </p>
      )}
    </Modal>
  );
}

function PracticePanel({ profile, onSaveProfile, onClose, notify }: { profile: Profile; onSaveProfile: (p: Profile) => void; onClose: () => void; notify: (t: string, k?: string) => void }) {
  const [pack, setPack] = useState<any[]>([]);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [checked, setChecked] = useState(false);
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState('All');
  const adv = profile.adventure || { world: 0, cleared: [] };
  const advLevel = Math.min(12, adv.world + 1);
  const [advBusy, setAdvBusy] = useState<number | null>(null);

  const loadPack = async (cat: string) => {
    setLoading(true);
    try {
      const j = await (await fetch(`/api/practice-pack?category=${encodeURIComponent(cat)}`)).json();
      if (j.ok) { setPack(j.questions); setAnswers({}); setChecked(false); }
      else notify(j.error || 'Could not load the practice pack.', 'bad');
    } catch { notify('Offline — practice packs need the server once; after that, your adventure level works offline.', 'bad'); }
    setLoading(false);
  };
  useEffect(() => { void loadPack('All'); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const score = pack.reduce((acc, q, i) => acc + (answers[i] === q.answer ? 1 : 0), 0);
  const finish = () => {
    setChecked(true);
    if (score >= Math.ceil(pack.length * 0.7)) {
      const cleared = [...new Set([...(adv.cleared || []), adv.world])];
      const next = { world: Math.min(11, adv.world + 1), cleared };
      onSaveProfile({ ...profile, adventure: next, xp: profile.xp + 15 * score });
      notify(`Adventure advanced! World ${next.world + 1} unlocked. (+${15 * score} XP)`, 'power'); sfx('win');
    } else {
      notify(`Score ${score}/${pack.length} — 70% advances the adventure. Your XP still banks.`, 'info');
      onSaveProfile({ ...profile, xp: profile.xp + 5 * score });
    }
  };

  return (
    <Modal title="Offline practice & adventure" sub="Daily-seeded practice packs (20 MCQs, gently rotating) + a solo adventure ladder. Practice needs the server once to fetch today's pack; adventure progress is stored on this device and works offline (it's local single-player, honestly labelled)." onClose={onClose}>
      <div className="mini-card" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 12 }}>
        <span style={{ fontSize: '1.6rem' }} aria-hidden>🗺️</span>
        <div style={{ flex: 1, minWidth: 180 }}>
          <strong>Adventure · World {advLevel}/12</strong>
          <div className="stat-bar" style={{ marginTop: 4 }}><div style={{ width: `${((advLevel - 1) / 11) * 100}%` }} /></div>
          <div className="field-hint">{(adv.cleared || []).length} world(s) cleared · score 70%+ on a pack to climb (save needs a tap after checking)</div>
        </div>
        <button type="button" className="btn btn-sm btn-cobalt" disabled={advBusy === 1} onClick={() => { setAdvBusy(1); void loadPack(category).then(() => setAdvBusy(null)); }}>{advBusy === 1 ? 'Loading…' : '↻ New pack'}</button>
      </div>

      <div className="field">
        <label htmlFor="practice-cat">Category</label>
        <select id="practice-cat" className="select" value={category} onChange={(e) => { setCategory(e.target.value); void loadPack(e.target.value); }}>
          {['All', 'Geography', 'History', 'Science', 'Sports', 'Entertainment', 'General Knowledge'].map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {loading ? <p className="field-hint">Fetching today's pack…</p> : pack.length === 0 ? (
        <p className="field-hint">No pack loaded — pick a category above or retry when online.</p>
      ) : (
        <div>
          {pack.map((q, i) => (
            <div key={q.id + i} style={{ marginBottom: 12 }}>
              <div style={{ fontWeight: 700 }}>{i + 1}. {q.prompt} <span className="chip">{q.category}</span></div>
              <div className="opt-grid">
                {(q.options || []).map((o: string) => (
                  <button key={o} type="button" disabled={checked} onClick={() => setAnswers({ ...answers, [i]: o })}
                    className={`opt-btn ${answers[i] === o ? 'picked' : ''} ${checked && o === q.answer ? 'correct' : ''} ${checked && answers[i] === o && o !== q.answer ? 'wrong' : ''}`}>{o}</button>
                ))}
              </div>
              {checked && <p className="field-hint">{q.explain}</p>}
            </div>
          ))}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-vermilion btn-sm" disabled={checked || Object.keys(answers).length < pack.length} onClick={finish}>
              {checked ? `Scored ${score}/${pack.length}` : 'Check answers'}
            </button>
            {checked && score >= Math.ceil(pack.length * 0.7) && <span className="chip" style={{ background: 'var(--butter)' }}>🗺️ Adventure level up!</span>}
          </div>
        </div>
      )}
    </Modal>
  );
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = []; let field = ''; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
      else field += ch;
    } else if (ch === '"') inQ = true;
    else if (ch === ',') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); field = ''; rows.push(row); row = []; }
    else if (ch === '\r') { /* skip */ }
    else field += ch;
  }
  row.push(field);
  if (row.length > 1 || row[0].trim()) rows.push(row);
  return rows;
}

function AdminPanel({ onClose, notify }: { onClose: () => void; notify: (t: string, k?: string) => void }) {
  const [token, setToken] = useState(sessionStorage.getItem('offbeat-admin-token') || '');
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);
  const parsedCsv = useMemo(() => {
    const rows = parseCsv(csvText).filter((r) => r.some((c) => c.trim()));
    const errors: string[] = [];
    const questions: any[] = [];
    if (!rows.length) return { questions, errors, total: 0 };
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const hasHeader = header.includes('prompt') || header.includes('answer');
    const col = (names: string[], fallback: number) => {
      const idx = names.map((n) => header.indexOf(n)).find((i) => i >= 0);
      return idx != null && hasHeader ? idx : fallback;
    };
    const cPrompt = col(['prompt', 'question'], 0), cAnswer = col(['answer'], 1);
    const cOpts = [col(['option1', 'wrong1'], 2), col(['option2', 'wrong2'], 3), col(['option3', 'wrong3'], 4)];
    const cCat = col(['category'], 5), cDiff = col(['difficulty'], 6);
    const dataRows = hasHeader ? rows.slice(1) : rows;
    dataRows.forEach((r, i) => {
      const prompt = (r[cPrompt] || '').trim(), answer = (r[cAnswer] || '').trim();
      if (prompt.length < 4) { errors.push(`Row ${i + (hasHeader ? 3 : 2)}: prompt too short.`); return; }
      if (!answer) { errors.push(`Row ${i + (hasHeader ? 3 : 2)}: missing answer.`); return; }
      questions.push({
        prompt, answer,
        distractors: cOpts.map((c) => (r[c] || '').trim()).filter(Boolean),
        category: (r[cCat] || '').trim() || 'Imported',
        difficulty: Math.min(3, Math.max(1, Math.round(Number((r[cDiff] || '').trim()) || 2))),
      });
    });
    return { questions, errors, total: dataRows.length };
  }, [csvText]);

  const downloadTemplate = () => {
    const csv = 'prompt,answer,option1,option2,option3,category,difficulty\n"Which planet is known as the Red Planet?","Mars","Venus","Jupiter","Mercury","Space",2\n"How many sides does a hexagon have?","6","5","7","8","Mathematics",1\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'offbeat-questions-template.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  const doImport = async () => {
    setImportBusy(true);
    try {
      const res = await fetch('/api/admin/imports', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(token ? { 'x-admin-token': token } : {}) },
        body: JSON.stringify({ questions: parsedCsv.questions }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Import failed');
      setImportResult(json);
      notify(`Imported ${json.added} questions · ${json.duplicates} duplicates skipped. Bank now has ${json.total} imported items.`, 'good');
    } catch (e: any) { notify(e.message || 'Import failed.', 'bad'); }
    setImportBusy(false);
  };
  const pools = useMemo(() => poolCounts(), []);
  const dupFacts = useMemo(() => {
    const seen = new Set<string>(); let dups = 0;
    for (const f of FACTS) { const k = f.q.toLowerCase(); if (seen.has(k)) dups += 1; seen.add(k); }
    return dups;
  }, []);
  const samples = useMemo(() => MODES.filter((m) => m.id !== 'mind-wars').map((m) => {
    try { const q = buildQuestion(m.id, Math.random, {}); return { mode: m.name, prompt: q.prompt }; } catch { return { mode: m.name, prompt: '—' }; }
  }), []);

  const load = async () => {
    setLoading(true);
    sessionStorage.setItem('offbeat-admin-token', token);
    try {
      const res = await fetch('/api/admin/stats', { headers: token ? { 'x-admin-token': token } : {} });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed');
      setData(json);
    } catch (e: any) { notify(e.message || 'Could not load admin stats.', 'bad'); }
    setLoading(false);
  };

  return (
    <Modal title="Admin & question pool" sub="Only recorded, real statistics are shown. In production set ADMIN_TOKEN and send it as x-admin-token." onClose={onClose}>
      <div className="field"><label htmlFor="adm-token">Admin token (leave empty for local dev without ADMIN_TOKEN)</label>
        <input id="adm-token" className="input" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Optional" /></div>
      <button type="button" className="btn btn-ink" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Load live server stats'}</button>
      {data && (
        <div style={{ marginTop: 14 }}>
          <div className="panel-grid">
            <div className="mini-card"><div className="mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>{data.gamesPlayed}</div><div style={{ fontWeight: 700, fontSize: '.78rem' }}>MATCHES FINISHED (THIS SERVER RUN)</div></div>
            <div className="mini-card"><div className="mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>{data.activeRooms?.length}</div><div style={{ fontWeight: 700, fontSize: '.78rem' }}>ACTIVE ROOMS</div></div>
            <div className="mini-card"><div className="mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>{data.totalBaseItems}</div><div style={{ fontWeight: 700, fontSize: '.78rem' }}>CURATED BASE ITEMS</div></div>
            <div className="mini-card"><div className="mono" style={{ fontSize: '1.5rem', fontWeight: 600 }}>{data.totalPlayablePrompts.toLocaleString()}</div><div style={{ fontWeight: 700, fontSize: '.78rem' }}>PLAYABLE PROMPT COMBINATIONS</div></div>
          </div>
          {data.activeRooms?.length > 0 && (
            <table className="plain" style={{ marginTop: 12 }}><thead><tr><th>Room</th><th>Status</th><th>Mode</th><th>Players</th></tr></thead>
              <tbody>{data.activeRooms.map((r: any) => <tr key={r.code}><td className="mono">{r.code}</td><td>{r.status}</td><td>{r.mode}{r.daily ? ' · daily' : ''}</td><td>{r.players}</td></tr>)}</tbody></table>
          )}
          {data.reports?.length > 0 && (<><h4>Reports</h4>{data.reports.map((r: any, i: number) => <p key={i} className="field-hint">[{r.questionId}] {r.prompt} — {r.reason}</p>)}</>)}
        </div>
      )}
      <h3 className="display" style={{ marginTop: 22 }}>Import questions (CSV)</h3>
      <p className="field-hint">
        Columns: <span className="mono">prompt, answer, option1, option2, option3, category, difficulty</span> (1–3).
        Imported questions join MCQ-style rounds (Survival, Speed, Odd One Out, Higher/Lower, Two Truths, Fake Friend).
        Duplicates are detected by prompt text; imports are saved on the server and survive restarts.
      </p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '10px 0' }}>
        <button type="button" className="btn btn-sm" onClick={downloadTemplate}>⬇ Download template CSV</button>
        <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
          📂 Choose .csv file
          <input type="file" accept=".csv,text/csv" hidden onChange={(e) => {
            const f = e.target.files?.[0]; if (!f) return;
            const reader = new FileReader();
            reader.onload = () => { setCsvText(String(reader.result || '')); setImportResult(null); };
            reader.readAsText(f);
          }} />
        </label>
      </div>
      <div className="field">
        <label htmlFor="csv-paste">…or paste CSV here</label>
        <textarea id="csv-paste" className="input" rows={5} value={csvText} onChange={(e) => { setCsvText(e.target.value); setImportResult(null); }} placeholder={'prompt,answer,option1,option2,option3,category,difficulty\n"Capital of Japan?","Tokyo","Seoul","Beijing","Osaka","Geography",1'} style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: '.82rem' }} />
      </div>
      {parsedCsv.total > 0 && (
        <div style={{ marginTop: 8 }}>
          <p style={{ fontWeight: 700, margin: '6px 0' }}>
            Preview: {parsedCsv.questions.length} valid row{parsedCsv.questions.length === 1 ? '' : 's'} of {parsedCsv.total}
            {parsedCsv.errors.length ? ` · ${parsedCsv.errors.length} problem row${parsedCsv.errors.length === 1 ? '' : 's'}` : ''}
          </p>
          {parsedCsv.errors.slice(0, 6).map((e, i) => <p key={i} className="field-hint" style={{ color: 'var(--vermilion)', fontWeight: 700 }}>{e}</p>)}
          <table className="plain" style={{ marginTop: 8 }}>
            <thead><tr><th>Prompt</th><th>Answer</th><th>Category</th><th>Diff</th></tr></thead>
            <tbody>{parsedCsv.questions.slice(0, 8).map((q: any, i: number) => (
              <tr key={i}><td>{q.prompt}</td><td>{q.answer}</td><td>{q.category}</td><td>{q.difficulty}</td></tr>
            ))}</tbody>
          </table>
          <button type="button" className="btn btn-vermilion" style={{ marginTop: 10 }} disabled={importBusy || !parsedCsv.questions.length} onClick={doImport}>
            {importBusy ? 'Importing…' : `Import ${parsedCsv.questions.length} questions`}
          </button>
        </div>
      )}
      {importResult && (
        <p style={{ fontWeight: 700, marginTop: 10 }} role="status">
          ✅ Added {importResult.added} · skipped {importResult.duplicates} duplicates · server bank total: {importResult.total} imported questions.
        </p>
      )}
      <h3 className="display" style={{ marginTop: 20 }}>Question pool — honest counts</h3>
      <p className="field-hint">Base items are curated datasets; “playable” counts distinct prompt combinations generated from them (e.g. every valid category×letter). Templated items come from verified reference data or computed maths — never invented “sources”.</p>
      <table className="plain">
        <thead><tr><th>Mode</th><th>Base items</th><th>Playable prompts</th><th>Notes</th></tr></thead>
        <tbody>{pools.map((p) => (
          <tr key={p.mode}><td><strong>{MODES.find((m) => m.id === p.mode)?.name}</strong></td><td className="mono">{p.base}</td><td className="mono">{p.playable.toLocaleString()}</td><td style={{ fontSize: '.8rem' }}>{p.note}</td></tr>
        ))}</tbody>
      </table>
      <p className="field-hint" style={{ marginTop: 8 }}>Duplicate check on curated facts: <strong>{dupFacts} duplicate prompts</strong> found. Session repetition is prevented server-side by question ID.</p>
      <h3 className="display">Sample generated prompts</h3>
      {samples.map((s) => <p key={s.mode} style={{ margin: '4px 0', fontSize: '.9rem' }}><strong>{s.mode}:</strong> {s.prompt}</p>)}
    </Modal>
  );
}
