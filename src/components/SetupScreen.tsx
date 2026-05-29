import { useState } from 'react';

interface SetupScreenProps {
  onSetup: (id: string) => void;
}

function generateBuzzerId(): string {
  const hex = '0123456789abcdef';
  return Array.from({ length: 12 }, () => hex[Math.floor(Math.random() * 16)]).join('');
}

function isValidBuzzerId(id: string): boolean {
  return /^[0-9a-f]{12}$/.test(id);
}

export default function SetupScreen({ onSetup }: SetupScreenProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim().toLowerCase();
    if (!isValidBuzzerId(trimmed)) {
      setError('ID must be exactly 12 lowercase hexadecimal characters (0-9, a-f)');
      return;
    }
    setError('');
    onSetup(trimmed);
  };

  const handleGenerate = () => {
    setValue(generateBuzzerId());
    setError('');
  };

  return (
    <div className="setup-screen">
      <div className="setup-card">
        <img src="/logo.png" alt="Neon Beat" className="setup-logo" />
        <h1 className="setup-title">Virtual Buzzer</h1>
        <p className="setup-subtitle">Enter or generate your buzzer ID to get started.</p>

        <form onSubmit={handleSubmit} className="setup-form">
          <div className="setup-input-row">
            <input
              type="text"
              className="setup-input"
              value={value}
              onChange={(e) => {
                setValue(e.target.value.toLowerCase());
                setError('');
              }}
              placeholder="e.g. deadbeef0001"
              maxLength={12}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
            <button type="button" className="btn-secondary" onClick={handleGenerate}>
              Generate
            </button>
          </div>

          {error && <p className="setup-error">{error}</p>}

          <button type="submit" className="btn-primary" disabled={!value}>
            Connect
          </button>
        </form>

        <p className="setup-hint">
          Your buzzer ID will be saved for future visits.
        </p>
      </div>
    </div>
  );
}
