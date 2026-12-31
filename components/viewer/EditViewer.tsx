"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";

import ChartCanvas from "@/components/viewer/ChartCanvas";
import PlaytestPanel from "@/components/viewer/PlaytestPanel";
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
  LOOP_LEAD_SECONDS,
  parseStoredLoopLead,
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
import { PlaytestSession, type PlaytestSnapshot } from "@/lib/smx/playtest";
import {
  assignKey,
  formatKeyCode,
  getDefaultKeys,
  getKeysForMode,
  isMappableKey,
  parseStoredKeyMaps,
  type KeyMaps,
} from "@/lib/smx/playtestKeys";
import { getLaneWeights } from "@/lib/smx/rendering";
import { renderStepchartImage } from "@/lib/smx/renderStepchartImage";
import { buildShareUrl } from "@/lib/smx/shareLink";
import { secondsToBeat } from "@/lib/smx/timing";
import type { PlayableSMXChart } from "@/lib/smx/types";

interface EditViewerProps {
  displayId: string;
  startTime?: number;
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

export default function EditViewer({
  displayId,
  startTime = 0,
}: EditViewerProps) {
  const [chart, setChart] = useState<PlayableSMXChart | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentBeat, setCurrentBeat] = useState(14);
  const [loop, setLoop] = useState<LoopPoints>(EMPTY_LOOP);
  const [loopLeadIn, setLoopLeadIn] = useState(0);
  const [loopLeadOut, setLoopLeadOut] = useState(0);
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
  // Playtest mode is on whenever there is a snapshot to show.
  const [playtest, setPlaytest] = useState<PlaytestSnapshot | null>(null);
  const [keyMaps, setKeyMaps] = useState<KeyMaps>({});
  const [mappingLane, setMappingLane] = useState<number | null>(null);
  const [inputOffsetMs, setInputOffsetMs] = useState(DEFAULT_VIEWER_OFFSET_MS);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [isGeneratingImage, setIsGeneratingImage] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [fieldWidth, setFieldWidth] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);
  const pendingStartTimeRef = useRef(startTime);
  const panelRef = useRef<HTMLElement>(null);
  const assistEventsRef = useRef<ReturnType<typeof deriveAssistEvents>>([]);
  const loopRangeRef = useRef<LoopRange | null>(null);
  const previousAudioTimeRef = useRef(0);
  const assistScheduledUntilRef = useRef(0);
  const assistTickEnabledRef = useRef(false);
  const assistTickVolumeRef = useRef(DEFAULT_ASSIST_TICK_VOLUME);
  const assistTickPlayerRef = useRef<AssistTickPlayer | null>(null);
  const viewerOffsetMsRef = useRef(DEFAULT_VIEWER_OFFSET_MS);
  const playtestRef = useRef<PlaytestSession | null>(null);
  const inputOffsetMsRef = useRef(DEFAULT_VIEWER_OFFSET_MS);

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
        setInputOffsetMs(
          parseStoredViewerOffsetMs(
            localStorage.getItem("smx-viewer.inputOffsetMs"),
          ),
        );
        setLoopLeadIn(
          parseStoredLoopLead(localStorage.getItem("smx-viewer.loopLeadIn")),
        );
        setLoopLeadOut(
          parseStoredLoopLead(localStorage.getItem("smx-viewer.loopLeadOut")),
        );
        setKeyMaps(
          parseStoredKeyMaps(localStorage.getItem("smx-viewer.playtestKeys")),
        );
      } catch {
        setVolume(DEFAULT_VOLUME);
        setMuted(false);
        setScrollSpeed(DEFAULT_SCROLL_SPEED);
        setPlaybackRate(DEFAULT_PLAYBACK_RATE);
        setAssistTickEnabled(false);
        setAssistTickVolume(DEFAULT_ASSIST_TICK_VOLUME);
        setViewerOffsetMs(DEFAULT_VIEWER_OFFSET_MS);
        setInputOffsetMs(DEFAULT_VIEWER_OFFSET_MS);
        setLoopLeadIn(0);
        setLoopLeadOut(0);
        setKeyMaps({});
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
      localStorage.setItem("smx-viewer.inputOffsetMs", String(inputOffsetMs));
      localStorage.setItem("smx-viewer.playtestKeys", JSON.stringify(keyMaps));
      localStorage.setItem("smx-viewer.loopLeadIn", String(loopLeadIn));
      localStorage.setItem("smx-viewer.loopLeadOut", String(loopLeadOut));
    } catch {
      // Browser storage can be unavailable; in-memory preferences still work.
    }
  }, [
    assistTickEnabled,
    assistTickVolume,
    inputOffsetMs,
    keyMaps,
    loopLeadIn,
    loopLeadOut,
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

  useEffect(() => {
    inputOffsetMsRef.current = inputOffsetMs;
  }, [inputOffsetMs]);

  const publishPlaytest = useCallback(() => {
    const snapshot = playtestRef.current?.takeSnapshot();

    if (snapshot) {
      setPlaytest(snapshot);
    }
  }, []);

  const loopRange = useMemo(
    () =>
      chart
        ? getLoopRange(loop, chart.timing, duration, loopLeadIn, loopLeadOut)
        : null,
    [chart, duration, loop, loopLeadIn, loopLeadOut],
  );

  useEffect(() => {
    loopRangeRef.current = loopRange;
    playtestRef.current?.setRange(loopRange);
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
      playtestRef.current?.startNextPass();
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

      if (playtestRef.current && !audio.seeking) {
        playtestRef.current.advance(
          time - (inputOffsetMsRef.current / 1000) * audio.playbackRate,
          audio.playbackRate,
        );
        publishPlaytest();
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
        playtestRef.current?.startNextPass();
        void audio.play().catch(handlePause);
        return;
      }

      playtestRef.current?.finish();
      publishPlaytest();

      handlePause();
    };

    const updateDuration = () => {
      const nextDuration = Number.isFinite(audio.duration) ? audio.duration : 0;

      setDuration(nextDuration);

      // Jump to a linked moment once, as soon as the song can be seeked.
      if (nextDuration > 0 && pendingStartTimeRef.current > 0) {
        if (pendingStartTimeRef.current < nextDuration) {
          audio.currentTime = pendingStartTimeRef.current;
        }

        pendingStartTimeRef.current = 0;
      }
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
  }, [chart, publishPlaytest]);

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
      playtestRef.current?.reset(nextTime);
      publishPlaytest();
      setCurrentTime(audio.currentTime);
      setCurrentBeat(
        secondsToBeat(
          applyViewerOffset(audio.currentTime, viewerOffsetMs),
          chart.timing,
        ),
      );
    },
    [chart, publishPlaytest, viewerOffsetMs],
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

  useEffect(() => {
    if (!isExpanded) {
      return;
    }

    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsExpanded(false);
      }
    };

    root.style.overflow = "hidden";
    window.addEventListener("keydown", handleEscape);

    return () => {
      root.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isExpanded]);

  const handleCopyLink = async () => {
    if (!chart) {
      return;
    }

    const url = buildShareUrl(
      window.location.origin,
      chart.displayId,
      audioRef.current?.currentTime ?? 0,
    );

    setPlayerError(null);

    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
    } catch {
      setPlayerError(`The link could not be copied. Here it is: ${url}`);
    }
  };

  useEffect(() => {
    if (!linkCopied) {
      return;
    }

    const timer = setTimeout(() => setLinkCopied(false), 2000);

    return () => clearTimeout(timer);
  }, [linkCopied]);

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

  const handlePlaytestToggle = () => {
    setMappingLane(null);

    if (playtest || !chart) {
      playtestRef.current = null;
      setPlaytest(null);
      return;
    }

    const session = new PlaytestSession(
      chart.notes,
      chart.timing,
      audioRef.current?.currentTime ?? 0,
    );

    session.setRange(loopRange);
    playtestRef.current = session;
    setPlaytest(session.getSnapshot());
  };

  const playtestEnabled = playtest !== null;
  const playtestKeys = useMemo(
    () => (chart ? getKeysForMode(keyMaps, chart.mode, chart.tracks) : []),
    [chart, keyMaps],
  );

  // Runs in the capture phase so lane keys win over the player shortcuts.
  useEffect(() => {
    if (!playtestEnabled || !chart) {
      return;
    }

    const handleLaneKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      const claimKey = () => {
        event.preventDefault();
        event.stopImmediatePropagation();
      };

      if (mappingLane !== null) {
        claimKey();

        if (event.repeat) {
          return;
        }

        if (event.code === "Escape") {
          setMappingLane(null);
        } else if (isMappableKey(event.code)) {
          setKeyMaps((current) => ({
            ...current,
            [chart.mode]: assignKey(
              getKeysForMode(current, chart.mode, chart.tracks),
              mappingLane,
              event.code,
            ),
          }));
          setMappingLane(null);
        }

        return;
      }

      const lane = playtestKeys.indexOf(event.code);
      const session = playtestRef.current;
      const audio = audioRef.current;

      // Keys that operate a control still do so when it was reached by tabbing.
      const isControlKey =
        event.target instanceof HTMLElement &&
        event.target.matches("a, button, input, select, summary") &&
        /^(Space|Enter|Arrow)/.test(event.code);

      if (lane === -1 || !session || !audio || isControlKey) {
        return;
      }

      claimKey();

      if (event.repeat) {
        return;
      }

      if (audio.paused || audio.seeking) {
        session.setHeld(lane, true);
      } else {
        const rate = audio.playbackRate;
        // The event can wait behind a frame of drawing; judge when it happened.
        const queuedMs = Math.min(
          Math.max(performance.now() - event.timeStamp, 0),
          100,
        );

        session.press(
          lane,
          audio.currentTime -
            ((queuedMs + inputOffsetMsRef.current) / 1000) * rate,
          rate,
        );
      }

      publishPlaytest();
    };

    const handleLaneKeyUp = (event: KeyboardEvent) => {
      const lane = playtestKeys.indexOf(event.code);

      if (lane !== -1) {
        playtestRef.current?.setHeld(lane, false);
        publishPlaytest();
      }
    };

    const releaseLanes = () => {
      playtestRef.current?.releaseAll();
      publishPlaytest();
    };

    window.addEventListener("keydown", handleLaneKeyDown, true);
    window.addEventListener("keyup", handleLaneKeyUp, true);
    window.addEventListener("blur", releaseLanes);

    return () => {
      window.removeEventListener("keydown", handleLaneKeyDown, true);
      window.removeEventListener("keyup", handleLaneKeyUp, true);
      window.removeEventListener("blur", releaseLanes);
    };
  }, [chart, mappingLane, playtestEnabled, playtestKeys, publishPlaytest]);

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
        [" ", "m", "a", "b", "c", "f"].includes(event.key.toLowerCase());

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

        case "f":
        case "F": {
          setIsExpanded((current) => !current);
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
  // Moves up beside the playback buttons in the expanded view.
  const scrollSpeedControl = (
    <label className="scroll-speed-control">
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
      <span>{Math.round((scrollSpeed / DEFAULT_SCROLL_SPEED) * 100)}%</span>
    </label>
  );

  return (
    <main className="viewer-page">
      <header className="viewer-header" inert={isExpanded}>
        <div>
          <Link className="viewer-home-link" href="/">
            ← Home
          </Link>
          <p className="eyebrow">EDIT {chart.displayId}</p>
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
        className={isExpanded ? "chart-panel is-expanded" : "chart-panel"}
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
          <span>{currentTime.toFixed(2)} s</span>
          <span className="measure-beat-counter">
            Measure {measureBeat.measure} · Beat {measureBeat.beatInMeasure}
          </span>
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            aria-pressed={isExpanded}
          >
            {isExpanded ? "Exit (Esc)" : "Expand"}
          </button>
          {isExpanded && scrollSpeedControl}
          <button
            type="button"
            className="viewer-extra"
            onClick={handleCopyLink}
            title="Copy a link to this moment in the chart"
          >
            {linkCopied ? "Link copied" : "Copy link"}
          </button>
          <button
            type="button"
            className="viewer-extra"
            onClick={handleDownloadImage}
            disabled={isGeneratingImage}
          >
            {isGeneratingImage ? "Generating…" : "Download image"}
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
              {loopRange &&
                [
                  [loopRange.start, loopRange.end],
                  [loopRange.sectionStart, loopRange.sectionEnd],
                ].map(([start, end], index) => (
                  <div
                    key={index}
                    className={index === 0 ? "timeline-loop-lead" : undefined}
                    style={{
                      left: `${(start / duration) * 100}%`,
                      width: `${((end - start) / duration) * 100}%`,
                    }}
                  />
                ))}
            </div>
          </div>
          <span>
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
              ? "Loop: set A, then B"
              : `${loopRange ? "Looping" : "Loop"} A ${formatLoopPoint(loop.startBeat)} → B ${formatLoopPoint(loop.endBeat)} (measure.beat)`}
          </span>
          {(loop.startBeat !== null || loop.endBeat !== null) &&
            (
              [
                ["Lead-in", loopLeadIn, setLoopLeadIn, "before A"],
                ["Lead-out", loopLeadOut, setLoopLeadOut, "after B"],
              ] as const
            ).map(([label, value, setValue, position]) => (
              <label key={label} title={`Song time to play ${position}`}>
                {label}
                <select
                  value={value}
                  onChange={(event) =>
                    setValue(parseStoredLoopLead(event.target.value))
                  }
                >
                  {LOOP_LEAD_SECONDS.map((seconds) => (
                    <option key={seconds} value={seconds}>
                      {seconds} s
                    </option>
                  ))}
                </select>
              </label>
            ))}
        </div>
        <p className="keyboard-shortcuts-hint">
          Space play/pause · ←/→ seek (Shift = 5s) · ↑/↓ scroll speed ·
          Home/End · M mute · A/B set loop · C clear loop ·
          F expand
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
          {!isExpanded && scrollSpeedControl}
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
          <button
            type="button"
            onClick={handlePlaytestToggle}
            aria-pressed={playtestEnabled}
          >
            Playtest: {playtestEnabled ? "On" : "Off"}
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
        {playtest && (
          <>
            <PlaytestPanel
              snapshot={playtest}
              isMapping={mappingLane !== null}
              inputOffsetMs={inputOffsetMs}
              onInputOffsetChange={(offsetMs) =>
                setInputOffsetMs(clampViewerOffsetMs(offsetMs))
              }
              onResetKeys={() => {
                setMappingLane(null);
                setKeyMaps((current) => ({
                  ...current,
                  [chart.mode]: getDefaultKeys(chart.tracks),
                }));
              }}
            />
            <div
              className="playtest-lanes"
              style={{
                gridTemplateColumns: getLaneWeights(chart.tracks)
                  .map((weight) => `minmax(0, ${weight}fr)`)
                  .join(" "),
                width: fieldWidth,
              }}
            >
              {playtestKeys.map((code, lane) => (
                <button
                  key={lane}
                  type="button"
                  aria-label={`Lane ${lane + 1} key: ${formatKeyCode(code)}. Change key`}
                  aria-pressed={mappingLane === lane}
                  onClick={() =>
                    setMappingLane(mappingLane === lane ? null : lane)
                  }
                >
                  {mappingLane === lane ? "…" : formatKeyCode(code)}
                </button>
              ))}
            </div>
          </>
        )}
        <audio ref={audioRef} src={chart.audioUrl} preload="auto" />
        <ChartCanvas
          chart={chart}
          currentBeat={currentBeat}
          scrollSpeed={scrollSpeed}
          onFieldWidthChange={setFieldWidth}
          onClick={isPlaying ? handlePause : handlePlay}
          loopStartBeat={loop.startBeat}
          loopEndBeat={loop.endBeat}
          playtest={playtest}
        />
      </section>
    </main>
  );
}
