import { useEffect, useRef, useState } from "react";
import {
  Captions,
  CaptionsOff,
  Maximize,
  Minimize,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";

type CaptionedVideoProps = {
  src: string;
  /** Subtitle file laid over the picture. */
  captions?: string;
  /** The words are already printed in the film — show no second set. */
  captionsBuiltIn?: boolean;
  poster?: string;
  title: string;
  className?: string;
};

const fmt = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
};

/**
 * A video player with English subtitles and our own control bar.
 *
 * The browser's built-in bar was sitting on top of the film's own journey
 * labels ("Students", "Landlords"…) printed along the foot of the picture, and
 * on a phone it grew into two rows of oversized icons. Drawing the bar
 * ourselves keeps the time read-out on its own line, below the picture, with a
 * clear gap above it — and the same layout on every screen size.
 */
export function CaptionedVideo({
  src,
  captions,
  captionsBuiltIn = false,
  poster,
  title,
  className,
}: CaptionedVideoProps) {
  const hasTrack = Boolean(captions) && !captionsBuiltIn;
  const videoRef = useRef<HTMLVideoElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [captionsOn, setCaptionsOn] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [isFull, setIsFull] = useState(false);

  const showCaptions = (showing: boolean) => {
    const el = videoRef.current;
    if (!el) return;
    Array.from(el.textTracks).forEach((track) => {
      track.mode = showing ? "showing" : "hidden";
    });
  };

  // The film can finish loading its details before the page is interactive,
  // in which case the "loaded" event was missed — read the length directly.
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.readyState >= 1 && Number.isFinite(el.duration)) {
      setDuration(el.duration);
      setTime(el.currentTime);
      setPlaying(!el.paused);
      showCaptions(captionsOn);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  useEffect(() => {
    const onFsChange = () => setIsFull(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  };

  const seek = (value: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = value;
    setTime(value);
  };

  const toggleFullscreen = () => {
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    const nativeFull = () => {
      // iPhone/iPad Safari can't put a custom box full screen — use the
      // phone's own full-screen player instead, and keep it playing.
      if (video?.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
        void video.play().catch(() => undefined);
      }
    };
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    const wrap = wrapRef.current;
    if (wrap && typeof wrap.requestFullscreen === "function") {
      wrap
        .requestFullscreen()
        .then(() => {
          if (video?.paused) void video.play().catch(() => undefined);
        })
        .catch(nativeFull);
    } else {
      nativeFull();
    }
  };

  const barButton =
    "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className={`w-full min-w-0 max-w-full ${className ?? ""}`}>
      <div
        ref={wrapRef}
        className={`overflow-hidden rounded-2xl border shadow-xl ${
          isFull ? "flex h-dvh w-screen flex-col bg-hero" : "bg-card"
        }`}
      >
        <div className={isFull ? "min-h-0 flex-1" : "aspect-video w-full"}>
          <video
            ref={videoRef}
            playsInline
            preload="metadata"
            poster={poster}
            muted={muted}
            className="h-full w-full bg-hero object-contain"
            aria-label={`${title} (${
              captionsBuiltIn ? "English captions in the picture" : "captions available in English"
            })`}
            onClick={togglePlay}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
            onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
            onDurationChange={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d)) setDuration(d);
            }}
            onLoadedMetadata={(e) => {
              setDuration(e.currentTarget.duration);
              setMuted(e.currentTarget.muted);
              showCaptions(captionsOn);
            }}
          >
            <source src={src} type="video/mp4" />
            {hasTrack && (
              <track
                src={captions}
                kind="subtitles"
                srcLang="en"
                label="English"
                default
              />
            )}
            Your browser does not support the video tag.
          </video>
        </div>

        <div className="flex items-center gap-2 border-t bg-card px-3 py-2">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? "Pause video" : "Play video"}
            className={barButton}
          >
            {playing ? (
              <Pause className="h-4 w-4" aria-hidden />
            ) : (
              <Play className="h-4 w-4" aria-hidden />
            )}
          </button>

          <span className="w-11 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
            {fmt(time)}
          </span>

          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(time, duration || 0)}
            onChange={(e) => seek(Number(e.target.value))}
            disabled={!duration}
            aria-label="Seek through the video"
            className="h-1.5 min-w-0 flex-1 cursor-pointer accent-primary disabled:cursor-default disabled:opacity-40"
          />

          <span className="w-11 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
            {fmt(duration)}
          </span>

          <button
            type="button"
            onClick={() => {
              const el = videoRef.current;
              if (!el) return;
              el.muted = !el.muted;
              setMuted(el.muted);
            }}
            aria-label={muted ? "Turn sound on" : "Turn sound off"}
            className={barButton}
          >
            {muted ? (
              <VolumeX className="h-4 w-4" aria-hidden />
            ) : (
              <Volume2 className="h-4 w-4" aria-hidden />
            )}
          </button>

          {captionsBuiltIn ? (
            <span
              className="inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium text-muted-foreground"
              title="Captions are part of the film"
            >
              <Captions className="h-3.5 w-3.5" aria-hidden />
              <span className="sm:hidden">In film</span><span className="hidden sm:inline">Captions built in</span>
            </span>
          ) : hasTrack ? (
            <button
              type="button"
              aria-pressed={captionsOn}
              aria-label={captionsOn ? "Turn captions off" : "Turn captions on"}
              onClick={() => {
                const next = !captionsOn;
                setCaptionsOn(next);
                showCaptions(next);
              }}
              className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border border-border px-3 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                captionsOn
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {captionsOn ? (
                <Captions className="h-3.5 w-3.5" aria-hidden />
              ) : (
                <CaptionsOff className="h-3.5 w-3.5" aria-hidden />
              )}
              <span className="hidden sm:inline">
                Captions {captionsOn ? "on" : "off"}
              </span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label={isFull ? "Exit full screen" : "Full screen"}
            className={barButton}
          >
            {isFull ? (
              <Minimize className="h-4 w-4" aria-hidden />
            ) : (
              <Maximize className="h-4 w-4" aria-hidden />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
