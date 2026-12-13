import { useState, useRef, useEffect } from 'react';
import { Play, Pause, Volume2, VolumeX, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { parseProductVideoUrl, productVideoEmbedUrl } from '@/lib/productVideo';

interface ProductVideoProps {
  url: string;
  autoPlay?: boolean;
  className?: string;
}

const ProductVideo = ({ url, autoPlay = false, className }: ProductVideoProps) => {
  const video = parseProductVideoUrl(url);
  const embedUrl = productVideoEmbedUrl(video, autoPlay);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [needsTap, setNeedsTap] = useState(!autoPlay);
  const [showControls, setShowControls] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Direct files: try to start with sound. If the browser blocks sound-on
  // autoplay, wait for the customer's tap instead of playing muted.
  useEffect(() => {
    const el = videoRef.current;
    if (video.type !== 'direct' || !el || !autoPlay) return;
    el.muted = false;
    el.play().then(
      () => setNeedsTap(false),
      () => setNeedsTap(true),
    );
  }, [video.type, video.id, autoPlay]);

  if (embedUrl) {
    return (
      <div className={cn('relative w-full h-full bg-black', className)}>
        <iframe
          key={embedUrl}
          src={embedUrl}
          className="absolute inset-0 w-full h-full border-0"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          title="Product Video"
        />
        {video.type === 'facebook' && (
          <a
            href={video.id}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute bottom-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full bg-background/90 px-3 py-1.5 text-xs font-semibold text-foreground shadow hover:bg-background"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Watch on Facebook
          </a>
        )}
      </div>
    );
  }

  const startWithSound = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = false;
    setIsMuted(false);
    el.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true));
  };

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) startWithSound();
    else el.pause();
  };

  const toggleMute = () => {
    const el = videoRef.current;
    if (!el) return;
    el.muted = !el.muted;
    setIsMuted(el.muted);
  };

  return (
    <div
      className={cn('relative w-full h-full group bg-black', className)}
      onMouseEnter={() => setShowControls(true)}
      onMouseLeave={() => setShowControls(false)}
    >
      <video
        ref={videoRef}
        src={video.id}
        className="w-full h-full object-contain"
        loop
        playsInline
        preload="metadata"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onVolumeChange={(e) => setIsMuted(e.currentTarget.muted)}
        onClick={togglePlay}
      />

      {needsTap && !isPlaying ? (
        <button
          type="button"
          onClick={startWithSound}
          className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/30"
          aria-label="Play video with sound"
        >
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-orange text-primary-foreground shadow-lg">
            <Play className="h-8 w-8 ml-1 fill-current" />
          </span>
          <span className="flex items-center gap-1.5 rounded-full bg-background/90 px-3 py-1 text-xs font-semibold text-foreground">
            <Volume2 className="h-3.5 w-3.5" /> Tap to play with sound
          </span>
        </button>
      ) : (
        <div
          className={cn(
            'pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity',
            showControls || !isPlaying ? 'opacity-100' : 'opacity-0',
          )}
        >
          <Button
            variant="ghost"
            size="icon"
            className="pointer-events-auto h-16 w-16 rounded-full bg-background/80 hover:bg-background/90 text-foreground"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause video' : 'Play video'}
          >
            {isPlaying ? <Pause className="h-8 w-8" /> : <Play className="h-8 w-8 ml-1" />}
          </Button>
        </div>
      )}

      <Button
        variant="ghost"
        size="icon"
        className="absolute bottom-3 right-3 bg-background/80 hover:bg-background/90"
        onClick={toggleMute}
        aria-label={isMuted ? 'Turn sound on' : 'Mute'}
      >
        {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </Button>
    </div>
  );
};

export default ProductVideo;
