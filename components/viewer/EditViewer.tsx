"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import ChartCanvas from "@/components/viewer/ChartCanvas";
import {
  AssistTickPlayer,
  deriveAssistEvents,
  getAssistEventsBetween,
  getAssistTickDelay,
  ASSIST_EVENT_EPSILON,
  ASSIST_SCHEDULE_LOOKAHEAD_SECONDS,
} from "@/lib/smx/assistTick";
import {
  EMPTY_LOOP,
  getLoopRange,
  setLoopPoint,
  snapToBeat,
  type LoopPoints,
  type LoopRange,
} from "@/lib/smx/loop";
import {
  applyViewerOffset,
  formatPlaybackTime,
  getMeasureBeat,
} from "@/lib/smx/playback";
import {
  clampAssistTickVolume,
  clampScrollSpeed,
  clampVolume,
  clampViewerOffsetMs,
  DEFAULT_ASSIST_TICK_VOLUME,
  DEFAULT_SCROLL_SPEED,
  DEFAULT_VOLUME,
  DEFAULT_VIEWER_OFFSET_MS,
  MAX_SCROLL_SPEED,
  MIN_SCROLL_SPEED,
  parseStoredMuted,
  parseStoredAssistTick,
  parseStoredAssistTickVolume,
  parseStoredViewerOffsetMs,
  parseStoredScrollSpeed,
  parseStoredVolume,
  DEFAULT_PLAYBACK_RATE,
  PLAYBACK_RATES,
  parseStoredPlaybackRate,
} from "@/lib/smx/preferences";
import { renderStepchartImage } from "@/lib/smx/renderStepchartImage";
import { secondsToBeat } from "@/lib/smx/timing";
import type { PlayableSMXChart } from "@/lib/smx/types";

interface EditViewerProps {
  displayId: string;
}

interface EditResponse {
  normalized: PlayableSMXChart;
}

// How late an Assist Tick may still sound, so a note on the loop start isn't lost.
const LATE_TICK_TOLERANCE_SECONDS = 0.03;

function formatLoopPoint(beat: number | null): string {
  if (beat === null) {
    return "not set";
  }

  const { measure, beatInMeasure } = getMeasureBeat(beat);

  return `${measure}.${beatInMeasure}`;
}

function ensureAssistTickPlayer(
  playerRef: { current: AssistTickPlayer | null },
  volume: number,
): AssistTickPlayer {
  if (!playerRef.current) {
    playerRef.current = new AssistTickPlayer();
    playerRef.current.setVolume(volume);
  }

  return playerRef.current;
}

function closeAssistTickPlayer(playerRef: {
  current: AssistTickPlayer | null;
}): void {
  playerRef.current?.close();
}

export default function EditViewer({ displayId }: EditViewerProps) {
  const [chart, setChart] = useState<PlayableSMXChart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentBeat, setCurrentBeat] = useState(14);
  const [loop, setLoop] = useState<LoopPoints>(EMPTY_LOOP);
  const [volume, setVolume] = useState(DEFAULT_VOLUME);
  const [muted, setMuted] = useState(false);
  const [scrollSpeed, setScrollSpeed] = useState(DEFAULT_SCROLL_SPEED);
  const [playbackRate, setPlaybackRate] = useState(DEFAULT_PLAYBACK_RATE);
  const [assistTickEnabled, setAssistTickEnabled] = useState(false);
  const [assistTickVolume, setAssistTickVolume] = useState(
    DEFAULT_ASSIST_TICK_VOLUME,
  );
  const [viewerOffsetMs, setViewerOffsetMs] = useState(
    DEFAULT_VIEWER_OFFSET_MS,
  );
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const assistEventsRef = useRef<ReturnType<typeof deriveAssistEvents>>([]);
  const loopRangeRef = useRef<LoopRange | null>(null);
  const previousAudioTimeRef = useRef(0);
  const assistScheduledUntilRef = useRef(0);
  const assistTickEnabledRef = useRef(false);
  const assistTickVolumeRef = useRef(DEFAULT_ASSIST_TICK_VOLUME);
  const assistTickPlayerRef = useRef<AssistTickPlayer | null>(null);
  const viewerOffsetMsRef = useRef(DEFAULT_VIEWER_OFFSET_MS);

  useEffect(() => {
    const controller = new AbortController();

    const loadChart = async () => {
      try {
        const response = await fetch(
          `/api/edits/${encodeURIComponent(displayId)}`,
          {
            signal: controller.signal,
          },
        );

        if (response.status === 404) {
          setError("Edit not found.");
          return;
        }

        if (!response.ok) {
          throw new Error("The edit could not be loaded.");
        }

        const data = (await response.json()) as EditResponse;
        setChart(data.normalized);
      } catch (loadError) {
        if (
          loadError instanceof DOMException &&
          loadError.name === "AbortError"
        ) {
          return;
        }

        setError("The edit could not be loaded.");
      }
    };

    void loadChart();

    return () => controller.abort();
  }, [displayId]);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setVolume(parseStoredVolume(localStorage.getItem("smx-viewer.volume")));
        setMuted(parseStoredMuted(localStorage.getItem("smx-viewer.muted")));
        setScrollSpeed(
          parseStoredScrollSpeed(
            localStorage.getItem("smx-viewer.scrollSpeed"),
          ),
        );
        setPlaybackRate(
          parseStoredPlaybackRate(
            localStorage.getItem("smx-viewer.playbackRate"),
          ),
        );
        setAssistTickEnabled(
          parseStoredAssistTick(localStorage.getItem("smx-viewer.assistTick")),
        );
        setAssistTickVolume(
          parseStoredAssistTickVolume(
            localStorage.getItem("smx-viewer.assistTickVolume"),
          ),
        );
        setViewerOffsetMs(
          parseStoredViewerOffsetMs(
            localStorage.getItem("smx-viewer.syncOffsetMs"),
          ),
        );
      } catch {
        setVolume(DEFAULT_VOLUME);
        setMuted(false);
        setScrollSpeed(DEFAULT_SCROLL_SPEED);
        setPlaybackRate(DEFAULT_PLAYBACK_RATE);
        setAssistTickEnabled(false);
        setAssistTickVolume(DEFAULT_ASSIST_TICK_VOLUME);
        setViewerOffsetMs(DEFAULT_VIEWER_OFFSET_MS);
      } finally {
        setPreferencesLoaded(true);
      }
    });
  }, []);

  useEffect(() => {
    if (!preferencesLoaded) {
      return;
    }

    try {
      localStorage.setItem("smx-viewer.volume", String(volume));
      localStorage.setItem("smx-viewer.muted", String(muted));
      localStorage.setItem("smx-viewer.scrollSpeed", String(scrollSpeed));
      localStorage.setItem("smx-viewer.playbackRate", String(playbackRate));
      localStorage.setItem("smx-viewer.assistTick", String(assistTickEnabled));
      localStorage.setItem(
        "smx-viewer.assistTickVolume",
        String(assistTickVolume),
      );
      localStorage.setItem("smx-viewer.syncOffsetMs", String(viewerOffsetMs));
    } catch {
      // Browser storage can be unavailable; in-memory preferences still work.
    }
  }, [
    assistTickEnabled,
    assistTickVolume,
    muted,
    playbackRate,
    preferencesLoaded,
    scrollSpeed,
    volume,
    viewerOffsetMs,
  ]);

  useEffect(() => {
    assistTickEnabledRef.current = assistTickEnabled;
    assistTickVolumeRef.current = assistTickVolume;
    assistTickPlayerRef.current?.setVolume(assistTickVolume);
  }, [assistTickEnabled, assistTickVolume]);

  useEffect(() => {
    viewerOffsetMsRef.current = viewerOffsetMs;
  }, [viewerOffsetMs]);

  const loopRange = useMemo(
    () => (chart ? getLoopRange(loop, chart.timing, duration) : null),
    [chart, duration, loop],
  );

  useEffect(() => {
    loopRangeRef.current = loopRange;
  }, [loopRange]);

  useEffect(() => {
    assistEventsRef.current = chart
      ? deriveAssistEvents(chart.notes, chart.timing)
      : [];
    previousAudioTimeRef.current = audioRef.current?.currentTime ?? 0;
    assistScheduledUntilRef.current = previousAudioTimeRef.current;
  }, [chart]);

  useEffect(() => {
    const audio = audioRef.current;

    if (!audio || !chart) {
      return;
    }

    let frameId: number | null = null;

    const stopFrameLoop = () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
      }
    };

    const wrapLoop = () => {
      const range = loopRangeRef.current;

      if (!range || audio.seeking || audio.currentTime < range.end) {
        return;
      }

      audio.currentTime = range.start;
      assistTickPlayerRef.current?.stop();
      assistScheduledUntilRef.current =
        range.start - LATE_TICK_TOLERANCE_SECONDS;
    };

    const updateFromAudio = () => {
      wrapLoop();

      const time = audio.currentTime;

      if (assistTickEnabledRef.current && !audio.seeking) {
        const scheduleUntil = Math.max(
          assistScheduledUntilRef.current,
          time - LATE_TICK_TOLERANCE_SECONDS,
        );
        const lookahead = Math.min(
          time + ASSIST_SCHEDULE_LOOKAHEAD_SECONDS,
          // The note on the loop end belongs to the part after the loop.
          (loopRangeRef.current?.end ?? Infinity) - 2 * ASSIST_EVENT_EPSILON,
        );
        const scheduledEvents = getAssistEventsBetween(
          assistEventsRef.current,
          scheduleUntil,
          lookahead,
        );
        const player = assistTickPlayerRef.current;

        if (player) {
          for (const event of scheduledEvents) {
            player.play(
              getAssistTickDelay(event.timeSeconds, time, audio.playbackRate),
            );
          }
        }

        assistScheduledUntilRef.current = Math.max(scheduleUntil, lookahead);
      }

      previousAudioTimeRef.current = time;
      setCurrentTime(time);
      setCurrentBeat(
        secondsToBeat(
          applyViewerOffset(time, viewerOffsetMsRef.current),
          chart.timing,
        ),
      );

      if (!audio.paused && !audio.ended) {
        frameId = requestAnimationFrame(updateFromAudio);
      }
    };

    const handlePlay = () => {
      setIsPlaying(true);
      previousAudioTimeRef.current = audio.currentTime;
      assistScheduledUntilRef.current = audio.currentTime;

      if (assistTickEnabledRef.current) {
        const player = ensureAssistTickPlayer(
          assistTickPlayerRef,
          assistTickVolumeRef.current,
        );
        void player.resume();
      }

      stopFrameLoop();
      frameId = requestAnimationFrame(updateFromAudio);
    };

    const handlePause = () => {
      stopFrameLoop();
      assistTickPlayerRef.current?.stop();
      assistScheduledUntilRef.current = audio.currentTime;
      setIsPlaying(false);
    };

    const handleEnded = () => {
      const range = loopRangeRef.current;

      // A loop that runs to the end of the song finishes before it can wrap.
      if (range && audio.currentTime >= range.end - 0.1) {
        audio.currentTime = range.start;
        void audio.play().catch(handlePause);
        return;
      }

      handlePause();
    };

    const updateDuration = () => {
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
    };

    const updateFromMedia = () => {
      // Animation frames stop in background tabs, so loop from here as well.
      if (!audio.paused) {
        wrapLoop();
      }

      const time = audio.currentTime;
      setCurrentTime(time);
      setCurrentBeat(
        secondsToBeat(
          applyViewerOffset(time, viewerOffsetMsRef.current),
          chart.timing,
        ),
      );
    };

    audio.addEventListener("play", handlePlay);
    audio.addEventListener("pause", handlePause);
    audio.addEventListener("ended", handleEnded);
    audio.addEventListener("loadedmetadata", updateDuration);
    audio.addEventListener("durationchange", updateDuration);
    audio.addEventListener("timeupdate", updateFromMedia);
    updateDuration();
    updateFromMedia();

    return () => {
      stopFrameLoop();
      audio.removeEventListener("play", handlePlay);
      audio.removeEventListener("pause", handlePause);
      audio.removeEventListener("ended", handleEnded);
      audio.removeEventListener("loadedmetadata", updateDuration);
      audio.removeEventListener("durationchange", updateDuration);
      audio.removeEventListener("timeupdate", updateFromMedia);
      audio.pause();
    };
  }, [chart]);

  useEffect(() => {
    return () => closeAssistTickPlayer(assistTickPlayerRef);
  }, []);

  useEffect(() => {
    const audio = audioRef.current;

    if (!audio || !chart) {
      return;
    }

    audio.volume = clampVolume(volume);
    audio.muted = muted;
    audio.playbackRate = playbackRate;
  }, [chart, muted, playbackRate, volume]);

  const handlePlay = () => {
    const audio = audioRef.current;

    if (!audio) {
      return;
    }

    setPlayerError(null);
    void audio.play().catch((playError: unknown) => {
      // Pausing before playback has started rejects play(); that isn't a failure.
      if (playError instanceof DOMException && playError.name === "AbortError") {
        return;
      }

      setPlayerError("Audio could not be played. Try again.");
    });
  };

  const handlePause = () => {
    audioRef.current?.pause();
  };

  const handleVolumeChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextVolume = clampVolume(Number(event.target.value));

    setVolume(nextVolume);

    if (audioRef.current) {
      audioRef.current.volume = nextVolume;
    }
  };

  const handleMuteToggle = useCallback(() => {
    const nextMuted = !muted;

    setMuted(nextMuted);

    if (audioRef.current) {
      audioRef.current.muted = nextMuted;
    }
  }, [muted]);

  const handleScrollSpeedChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    setScrollSpeed(clampScrollSpeed(Number(event.target.value)));
  };

  const handlePlaybackRateChange = (
    event: React.ChangeEvent<HTMLSelectElement>,
  ) => {
    const nextRate = parseStoredPlaybackRate(event.target.value);

    setPlaybackRate(nextRate);

    if (audioRef.current) {
      audioRef.current.playbackRate = nextRate;
    }
  };

  const seekTo = useCallback(
    (requestedTime: number) => {
      const audio = audioRef.current;

      if (!audio || !chart || !Number.isFinite(audio.duration)) {
        return;
      }

      const nextTime = Math.min(Math.max(requestedTime, 0), audio.duration);

      audio.currentTime = nextTime;
      previousAudioTimeRef.current = nextTime;
      assistTickPlayerRef.current?.stop();
      assistScheduledUntilRef.current = nextTime;
      setCurrentTime(audio.currentTime);
      setCurrentBeat(
        secondsToBeat(
          applyViewerOffset(audio.currentTime, viewerOffsetMs),
          chart.timing,
        ),
      );
    },
    [chart, viewerOffsetMs],
  );

  const handleSetLoopPoint = useCallback(
    (point: "start" | "end") => {
      const audio = audioRef.current;

      if (!audio || !chart) {
        return;
      }

      const beat = snapToBeat(audio.currentTime, chart.timing);
      setLoop((current) => setLoopPoint(current, point, beat));
    },
    [chart],
  );

  const handleSeek = (event: React.ChangeEvent<HTMLInputElement>) => {
    seekTo(Number(event.target.value));
  };

  const handleViewerOffsetChange = (nextOffsetMs: number) => {
    const clampedOffsetMs = clampViewerOffsetMs(nextOffsetMs);

    setViewerOffsetMs(clampedOffsetMs);

    if (audioRef.current && chart) {
      setCurrentBeat(
        secondsToBeat(
          applyViewerOffset(audioRef.current.currentTime, clampedOffsetMs),
          chart.timing,
        ),
      );
    }
  };

  const handleDownloadImage = async () => {
    if (!chart || isGeneratingImage) {
      return;
    }

    setPlayerError(null);
    setIsGeneratingImage(true);

    try {
      const canvas = await renderStepchartImage(chart);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );

      if (!blob) {
        throw new Error("Could not generate the chart image.");
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${chart.displayId}.png`;
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setPlayerError("The chart image could not be generated. Try again.");
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleAssistTickToggle = () => {
    const nextEnabled = !assistTickEnabled;

    setAssistTickEnabled(nextEnabled);
    assistTickEnabledRef.current = nextEnabled;

    if (nextEnabled) {
      void ensureAssistTickPlayer(
        assistTickPlayerRef,
        assistTickVolumeRef.current,
      ).resume();
    }
  };

  const handleAssistTickVolumeChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const nextVolume = clampAssistTickVolume(Number(event.target.value));

    setAssistTickVolume(nextVolume);
    assistTickVolumeRef.current = nextVolume;
    ensureAssistTickPlayer(assistTickPlayerRef, nextVolume).setVolume(
      nextVolume,
    );
  };

  // Clicking a control leaves it focused, which would swallow the player
  // shortcuts. Release focus after pointer use only, so tabbing still works.
  useEffect(() => {
    let usedPointer = false;

    const releaseFocus = (selector: string) => {
      const active = document.activeElement;

      if (
        active instanceof HTMLElement &&
        panelRef.current?.contains(active) &&
        active.matches(selector)
      ) {
        active.blur();
      }
    };
    const handlePointerDown = () => {
      usedPointer = true;
    };
    const handleKeyDown = () => {
      usedPointer = false;
    };
    const handlePointerUp = () => {
      releaseFocus('button, summary, input[type="range"]');
    };
    const handleChange = () => {
      if (usedPointer) {
        releaseFocus("select");
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("change", handleChange);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("change", handleChange);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const audio = audioRef.current;
      const target = event.target as HTMLElement | null;
      const targetTag = target?.tagName;
      // A focused slider only needs its own navigation keys.
      const isSliderShortcut =
        target instanceof HTMLInputElement &&
        target.type === "range" &&
        [" ", "m", "a", "b", "c"].includes(event.key.toLowerCase());

      if (
        !audio ||
        !chart ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        (targetTag &&
          !isSliderShortcut &&
          ["INPUT", "SELECT", "TEXTAREA", "BUTTON", "SUMMARY"].includes(
            targetTag,
          ))
      ) {
        return;
      }

      switch (event.key) {
        case " ": {
          event.preventDefault();

          if (audio.paused) {
            handlePlay();
          } else {
            handlePause();
          }

          break;
        }

        case "ArrowLeft": {
          event.preventDefault();
          seekTo(audio.currentTime - (event.shiftKey ? 5 : 1));
          break;
        }

        case "ArrowRight": {
          event.preventDefault();
          seekTo(audio.currentTime + (event.shiftKey ? 5 : 1));
          break;
        }

        case "ArrowUp": {
          event.preventDefault();
          setScrollSpeed(clampScrollSpeed(scrollSpeed + 10));
          break;
        }

        case "ArrowDown": {
          event.preventDefault();
          setScrollSpeed(clampScrollSpeed(scrollSpeed - 10));
          break;
        }

        case "Home": {
          event.preventDefault();
          seekTo(0);
          break;
        }

        case "End": {
          event.preventDefault();

          if (Number.isFinite(audio.duration)) {
            seekTo(audio.duration);
          }

          break;
        }

        case "m":
        case "M": {
          handleMuteToggle();
          break;
        }

        case "a":
        case "A": {
          handleSetLoopPoint("start");
          break;
        }

        case "b":
        case "B": {
          handleSetLoopPoint("end");
          break;
        }

        case "c":
        case "C": {
          setLoop(EMPTY_LOOP);
          break;
        }

        default:
          break;
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    chart,
    scrollSpeed,
    muted,
    seekTo,
    handleMuteToggle,
    handleSetLoopPoint,
  ]);

  if (error) {
    return (
      <main className="edit-state">
        <p className="eyebrow">SMX VIEWER</p>
        <h1>{error}</h1>
        <p>Check the edit display ID and try again.</p>
      </main>
    );
  }

  if (!chart) {
    return (
      <main className="edit-state">
        <p className="eyebrow">SMX VIEWER</p>
        <h1>Loading chart...</h1>
      </main>
    );
  }

  const measureBeat = getMeasureBeat(currentBeat);

  return (
    <main className="viewer-page">
      <header className="viewer-header">
        <div>
          <Link className="viewer-home-link" href="/">
            ← Home
          </Link>
          <p className="eyebrow">{chart.displayId} / STATIC PREVIEW</p>
          <h1>{chart.title}</h1>
          {chart.subtitle && <p className="subtitle">{chart.subtitle}</p>}
          <p className="artist">{chart.artist}</p>
        </div>
        <dl className="chart-meta">
          <div>
            <dt>Author</dt>
            <dd>{chart.author}</dd>
          </div>
          <div>
            <dt>Mode</dt>
            <dd>{chart.mode}</dd>
          </div>
          <div>
            <dt>Meter</dt>
            <dd>{chart.meter}</dd>
          </div>
          <div>
            <dt>Tracks</dt>
            <dd>{chart.tracks}</dd>
          </div>
        </dl>
      </header>
      <section
        ref={panelRef}
        className="chart-panel"
        aria-label="Chart player"
      >
        <div className="viewer-controls">
          <button
            type="button"
            className="play-toggle"
            onClick={isPlaying ? handlePause : handlePlay}
          >
            {isPlaying ? "Pause" : "Play"}
          </button>
          <span aria-live="polite">{currentTime.toFixed(2)} s</span>
          <span className="measure-beat-counter" aria-live="polite">
            Measure {measureBeat.measure} · Beat {measureBeat.beatInMeasure}
          </span>
          <button
            type="button"
            onClick={handleDownloadImage}
            disabled={isGeneratingImage}
          >
            {isGeneratingImage ? "Generating…" : "Download chart image"}
          </button>
        </div>
        {playerError && (
          <p className="player-error" role="alert">
            {playerError}
          </p>
        )}
        <div className="timeline-control">
          <div className="timeline-track">
            <input
              aria-label="Seek through chart"
              type="range"
              min="0"
              max={duration}
              step="0.01"
              value={Math.min(currentTime, duration)}
              disabled={!duration}
              onChange={handleSeek}
            />
            <div className="timeline-loop" aria-hidden="true">
              {loopRange && (
                <div
                  style={{
                    left: `${(loopRange.start / duration) * 100}%`,
                    width: `${((loopRange.end - loopRange.start) / duration) * 100}%`,
                  }}
                />
              )}
            </div>
          </div>
          <span aria-live="polite">
            {formatPlaybackTime(currentTime)} / {formatPlaybackTime(duration)}
          </span>
        </div>
        <div className="loop-controls">
          <button type="button" onClick={() => handleSetLoopPoint("start")}>
            Set A
          </button>
          <button type="button" onClick={() => handleSetLoopPoint("end")}>
            Set B
          </button>
          <button
            type="button"
            onClick={() => setLoop(EMPTY_LOOP)}
            disabled={loop.startBeat === null && loop.endBeat === null}
          >
            Clear
          </button>
          <span role="status">
            {loop.startBeat === null && loop.endBeat === null
              ? "Loop a section: set A at its start and B at its end"
              : `${loopRange ? "Looping" : "Loop"} A ${formatLoopPoint(loop.startBeat)} → B ${formatLoopPoint(loop.endBeat)} (measure.beat)`}
          </span>
        </div>
        <p className="keyboard-shortcuts-hint">
          Space play/pause · ←/→ seek (Shift = 5s) · ↑/↓ scroll speed ·
          Home/End · M mute · A/B set loop · C clear loop
        </p>
        <div className="preference-controls">
          <label>
            Volume
            <input
              aria-label="Volume"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={volume}
              onChange={handleVolumeChange}
            />
            <span>{Math.round(volume * 100)}%</span>
          </label>
          <button type="button" onClick={handleMuteToggle}>
            {muted ? "Unmute" : "Mute"}
          </button>
          <label>
            Scroll Speed
            <input
              aria-label="Scroll speed"
              type="range"
              min={MIN_SCROLL_SPEED}
              max={MAX_SCROLL_SPEED}
              step="1"
              value={scrollSpeed}
              onChange={handleScrollSpeedChange}
            />
            <span>{scrollSpeed} px/beat</span>
          </label>
          <label>
            Playback Rate
            <select
              aria-label="Playback rate"
              value={playbackRate}
              onChange={handlePlaybackRateChange}
            >
              {PLAYBACK_RATES.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}x
                </option>
              ))}
            </select>
          </label>
          <button type="button" onClick={handleAssistTickToggle}>
            Assist Tick: {assistTickEnabled ? "On" : "Off"}
          </button>
        </div>
        <details className="advanced-settings">
          <summary>Settings</summary>
          <div className="preference-controls">
            <label>
              Assist Volume
              <input
                aria-label="Assist Tick volume"
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={assistTickVolume}
                onChange={handleAssistTickVolumeChange}
              />
              <span>{Math.round(assistTickVolume * 100)}%</span>
            </label>
            <div className="sync-offset-control">
              <span>Sync Offset</span>
              <button
                type="button"
                onClick={() => handleViewerOffsetChange(viewerOffsetMs - 10)}
              >
                -10 ms
              </button>
              <output>{viewerOffsetMs} ms</output>
              <button
                type="button"
                onClick={() => handleViewerOffsetChange(viewerOffsetMs + 10)}
              >
                +10 ms
              </button>
              <input
                aria-label="Sync offset"
                type="range"
                min="-250"
                max="250"
                step="1"
                value={viewerOffsetMs}
                onChange={(event) =>
                  handleViewerOffsetChange(Number(event.target.value))
                }
              />
              <button
                type="button"
                onClick={() => handleViewerOffsetChange(DEFAULT_VIEWER_OFFSET_MS)}
              >
                Reset
              </button>
            </div>
          </div>
        </details>
        <audio ref={audioRef} src={chart.audioUrl} preload="auto" />
        <ChartCanvas
          chart={chart}
          currentBeat={currentBeat}
          pixelsPerBeat={scrollSpeed}
          loopStartBeat={loop.startBeat}
          loopEndBeat={loop.endBeat}
        />
      </section>
    </main>
  );
}
