import { useState } from 'react';
import { useBuzzerWs } from './hooks/useBuzzerWs';
import { usePublicSse } from './hooks/usePublicSse';
import BuzzerScreen from './components/BuzzerScreen';

// Empty string → use Vite dev proxy; set VITE_API_BASE_URL for production deployments
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

function generateBuzzerId(): string {
  const hex = '0123456789abcdef';
  return Array.from({ length: 12 }, () => hex[Math.floor(Math.random() * 16)]).join('');
}

function getOrCreateBuzzerId(): string {
  const stored = localStorage.getItem('buzzerId');
  if (stored) return stored;
  const id = generateBuzzerId();
  localStorage.setItem('buzzerId', id);
  return id;
}

export default function App() {
  const [buzzerId, setBuzzerId] = useState<string>(() => getOrCreateBuzzerId());

  const { status, lastPattern, buzz, select } = useBuzzerWs(buzzerId, API_BASE_URL);
  const { phase, pairingTeamId, pausedBuzzer, teams, sseConnected, question } = usePublicSse(API_BASE_URL);

  const handleReset = () => {
    const id = generateBuzzerId();
    localStorage.setItem('buzzerId', id);
    setBuzzerId(id);
  };

  return (
    <BuzzerScreen
      buzzerId={buzzerId}
      status={status}
      lastPattern={lastPattern}
      onBuzz={buzz}
      onSelect={select}
      phase={phase}
      pairingTeamId={pairingTeamId}
      pausedBuzzer={pausedBuzzer}
      teams={teams}
      sseConnected={sseConnected}
      question={question}
      onReset={handleReset}
    />
  );
}
