import { useRef, useCallback, useState } from 'react';
import type { BuzzerPattern, WsStatus } from '../hooks/useBuzzerWs';
import type { GamePhase, TeamSummary, CurrentQuestion } from '../hooks/usePublicSse';
import { useBuzzerAnimation } from '../hooks/useBuzzerAnimation';
import logo from '../logo.png';

interface BuzzerScreenProps {
  buzzerId: string;
  status: WsStatus;
  lastPattern: BuzzerPattern | null;
  onBuzz: () => void;
  onSelect: (questionId: number, answerPosition: number) => void;
  phase: GamePhase;
  pairingTeamId: string | null;
  pausedBuzzer: string | null;
  teams: TeamSummary[];
  sseConnected: boolean;
  question: CurrentQuestion | null;
  onReset: () => void;
}

/** HSV (h: degrees, s/v: 0–1) → CSS rgb() string, NaN/Inf safe. */
function hsvToCss(h: number, s: number, v: number): string {
  if (!isFinite(h) || !isFinite(s) || !isFinite(v)) return '#9e339f';
  h = ((h % 360) + 360) % 360;
  s = Math.max(0, Math.min(1, s));
  v = Math.max(0, Math.min(1, v));
  const sector = h / 60;
  const i = Math.floor(sector) % 6;
  const f = sector - Math.floor(sector);
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i];
  return `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
}

type BuzzerState = 'no_game' | 'ready' | 'pairing' | 'playing' | 'answering' | 'waiting' | 'disabled';

export default function BuzzerScreen({
  buzzerId,
  status,
  lastPattern,
  onBuzz,
  onSelect,
  phase,
  pairingTeamId,
  pausedBuzzer,
  teams,
  sseConnected,
  question,
  onReset,
}: BuzzerScreenProps) {
  const [pressed, setPressed] = useState(false);

  // Ref for the interactive area (big button or MC grid) — animation target
  const animRef = useRef<HTMLDivElement>(null);
  useBuzzerAnimation(animRef, lastPattern);

  const normalizedBuzzerId = buzzerId.trim().toLowerCase();
  const myTeam = teams.find((t) => (t.buzzer_id ?? '').trim().toLowerCase() === normalizedBuzzerId) ?? null;
  const pairingTeam = pairingTeamId ? (teams.find((t) => t.id === pairingTeamId) ?? null) : null;
  const canChangeId = !myTeam;

  const buzzerState: BuzzerState = (() => {
    if (status !== 'connected') return 'disabled';
    if (phase === 'idle') return 'no_game';
    if (phase === 'scores' || phase === 'reveal') return 'disabled';
    if (phase === 'pause') return pausedBuzzer === buzzerId ? 'answering' : 'waiting';
    if (phase === 'prep_pairing') return 'pairing';
    if (phase === 'prep_ready') return 'ready';
    if (phase === 'playing') return 'playing';
    return 'disabled';
  })();

  const canBuzz = buzzerState === 'playing' || buzzerState === 'ready' || buzzerState === 'pairing';

  // Accent color: prefer pattern color, fall back to team color
  const rawColor: { h: number; s: number; v: number } | null = (() => {
    if (lastPattern && lastPattern.type !== 'off') return lastPattern.details.color;
    if (myTeam) return myTeam.color;
    return null;
  })();

  const accentCss = rawColor ? hsvToCss(rawColor.h, rawColor.s, rawColor.v) : '#9E339F';
  const accentGlow = rawColor
    ? `0 0 40px ${hsvToCss(rawColor.h, rawColor.s * 0.8, rawColor.v)}, 0 0 80px ${hsvToCss(rawColor.h, rawColor.s * 0.5, rawColor.v * 0.5)}`
    : '0 0 40px #9E339F, 0 0 80px rgba(158,51,159,0.4)';

  const handleBuzz = useCallback(() => {
    if (!canBuzz) return;
    onBuzz();
    setPressed(true);
    setTimeout(() => setPressed(false), 280);
  }, [canBuzz, onBuzz]);

  const handleSelect = useCallback((answerPosition: number) => {
    if (!canBuzz) return;
    if (!question || question.type !== 'multiple_choice' || question.response_type !== 'select') return;
    onSelect(question.id, answerPosition);
    setPressed(true);
    setTimeout(() => setPressed(false), 280);
  }, [canBuzz, onSelect, question]);

  // ── Multiple-choice answers ─────────────────────────────────────
  const isMultipleChoice = question?.type === 'multiple_choice' && question.response_type === 'select';
  const mcAnswers = isMultipleChoice && question.type === 'multiple_choice'
    ? Object.entries(question.answers).sort(([a], [b]) => Number(a) - Number(b))
    : [];

  // ── Labels / status text ────────────────────────────────────────
  const bigButtonLabel = (() => {
    if (status === 'connecting') return '...';
    if (status === 'disconnected') return '✕';
    switch (buzzerState) {
      case 'no_game': return 'STAND BY';
      case 'pairing': return 'PAIR';
      case 'ready': return 'TEST';
      case 'playing': return 'BUZZ!';
      case 'answering': return 'GO!';
      case 'waiting': return 'WAIT';
      case 'disabled': return '—';
    }
  })();

  const statusText = (() => {
    if (status === 'connecting') return 'Connecting...';
    if (status === 'disconnected') return 'Reconnecting...';
    switch (phase) {
      case 'idle': return 'No game active';
      case 'prep_ready': return 'Warm-up — press to test your buzzer';
      case 'prep_pairing': return pairingTeam
        ? `Pairing — press to pair with "${pairingTeam.name}"`
        : 'Pairing in progress...';
      case 'playing': {
        if (isMultipleChoice && question.type === 'multiple_choice') return question.prompt;
        return 'Playing';
      }
      case 'pause': return pausedBuzzer === buzzerId ? 'Your turn to answer!' : 'A team is answering...';
      case 'reveal': return 'Revealing answer...';
      case 'scores': return 'Game over — scores!';
    }
  })();

  // ── Shared active-button style ──────────────────────────────────
  const activeButtonStyle = canBuzz ? {
    background: `radial-gradient(circle, ${hsvToCss(
      rawColor?.h ?? 280,
      (rawColor?.s ?? 1) * 0.55,
      rawColor?.v ?? 0.95,
    )} 0%, ${accentCss} 65%, transparent 100%)`,
    boxShadow: accentGlow,
    borderColor: accentCss,
  } : undefined;

  return (
    <div className="buzzer-screen">
      {/* Header */}
      <header className="buzzer-header">
        <img src={logo} alt="Neon Beat" className="buzzer-logo" />
        <div className="connection-indicators">
          <span className={`dot ${sseConnected ? 'dot-ok' : 'dot-off'}`} title="SSE" />
          <span
            className={`dot ${status === 'connected' ? 'dot-ok' : status === 'connecting' ? 'dot-warn' : 'dot-off'
              }`}
            title="WS"
          />
        </div>
      </header>

      {/* Team badge */}
      <div className="team-badge">
        {myTeam ? (
          <span className="team-name" style={{ color: accentCss }}>
            {myTeam.name} — {myTeam.score} pts
          </span>
        ) : (
          <span className="team-name-placeholder">Not paired</span>
        )}
      </div>

      {/* Status / prompt */}
      <p className="status-text">{statusText}</p>

      {/* Animated area — contains either the big BUZZ button or the MC grid */}
      <div className="buzz-button-wrapper" ref={animRef}>

        {isMultipleChoice && mcAnswers.length > 0 ? (
          /* ── Multiple-choice grid ─────────────────────────── */
          <div className="mc-grid">
            {mcAnswers.map(([key, answer], idx) => {
              const letter = String.fromCharCode(65 + idx); // A, B, C, D…
              return (
                <button
                  key={key}
                  className={`mc-button ${canBuzz ? 'mc-button--active' : 'mc-button--disabled'} ${pressed ? 'mc-button--pressed' : ''
                    }`}
                  style={canBuzz ? activeButtonStyle : undefined}
                  onPointerDown={() => handleSelect(idx)}
                  disabled={!canBuzz}
                  aria-label={`Choice ${letter}: ${answer.text}`}
                >
                  <span className="mc-letter">{letter}</span>
                  <span className="mc-text">{answer.text}</span>
                </button>
              );
            })}
          </div>
        ) : (
          /* ── Big BUZZ button ──────────────────────────────── */
          <button
            className={`buzz-button ${canBuzz ? 'buzz-button--active' : 'buzz-button--disabled'} ${pressed ? 'buzz-button--pressed' : ''
              }`}
            style={activeButtonStyle}
            onPointerDown={handleBuzz}
            disabled={!canBuzz}
            aria-label={bigButtonLabel}
          >
            <span className="buzz-label">{bigButtonLabel}</span>
          </button>
        )}
      </div>

      {/* Footer */}
      <footer className="buzzer-footer">
        <span className="buzzer-id">ID: {buzzerId}</span>
        <button
          className="btn-link"
          onClick={() => {
            if (!canChangeId) return;
            onReset();
          }}
          disabled={!canChangeId}
          title={canChangeId ? 'Generate a new buzzer ID' : 'Cannot change ID while paired'}
        >
          Change ID
        </button>
      </footer>
    </div>
  );
}
