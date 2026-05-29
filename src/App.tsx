import { useState } from 'react';
import { useBuzzerWs } from './hooks/useBuzzerWs';
import { usePublicSse } from './hooks/usePublicSse';
import SetupScreen from './components/SetupScreen';
import BuzzerScreen from './components/BuzzerScreen';

// Empty string → use Vite dev proxy; set VITE_API_BASE_URL for production deployments
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

export default function App() {
  const [buzzerId, setBuzzerId] = useState<string | null>(
    () => localStorage.getItem('buzzerId')
  );

  const { status, lastPattern, buzz } = useBuzzerWs(buzzerId, API_BASE_URL);
  const { phase, pairingTeamId, pausedBuzzer, teams, sseConnected, question } = usePublicSse(API_BASE_URL);

  const handleSetup = (id: string) => {
    localStorage.setItem('buzzerId', id);
    setBuzzerId(id);
  };

  const handleReset = () => {
    localStorage.removeItem('buzzerId');
    setBuzzerId(null);
  };

  if (!buzzerId) {
    return <SetupScreen onSetup={handleSetup} />;
  }

  return (
    <BuzzerScreen
      buzzerId={buzzerId}
      status={status}
      lastPattern={lastPattern}
      onBuzz={buzz}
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
