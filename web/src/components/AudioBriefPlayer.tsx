"use client";

import { Pause, Play, SkipForward, Square, Volume2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { captureEvent } from "@/lib/analytics";

type SpeechLang = "en" | "hi";
type PlaybackRate = 0.9 | 1 | 1.25;

interface AudioBriefPlayerProps {
  /** Individual items (e.g., 60-second brief bullets or summary sentences) */
  itemsEn: string[];
  itemsHi?: string[];
  initialLang?: SpeechLang;
  label?: string;
  compact?: boolean;
}

/**
 * Splits long text into short ~140-180 char sentence chunks so Chrome's
 * ~15-second mid-speech stall never cuts playback off.
 */
function chunkSentences(items: string[], maxLen = 165): string[] {
  const chunks: string[] = [];
  for (const rawItem of items) {
    const cleaned = (rawItem || "").replace(/\s+/g, " ").trim();
    if (!cleaned) continue;
    const sentences = cleaned.split(/(?<=[.!?।])\s+/);
    for (const sent of sentences) {
      const s = sent.trim();
      if (!s) continue;
      if (s.length <= maxLen) {
        chunks.push(s);
      } else {
        let rest = s;
        while (rest.length > maxLen) {
          let splitAt = rest.lastIndexOf(" ", maxLen);
          if (splitAt < 40) splitAt = maxLen;
          chunks.push(rest.slice(0, splitAt).trim());
          rest = rest.slice(splitAt).trim();
        }
        if (rest) chunks.push(rest);
      }
    }
  }
  return chunks;
}

function pickVoice(
  voices: SpeechSynthesisVoice[],
  lang: SpeechLang
): SpeechSynthesisVoice | null {
  if (lang === "hi") {
    return (
      voices.find((v) => v.lang.toLowerCase() === "hi-in") ??
      voices.find((v) => v.lang.toLowerCase().startsWith("hi")) ??
      null
    );
  }
  return (
    voices.find((v) => v.lang.toLowerCase() === "en-in") ??
    voices.find((v) => v.lang.toLowerCase().startsWith("en-gb")) ??
    voices.find((v) => v.lang.toLowerCase().startsWith("en")) ??
    null
  );
}

export function AudioBriefPlayer({
  itemsEn,
  itemsHi = [],
  initialLang = "en",
  label = "Listen · 60 sec",
  compact = false,
}: AudioBriefPlayerProps) {
  const [supported, setSupported] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [lang, setLang] = useState<SpeechLang>(initialLang);
  const [rate, setRate] = useState<PlaybackRate>(1.25);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [currentIdx, setCurrentIdx] = useState<number>(-1);

  const cancelledRef = useRef(false);
  const activeIdxRef = useRef(0);

  useEffect(() => {
    setLang(initialLang);
  }, [initialLang]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      setSupported(false);
      return;
    }
    setSupported(true);

    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices() || [];
      setVoices(list);
    };

    loadVoices();
    window.speechSynthesis.addEventListener("voiceschanged", loadVoices);

    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
      cancelledRef.current = true;
      window.speechSynthesis.cancel();
    };
  }, []);

  const hasHindiVoice = useMemo(
    () => Boolean(pickVoice(voices, "hi")) && itemsHi.length > 0,
    [voices, itemsHi.length]
  );

  const chunks = useMemo(() => {
    const source =
      lang === "hi" && itemsHi.length > 0 ? itemsHi : itemsEn;
    return chunkSentences(source);
  }, [lang, itemsEn, itemsHi]);

  const stopPlayback = useCallback(() => {
    cancelledRef.current = true;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlaying(false);
    setPaused(false);
    setCurrentIdx(-1);
    activeIdxRef.current = 0;
  }, []);

  const pausePlayback = useCallback(() => {
    // Chunk-level pause avoids Chrome Android's broken speechSynthesis.pause()/resume()
    cancelledRef.current = true;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setPlaying(false);
    setPaused(true);
  }, []);

  const speakFrom = useCallback(
    (startIndex: number, chosenLang: SpeechLang, chosenRate: PlaybackRate) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const list =
        chosenLang === "hi" && itemsHi.length > 0
          ? chunkSentences(itemsHi)
          : chunkSentences(itemsEn);
      if (list.length === 0 || startIndex >= list.length) {
        stopPlayback();
        return;
      }

      cancelledRef.current = false;
      activeIdxRef.current = startIndex;
      setPlaying(true);
      setPaused(false);
      setCurrentIdx(startIndex);

      const voice = pickVoice(window.speechSynthesis.getVoices(), chosenLang);

      const queueNext = (idx: number) => {
        if (cancelledRef.current || idx >= list.length) {
          if (!cancelledRef.current) {
            setPlaying(false);
            setCurrentIdx(-1);
          }
          return;
        }
        activeIdxRef.current = idx;
        setCurrentIdx(idx);

        const utterance = new SpeechSynthesisUtterance(list[idx]);
        utterance.lang = chosenLang === "hi" ? "hi-IN" : "en-IN";
        if (voice) utterance.voice = voice;
        utterance.rate = chosenRate;
        utterance.onend = () => queueNext(idx + 1);
        utterance.onerror = () => {
          if (!cancelledRef.current) {
            setPlaying(false);
            setCurrentIdx(-1);
          }
        };

        window.speechSynthesis.speak(utterance);
      };

      // Must be invoked synchronously inside user gesture handler for iOS Safari
      window.speechSynthesis.cancel();
      queueNext(startIndex);
    },
    [itemsEn, itemsHi, stopPlayback]
  );

  const handlePlay = () => {
    const effectiveLang: SpeechLang =
      lang === "hi" && !hasHindiVoice ? "en" : lang;
    captureEvent("news_audio_played", { lang: effectiveLang });
    const startIdx = paused ? activeIdxRef.current : 0;
    speakFrom(startIdx, effectiveLang, rate);
  };

  const handleSkip = () => {
    const nextIdx = activeIdxRef.current + 1;
    if (nextIdx >= chunks.length) {
      stopPlayback();
      return;
    }
    const effectiveLang: SpeechLang =
      lang === "hi" && !hasHindiVoice ? "en" : lang;
    speakFrom(nextIdx, effectiveLang, rate);
  };

  const handleLangToggle = (nextLang: SpeechLang) => {
    if (nextLang === "hi" && !hasHindiVoice) return;
    stopPlayback();
    setLang(nextLang);
  };

  const handleRateChange = (nextRate: PlaybackRate) => {
    setRate(nextRate);
    if (playing) {
      const effectiveLang: SpeechLang =
        lang === "hi" && !hasHindiVoice ? "en" : lang;
      speakFrom(activeIdxRef.current, effectiveLang, nextRate);
    }
  };

  if (!supported || chunks.length === 0) return null;

  return (
    <div
      className={`rounded-xl border border-stone-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900 ${
        compact ? "p-3" : "p-3.5"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {!playing && !paused && (
            <button
              type="button"
              onClick={handlePlay}
              className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-stone-50 transition-colors hover:bg-zinc-800 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              {label}
            </button>
          )}

          {paused && !playing && (
            <>
              <button
                type="button"
                onClick={handlePlay}
                className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900 px-3.5 py-1.5 text-xs font-semibold text-stone-50 transition-colors hover:bg-zinc-800 dark:bg-amber-500 dark:text-zinc-950 dark:hover:bg-amber-400"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                Resume
              </button>
              <button
                type="button"
                onClick={stopPlayback}
                aria-label="Stop and reset"
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            </>
          )}

          {playing && (
            <>
              <button
                type="button"
                onClick={pausePlayback}
                aria-label="Pause playback"
                className="inline-flex items-center gap-1.5 rounded-full bg-amber-500 px-3 py-1.5 text-xs font-semibold text-zinc-950 transition-colors hover:bg-amber-400"
              >
                <Pause className="h-3.5 w-3.5 fill-current" />
                Pause
              </button>
              <button
                type="button"
                onClick={stopPlayback}
                aria-label="Stop and reset"
                className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-500"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
              <button
                type="button"
                onClick={handleSkip}
                aria-label="Skip to next sentence"
                className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                <SkipForward className="h-3.5 w-3.5" />
                Skip
              </button>
            </>
          )}

          {(playing || paused) && currentIdx >= 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
              <Volume2 className="h-3.5 w-3.5" />
              {paused ? "Paused · " : ""}Item {currentIdx + 1} of {chunks.length}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Speed selector */}
          <div
            role="group"
            aria-label="Playback speed"
            className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 p-0.5 text-[11px] font-semibold dark:border-zinc-700 dark:bg-zinc-950"
          >
            {([0.9, 1, 1.25] as PlaybackRate[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => handleRateChange(r)}
                className={`rounded-full px-2 py-0.5 transition-colors ${
                  rate === r
                    ? "bg-zinc-900 text-stone-50 dark:bg-amber-500 dark:text-zinc-950"
                    : "text-stone-600 hover:text-stone-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                }`}
              >
                {r}x
              </button>
            ))}
          </div>

          {/* Language switch */}
          {itemsHi.length > 0 && (
            <div
              role="group"
              aria-label="Audio language"
              className="inline-flex items-center rounded-full border border-stone-200 bg-stone-50 p-0.5 text-[11px] font-semibold dark:border-zinc-700 dark:bg-zinc-950"
            >
              <button
                type="button"
                onClick={() => handleLangToggle("en")}
                className={`rounded-full px-2 py-0.5 transition-colors ${
                  lang === "en"
                    ? "bg-zinc-900 text-stone-50 dark:bg-amber-500 dark:text-zinc-950"
                    : "text-stone-600 dark:text-zinc-400"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => handleLangToggle("hi")}
                disabled={!hasHindiVoice}
                title={
                  !hasHindiVoice
                    ? "Hindi voice not available on this browser"
                    : "Listen in Hindi"
                }
                className={`rounded-full px-2 py-0.5 transition-colors ${
                  lang === "hi" && hasHindiVoice
                    ? "bg-zinc-900 text-stone-50 dark:bg-amber-500 dark:text-zinc-950"
                    : "text-stone-600 disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-400"
                }`}
              >
                हिं
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Active sentence highlight */}
      {(playing || paused) && currentIdx >= 0 && chunks[currentIdx] && (
        <p className="mt-2.5 rounded-lg bg-amber-50/80 px-3 py-2 text-xs leading-relaxed text-stone-800 dark:bg-amber-950/35 dark:text-amber-100">
          {chunks[currentIdx]}
        </p>
      )}
    </div>
  );
}
