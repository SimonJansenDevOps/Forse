import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  FolderOpen,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  ShieldCheck,
  SkipForward,
  Sparkles,
  VolumeX,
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
 * Optional 2s rewind (Scene 5 -> Scene 1) only when Loop/Rewind is triggered.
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
  kind: 'scene' | 'transition';
  sceneIndex: number;
  nextSceneIndex?: number;
  startSec: number;
  endSec: number;
  clipSrc: string;
  posterSrc: string;
}

function buildTimelineSegments(): TimelineSegment[] {
  const segs: TimelineSegment[] = [];
  let cursor = 0;
  LANDING_SCENES.forEach((sc, idx) => {
    const clipSrc = sc.id === 5 ? sc.clip6s : sc.clip4s;
    segs.push({
      kind: 'scene',
      sceneIndex: idx,
      startSec: cursor,
      endSec: cursor + sc.durationSec,
      clipSrc,
      posterSrc: sc.still,
    });
    cursor += sc.durationSec;
    if (sc.transitionOut && sc.transitionSec > 0 && idx < LANDING_SCENES.length - 1) {
      segs.push({
        kind: 'transition',
        sceneIndex: idx,
        nextSceneIndex: idx + 1,
        startSec: cursor,
        endSec: cursor + sc.transitionSec,
        clipSrc: sc.transitionOut,
        posterSrc: LANDING_SCENES[idx + 1].still,
      });
      cursor += sc.transitionSec;
    }
  });
  return segs;
}

const TIMELINE_SEGMENTS = buildTimelineSegments();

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
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [autoPlay, setAutoPlay] = useState<boolean>(() => !reducedMotion);
  const [loopEnabled, setLoopEnabled] = useState<boolean>(false);
  const [rewinding, setRewinding] = useState<boolean>(false);
  const [failedVideos, setFailedVideos] = useState<Record<string, boolean>>({});
  const [videoReadyMap, setVideoReadyMap] = useState<Record<string, boolean>>({});

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const isProgrammaticScrollRef = useRef<boolean>(false);
  const activeVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const onMq = (e: MediaQueryListEvent) => {
      setReducedMotion(e.matches);
      if (e.matches) setAutoPlay(false);
    };
    mq?.addEventListener?.('change', onMq);

    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize);
    return () => {
      mq?.removeEventListener?.('change', onMq);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  // Derive active segment from elapsedSec
  const activeSegment = useMemo<TimelineSegment>(() => {
    for (const seg of TIMELINE_SEGMENTS) {
      if (elapsedSec < seg.endSec) return seg;
    }
    return TIMELINE_SEGMENTS[TIMELINE_SEGMENTS.length - 1];
  }, [elapsedSec]);

  const activeSceneIndex =
    activeSegment.kind === 'transition' && activeSegment.nextSceneIndex !== undefined
      ? activeSegment.nextSceneIndex
      : activeSegment.sceneIndex;
  const activeScene = LANDING_SCENES[activeSceneIndex];

  // Next segment to gently preload metadata only
  const nextSegment = useMemo<TimelineSegment | null>(() => {
    const idx = TIMELINE_SEGMENTS.indexOf(activeSegment);
    return idx >= 0 && idx + 1 < TIMELINE_SEGMENTS.length ? TIMELINE_SEGMENTS[idx + 1] : null;
  }, [activeSegment]);

  // Trigger 2s rewind (Scene 5 -> Scene 1)
  const triggerRewind = useCallback(() => {
    if (reducedMotion) {
      setElapsedSec(0);
      if (scrollContainerRef.current) {
        isProgrammaticScrollRef.current = true;
        scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
        window.setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 120);
      }
      return;
    }
    setRewinding(true);
    window.setTimeout(() => {
      setRewinding(false);
      setElapsedSec(0);
      if (scrollContainerRef.current) {
        isProgrammaticScrollRef.current = true;
        scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
        window.setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 150);
      }
    }, 2000);
  }, [reducedMotion]);

  // Auto-play timer (100ms tick, strictly <= 30s)
  useEffect(() => {
    if (!autoPlay || reducedMotion || rewinding) return;
    const id = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = Math.min(LANDING_TOTAL_DURATION_SEC, +(prev + 0.1).toFixed(2));
        if (next >= LANDING_TOTAL_DURATION_SEC) {
          if (loopEnabled) {
            triggerRewind();
          } else {
            setAutoPlay(false);
          }
          return LANDING_TOTAL_DURATION_SEC;
        }
        return next;
      });
    }, 100);
    return () => window.clearInterval(id);
  }, [autoPlay, reducedMotion, rewinding, loopEnabled, triggerRewind]);

  // Keep scroll position synced when auto-playing
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el || !autoPlay) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const targetTop = (elapsedSec / LANDING_TOTAL_DURATION_SEC) * maxScroll;
    if (Math.abs(el.scrollTop - targetTop) > 12) {
      isProgrammaticScrollRef.current = true;
      el.scrollTop = targetTop;
      window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 60);
    }
  }, [elapsedSec, autoPlay]);

  // User scroll drives the timeline like vireon.volundstudio.com
  const handleScroll = useCallback(() => {
    if (isProgrammaticScrollRef.current || rewinding) return;
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    const ratio = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
    setAutoPlay(false);
    setElapsedSec(+(ratio * LANDING_TOTAL_DURATION_SEC).toFixed(2));
  }, [rewinding]);

  const jumpToScene = useCallback((sceneIdx: number) => {
    const clamped = Math.max(0, Math.min(LANDING_SCENES.length - 1, sceneIdx));
    const seg = TIMELINE_SEGMENTS.find((s) => s.kind === 'scene' && s.sceneIndex === clamped);
    if (!seg) return;
    setAutoPlay(false);
    setRewinding(false);
    setElapsedSec(seg.startSec);
    const el = scrollContainerRef.current;
    if (el) {
      const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
      isProgrammaticScrollRef.current = true;
      el.scrollTo({
        top: (seg.startSec / LANDING_TOTAL_DURATION_SEC) * maxScroll,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
      window.setTimeout(() => {
        isProgrammaticScrollRef.current = false;
      }, 350);
    }
  }, [reducedMotion]);

  // Keyboard navigation (Escape = skip, Space = play/pause, Arrows = step scene)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onSkip();
      } else if (e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        jumpToScene(activeSceneIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        jumpToScene(activeSceneIndex - 1);
      } else if (e.key === ' ' && !reducedMotion) {
        e.preventDefault();
        setAutoPlay((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeSceneIndex, jumpToScene, onSkip, reducedMotion]);

  // Enforce muted & trigger play when active clip changes
  const activeClipSrc = rewinding ? LANDING_REWIND_CLIP : activeSegment.clipSrc;
  const activePosterSrc = rewinding ? LANDING_SCENES[4].still : activeSegment.posterSrc;
  const activeClipFailed = Boolean(failedVideos[activeClipSrc]);
  const showVideo = !reducedMotion && !activeClipFailed;

  useEffect(() => {
    const v = activeVideoRef.current;
    if (!v || !showVideo) return;
    v.muted = true;
    v.defaultMuted = true;
    const playPromise = v.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay blocked or decode issue — seamlessly fall back to crisp poster still
        setFailedVideos((prev) => ({ ...prev, [activeClipSrc]: true }));
      });
    }
  }, [activeClipSrc, showVideo]);

  const progressPct = Math.min(100, Math.max(0, (elapsedSec / LANDING_TOTAL_DURATION_SEC) * 100));
  const focalPosition = isMobile ? activeScene.focalMobile : activeScene.focalDesktop;
  const primaryCtaLabel = isReturningUser
    ? `Resume ${activeEngagementName ? activeEngagementName.replace(/\s+v\d+$/i, '') : 'Last Engagement'}`
    : `Enter Seeded Fraud Engagement (${useLiveWarRoom ? 'Live War Room' : 'War Room'})`;

  return (
    <div
      data-testid="startup-landing-intro"
      role="region"
      aria-label="Forse cinematic introduction"
      className="fixed inset-0 z-[120] bg-[#07111f] text-[#e8eef7] overflow-hidden select-none"
    >
      {/* SCROLLABLE STORY TRACK (500dvh, scroll-driven like vireon.volundstudio.com) */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        data-testid="landing-scroll-track"
        className="h-[100dvh] w-full overflow-y-auto scroll-smooth"
        style={{ scrollSnapType: 'y proximity' }}
      >
        {/* STICKY CINEMATIC VIEWPORT (zero CLS: fixed 100dvh) */}
        <div className="sticky top-0 left-0 h-[100dvh] w-full overflow-hidden bg-[#07111f]">
          {/* POSTER STILL LAYER (always mounted immediately for zero layout shift & instant fallback) */}
          <img
            src={activePosterSrc}
            alt={`Forse Scene ${activeScene.id}: ${activeScene.title}`}
            data-testid={`landing-still-scene-${activeScene.id}`}
            className="absolute inset-0 w-full h-full object-cover transition-opacity duration-700"
            style={{ objectPosition: focalPosition }}
            loading="eager"
            decoding="async"
          />

          {/* LAZY-LOADED MUTED VIDEO LAYER (active clip only, seamless fade over poster, auto-fallback on error) */}
          {showVideo && (
            <video
              key={activeClipSrc}
              ref={activeVideoRef}
              src={activeClipSrc}
              poster={activePosterSrc}
              muted
              playsInline
              autoPlay
              preload="metadata"
              data-testid="landing-active-video"
              onCanPlay={() =>
                setVideoReadyMap((prev) => ({ ...prev, [activeClipSrc]: true }))
              }
              onError={() =>
                setFailedVideos((prev) => ({ ...prev, [activeClipSrc]: true }))
              }
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-500 ${
                videoReadyMap[activeClipSrc] ? 'opacity-100' : 'opacity-0'
              }`}
              style={{ objectPosition: focalPosition }}
            />
          )}

          {/* HIDDEN METADATA PRELOADER FOR NEXT CLIP ONLY (keeps bandwidth light) */}
          {!reducedMotion && nextSegment && !failedVideos[nextSegment.clipSrc] && (
            <video
              key={`preload-${nextSegment.clipSrc}`}
              src={nextSegment.clipSrc}
              preload="metadata"
              muted
              playsInline
              aria-hidden="true"
              className="hidden"
            />
          )}

          {/* CINEMATIC VIGNETTE & READABILITY SCRIM */}
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              background:
                activeScene.id === 5
                  ? 'radial-gradient(ellipse at 50% 42%, rgba(7,17,31,0.34) 0%, rgba(7,17,31,0.78) 65%, rgba(4,10,20,0.94) 100%)'
                  : 'linear-gradient(180deg, rgba(7,17,31,0.72) 0%, rgba(7,17,31,0.22) 34%, rgba(7,17,31,0.48) 68%, rgba(4,10,20,0.92) 100%)',
            }}
          />

          {/* TOP HUD BAR: BRAND + TIMELINE PROGRESS + SKIP BUTTON */}
          <header className="relative z-20 flex items-center justify-between gap-3 px-4 sm:px-8 pt-4 sm:pt-6">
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

            <div className="flex items-center gap-2 sm:gap-3">
              <span
                className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/30 bg-[#0d1b30]/80 px-2.5 py-1 text-[12px] text-[#93a4bb]"
                title="All landing clips are muted by default"
              >
                <VolumeX className="w-3.5 h-3.5 text-[#c9a227]" />
                {reducedMotion ? 'Reduced motion · static stills' : 'Muted · 30s story'}
              </span>

              <button
                type="button"
                data-testid="landing-skip-btn"
                onClick={onSkip}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/60 bg-[#0d1b30]/90 hover:bg-[#c9a227] hover:text-[#07111f] px-3.5 py-1.5 text-[12px] font-bold text-[#e8eef7] transition shadow-lg"
              >
                <SkipForward className="w-3.5 h-3.5" />
                Skip Intro
              </button>
            </div>
          </header>

          {/* RIGHT-SIDE VERTICAL SCENE RAIL (vireon-style chapter dots) */}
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

          {/* MAIN FOREGROUND HUD OVERLAY (Real HTML/CSS text — never baked into video) */}
          <div className="relative z-10 h-[calc(100dvh-150px)] flex flex-col justify-end sm:justify-center px-4 sm:px-10 md:px-16 pb-6 sm:pb-0">
            {activeScene.id < 5 ? (
              <div
                data-testid={`landing-hud-scene-${activeScene.id}`}
                className="max-w-2xl rounded-xl border border-[#c9a227]/35 bg-[#0d1b30]/82 backdrop-blur-md p-5 sm:p-7 shadow-[0_14px_40px_rgba(2,6,18,0.65)] space-y-3.5"
              >
                <div className="flex flex-wrap items-center gap-2">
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
              /* SCENE 5 — LIVING WAR ROOM MENU / ENTRY HUB */
              <div
                data-testid="landing-hud-scene-5"
                className="mx-auto w-full max-w-3xl rounded-xl border border-[#c9a227]/45 bg-[#0d1b30]/86 backdrop-blur-lg p-6 sm:p-8 text-center shadow-[0_18px_48px_rgba(2,6,18,0.75)] space-y-5"
              >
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

                {/* VERIFIED SYSTEM METRICS */}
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

                {/* PRIMARY & SECONDARY ENTRY ACTIONS */}
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    data-testid="landing-enter-btn"
                    onClick={onEnterWorkspace}
                    className="inline-flex items-center gap-2 rounded-lg bg-[#c9a227] hover:bg-[#d9b43b] px-6 py-3 text-[14px] font-extrabold text-[#07111f] shadow-[0_0_24px_rgba(201,162,39,0.45)] transition"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    {primaryCtaLabel}
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    data-testid="landing-engagements-btn"
                    onClick={onOpenEngagements}
                    className="inline-flex items-center gap-2 rounded-lg border border-[#c9a227]/45 bg-[#07111f]/85 hover:border-[#c9a227] px-5 py-3 text-[14px] font-bold text-[#e8eef7] transition"
                  >
                    <FolderOpen className="w-4 h-4 text-[#c9a227]" />
                    Engagements
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* BOTTOM PROGRESS, PLAYBACK & ENGAGEMENTS BAR */}
          <footer className="absolute bottom-0 left-0 right-0 z-20 px-4 sm:px-8 pb-4 pt-2 bg-gradient-to-t from-[#040a14] via-[#040a14]/85 to-transparent">
            {/* Progress bar */}
            <div className="w-full h-1.5 rounded-full bg-[#e8eef7]/15 overflow-hidden mb-3">
              <div
                data-testid="landing-progress-bar"
                className="h-full bg-[#c9a227] transition-all duration-150"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="flex items-center gap-2">
                {!reducedMotion && (
                  <button
                    type="button"
                    data-testid="landing-play-pause-btn"
                    onClick={() => {
                      if (elapsedSec >= LANDING_TOTAL_DURATION_SEC) {
                        setElapsedSec(0);
                        setAutoPlay(true);
                      } else {
                        setAutoPlay((p) => !p);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/35 bg-[#0d1b30]/85 px-2.5 py-1 text-[#e8eef7] hover:border-[#c9a227]"
                  >
                    {autoPlay ? <Pause className="w-3.5 h-3.5 text-[#c9a227]" /> : <Play className="w-3.5 h-3.5 text-[#c9a227]" />}
                    {autoPlay ? 'Pause' : 'Play'}
                  </button>
                )}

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
                  {Math.round(elapsedSec)}s / {LANDING_TOTAL_DURATION_SEC}s · Scene {activeScene.id}/5
                </span>
              </div>

              <div className="flex items-center gap-3">
                {activeScene.id < 5 && (
                  <button
                    type="button"
                    onClick={() => jumpToScene(activeSceneIndex + 1)}
                    className="hidden sm:inline-flex items-center gap-1 text-[#93a4bb] hover:text-[#e8eef7]"
                  >
                    Scroll or click for next <ChevronDown className="w-3.5 h-3.5 text-[#c9a227]" />
                  </button>
                )}

                <button
                  type="button"
                  data-testid="landing-footer-engagements-btn"
                  onClick={onOpenEngagements}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9a227]/35 bg-[#0d1b30]/85 px-3 py-1 font-semibold text-[#e8eef7] hover:border-[#c9a227]"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[#c9a227]" />
                  Engagements
                </button>
              </div>
            </div>
          </footer>
        </div>

        {/* 5 SCROLL CHAPTER SPACERS (drives natural scroll progression like vireon.volundstudio.com) */}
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
