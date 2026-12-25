import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Character, { CHARACTER_META } from './Characters';
import { MODES } from '../../shared/questions';
import { t } from '../i18n';
import { sfx, buzz } from '../audio';

interface LobbyProps {
  view: any;
  tvMode?: boolean;
  onReady: (ready: boolean) => void;
  onSettings: (settings: any) => void;
  onStart: () => void;
  onLeave: () => void;
  onKick: (id: string) => void;
  onProfileChange: (patch: any) => void;
  onReaction: (preset: string) => void;
  notify: (text: string, kind?: string) => void;
}

const PRESETS: Record<string, { label: string; settings: any }> = {
  quick: { label: 'Quick Chaos · 5 rounds', settings: { mode: 'mind-wars', rounds: 5 } },
  classic: { label: 'Classic · 10 rounds', settings: { mode: 'mind-wars', rounds: 10 } },
  friendship: { label: 'Friendship Test', settings: { mode: 'who-knows', rounds: 6 } },
  knowledge: { label: 'Knowledge Night', settings: { mode: 'survival', rounds: 10 } },
  survival: { label: 'Survival', settings: { mode: 'survival', rounds: 12 } },
  custom: { label: 'Custom', settings: {} },
};

const REACTIONS = [
  { id: 'laugh', e: '😂' }, { id: 'wow', e: '🤯' }, { id: 'clap', e: '👏' },
  { id: 'thinking', e: '🤔' }, { id: 'fire', e: '🔥' }, { id: 'skull', e: '💀' },
  { id: 'love', e: '❤️' }, { id: 'cry', e: '😭' },
];

export default function Lobby({ view, onReady, onSettings, onStart, onLeave, onKick, onProfileChange, onReaction, notify, tvMode }: LobbyProps) {
  const me = view.players.find((p: any) => p.id === view.youId);
  const isHost = view.hostId === view.youId;
  const lang = view.settings.language || 'en';
  const [qr, setQr] = useState('');
  const [showQr, setShowQr] = useState(true);
  const [codeCopied, setCodeCopied] = useState(false);
  const [copied, setCopied] = useState(false);
  const [draft, setDraft] = useState<any>(null);
  const [password, setPassword] = useState('');
  const [preset, setPreset] = useState('custom');
  const [leverAngle, setLeverAngle] = useState(0);
  const [pulled, setPulled] = useState(false);
  const leverRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{ y: number; id: number } | null>(null);
  const initFor = useRef('');

  useEffect(() => {
    if (initFor.current !== view.code) {
      initFor.current = view.code;
      setDraft({ ...view.settings });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.code]);

  const inviteUrl = `${window.location.origin}/?room=${view.code}`;
  const tvUrl = `${window.location.origin}/?tv=${view.code}`;
  const copyTv = async () => {
    try { await navigator.clipboard.writeText(tvUrl); notify('TV link copied — open it on the big screen!', 'good'); sfx('correct'); }
    catch { notify(`TV link: ${tvUrl}`, 'info'); }
  };
  useEffect(() => {
    QRCode.toDataURL(inviteUrl, { width: 260, margin: 1 }).then(setQr).catch(() => setQr(''));
  }, [inviteUrl]);

  const players = view.players.filter((p: any) => !p.isSpectator);
  const spectators = view.players.filter((p: any) => p.isSpectator);
  const botsCount = players.filter((p: any) => p.isBot).length;
  const canStart = players.length >= 2 || (players.length >= 1 && botsCount >= 1);
  const allReady = players.filter((p: any) => !p.isBot).every((p: any) => p.ready) && players.length >= 2;

  const copyLink = async () => {
    try { await navigator.clipboard.writeText(`${inviteUrl} — code ${view.code}`); setCopied(true); notify('Invite copied — paste it anywhere.', 'good'); setTimeout(() => setCopied(false), 1800); }
    catch { notify(`Invite: ${inviteUrl} (code ${view.code})`, 'info'); }
  };
  const copyCodeOnly = async () => {
    try { await navigator.clipboard.writeText(view.code); setCodeCopied(true); sfx('correct'); setTimeout(() => setCodeCopied(false), 1800); }
    catch { notify(`Room code: ${view.code}`, 'info'); }
  };
  const nativeShare = async () => {
    const text = `Play OFFBEAT with me! Room code ${view.code}: ${inviteUrl}`;
    if (navigator.share) { try { await navigator.share({ title: 'OFFBEAT room', text, url: inviteUrl }); return; } catch { /* user cancelled */ } }
    await copyLink();
  };

  const applySettings = (patch?: any) => {
    const next = { ...(draft || view.settings), ...(patch || {}) };
    setDraft(next);
    onSettings({ ...next, password: password ? password : undefined });
    sfx('click');
  };

  const pullingRef = useRef(false);
  const tryStart = () => {
    if (pullingRef.current) return;
    if (!canStart) { notify('Need one more player — share the code, or add a practice bot (labelled, solo only).', 'bad'); buzz(70); return; }
    pullingRef.current = true;
    setTimeout(() => { pullingRef.current = false; }, 1200);
    setPulled(true); sfx('lever'); buzz(90);
    setTimeout(() => { onStart(); setPulled(false); setLeverAngle(0); }, 420);
  };

  const onLeverDown = (e: React.PointerEvent) => {
    if (!isHost) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { y: e.clientY, id: e.pointerId };
  };
  const onLeverMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dy = e.clientY - dragRef.current.y;
    setLeverAngle(Math.max(0, Math.min(55, dy / 2.2)));
  };
  const onLeverUp = () => {
    if (!dragRef.current) return;
    const strong = leverAngle > 34;
    dragRef.current = null;
    setLeverAngle(0);
    if (strong) tryStart();
  };

  const modeName = MODES.find((m) => m.id === view.settings.mode)?.name || view.settings.mode;

  return (
    <main className="lobby-wrap">
      {tvMode && (
        <div className="tv-lobby-banner" role="status">
          📺 <strong>TV DISPLAY MODE</strong> — questions appear huge here; everyone answers on their own phone. Room <span className="mono">{view.code}</span>
        </div>
      )}
      <div className="signboard">
        <div>
          <div style={{ fontWeight: 800, fontSize: '.8rem', textTransform: 'uppercase', letterSpacing: '.06em' }}>{t(lang, 'roomCode')} {view.settings.daily ? '· DAILY' : ''}</div>
          <button type="button" className={`sign-code sign-code-btn ${codeCopied ? 'copied' : ''}`} onClick={() => void copyCodeOnly()} title="Tap to copy the room code" aria-label={`Room code ${view.code}. Tap to copy.`}>{codeCopied ? 'COPIED ✓' : view.code}</button>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginLeft: 'auto' }}>
          <button type="button" className="btn btn-ink btn-sm" onClick={copyLink}>{copied ? 'Copied ✓' : t(lang, 'copyInvite')}</button>
          <a className="btn btn-grass btn-sm" style={{ textDecoration: 'none' }} target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Play OFFBEAT with me! Use room code ${view.code} — ${inviteUrl}`)}`}>WhatsApp</a>
          <button type="button" className="btn btn-sm" onClick={nativeShare}>Share…</button>
          <button type="button" className="btn btn-sm" onClick={() => setShowQr((s) => !s)}>{showQr ? 'Hide QR' : 'QR code'}</button>
          <button type="button" className="btn btn-sm" onClick={() => void copyTv()} title="Open on a TV — questions on the big screen, answers on phones">📺 TV mode</button>
        </div>
        {showQr && qr && (
          <div className="qr-wrap">
            <img className="qr-img" src={qr} alt={`QR code for room ${view.code}`} width={190} height={190} />
            <span className="field-hint">📱 Friends scan to join instantly — no typing the code.</span>
          </div>
        )}
      </div>

      <div className="lobby-grid">
        <section aria-label="Waiting room">
          <div className="bench-scene">
            <div className="seats">
              {players.map((p: any) => {
                const waited = Date.now() - p.joinedAt > 25000 && !p.ready && !p.isBot;
                const mood = !p.connected ? 'sleepy' : p.ready ? 'confident' : waited ? 'impatient' : 'idle';
                return (
                  <div key={p.id} className="seat">
                    {isHost && p.id !== view.youId && (
                      <button type="button" className="kick-btn" aria-label={`Remove ${p.name}`} onClick={() => onKick(p.id)}>×</button>
                    )}
                    {p.ready && <span className="ready-sign">ready!</span>}
                    {p.id === view.youId ? (
                      <button type="button" className="seat-char-btn" onClick={() => onReaction('fire')} title="Tap to emote 🔥" aria-label="Tap your character to emote">
                        <Character id={p.characterId} color={p.color} accessory={p.accessory} size={82} mood={mood as any} />
                      </button>
                    ) : (
                      <Character id={p.characterId} color={p.color} accessory={p.accessory} size={82} mood={mood as any} />
                    )}
                    <div className="seat-name">{p.name}{p.id === view.hostId ? ' ★host' : ''}{p.id === view.youId ? ' (you)' : ''}{p.title ? <div className="seat-title">{p.title}</div> : null}</div>
                    <div style={{ fontSize: '.68rem', fontWeight: 700, opacity: .75 }}>
                      {p.isBot ? 'practice bot' : !p.connected ? 'reconnecting…' : p.ready ? 'READY' : 'not ready'}
                      {p.team != null ? ` · Team ${p.team === 0 ? '🅰️' : '🅱️'}` : ''}
                    </div>
                    <div className="seat-bench" style={{ background: p.color }} />
                  </div>
                );
              })}
              {Array.from({ length: Math.max(2, Math.min(4, view.settings.maxPlayers - players.length)) }).map((_, i) => (
                <div key={`empty-${i}`} className="seat-empty" aria-hidden="true">
                  <div className="seat-empty-box">a seat,<br />reserved for<br />a friend</div>
                  <div className="seat-bench" style={{ background: '#fff', borderStyle: 'dashed' }} />
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 16, alignItems: 'center' }}>
            <button type="button" className={`btn ${me?.ready ? 'btn-grass' : 'btn-vermilion'}`} onClick={() => { onReady(!me?.ready); if (!me?.ready) sfx('ready'); }} aria-pressed={!!me?.ready}>
              {me?.ready ? `✓ ${t(lang, 'ready')}` : t(lang, 'ready')}
            </button>
            <button type="button" className="btn" onClick={onLeave}>{t(lang, 'leave')}</button>
            <span className="hand-note">{players.length < 2 && !botsCount ? 'tell a friend the code ↑' : allReady ? 'everyone\u2019s ready — pull that lever!' : 'characters get impatient if you dawdle'}</span>
          </div>

          <div className="panel" style={{ marginTop: 16 }}>
            <h3>Your character <span style={{ fontSize: '.8rem', opacity: .7 }}>(change anytime in the lobby)</span></h3>
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 6 }}>
              {CHARACTER_META.map((m, i) => (
                <button key={m.name} type="button" className="char-cell" style={me?.characterId === i ? { background: 'var(--butter)', minWidth: 86 } : { minWidth: 86 }} onClick={() => onProfileChange({ characterId: i })} aria-label={`Play as ${m.name}`}>
                  <Character id={i} color={me?.color || '#F33B24'} size={46} mood={me?.characterId === i ? 'happy' : 'idle'} />
                  <span className="char-name">{m.name}</span>
                </button>
              ))}
            </div>
            <div style={{ marginTop: 10 }}>
              <span className="field-label">Preset reactions</span>
              <div className="reaction-row" style={{ marginTop: 6 }}>
                {REACTIONS.map((r) => (
                  <button key={r.id} type="button" className="reaction-btn" onClick={() => onReaction(r.id)} aria-label={`Send reaction ${r.e}`}>{r.e}</button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <aside className="side-panel">
          <div className="panel">
            <h3>Game setup</h3>
            <div className="preset-row" role="group" aria-label="Presets">
              {Object.entries(PRESETS).map(([key, p]) => (
                <button key={key} type="button" className={`preset-btn ${preset === key ? 'active' : ''}`}
                  onClick={() => { setPreset(key); if (isHost && Object.keys(p.settings).length) applySettings(p.settings); else if (p.settings) setDraft({ ...(draft || {}), ...p.settings }); }}>
                  {p.label}
                </button>
              ))}
            </div>
            {isHost && draft ? (
              <div>
                <div className="mode-pace" role="group" aria-label="Pace">
                  <button type="button" className={`chip ${draft.difficulty === 1 ? 'selected' : ''}`} style={draft.difficulty === 1 ? { background: 'var(--butter)' } : undefined}
                    onClick={() => setDraft({ ...draft, difficulty: 1, durationSec: null })}>😌 Casual — easy + full time</button>
                  <button type="button" className={`chip ${draft.difficulty === 3 ? 'selected' : ''}`} style={draft.difficulty === 3 ? { background: 'var(--butter)' } : undefined}
                    onClick={() => { const md = MODES.find((m) => m.id === draft.mode); setDraft({ ...draft, difficulty: 3, durationSec: Math.max(10, (md?.duration || 20) - 8) }); }}>🌶️ Spicy — hard + less time</button>
                </div>
                <div className="settings-grid">
                  <div className="field">
                    <label htmlFor="set-mode">Mode</label>
                    <select id="set-mode" className="select" value={draft.mode} disabled={view.settings.daily} onChange={(e) => setDraft({ ...draft, mode: e.target.value })}>
                      {MODES.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="set-rounds">Rounds: <span className="mono">{draft.rounds}</span></label>
                    <input id="set-rounds" type="range" min={1} max={15} value={draft.rounds} onChange={(e) => setDraft({ ...draft, rounds: Number(e.target.value) })} />
                  </div>
                  <div className="field">
                    <label htmlFor="set-dur">Round time</label>
                    <select id="set-dur" className="select" value={draft.durationSec ?? ''} onChange={(e) => setDraft({ ...draft, durationSec: e.target.value ? Number(e.target.value) : null })}>
                      <option value="">Mode default</option>
                      {[10, 15, 20, 30, 45, 60].map((s) => <option key={s} value={s}>{s}s</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="set-diff">Difficulty</label>
                    <select id="set-diff" className="select" value={draft.difficulty} onChange={(e) => setDraft({ ...draft, difficulty: Number(e.target.value) })}>
                      <option value={1}>Easy</option><option value={2}>Medium</option><option value={3}>Hard</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="set-max">Max players</label>
                    <select id="set-max" className="select" value={draft.maxPlayers} onChange={(e) => setDraft({ ...draft, maxPlayers: Number(e.target.value) })}>
                      {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => <option key={n} value={n}>{n}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="set-bots">Practice bots <span className="field-hint">(solo practice only)</span></label>
                    <select id="set-bots" className="select" value={draft.practiceBots ?? 0} onChange={(e) => setDraft({ ...draft, practiceBots: Number(e.target.value), botsEnabled: Number(e.target.value) > 0 })}>
                      {[0, 1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n === 0 ? 'None' : `${n} bot${n > 1 ? 's' : ''}`}</option>)}
                    </select>
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="set-botskill">Bot skill <span className="field-hint">(practice bots only)</span></label>
                  <select id="set-botskill" className="select" value={draft.botSkill || 'spicy'} onChange={(e) => setDraft({ ...draft, botSkill: e.target.value })}>
                    <option value="easy">Easy-going bots 😌</option>
                    <option value="spicy">Spicy bots 🌶️</option>
                  </select>
                </div>
                <Toggle label="Power-ups (Double, Hint, Shield…)" on={draft.powerupsEnabled} onChange={(v) => setDraft({ ...draft, powerupsEnabled: v })} />
                <Toggle label="Allow spectators" on={draft.spectatorsAllowed} onChange={(v) => setDraft({ ...draft, spectatorsAllowed: v })} />
                <Toggle label="Allow late joining (as spectator first)" on={draft.allowLateJoin} onChange={(v) => setDraft({ ...draft, allowLateJoin: v })} />
                <Toggle label="Lock room (no new joins)" on={draft.locked} onChange={(v) => setDraft({ ...draft, locked: v })} />
                <Toggle label="Final round x2 comeback multiplier" on={draft.finalMultiplier === 2} onChange={(v) => setDraft({ ...draft, finalMultiplier: v ? 2 : 1 })} />
                <Toggle label="Public room — Quick Match strangers can hop in" on={draft.publicRoom} onChange={(v) => setDraft({ ...draft, publicRoom: v })} />
                <Toggle label="🔥 Comeback challenges (trailing players chase a +100 skill bonus — no risk, no wagering)" on={draft.comebackEnabled !== false} onChange={(v) => setDraft({ ...draft, comebackEnabled: v })} />
                <Toggle label="🤝 Team battle (players split into 2 teams by seat order)" on={!!draft.teamsEnabled} onChange={(v) => setDraft({ ...draft, teamsEnabled: v })} />
                {draft.teamsEnabled && (
                  <div className="field">
                    <label htmlFor="set-teamsize">Team size <span className="field-hint">(labels the format: {draft.teamSize || 2}v{draft.teamSize || 2})</span></label>
                    <select id="set-teamsize" className="select" value={draft.teamSize || 2} onChange={(e) => setDraft({ ...draft, teamSize: Number(e.target.value) })}>
                      {[2, 3, 4, 6].map((n) => <option key={n} value={n}>{n}v{n}</option>)}
                    </select>
                  </div>
                )}
                <div className="field">
                  <span className="field-label">🏆 Tournament playlist <span className="field-hint">(pick modes in order — overrides the single mode above)</span></span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                    {MODES.filter((m) => m.id !== 'mind-wars').map((m) => {
                      const list: string[] = draft.tournamentModes || [];
                      const active = list.includes(m.id);
                      return (
                        <button key={m.id} type="button" className={`chip ${active ? 'selected' : ''}`} style={active ? { background: 'var(--butter)' } : undefined}
                          aria-pressed={active}
                          onClick={() => setDraft({ ...draft, tournamentModes: active ? list.filter((x) => x !== m.id) : [...list, m.id].slice(0, 8) })}>
                          {active ? `${list.indexOf(m.id) + 1}. ` : ''}{m.name}
                        </button>
                      );
                    })}
                  </div>
                  {(draft.tournamentModes || []).length > 0 && (
                    <div className="field" style={{ marginTop: 8 }}>
                      <label htmlFor="set-trounds">Rounds per mode</label>
                      <select id="set-trounds" className="select" value={draft.tournamentRounds || 1} onChange={(e) => setDraft({ ...draft, tournamentRounds: Number(e.target.value) })}>
                        {[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                      <span className="field-hint">Playlist: {(draft.tournamentModes || []).map((id: string) => MODES.find((m) => m.id === id)?.name || id).join(' → ')} · {(draft.tournamentModes || []).length} modes × {draft.tournamentRounds || 1} round(s)</span>
                    </div>
                  )}
                </div>
                <Toggle label="Steal bets (legacy, off by default — last place vs leader)" on={!!draft.stealEnabled} onChange={(v) => setDraft({ ...draft, stealEnabled: v })} />
                <Toggle label="Finale wagers (legacy, off by default)" on={!!draft.wagersEnabled} onChange={(v) => setDraft({ ...draft, wagersEnabled: v })} />
                <div className="field" style={{ marginTop: 10 }}>
                  <label htmlFor="set-pass">Room password <span className="field-hint">(empty = no password)</span></label>
                  <input id="set-pass" className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={view.settings.hasPassword ? '•••••• (set)' : 'Optional'} autoComplete="new-password" />
                </div>
                <button type="button" className="btn btn-cobalt" style={{ width: '100%' }} onClick={() => applySettings()}>Apply settings</button>
                <p className="field-hint" style={{ marginTop: 8 }}>Bots are practice partners for solo play — they are always labelled and never disguised as humans.</p>
              </div>
            ) : (
              <dl style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '5px 14px', fontSize: '.92rem' }}>
                <dt style={{ fontWeight: 800 }}>Mode</dt><dd style={{ margin: 0 }}>{modeName}</dd>
                <dt style={{ fontWeight: 800 }}>Rounds</dt><dd style={{ margin: 0 }}>{view.settings.rounds}</dd>
                <dt style={{ fontWeight: 800 }}>Players</dt><dd style={{ margin: 0 }}>{players.length} / {view.settings.maxPlayers}</dd>
                <dt style={{ fontWeight: 800 }}>Power-ups</dt><dd style={{ margin: 0 }}>{view.settings.powerupsEnabled ? 'On' : 'Off'}</dd>
                <dt style={{ fontWeight: 800 }}>Public room</dt><dd style={{ margin: 0 }}>{view.settings.publicRoom ? 'Yes — Quick Match can join' : 'No'}</dd>
                <dt style={{ fontWeight: 800 }}>Comeback</dt><dd style={{ margin: 0 }}>{view.settings.comebackEnabled !== false ? '🔥 On — trailing players chase +100, zero risk' : 'Off'} · wagering {view.settings.wagersEnabled ? 'on (legacy)' : 'off'}</dd>
                {view.settings.teamsEnabled && <><dt style={{ fontWeight: 800 }}>Teams</dt><dd style={{ margin: 0 }}>🤝 {view.settings.teamSize || 2}v{view.settings.teamSize || 2} team battle</dd></>}
                {(view.settings.tournamentModes || []).length > 0 && <><dt style={{ fontWeight: 800 }}>Tournament</dt><dd style={{ margin: 0 }}>🏆 {(view.settings.tournamentModes || []).map((id: string) => MODES.find((m) => m.id === id)?.name || id).join(' → ')}</dd></>}
                <dt style={{ fontWeight: 800 }}>Pace</dt><dd style={{ margin: 0 }}>{view.settings.difficulty === 1 ? '😌 Casual' : view.settings.difficulty === 3 ? '🌶️ Spicy' : 'Classic'} · bots {view.settings.botSkill === 'easy' ? 'easy-going' : 'spicy'}</dd>
                <dt style={{ fontWeight: 800 }}>Spectators</dt><dd style={{ margin: 0 }}>{spectators.length ? spectators.map((s: any) => s.name).join(', ') : 'none yet'}</dd>
              </dl>
            )}
          </div>

          <div className="panel" style={{ textAlign: 'center' }}>
            <h3>{isHost ? 'Start the match' : 'Waiting for the host'}</h3>
            {isHost ? (
              <div className="lever-wrap">
                <div className="lever-arm-zone">
                  <button
                    ref={leverRef} type="button" className={`lever-arm ${pulled ? 'pulled' : ''}`}
                    style={{ transform: pulled ? undefined : `rotate(${leverAngle}deg)` }}
                    aria-label="Pull the lever to start the match"
                    onPointerDown={onLeverDown} onPointerMove={onLeverMove} onPointerUp={onLeverUp} onPointerCancel={() => { setLeverAngle(0); dragRef.current = null; }}
                    onClick={() => { if (!dragRef.current && leverAngle === 0) tryStart(); }}
                  />
                </div>
                <div className="lever-base" aria-hidden="true" />
                <p className="hand-note" style={{ marginTop: 8 }}>{t(lang, 'start')} ↓</p>
                <p className="field-hint" style={{ maxWidth: 260 }}>{canStart ? `${players.length} player${players.length === 1 ? '' : 's'} ready to roll.` : 'Add a friend or a practice bot first.'}</p>
              </div>
            ) : (
              <Character id={13} color="#244BFF" size={92} mood="waiting" />
            )}
          </div>
        </aside>
      </div>
    </main>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="toggle-row">
      <span>{label}</span>
      <button type="button" className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />
    </div>
  );
}
