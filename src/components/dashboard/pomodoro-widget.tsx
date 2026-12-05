"use client";

import { useState, useEffect, useRef, useTransition, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Play, Pause, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { logPomodoroSession } from "@/app/actions/dashboard";

const SESSION_SECONDS = 25 * 60;
const STORAGE_KEY = "cyber_journey_pomodoro_state_v1";

type PersistedTimer = {
  endTime: number | null;
  pausedRemaining: number;
  isActive: boolean;
  needsLog: boolean;
};

type LogStatus = "idle" | "saving" | "logged" | "error";

function readPersistedTimer(): PersistedTimer | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedTimer;
  } catch {
    return null;
  }
}

function writePersistedTimer(state: PersistedTimer | null) {
  if (typeof window === "undefined") return;
  try {
    if (!state) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch {
    // ignore storage errors
  }
}

export function PomodoroWidget() {
  const router = useRouter();
  const [timeLeft, setTimeLeft] = useState(SESSION_SECONDS);
  const [isActive, setIsActive] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [logStatus, setLogStatus] = useState<LogStatus>("idle");
  const [logError, setLogError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const audioCtxRef = useRef<AudioContext | null>(null);
  const endTimeRef = useRef<number | null>(null);
  const loggingInFlightRef = useRef(false);

  const ensureAudioContext = useCallback(() => {
    if (typeof window === "undefined") return null;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === "suspended") {
      audioCtxRef.current.resume();
    }
    return audioCtxRef.current;
  }, []);

  const playAlarmRing = useCallback(() => {
    if (isMuted) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;

    // Play a two-burst resonant bell chime sequence (C5 -> E5 -> G5 -> C6)
    const notes = [
      { freq: 523.25, delay: 0.0, duration: 0.35 },
      { freq: 659.25, delay: 0.18, duration: 0.35 },
      { freq: 783.99, delay: 0.36, duration: 0.35 },
      { freq: 1046.5, delay: 0.54, duration: 0.7 },
      { freq: 523.25, delay: 1.4, duration: 0.35 },
      { freq: 659.25, delay: 1.58, duration: 0.35 },
      { freq: 783.99, delay: 1.76, duration: 0.35 },
      { freq: 1046.5, delay: 1.94, duration: 0.9 },
    ];

    const now = ctx.currentTime;
    notes.forEach(({ freq, delay, duration }) => {
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + delay);

      overtone.type = "triangle";
      overtone.frequency.setValueAtTime(freq * 2, now + delay);

      gain.gain.setValueAtTime(0.0001, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.28, now + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + delay + duration);

      osc.connect(gain);
      overtone.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + delay);
      overtone.start(now + delay);
      osc.stop(now + delay + duration + 0.05);
      overtone.stop(now + delay + duration + 0.05);
    });
  }, [isMuted, ensureAudioContext]);

  const playAlarmRef = useRef(playAlarmRing);
  useEffect(() => {
    playAlarmRef.current = playAlarmRing;
  }, [playAlarmRing]);

  const persistCompletedSession = useCallback(() => {
    if (loggingInFlightRef.current) return;
    loggingInFlightRef.current = true;
    setLogStatus("saving");
    setLogError(null);

    startTransition(async () => {
      try {
        const res = await logPomodoroSession(25);
        if (res.success) {
          setLogStatus("logged");
          writePersistedTimer({
            endTime: null,
            pausedRemaining: 0,
            isActive: false,
            needsLog: false,
          });
          router.refresh();
        } else {
          setLogStatus("error");
          setLogError(res.error || "Failed to save session.");
          writePersistedTimer({
            endTime: null,
            pausedRemaining: 0,
            isActive: false,
            needsLog: true,
          });
        }
      } catch (err: any) {
        setLogStatus("error");
        setLogError(err?.message || "Failed to save session.");
        writePersistedTimer({
          endTime: null,
          pausedRemaining: 0,
          isActive: false,
          needsLog: true,
        });
      } finally {
        loggingInFlightRef.current = false;
      }
    });
  }, [router]);

  // Restore running or pending-log session across route navigation or page refresh
  useEffect(() => {
    const saved = readPersistedTimer();
    if (!saved) return;

    if (saved.needsLog) {
      setTimeLeft(0);
      setIsActive(false);
      persistCompletedSession();
      return;
    }

    if (saved.isActive && saved.endTime) {
      const remaining = Math.max(0, Math.round((saved.endTime - Date.now()) / 1000));
      if (remaining === 0) {
        setTimeLeft(0);
        setIsActive(false);
        endTimeRef.current = null;
        persistCompletedSession();
      } else {
        endTimeRef.current = saved.endTime;
        setTimeLeft(remaining);
        setIsActive(true);
      }
    } else if (saved.pausedRemaining > 0 && saved.pausedRemaining < SESSION_SECONDS) {
      setTimeLeft(saved.pausedRemaining);
      setIsActive(false);
    }
  }, [persistCompletedSession]);

  useEffect(() => {
    if (!isActive) {
      return;
    }

    if (!endTimeRef.current) {
      endTimeRef.current = Date.now() + timeLeft * 1000;
      writePersistedTimer({
        endTime: endTimeRef.current,
        pausedRemaining: timeLeft,
        isActive: true,
        needsLog: false,
      });
    }

    const interval = setInterval(() => {
      if (!endTimeRef.current) return;
      const remaining = Math.max(0, Math.round((endTimeRef.current - Date.now()) / 1000));
      setTimeLeft(remaining);

      if (remaining === 0) {
        clearInterval(interval);
        endTimeRef.current = null;
        setIsActive(false);
        playAlarmRef.current();
        writePersistedTimer({
          endTime: null,
          pausedRemaining: 0,
          isActive: false,
          needsLog: true,
        });
        persistCompletedSession();
      }
    }, 500);

    return () => clearInterval(interval);
  }, [isActive, persistCompletedSession]);

  const toggleTimer = () => {
    ensureAudioContext();
    if (isActive) {
      const remaining = endTimeRef.current
        ? Math.max(0, Math.round((endTimeRef.current - Date.now()) / 1000))
        : timeLeft;
      endTimeRef.current = null;
      setTimeLeft(remaining);
      setIsActive(false);
      writePersistedTimer({
        endTime: null,
        pausedRemaining: remaining,
        isActive: false,
        needsLog: false,
      });
      return;
    }

    const startSeconds = timeLeft === 0 ? SESSION_SECONDS : timeLeft;
    const newEndTime = Date.now() + startSeconds * 1000;
    endTimeRef.current = newEndTime;
    setTimeLeft(startSeconds);
    setLogStatus("idle");
    setLogError(null);
    setIsActive(true);
    writePersistedTimer({
      endTime: newEndTime,
      pausedRemaining: startSeconds,
      isActive: true,
      needsLog: false,
    });
  };

  const resetTimer = () => {
    setIsActive(false);
    endTimeRef.current = null;
    setTimeLeft(SESSION_SECONDS);
    setLogStatus("idle");
    setLogError(null);
    writePersistedTimer(null);
  };

  const minutes = Math.floor(timeLeft / 60);
  const seconds = timeLeft % 60;

  return (
    <Card className="border-border/40 hover:border-border transition-colors h-full flex flex-col bg-card/50 relative overflow-hidden">
      {/* Background glowing circle */}
      <div
        className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-48 h-48 rounded-full blur-3xl opacity-20 pointer-events-none transition-colors duration-1000 ${
          isActive ? "bg-red-500" : "bg-primary"
        }`}
      />

      <CardHeader className="pb-2 relative z-10 flex flex-row items-center justify-between">
        <div className="w-7" />
        <CardTitle className="text-lg font-semibold text-center">Focus Session</CardTitle>
        <button
          type="button"
          onClick={() => {
            const nextMuted = !isMuted;
            setIsMuted(nextMuted);
            if (!nextMuted) {
              ensureAudioContext();
            }
          }}
          title={isMuted ? "Unmute timer chime" : "Mute timer chime"}
          className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
        </button>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col items-center justify-center relative z-10">
        <div className="text-6xl font-heading font-bold tabular-nums tracking-tighter my-4">
          {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
        </div>

        {(logStatus === "saving" || (timeLeft === 0 && isPending)) && (
          <p className="text-xs text-green-500 font-medium mb-4 animate-pulse">Logging session...</p>
        )}
        {logStatus === "logged" && (
          <p className="text-xs text-green-500 font-medium mb-4">Session Logged! (+5 XP)</p>
        )}
        {logStatus === "error" && (
          <div className="text-center mb-4 space-y-1.5">
            <p className="text-xs text-destructive font-medium">
              {logError || "Failed to save session."}
            </p>
            <button
              type="button"
              onClick={persistCompletedSession}
              disabled={isPending}
              className="text-xs font-semibold px-3 py-1 rounded-md bg-destructive/15 text-destructive hover:bg-destructive/25 transition-colors"
            >
              Retry Save
            </button>
          </div>
        )}

        <div className="flex items-center gap-4 mt-2">
          <button
            onClick={toggleTimer}
            disabled={timeLeft === 0 && isPending}
            className={`w-12 h-12 rounded-full flex items-center justify-center transition-all ${
              isActive
                ? "bg-red-500/10 text-red-500 hover:bg-red-500/20"
                : "bg-primary text-primary-foreground hover:bg-primary/90 shadow-md"
            }`}
          >
            {isActive ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-1" />}
          </button>

          <button
            onClick={resetTimer}
            className="w-10 h-10 rounded-full flex items-center justify-center bg-muted text-muted-foreground hover:bg-muted/80 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
