import { useEffect, useRef, useState } from 'react';

export interface TeamSummary {
  id: string;
  buzzer_id: string | null;
  name: string;
  score: number;
  color: { h: number; s: number; v: number };
}

export type GamePhase =
  | 'idle'
  | 'prep_ready'
  | 'prep_pairing'
  | 'playing'
  | 'pause'
  | 'reveal'
  | 'scores';

export interface MultipleChoiceAnswer {
  text: string;
  is_correct: boolean;
}

export interface MultipleChoiceQuestion {
  type: 'multiple_choice';
  id: number;
  guess_duration_ms: number;
  prompt: string;
  url?: string;
  response_type?: string;
  /** Keys are stringified u8 answer IDs (e.g. "0", "1", "2"). */
  answers: Record<string, MultipleChoiceAnswer>;
}

export type CurrentQuestion =
  | MultipleChoiceQuestion
  | { type: 'blind_test'; id: number }
  | { type: 'open'; id: number; prompt: string };

interface UsePublicSseReturn {
  phase: GamePhase;
  pairingTeamId: string | null;
  pausedBuzzer: string | null;
  teams: TeamSummary[];
  degraded: boolean;
  sseConnected: boolean;
  /** Current question from the most recent phase_changed that included one. */
  question: CurrentQuestion | null;
}

/** The server may return s/v as { source, parsedValue } objects instead of plain numbers. */
type RawColorComponent = number | { parsedValue: number };
interface RawTeam {
  id: string;
  buzzer_id: string | null;
  name: string;
  score: number;
  color: { h: RawColorComponent; s: RawColorComponent; v: RawColorComponent };
}

type TeamEventPayload = RawTeam | { team: RawTeam };

function resolveColorComponent(c: RawColorComponent): number {
  return typeof c === 'number' ? c : c.parsedValue;
}

function normalizeTeam(raw: RawTeam): TeamSummary {
  return {
    ...raw,
    color: {
      h: resolveColorComponent(raw.color.h),
      s: resolveColorComponent(raw.color.s),
      v: resolveColorComponent(raw.color.v),
    },
  };
}

function extractTeam(payload: TeamEventPayload): RawTeam {
  return 'team' in payload ? payload.team : payload;
}

function upsertTeam(prev: TeamSummary[], team: TeamSummary): TeamSummary[] {
  const idx = prev.findIndex((t) => t.id === team.id);
  if (idx === -1) return [...prev, team];
  const next = [...prev];
  next[idx] = team;
  return next;
}

export function usePublicSse(apiBaseUrl: string): UsePublicSseReturn {
  const [phase, setPhase] = useState<GamePhase>('idle');
  const [pairingTeamId, setPairingTeamId] = useState<string | null>(null);
  const [pausedBuzzer, setPausedBuzzer] = useState<string | null>(null);
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [degraded, setDegraded] = useState(false);
  const [sseConnected, setSseConnected] = useState(false);
  const [question, setQuestion] = useState<CurrentQuestion | null>(null);

  const sseRef = useRef<EventSource | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    const fetchTeamsSnapshot = () => {
      fetch(`${apiBaseUrl}/public/teams`)
        .then((r) => r.ok ? r.json() : Promise.reject(r.status))
        .then((data: { teams: RawTeam[] } | RawTeam[]) => {
          if (!mountedRef.current) return;
          const raw = Array.isArray(data) ? data : data.teams;
          setTeams(raw.map(normalizeTeam));
        })
        .catch(() => { /* non-fatal — team events will fill the state */ });
    };

    const connect = () => {
      if (!mountedRef.current) return;

      const sse = new EventSource(`${apiBaseUrl}/sse/public`);
      sseRef.current = sse;

      sse.onopen = () => {
        // Ignore events from a connection that was superseded (e.g. StrictMode remount)
        if (!mountedRef.current || sseRef.current !== sse) return;
        setSseConnected(true);

        // Fetch current teams snapshot so we don't miss teams that paired before this connect
        fetchTeamsSnapshot();
      };

      sse.addEventListener('phase_changed', (e: MessageEvent) => {
        // Stale connection guard — ignore if superseded
        if (!mountedRef.current || sseRef.current !== sse) return;
        try {
          const data = JSON.parse(e.data);
          setPhase(data.phase as GamePhase);
          setPairingTeamId(data.pairing_team_id ?? null);
          setPausedBuzzer(data.paused_buzzer ?? null);
          setDegraded(data.degraded ?? false);

          // Full teams snapshot included in phase_changed (e.g. on initial connect)
          if (Array.isArray(data.teams)) {
            setTeams((data.teams as RawTeam[]).map(normalizeTeam));
          }

          // Clear question when returning to idle/scores; keep last known otherwise
          if (data.phase === 'idle' || data.phase === 'scores') {
            setQuestion(null);
          } else if (data.question) {
            setQuestion(data.question as CurrentQuestion);
          }
        } catch { /* ignore */ }
      });

      sse.addEventListener('team.created', (e: MessageEvent) => {
        // Stale connection guard — ignore if superseded
        if (!mountedRef.current || sseRef.current !== sse) return;
        try {
          const team = normalizeTeam(extractTeam(JSON.parse(e.data) as TeamEventPayload));
          setTeams((prev) => upsertTeam(prev, team));
        } catch { /* ignore */ }
      });

      sse.addEventListener('team.updated', (e: MessageEvent) => {
        // Stale connection guard — ignore if superseded
        if (!mountedRef.current || sseRef.current !== sse) return;
        try {
          const team = normalizeTeam(extractTeam(JSON.parse(e.data) as TeamEventPayload));
          setTeams((prev) => upsertTeam(prev, team));
        } catch { /* ignore */ }
      });

      sse.addEventListener('team.deleted', (e: MessageEvent) => {
        // Stale connection guard — ignore if superseded
        if (!mountedRef.current || sseRef.current !== sse) return;
        try {
          const { team_id } = JSON.parse(e.data) as { team_id: string };
          setTeams((prev) => prev.filter((t) => t.id !== team_id));
        } catch { /* ignore */ }
      });

      sse.addEventListener('score_adjustment', (e: MessageEvent) => {
        // Stale connection guard — ignore if superseded
        if (!mountedRef.current || sseRef.current !== sse) return;
        try {
          const team = normalizeTeam(JSON.parse(e.data) as RawTeam);
          setTeams((prev) => upsertTeam(prev, team));
        } catch { /* ignore */ }
      });

      sse.onerror = () => {
        // Stale connection guard — ignore if superseded
        if (!mountedRef.current || sseRef.current !== sse) return;
        sse.close();
        sseRef.current = null;
        setSseConnected(false);
        if (mountedRef.current) {
          retryTimerRef.current = setTimeout(connect, 5_000);
        }
      };
    };

    // Initial load: hydrate teams before SSE is established.
    fetchTeamsSnapshot();
    connect();

    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      sseRef.current?.close();
      // Clear the ref so the stale onerror/onopen guard fires correctly on remount
      sseRef.current = null;
    };
  }, [apiBaseUrl]);

  return { phase, pairingTeamId, pausedBuzzer, teams, degraded, sseConnected, question };
}
