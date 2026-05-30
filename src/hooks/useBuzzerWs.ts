import { useCallback, useEffect, useRef, useState } from 'react';

export interface PatternDetails {
  duration_ms: number;
  period_ms: number;
  dc: number;
  color: { h: number; s: number; v: number };
}

export type BuzzerPattern =
  | { type: 'off' }
  | { type: 'blink'; details: PatternDetails }
  | { type: 'wave'; details: PatternDetails };

export type WsStatus = 'disconnected' | 'connecting' | 'connected';

interface UseBuzzerWsReturn {
  status: WsStatus;
  lastPattern: BuzzerPattern | null;
  buzz: () => void;
  select: (questionId: number, answerPosition: number) => void;
}

export function useBuzzerWs(buzzerId: string | null, apiBaseUrl: string): UseBuzzerWsReturn {
  const [status, setStatus] = useState<WsStatus>('disconnected');
  const [lastPattern, setLastPattern] = useState<BuzzerPattern | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);
  const mountedRef = useRef(true);

  const connect = useCallback(() => {
    if (!buzzerId || !mountedRef.current) return;

    const wsUrl = apiBaseUrl.replace(/^https?/, (m) => (m === 'https' ? 'wss' : 'ws')) + '/ws';

    setStatus('connecting');
    const ws = new WebSocket(wsUrl);
    // Assign before attaching handlers so the stale-socket guard below works
    // even if onopen/onclose fire synchronously in some environments.
    wsRef.current = ws;

    ws.onopen = () => {
      // Ignore events from a socket that was superseded (e.g. StrictMode remount)
      if (!mountedRef.current || wsRef.current !== ws) { ws.close(); return; }
      retryCountRef.current = 0;
      ws.send(JSON.stringify({ type: 'identification', id: buzzerId }));
      setStatus('connected');
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;
      try {
        const data = JSON.parse(event.data);
        if (data.pattern) setLastPattern(data.pattern as BuzzerPattern);
      } catch { /* ignore malformed */ }
    };

    ws.onclose = () => {
      // If this socket was already superseded by a newer one, do nothing.
      // Without this guard, a stale onclose fires after StrictMode remount and
      // overwrites the new socket's state (setting status→disconnected, clearing
      // wsRef, and scheduling a spurious retry).
      if (!mountedRef.current || wsRef.current !== ws) return;
      setStatus('disconnected');
      wsRef.current = null;
      // Exponential backoff capped at 30 s
      const delay = Math.min(1000 * Math.pow(2, retryCountRef.current), 30_000);
      retryCountRef.current++;
      retryTimerRef.current = setTimeout(connect, delay);
    };

    ws.onerror = () => ws.close();
  }, [buzzerId, apiBaseUrl]);

  useEffect(() => {
    mountedRef.current = true;
    if (buzzerId) connect();
    return () => {
      mountedRef.current = false;
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      wsRef.current?.close();
      // Clear the ref so the stale onclose guard fires correctly on remount
      wsRef.current = null;
    };
  }, [buzzerId, connect]);

  const buzz = useCallback(() => {
    if (!buzzerId || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(JSON.stringify({ type: 'buzz', id: buzzerId }));
  }, [buzzerId]);

  const select = useCallback((questionId: number, answerPosition: number) => {
    if (!buzzerId || wsRef.current?.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'select',
        id: buzzerId,
        question_id: questionId,
        answer_position: answerPosition,
      })
    );
  }, [buzzerId]);

  return { status, lastPattern, buzz, select };
}
