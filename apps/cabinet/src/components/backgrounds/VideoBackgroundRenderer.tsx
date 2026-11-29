import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { brandingApi } from '@/api/branding';

function VideoLayer({
  enabled,
  sound,
  src,
  overlayColor,
  overlayOpacity,
}: {
  enabled: boolean;
  sound: boolean;
  src: string;
  overlayColor: string;
  overlayOpacity: number;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !enabled) return;

    let disposed = false;
    let recoveryTimer: number | null = null;
    let recoveryDelay = 5_000;

    const removeSoundListeners = () => {
      window.removeEventListener('pointerdown', enableSound);
      window.removeEventListener('touchstart', enableSound);
      window.removeEventListener('keydown', enableSound);
    };
    const addSoundListeners = () => {
      window.addEventListener('pointerdown', enableSound);
      window.addEventListener('touchstart', enableSound);
      window.addEventListener('keydown', enableSound);
    };
    const enableSound = () => {
      video.muted = false;
      void video
        .play()
        .then(removeSoundListeners)
        .catch(() => {
          if (!disposed) video.muted = true;
        });
    };
    const clearRecovery = () => {
      if (recoveryTimer !== null) window.clearTimeout(recoveryTimer);
      recoveryTimer = null;
    };
    const attemptPlay = () => {
      if (disposed || document.visibilityState === 'hidden') return;
      void video.play().catch(() => {
        if (disposed) return;
        video.muted = true;
        if (sound) addSoundListeners();
      });
    };
    const scheduleRecovery = () => {
      if (disposed || document.visibilityState === 'hidden' || recoveryTimer !== null) return;
      const stalledAt = video.currentTime;
      recoveryTimer = window.setTimeout(() => {
        recoveryTimer = null;
        if (disposed || document.visibilityState === 'hidden') return;
        if (
          video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
          video.currentTime > stalledAt + 0.25
        ) {
          recoveryDelay = 5_000;
          return;
        }
        video.load();
        attemptPlay();
        recoveryDelay = Math.min(recoveryDelay * 2, 30_000);
      }, recoveryDelay);
    };
    const handlePlaying = () => {
      clearRecovery();
      recoveryDelay = 5_000;
    };
    const handleCanPlay = () => {
      if (video.paused) attemptPlay();
    };
    const handlePause = () => {
      if (document.visibilityState !== 'hidden' && !video.ended) scheduleRecovery();
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        clearRecovery();
        return;
      }
      attemptPlay();
      if (video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) scheduleRecovery();
    };

    video.muted = !sound;
    attemptPlay();
    video.addEventListener('waiting', scheduleRecovery);
    video.addEventListener('stalled', scheduleRecovery);
    video.addEventListener('error', scheduleRecovery);
    video.addEventListener('playing', handlePlaying);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('pause', handlePause);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleVisibilityChange);
    window.addEventListener('pageshow', handleVisibilityChange);

    return () => {
      disposed = true;
      clearRecovery();
      removeSoundListeners();
      video.removeEventListener('waiting', scheduleRecovery);
      video.removeEventListener('stalled', scheduleRecovery);
      video.removeEventListener('error', scheduleRecovery);
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('pause', handlePause);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleVisibilityChange);
      window.removeEventListener('pageshow', handleVisibilityChange);
    };
  }, [enabled, sound]);

  if (!enabled) return null;

  return createPortal(
    <div className="pointer-events-none fixed inset-0" style={{ zIndex: -3 }}>
      <video
        ref={videoRef}
        src={src}
        autoPlay
        loop
        muted={!sound}
        playsInline
        preload="auto"
        aria-hidden="true"
        tabIndex={-1}
        className="block h-full w-full object-cover"
      />
      {overlayOpacity > 0 && (
        <div
          className="absolute inset-0"
          style={{ backgroundColor: overlayColor, opacity: overlayOpacity / 100 }}
          aria-hidden="true"
        />
      )}
    </div>,
    document.body,
  );
}

export function VideoBackgroundRenderer() {
  const { data } = useQuery({
    queryKey: ['video-background'],
    queryFn: brandingApi.getVideoBackground,
    staleTime: 30_000,
  });

  const src = data ? brandingApi.getVideoBackgroundUrl(data) : null;
  const contrastActive = Boolean(data?.has_video && data?.enabled && src && data?.contrast_enabled);

  useEffect(() => {
    const root = document.documentElement;
    // Remove legacy overrides from older versions. Theme values now always
    // come from the standard editor, including when visibility is enabled.
    const obsolete = [
      '--video-contrast-text',
      '--video-contrast-muted',
      '--video-contrast-action-bg',
      '--video-contrast-action-text',
      '--video-contrast-card-bg',
      '--video-contrast-badge-bg',
      '--video-contrast-badge-text',
    ];
    obsolete.forEach((key) => root.style.removeProperty(key));
    if (contrastActive) root.setAttribute('data-video-contrast', 'on');
    else root.removeAttribute('data-video-contrast');
    return () => root.removeAttribute('data-video-contrast');
  }, [contrastActive]);

  if (!data?.has_video || !src) return null;

  return (
    <VideoLayer
      key={src}
      enabled={data.enabled}
      sound={data.sound}
      src={src}
      overlayColor={data.overlay_color ?? '#000000'}
      overlayOpacity={data.overlay_opacity ?? 0}
    />
  );
}
