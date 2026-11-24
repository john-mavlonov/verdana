import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { brandingApi } from '@/api/branding';

function VideoLayer({ enabled, sound, src }: { enabled: boolean; sound: boolean; src: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !enabled) return;

    let disposed = false;
    const removeSoundListeners = () => {
      window.removeEventListener('pointerdown', enableSound);
      window.removeEventListener('touchstart', enableSound);
      window.removeEventListener('keydown', enableSound);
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

    video.muted = !sound;
    void video.play().catch(() => {
      if (disposed) return;
      video.muted = true;
      void video.play().catch(() => undefined);
      if (sound) {
        window.addEventListener('pointerdown', enableSound);
        window.addEventListener('touchstart', enableSound);
        window.addEventListener('keydown', enableSound);
      }
    });

    return () => {
      disposed = true;
      removeSoundListeners();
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
        className="h-full w-full object-cover"
      />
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
  if (!data?.has_video || !src) return null;

  return <VideoLayer key={src} enabled={data.enabled} sound={data.sound} src={src} />;
}
