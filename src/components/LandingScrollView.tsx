import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sparkles,
  VolumeX,
  X,
} from 'lucide-react';
import { FORSE_APP_VERSION } from '@shared/registry';

export interface LandingSceneSpec {
  id: number;
  slug: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  still: string;
  clip4s: string;
  clip6s: string;
  transitionOut?: string;
  durationSec: number;
  transitionSec: number;
  focalDesktop: string;
  focalMobile: string;
  chips: string[];
}

/**
 * Exact 30.0s cinematic timeline (4s/6s cuts + 2s transitions, <= 30s total):
 * Scene 1 (4s) + T1->2 (2s) + Scene 2 (4s) + T2->3 (2s) + Scene 3 (4s)
 * + T3->4 (2s) + Scene 4 (4s) + T4->5 (2s) + Scene 5 (6s glow3) = 30.0s.
 * Optional 2s rewind (Scene 5 -> Scene 1) when Loop/Rewind is triggered.
 */
export const LANDING_SCENES: LandingSceneSpec[] = [
  {
    id: 1,
    slug: 'cubicles',
    eyebrow: 'SCENE 01 · THE PROBLEM',
    title: 'Paid in full. Three-way match passed.',
    subtitle:
      'A €1.25m advance at risk cleared routine approvals while teams worked in silos. Sampling checks paperwork — not the full transaction trail.',
    still: '/landing/scene1-cubicles.webp',
    clip4s: '/landing/clips/scene1-4s.mp4',
    clip6s: '/landing/clips/scene1-6s.mp4',
    transitionOut: '/landing/clips/transition1-2.mp4',
    durationSec: 4,
    transitionSec: 2,
    focalDesktop: '50% 45%',
    focalMobile: '52% 42%',
    chips: ['€1.25m advance at risk', 'Routine three-way match', 'Siloed review'],
  },
  {
    id: 2,
    slug: 'boardroom-investigation',
    eyebrow: 'SCENE 02 · ROOT CAUSE INVESTIGATION',
    title: 'Materiality said nothing. The trail did.',
    subtitle:
      'Hidden IBAN diversions, split approvals, and undocumented advances surface only when every ledger line, vendor change, and payment is traced to primary evidence.',
    still: '/landing/scene2-boardroom-investigation.webp',
    clip4s: '/landing/clips/scene2-4s.mp4',
    clip6s: '/landing/clips/scene2-6s.mp4',
    transitionOut: '/landing/clips/transition2-3.mp4',
    durationSec: 4,
    transitionSec: 2,
    focalDesktop: '50% 42%',
    focalMobile: '50% 38%',
    chips: ['Fraud has no materiality threshold', 'IBAN & SoD trail', 'Root cause exposed'],
  },
  {
    id: 3,
    slug: 'warroom-analysis',
    eyebrow: 'SCENE 03 · AUTONOMOUS WAR ROOM',
    title: '71 bots. 18 groups. Zero people in the loop.',
    subtitle:
      'The AI audit team that checks itself — powered by Gemini runtime. Independent blind reviewers re-derive every finding from primary rows and auto-reject uncited claims.',
    still: '/landing/scene3-warroom.webp',
    clip4s: '/landing/clips/scene3-4s.mp4',
    clip6s: '/landing/clips/scene3-6s.mp4',
    transitionOut: '/landing/clips/transition3-4.mp4',
    durationSec: 4,
    transitionSec: 2,
    focalDesktop: '50% 50%',
    focalMobile: '50% 50%',
    chips: ['71 bots', '18 groups', 'Gemini runtime', 'Blind reviewer isolation'],
  },
  {
    id: 4,
    slug: 'boardroom-signing',
    eyebrow: 'SCENE 04 · HUMAN SIGN-OFF GATE',
    title: 'Cited, blind-checked, and human-sealed.',
    subtitle:
      'Every finding links to its verifiable source document. Leadership reviews the single human gate, records rationale, and signs off with complete assurance.',
    still: '/landing/scene4-boardroom-signing.webp',
    clip4s: '/landing/clips/scene4-4s.mp4',
    clip6s: '/landing/clips/scene4-6s.mp4',
    transitionOut: '/landing/clips/transition4-5.mp4',
    durationSec: 4,
    transitionSec: 2,
    focalDesktop: '50% 42%',
    focalMobile: '50% 38%',
    chips: ['Single Human Gate', '€1.25m advance at risk', 'Verifiable citations'],
  },
  {
    id: 5,
    slug: 'warroom-menu',
    eyebrow: `FORSE ${FORSE_APP_VERSION} · GEMINI RUNTIME`,
    title: 'Forse',
    subtitle: 'Assurance, re-assured — The AI audit team that checks itself.',
    still: '/landing/scene5-warroom-menu.webp',
    clip4s: '/landing/clips/scene5-4s.mp4',
    clip6s: '/landing/clips/scene5-6s-glow3.mp4',
    durationSec: 6,
    transitionSec: 0,
    focalDesktop: '50% 50%',
    focalMobile: '50% 50%',
    chips: ['71 bots', '18 groups', '€1.25m advance at risk', 'Gemini runtime'],
  },
];

export const LANDING_REWIND_CLIP = '/landing/clips/rewind-2s.mp4';
export const LANDING_LOGO_SRC = '/landing/forse-logo.webp';
export const LANDING_TOTAL_DURATION_SEC = LANDING_SCENES.reduce(
  (sum, s) => sum + s.durationSec + s.transitionSec,
  0,
); // 30s exact

interface TimelineSegment {
  index: number;
  kind: 'scene' | 'transition';
  sceneIndex: number;
  nextSceneIndex?: number;
  startSec: number;
  endSec: number;
  durationSec: number;
  clipSrc: string;
  posterSrc: string;
}

function buildTimelineSegments(): TimelineSegment[] {
  const segs: TimelineSegment[] = [];
  let cursor = 0;
  LANDING_SCENES.forEach((sc, idx) => {
    const clipSrc = sc.id === 5 ? sc.clip6s : sc.clip4s;
    segs.push({
      index: segs.length,
      kind: 'scene',
      sceneIndex: idx,
      startSec: cursor,
      endSec: cursor + sc.durationSec,
      durationSec: sc.durationSec,
      clipSrc,
      posterSrc: sc.still,
    });
    cursor += sc.durationSec;
    if (sc.transitionOut && sc.transitionSec > 0 && idx < LANDING_SCENES.length - 1) {
      segs.push({
        index: segs.length,
        kind: 'transition',
        sceneIndex: idx,
        nextSceneIndex: idx + 1,
        startSec: cursor,
        endSec: cursor + sc.transitionSec,
        durationSec: sc.transitionSec,
        clipSrc: sc.transitionOut,
        posterSrc: LANDING_SCENES[idx + 1].still,
      });
      cursor += sc.transitionSec;
    }
  });
  return segs;
}

const TIMELINE_SEGMENTS = buildTimelineSegments();

const ALL_PRELOAD_CLIPS: string[] = [
  ...TIMELINE_SEGMENTS.map((s) => s.clipSrc),
  LANDING_REWIND_CLIP,
];

const ALL_PRELOAD_STILLS: string[] = [
  LANDING_LOGO_SRC,
  ...LANDING_SCENES.map((s) => s.still),
];

const TOTAL_PRELOAD_ITEMS = ALL_PRELOAD_CLIPS.length + ALL_PRELOAD_STILLS.length;

export interface LandingScrollViewProps {
  useLiveWarRoom: boolean;
  isReturningUser: boolean;
  activeEngagementName?: string;
  onEnterWorkspace: () => void;
  onOpenEngagements: () => void;
  onSkip: () => void;
}

export const LandingScrollView: React.FC<LandingScrollViewProps> = ({
  useLiveWarRoom,
  isReturningUser,
  activeEngagementName,
  onEnterWorkspace,
  onOpenEngagements,
  onSkip,
}) => {
  const [osReducedMotion, setOsReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  // Static stills mode is user-toggleable; videos play by default when cinematics are enabled
  const [staticStillsMode, setStaticStillsMode] = useState<boolean>(false);
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  // In-memory asset preloader state
  const [assetsReady, setAssetsReady] = useState<boolean>(false);
  const [loadedCount, setLoadedCount] = useState<number>(0);
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const blobUrlsRef = useRef<Record<string, string>>({});

  // Playback & narrative state (narrative HIDDEN by default until user clicks Story button)
  const [segmentIndex, setSegmentIndex] = useState<number>(0);
  const [segmentElapsedSec, setSegmentElapsedSec] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [loopEnabled, setLoopEnabled] = useState<boolean>(false);
  const [rewinding, setRewinding] = useState<boolean>(false);
  const [showStoryOverlay, setShowStoryOverlay] = useState<boolean>(false);
  const [morphingToWarRoom, setMorphingToWarRoom] = useState<boolean>(false);
  const [failedVideos, setFailedVideos] = useState<Record<string, boolean>>({});

  // Double-buffered video refs (0 and 1) for zero-flicker scene -> transition -> scene handoff
  const [activeSlot, setActiveSlot] = useState<0 | 1>(0);
  const videoRef0 = useRef<HTMLVideoElement | null>(null);
  const videoRef1 = useRef<HTMLVideoElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticScrollRef = useRef<boolean>(false);
  const morphTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMq = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    mq?.addEventListener?.('change', onMq);

    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => {
      mq?.removeEventListener?.('change', onMq);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Preload ALL stills + ALL 10 video clips into browser memory (Blob URLs) before starting cinematics
  useEffect(() => {
    let cancelled = false;
    let completed = 0;
    const createdUrls: Record<string, string> = {};

    const bump = () => {
      completed += 1;
      if (!cancelled) setLoadedCount(completed);
    };

    const preloadImage = (url: string) =>
      new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          bump();
          resolve();
        };
        img.onerror = () => {
          bump();
          resolve();
        };
        img.src = url;
      });

    const preloadVideo = async (url: string) => {
      try {
        const res = await fetch(url, { cache: 'force-cache' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (cancelled) return;
        createdUrls[url] = URL.createObjectURL(blob);
      } catch {
        // Keep direct URL fallback if fetch fails
      } finally {
        bump();
      }
    };

    void (async () => {
      await Promise.all([
        ...ALL_PRELOAD_STILLS.map((u) => preloadImage(u)),
        ...ALL_PRELOAD_CLIPS.map((u) => preloadVideo(u)),
      ]);
      if (cancelled) {
        Object.values(createdUrls).forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      blobUrlsRef.current = createdUrls;
      setBlobUrls(createdUrls);
      setAssetsReady(true);
    })();

    return () => {
      cancelled = true;
      if (morphTimerRef.current) window.clearTimeout(morphTimerRef.current);
      Object.values(blobUrlsRef.current).forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const activeSegment = TIMELINE_SEGMENTS[Math.min(segmentIndex, TIMELINE_SEGMENTS.length - 1)];
  const nextSegment =
    segmentIndex + 1 < TIMELINE_SEGMENTS.length ? TIMELINE_SEGMENTS[segmentIndex + 1] : null;
  const activeSceneIndex =
    activeSegment.kind === 'transition' && activeSegment.nextSceneIndex !== undefined
      ? activeSegment.nextSceneIndex
      : activeSegment.sceneIndex;
  const activeScene = LANDING_SCENES[activeSceneIndex];

  const resolveMediaUrl = useCallback(
    (src: string) => blobUrls[src] ?? src,
    [blobUrls],
  );

  // Smoothly morph directly into the War Room interface (with last-run session already selected underneath)
  const triggerMorphIntoWarRoom = useCallback(
    (target: 'warroom' | 'engagements' = 'warroom') => {
      if (morphingToWarRoom) return;
      setIsPlaying(false);
      setMorphingToWarRoom(true);
      morphTimerRef.current = window.setTimeout(() => {
        if (target === 'engagements') {
          onOpenEngagements();
        } else {
          onEnterWorkspace();
        }
      }, 950);
    },
    [morphingToWarRoom, onEnterWorkspace, onOpenEngagements],
  );

  const triggerRewind = useCallback(() => {
    if (staticStillsMode) {
      setRewinding(false);
      setSegmentIndex(0);
      setSegmentElapsedSec(0);
      setIsPlaying(true);
      return;
    }
    setRewinding(true);
    setSegmentElapsedSec(0);
    setActiveSlot((s) => (s === 0 ? 1 : 0));
  }, [staticStillsMode]);

  // Advance seamlessly from current segment to next segment (Scene 1 -> Transition 1-2 -> Scene 2 -> ... -> Scene 5 -> Morph)
  const advanceSegment = useCallback(() => {
    if (rewinding) {
      setRewinding(false);
      setSegmentIndex(0);
      setSegmentElapsedSec(0);
      setActiveSlot((s) => (s === 0 ? 1 : 0));
      setIsPlaying(true);
      return;
    }
    if (segmentIndex + 1 < TIMELINE_SEGMENTS.length) {
      setSegmentIndex((i) => i + 1);
      setSegmentElapsedSec(0);
      setActiveSlot((s) => (s === 0 ? 1 : 0));
    } else if (loopEnabled) {
      triggerRewind();
    } else {
      // End of Scene 5 -> smoothly morph directly into the living War Room!
      triggerMorphIntoWarRoom('warroom');
    }
  }, [rewinding, segmentIndex, loopEnabled, triggerRewind, triggerMorphIntoWarRoom]);

  // Active clip URL & fallback check
  const activeClipRaw = rewinding ? LANDING_REWIND_CLIP : activeSegment.clipSrc;
  const activeClipUrl = resolveMediaUrl(activeClipRaw);
  const nextClipRaw = rewinding
    ? TIMELINE_SEGMENTS[0].clipSrc
    : nextSegment?.clipSrc ?? LANDING_REWIND_CLIP;
  const nextClipUrl = resolveMediaUrl(nextClipRaw);
  const activePosterSrc = rewinding ? LANDING_SCENES[4].still : activeSegment.posterSrc;
  const showVideo = assetsReady && !staticStillsMode && !failedVideos[activeClipRaw];

  // Drive active <video> play/pause + sync next clip into standby video slot
  useEffect(() => {
    if (!assetsReady || !showVideo || morphingToWarRoom) return;
    const activeEl = activeSlot === 0 ? videoRef0.current : videoRef1.current;
    const standbyEl = activeSlot === 0 ? videoRef1.current : videoRef0.current;

    if (standbyEl) {
      standbyEl.muted = true;
      standbyEl.defaultMuted = true;
      if (standbyEl.src !== nextClipUrl) {
        standbyEl.src = nextClipUrl;
        standbyEl.load();
      }
      standbyEl.pause();
    }

    if (activeEl) {
      activeEl.muted = true;
      activeEl.defaultMuted = true;
      if (activeEl.src !== activeClipUrl) {
        activeEl.src = activeClipUrl;
        activeEl.load();
      }
      if (isPlaying) {
        const p = activeEl.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            setFailedVideos((prev) => ({ ...prev, [activeClipRaw]: true }));
          });
        }
      } else {
        activeEl.pause();
      }
    }
  }, [
    assetsReady,
    showVideo,
    activeSlot,
    activeClipUrl,
    activeClipRaw,
    nextClipUrl,
    isPlaying,
    morphingToWarRoom,
  ]);

  // Smooth progress timer: synced to real video.currentTime when playing video, or wall clock in static-stills mode
  useEffect(() => {
    if (!assetsReady || !isPlaying || morphingToWarRoom) return;
    const id = window.setInterval(() => {
      if (showVideo) {
        const activeEl = activeSlot === 0 ? videoRef0.current : videoRef1.current;
        if (activeEl && !Number.isNaN(activeEl.currentTime)) {
          setSegmentElapsedSec(activeEl.currentTime);
        }
      } else {
        const maxDur = rewinding ? 2 : activeSegment.durationSec;
        setSegmentElapsedSec((prev) => {
          const next = +(prev + 0.1).toFixed(2);
          if (next >= maxDur) {
            advanceSegment();
            return 0;
          }
          return next;
        });
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [
    assetsReady,
    isPlaying,
    morphingToWarRoom,
    showVideo,
    activeSlot,
    rewinding,
    activeSegment.durationSec,
    advanceSegment,
  ]);

  const totalElapsedSec = useMemo(() => {
    if (rewinding) return LANDING_TOTAL_DURATION_SEC;
    return Math.min(
      LANDING_TOTAL_DURATION_SEC,
      +(activeSegment.startSec + Math.min(activeSegment.durationSec, segmentElapsedSec)).toFixed(2),
    );
  }, [rewinding, activeSegment, segmentElapsedSec]);

  // Sync scroll track gently with playback
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !assetsReady || !isPlaying) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const targetTop = (totalElapsedSec / LANDING_TOTAL_DURATION_SEC) * maxScroll;
    if (Math.abs(el.scrollTop - targetTop) > 16) {
      isProgrammaticScrollRef.current = true;
      el.scrollTop = targetTop;
      window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 60);
    }
  }, [totalElapsedSec, assetsReady, isPlaying]);

  // Jump to a scene — if stepping forward by 1 scene, play the connecting transition video first!
  const jumpToScene = useCallback(
    (targetSceneIdx: number) => {
      const clamped = Math.max(0, Math.min(LANDING_SCENES.length - 1, targetSceneIdx));
      setRewinding(false);
      // Stepping forward from scene N to N+1 plays transition N->N+1 seamlessly
      if (
        !staticStillsMode &&
        activeSegment.kind === 'scene' &&
        clamped === activeSegment.sceneIndex + 1
      ) {
        const transSeg = TIMELINE_SEGMENTS.find(
          (s) => s.kind === 'transition' && s.sceneIndex === activeSegment.sceneIndex,
        );
        if (transSeg) {
          setSegmentIndex(transSeg.index);
          setSegmentElapsedSec(0);
          setActiveSlot((s) => (s === 0 ? 1 : 0));
          setIsPlaying(true);
          return;
        }
      }
      const targetSeg = TIMELINE_SEGMENTS.find(
        (s) => s.kind === 'scene' && s.sceneIndex === clamped,
      );
      if (!targetSeg) return;
      setSegmentIndex(targetSeg.index);
      setSegmentElapsedSec(0);
      setActiveSlot((s) => (s === 0 ? 1 : 0));
      setIsPlaying(true);
    },
    [activeSegment, staticStillsMode],
  );

  // User scroll drives scene progression
  const handleScroll = useCallback(() => {
    if (isProgrammaticScrollRef.current || rewinding || !assetsReady || morphingToWarRoom) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
    const targetSec = ratio * LANDING_TOTAL_DURATION_SEC;
    const matchingIdx = TIMELINE_SEGMENTS.findIndex(
      (s) => targetSec >= s.startSec && targetSec < s.endSec,
    );
    const resolvedIdx = matchingIdx >= 0 ? matchingIdx : TIMELINE_SEGMENTS.length - 1;
    if (resolvedIdx !== segmentIndex) {
      setSegmentIndex(resolvedIdx);
      setSegmentElapsedSec(0);
      setActiveSlot((s) => (s === 0 ? 1 : 0));
      setIsPlaying(true);
    }
  }, [rewinding, assetsReady, morphingToWarRoom, segmentIndex]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        if (showStoryOverlay) {
          setShowStoryOverlay(false);
        } else {
          onSkip();
        }
      } else if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        jumpToScene(activeSceneIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        jumpToScene(activeSceneIndex - 1);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSceneIndex, jumpToScene, onSkip, showStoryOverlay]);

  const progressPct = Math.min(100, Math.max(0, (totalElapsedSec / LANDING_TOTAL_DURATION_SEC) * 100));
  const preloadPct = Math.min(100, Math.round((loadedCount / TOTAL_PRELOAD_ITEMS) * 100));
  const focalPosition = isMobile ? activeScene.focalMobile : activeScene.focalDesktop;
  const primaryCtaLabel = isReturningUser
    ? `Enter ${activeEngagementName ? activeEngagementName.replace(/\s+v\d+$/i, '') : 'Last Session'}`
    : `Enter Seeded Fraud Engagement (${useLiveWarRoom ? 'Live War Room' : 'War Room'})`;

  return (
    <div
      data-testid="startup-landing-intro"
      data-morphing={morphingToWarRoom ? 'true' : 'false'}
      data-assets-ready={assetsReady ? 'true' : 'false'}
      role="region"
      aria-label="Forse cinematic introduction"
      className="fixed inset-0 z-[120] bg-[#07111f] text-[#e8eef7] overflow-hidden select-none"
      style={{
        transition: 'opacity 0.95s cubic-bezier(0.22, 1, 0.36, 1), transform 0.95s cubic-bezier(0.22, 1, 0.36, 1), filter 0.95s ease',
        opacity: morphingToWarRoom ? 0 : 1,
        transform: morphingToWarRoom ? 'scale(1.045)' : 'scale(1)',
        filter: morphingToWarRoom ? 'blur(8px) brightness(1.18)' : 'none',
        pointerEvents: morphingToWarRoom ? 'none' : 'auto',
      }}
    >
      {/* PHASE 1: IN-MEMORY ASSET PRELOADER SCREEN (Forse logo loading until all assets are in memory) */}
      {!assetsReady && (
        <div
          data-testid="landing-preloader"
          className="absolute inset-0 z-50 bg-[#07111f] flex flex-col items-center justify-center p-6 text-center space-y-6"
        >
          <button
            type="button"
            data-testid="landing-skip-btn"
            onClick={onSkip}
            className="absolute top-5 right-6 inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/60 bg-[#0d1b30]/90 hover:bg-[#c9a227] hover:text-[#07111f] px-3.5 py-1.5 text-[12px] font-bold text-[#e8eef7] transition"
          >
            <SkipForward className="w-3.5 h-3.5" />
            Skip Intro
          </button>

          <div className="relative flex items-center justify-center">
            <div className="absolute w-36 h-36 rounded-full border border-[#c9a227]/35 animate-ping opacity-30" />
            <div className="absolute w-32 h-32 rounded-full border-2 border-[#c9a227]/50 border-t-[#c9a227] animate-spin" />
            <img
              src={LANDING_LOGO_SRC}
              alt="Forse"
              className="w-24 h-24 object-contain drop-shadow-[0_0_26px_rgba(201,162,39,0.65)]"
            />
          </div>

          <div className="space-y-2 max-w-sm w-full">
            <div className="font-serif text-2xl font-bold tracking-wide text-[#e8eef7]">
              Forse
            </div>
            <div className="font-mono text-[12px] tracking-[0.16em] text-[#c9a227]">
              ASSURANCE, RE-ASSURED · {FORSE_APP_VERSION}
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#e8eef7]/15 overflow-hidden mt-3">
              <div
                className="h-full bg-[#c9a227] transition-all duration-150"
                style={{ width: `${preloadPct}%` }}
              />
            </div>
            <div className="font-mono text-[12px] text-[#93a4bb]">
              Loading cinematic assets into memory… {loadedCount}/{TOTAL_PRELOAD_ITEMS} ({preloadPct}%)
            </div>
          </div>
        </div>
      )}

      {/* PHASE 2: FULL-BLEED CINEMATIC SCROLLABLE STORY TRACK */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        data-testid="landing-scroll-track"
        className="h-[100dvh] w-full overflow-y-auto scroll-smooth"
        style={{ scrollSnapType: 'y proximity' }}
      >
        <div className="sticky top-0 left-0 h-[100dvh] w-full overflow-hidden bg-[#07111f]">
          {/* POSTER STILL BASE LAYER (always present underneath for zero CLS & fallback) */}
          <img
            src={activePosterSrc}
            alt={`Forse Scene ${activeScene.id}: ${activeScene.title}`}
            data-testid={`landing-still-scene-${activeScene.id}`}
            className="absolute inset-0 w-full h-full object-cover"
            style={{ objectPosition: focalPosition }}
            loading="eager"
            decoding="async"
          />

          {/* DOUBLE-BUFFERED IN-MEMORY MUTED VIDEO PLAYERS (zero gap between scenes & transitions) */}
          {assetsReady && !staticStillsMode && (
            <>
              <video
                ref={videoRef0}
                poster={activePosterSrc}
                muted
                playsInline
                preload="auto"
                data-testid={activeSlot === 0 ? 'landing-active-video' : 'landing-standby-video'}
                data-segment-kind={activeSlot === 0 ? (rewinding ? 'rewind' : activeSegment.kind) : 'standby'}
                onEnded={() => {
                  if (activeSlot === 0) advanceSegment();
                }}
                onError={() => {
                  if (activeSlot === 0) {
                    setFailedVideos((prev) => ({ ...prev, [activeClipRaw]: true }));
                  }
                }}
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                  activeSlot === 0 && !failedVideos[activeClipRaw] ? 'opacity-100 z-[2]' : 'opacity-0 z-[1] pointer-events-none'
                }`}
                style={{ objectPosition: focalPosition }}
              />
              <video
                ref={videoRef1}
                poster={activePosterSrc}
                muted
                playsInline
                preload="auto"
                data-testid={activeSlot === 1 ? 'landing-active-video' : 'landing-standby-video'}
                data-segment-kind={activeSlot === 1 ? (rewinding ? 'rewind' : activeSegment.kind) : 'standby'}
                onEnded={() => {
                  if (activeSlot === 1) advanceSegment();
                }}
                onError={() => {
                  if (activeSlot === 1) {
                    setFailedVideos((prev) => ({ ...prev, [activeClipRaw]: true }));
                  }
                }}
                className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                  activeSlot === 1 && !failedVideos[activeClipRaw] ? 'opacity-100 z-[2]' : 'opacity-0 z-[1] pointer-events-none'
                }`}
                style={{ objectPosition: focalPosition }}
              />
            </>
          )}

          {/* SUBTLE EDGE VIGNETTE ONLY (keeps full cinematic video unobstructed) */}
          <div
            aria-hidden="true"
            className="absolute inset-0 z-[3] pointer-events-none"
            style={{
              background: showStoryOverlay
                ? 'radial-gradient(ellipse at 50% 45%, rgba(7,17,31,0.45) 0%, rgba(4,10,20,0.88) 100%)'
                : 'linear-gradient(180deg, rgba(7,17,31,0.58) 0%, rgba(7,17,31,0) 20%, rgba(7,17,31,0) 78%, rgba(4,10,20,0.84) 100%)',
            }}
          />

          {/* TOP HUD BAR: BRAND + STORY BUTTON + SKIP BUTTON */}
          <header className="relative z-20 flex items-center justify-between gap-2 px-4 sm:px-8 pt-4 sm:pt-5">
            <div className="flex items-center gap-3">
              <img
                src={LANDING_LOGO_SRC}
                alt="Forse"
                className="w-8 h-8 sm:w-9 sm:h-9 object-contain drop-shadow-[0_0_12px_rgba(201,162,39,0.55)]"
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-serif text-base sm:text-lg font-bold tracking-wide text-[#e8eef7]">
                    Forse
                  </span>
                  <span className="rounded border border-[#c9a227]/45 bg-[#0d1b30]/85 px-1.5 py-0.5 font-mono text-[11px] text-[#c9a227]">
                    {FORSE_APP_VERSION}
                  </span>
                </div>
                <div className="text-[12px] text-[#93a4bb] hidden sm:block">
                  Assurance, re-assured
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span
                className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/30 bg-[#0d1b30]/75 px-2.5 py-1 text-[12px] text-[#93a4bb]"
                title="All landing clips are muted by default"
              >
                <VolumeX className="w-3.5 h-3.5 text-[#c9a227]" />
                {staticStillsMode
                  ? 'Static stills'
                  : osReducedMotion
                    ? 'Muted · Motion ON'
                    : 'Muted · 30s cinema'}
              </span>

              {/* STORY / NARRATIVE TOGGLE BUTTON (narrative ONLY displays when clicked) */}
              <button
                type="button"
                data-testid="landing-story-toggle-btn"
                onClick={() => setShowStoryOverlay((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12px] font-bold transition shadow-lg ${
                  showStoryOverlay
                    ? 'border-[#c9a227] bg-[#c9a227] text-[#07111f]'
                    : 'border-[#c9a227]/55 bg-[#0d1b30]/85 text-[#e8eef7] hover:border-[#c9a227]'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                {showStoryOverlay ? 'Hide Story' : 'Story'}
              </button>

              {assetsReady && (
                <button
                  type="button"
                  data-testid="landing-skip-btn"
                  onClick={() => triggerMorphIntoWarRoom('warroom')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/60 bg-[#0d1b30]/90 hover:bg-[#c9a227] hover:text-[#07111f] px-3.5 py-1.5 text-[12px] font-bold text-[#e8eef7] transition shadow-lg"
                >
                  <SkipForward className="w-3.5 h-3.5" />
                  Skip Intro
                </button>
              )}
            </div>
          </header>

          {/* RIGHT-SIDE VERTICAL SCENE RAIL */}
          <nav
            aria-label="Story scenes"
            className="hidden md:flex flex-col items-end gap-2.5 absolute right-6 top-1/2 -translate-y-1/2 z-20"
          >
            {LANDING_SCENES.map((sc, idx) => {
              const isActive = idx === activeSceneIndex;
              return (
                <button
                  key={sc.id}
                  type="button"
                  data-testid={`landing-scene-dot-${sc.id}`}
                  onClick={() => jumpToScene(idx)}
                  className="group flex items-center gap-2.5 py-1 text-right"
                  aria-current={isActive ? 'step' : undefined}
                >
                  <span
                    className={`font-mono text-[12px] transition ${
                      isActive
                        ? 'text-[#c9a227] font-bold opacity-100'
                        : 'text-[#93a4bb] opacity-65 group-hover:opacity-100'
                    }`}
                  >
                    0{sc.id}
                  </span>
                  <span
                    className={`block rounded-full transition-all ${
                      isActive
                        ? 'w-7 h-2 bg-[#c9a227] shadow-[0_0_12px_rgba(201,162,39,0.75)]'
                        : 'w-2 h-2 bg-[#93a4bb]/50 group-hover:bg-[#e8eef7]'
                    }`}
                  />
                </button>
              );
            })}
          </nav>

          {/* ON-DEMAND STORY / NARRATIVE PRESENTATION OVERLAY (hidden by default; opens ONLY on Story button click) */}
          {showStoryOverlay && (
            <div className="relative z-10 h-[calc(100dvh-150px)] flex flex-col justify-end sm:justify-center px-4 sm:px-10 md:px-16 pb-6 sm:pb-0">
              {activeScene.id < 5 ? (
                <div
                  data-testid={`landing-hud-scene-${activeScene.id}`}
                  className="relative max-w-2xl rounded-xl border border-[#c9a227]/40 bg-[#0d1b30]/88 backdrop-blur-md p-5 sm:p-7 shadow-[0_14px_40px_rgba(2,6,18,0.75)] space-y-3.5"
                >
                  <button
                    type="button"
                    aria-label="Close story card"
                    onClick={() => setShowStoryOverlay(false)}
                    className="absolute top-3.5 right-3.5 rounded-lg p-1 text-[#93a4bb] hover:text-[#e8eef7] hover:bg-[#07111f]/70"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="flex flex-wrap items-center gap-2 pr-6">
                    <span className="font-mono text-[12px] font-bold tracking-[0.16em] text-[#c9a227]">
                      {activeScene.eyebrow}
                    </span>
                    {activeSegment.kind === 'transition' && (
                      <span className="rounded bg-[#c9a227]/20 border border-[#c9a227]/40 px-2 py-0.5 font-mono text-[11px] text-[#e8eef7]">
                        TRANSITION
                      </span>
                    )}
                  </div>
                  <h1 className="font-serif text-2xl sm:text-4xl font-bold leading-tight text-[#e8eef7]">
                    {activeScene.title}
                  </h1>
                  <p className="text-[14px] sm:text-[15px] leading-relaxed text-[#e8eef7]/90">
                    {activeScene.subtitle}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {activeScene.chips.map((chip) => (
                      <span
                        key={chip}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/35 bg-[#07111f]/85 px-2.5 py-1 text-[12px] font-semibold text-[#e8eef7]"
                      >
                        <Sparkles className="w-3 h-3 text-[#c9a227] shrink-0" />
                        {chip}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  data-testid="landing-hud-scene-5"
                  className="relative mx-auto w-full max-w-3xl rounded-xl border border-[#c9a227]/45 bg-[#0d1b30]/88 backdrop-blur-lg p-6 sm:p-8 text-center shadow-[0_18px_48px_rgba(2,6,18,0.78)] space-y-5"
                >
                  <button
                    type="button"
                    aria-label="Close story card"
                    onClick={() => setShowStoryOverlay(false)}
                    className="absolute top-3.5 right-3.5 rounded-lg p-1 text-[#93a4bb] hover:text-[#e8eef7] hover:bg-[#07111f]/70"
                  >
                    <X className="w-4 h-4" />
                  </button>
                  <div className="flex flex-col items-center gap-3">
                    <img
                      src={LANDING_LOGO_SRC}
                      alt="Forse Logo"
                      className="w-20 h-20 sm:w-24 sm:h-24 object-contain drop-shadow-[0_0_24px_rgba(201,162,39,0.55)]"
                    />
                    <div className="font-mono text-[12px] font-bold tracking-[0.2em] text-[#c9a227]">
                      {activeScene.eyebrow}
                    </div>
                    <h1 className="font-serif text-3xl sm:text-5xl font-bold tracking-tight text-[#e8eef7]">
                      Forse — Assurance, re-assured
                    </h1>
                    <p className="text-[14px] sm:text-[16px] text-[#e8eef7]/90 max-w-xl">
                      The AI audit team that checks itself. Full-population tracing, blind independent reviewers, and a single human sign-off gate.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left">
                    <div className="rounded-lg border border-[#c9a227]/35 bg-[#07111f]/85 p-3">
                      <div className="text-[12px] text-[#93a4bb]">Audit Fleet</div>
                      <div className="font-mono text-base font-bold text-[#e8eef7]">71 bots</div>
                    </div>
                    <div className="rounded-lg border border-[#c9a227]/35 bg-[#07111f]/85 p-3">
                      <div className="text-[12px] text-[#93a4bb]">War Room Layout</div>
                      <div className="font-mono text-base font-bold text-[#e8eef7]">18 groups</div>
                    </div>
                    <div className="rounded-lg border border-[#e5484d]/45 bg-[#07111f]/85 p-3">
                      <div className="text-[12px] text-[#93a4bb]">Flagged Exposure</div>
                      <div className="font-mono text-base font-bold text-[#e8eef7]">€1.25m advance at risk</div>
                    </div>
                    <div className="rounded-lg border border-[#30a46c]/45 bg-[#07111f]/85 p-3">
                      <div className="text-[12px] text-[#93a4bb]">Inference Engine</div>
                      <div className="font-mono text-base font-bold text-[#e8eef7]">Gemini runtime</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    <button
                      type="button"
                      data-testid="landing-enter-btn"
                      onClick={() => triggerMorphIntoWarRoom('warroom')}
                      className="inline-flex items-center gap-2 rounded-lg bg-[#c9a227] hover:bg-[#d9b43b] px-6 py-3 text-[14px] font-extrabold text-[#07111f] shadow-[0_0_24px_rgba(201,162,39,0.45)] transition"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      {primaryCtaLabel}
                      <ArrowRight className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      data-testid="landing-engagements-btn"
                      onClick={() => triggerMorphIntoWarRoom('engagements')}
                      className="inline-flex items-center gap-2 rounded-lg border border-[#c9a227]/45 bg-[#07111f]/85 hover:border-[#c9a227] px-5 py-3 text-[14px] font-bold text-[#e8eef7] transition"
                    >
                      <FolderOpen className="w-4 h-4 text-[#c9a227]" />
                      Engagements
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* BOTTOM PROGRESS, PLAYBACK & ENGAGEMENTS BAR */}
          <footer className="absolute bottom-0 left-0 right-0 z-20 px-4 sm:px-8 pb-4 pt-2 bg-gradient-to-t from-[#040a14] via-[#040a14]/82 to-transparent">
            <div className="w-full h-1.5 rounded-full bg-[#e8eef7]/15 overflow-hidden mb-3">
              <div
                data-testid="landing-progress-bar"
                className="h-full bg-[#c9a227] transition-all duration-100"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="landing-play-pause-btn"
                  onClick={() => setIsPlaying((p) => !p)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/35 bg-[#0d1b30]/85 px-2.5 py-1 text-[#e8eef7] hover:border-[#c9a227]"
                >
                  {isPlaying ? <Pause className="w-3.5 h-3.5 text-[#c9a227]" /> : <Play className="w-3.5 h-3.5 text-[#c9a227]" />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>

                <button
                  type="button"
                  data-testid="landing-loop-btn"
                  onClick={() => setLoopEnabled((l) => !l)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 transition ${
                    loopEnabled
                      ? 'border-[#c9a227] bg-[#c9a227]/20 text-[#c9a227]'
                      : 'border-[#c9a227]/25 bg-[#0d1b30]/85 text-[#93a4bb] hover:text-[#e8eef7]'
                  }`}
                  title="Optional 2s rewind from Scene 5 to Scene 1"
                >
                  <Repeat className="w-3.5 h-3.5" />
                  Loop {loopEnabled ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  data-testid="landing-motion-toggle-btn"
                  onClick={() => setStaticStillsMode((s) => !s)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/25 bg-[#0d1b30]/85 px-2.5 py-1 text-[#93a4bb] hover:text-[#e8eef7]"
                  title="Switch between preloaded cinematic video clips and static stills"
                >
                  {staticStillsMode ? (
                    <>
                      <Film className="w-3.5 h-3.5 text-[#c9a227]" /> Video Mode
                    </>
                  ) : (
                    <>
                      <ImageIcon className="w-3.5 h-3.5 text-[#c9a227]" /> Static Stills
                    </>
                  )}
                </button>

                {activeScene.id === 5 && (
                  <button
                    type="button"
                    data-testid="landing-rewind-btn"
                    onClick={triggerRewind}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/35 bg-[#0d1b30]/85 px-2.5 py-1 text-[#e8eef7] hover:border-[#c9a227]"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[#c9a227]" />
                    Rewind (2s)
                  </button>
                )}

                <span
                  data-testid="landing-timer"
                  className="font-mono text-[#93a4bb] pl-1"
                >
                  {Math.round(totalElapsedSec)}s / {LANDING_TOTAL_DURATION_SEC}s ·{' '}
                  {rewinding
                    ? 'Rewinding…'
                    : activeSegment.kind === 'transition'
                      ? `Transition ${activeSegment.sceneIndex + 1}→${(activeSegment.nextSceneIndex ?? 0) + 1}`
                      : `Scene ${activeScene.id}/5`}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="landing-footer-enter-btn"
                  onClick={() => triggerMorphIntoWarRoom('warroom')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#c9a227] hover:bg-[#d9b43b] px-3 py-1 font-extrabold text-[#07111f] transition"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Enter War Room
                </button>

                <button
                  type="button"
                  data-testid="landing-footer-engagements-btn"
                  onClick={() => triggerMorphIntoWarRoom('engagements')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/35 bg-[#0d1b30]/85 px-3 py-1 font-semibold text-[#e8eef7] hover:border-[#c9a227]"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#c9a227]" />
                  Engagements
                </button>
              </div>
            </div>
          </footer>
        </div>

        {/* 5 SCROLL CHAPTER SPACERS */}
        <div aria-hidden="true" className="relative pointer-events-none">
          {LANDING_SCENES.map((sc) => (
            <div
              key={`spacer-${sc.id}`}
              className="h-[80dvh] w-full"
              style={{ scrollSnapAlign: 'start' }}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
