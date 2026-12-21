import React, { useState, useEffect } from 'react';
import { Play, Pause, RefreshCw, X, Tomato } from './Icons';

type PomodoroTimerProps = {
  focusMinutes?: number;
  breakMinutes?: number;
  autoStartBreak?: boolean;
  enableAlerts?: boolean;
  soundEnabled?: boolean;
};

export const PomodoroTimer: React.FC<PomodoroTimerProps> = ({
  focusMinutes = 25,
  breakMinutes = 5,
  autoStartBreak = false,
  enableAlerts = false,
  soundEnabled = true,
}) => {
  const [timeLeft, setTimeLeft] = useState(() => focusMinutes * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    let interval: any = null;
    if (isRunning && timeLeft > 0) {
      interval = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    } else if (timeLeft === 0) {
      if (autoStartBreak) {
        setTimeLeft(breakMinutes * 60);
        setIsRunning(true);
      } else {
        setIsRunning(false);
      }
    }
    return () => clearInterval(interval);
  }, [isRunning, timeLeft, autoStartBreak, breakMinutes]);

  // Notifica ao finalizar um ciclo
  useEffect(() => {
    if (!enableAlerts) return;
    if (timeLeft !== 0) return;
    const notify = () => {
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        new Notification('Pomodoro', { body: 'Ciclo concluido.' });
      }
    };
    const beep = () => {
      if (!soundEnabled) return;
      try {
        const audio = new Audio('data:audio/wav;base64,UklGRjQAAABXQVZFZm10IBAAAAABAAEAESsAACJWAAACABAAZGF0YQAAAAA=');
        audio.play().catch(() => { });
      } catch (e) {
        // ignore
      }
    };
    notify();
    beep();
  }, [timeLeft, enableAlerts, soundEnabled]);

  const formatTime = (seconds: number) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleSetTime = (minutes: number) => {
    setTimeLeft(minutes * 60);
    setIsRunning(false);
  };

  const toggleTimer = () => setIsRunning(!isRunning);

  const resetTimer = () => {
    setIsRunning(false);
    handleSetTime(focusMinutes);
  };

  // Atualiza tempo inicial quando presets mudam (se não estiver rodando)
  useEffect(() => {
    if (!isRunning) {
      setTimeLeft(focusMinutes * 60);
    }
  }, [focusMinutes, isRunning]);

  return (
    <section aria-label="Pomodoro" className="shrink-0 border-t border-stone-200 bg-white px-3 pb-[env(safe-area-inset-bottom)] text-stone-800 dark:border-stone-700 dark:bg-stone-900 dark:text-stone-100">
      <div className="mx-auto flex min-h-11 max-w-5xl flex-wrap items-center justify-end gap-x-3 py-1">
        <button type="button" aria-label={isOpen ? 'Minimizar Pomodoro' : 'Abrir Pomodoro'} aria-expanded={isOpen}
          onClick={() => setIsOpen(open => !open)} className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:bg-stone-100 dark:hover:bg-stone-800">
          <Tomato className="h-5 w-5" /> Pomodoro
          {isRunning && !isOpen && <span className="font-mono tabular-nums">{formatTime(timeLeft)}</span>}
          {isOpen && <X className="h-4 w-4" />}
        </button>
        {isOpen && <>
          <span role="timer" className="font-mono text-xl font-bold tabular-nums">{formatTime(timeLeft)}</span>
          <button type="button" onClick={toggleTimer} aria-label={isRunning ? 'Pausar' : 'Iniciar'} className="grid h-10 w-10 place-items-center rounded-lg bg-indigo-700 text-white">
            {isRunning ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </button>
          <button type="button" onClick={resetTimer} aria-label="Reiniciar" className="grid h-10 w-10 place-items-center rounded-lg border border-stone-300">
            <RefreshCw className="h-5 w-5" />
          </button>
          {[...new Set([focusMinutes, breakMinutes, 15])].map(minutes => (
            <button type="button" key={minutes} onClick={() => handleSetTime(minutes)} className="min-h-10 rounded-lg px-2 text-sm font-semibold hover:bg-stone-100 dark:hover:bg-stone-800">{minutes} min</button>
          ))}
        </>}
      </div>
    </section>
  );
};
