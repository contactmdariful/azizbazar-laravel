import { Link } from 'react-router-dom';
import { useBanners } from '@/hooks/useSettings';
import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from '@/components/ui/carousel';
import { Skeleton } from '@/components/ui/skeleton';
import Autoplay from 'embla-carousel-autoplay';
import { useRef } from 'react';

const isExternal = (url: string) => /^https?:\/\//i.test(url);

const HeroBanner = () => {
  const { data: banners, isLoading } = useBanners();
  const plugin = useRef(Autoplay({ delay: 5000, stopOnInteraction: true }));

  const frameClass =
    'relative w-full overflow-hidden rounded-2xl shadow-lg group cursor-pointer';
  const imageClass =
    'w-full h-auto object-cover object-left aspect-[15/8] md:aspect-auto transition-transform duration-700 group-hover:scale-[1.03]';

  const renderBanner = (
    title: string | null | undefined,
    imageUrl: string | null | undefined,
    linkUrl: string | null | undefined,
    eager = false
  ) => {
    const img = imageUrl ? (
      <img
        src={imageUrl}
        alt={title || 'Banner'}
        className={imageClass}
        loading={eager ? 'eager' : 'lazy'}
        fetchPriority={eager ? 'high' : 'auto'}
        decoding="async"
        width={1500}
        height={500}
      />
    ) : (
      <img
        src="/default-hero.jpg"
        alt="Shop Now"
        className={imageClass}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        width={1200}
        height={500}
      />
    );

    const target = (linkUrl || '').trim();

    if (!target) {
      return <div className={frameClass}>{img}</div>;
    }

    if (isExternal(target)) {
      return (
        <a
          href={target}
          aria-label={title || 'Banner link'}
          className={frameClass}
        >
          {img}
        </a>
      );
    }

    return (
      <Link to={target} aria-label={title || 'Banner link'} className={frameClass}>
        {img}
      </Link>
    );
  };

  if (isLoading) {
    return (
      <div className="w-full">
        <Skeleton className="w-full aspect-[15/8] md:aspect-[3/1] rounded-2xl" />
      </div>
    );
  }

  if (!banners || banners.length === 0) {
    return <div>{renderBanner(null, null, null, true)}</div>;
  }

  if (banners.length === 1) {
    const banner = banners[0];
    return <div>{renderBanner(banner.title_en, banner.image_url, banner.link_url, true)}</div>;
  }

  return (
    <Carousel plugins={[plugin.current]} className="w-full" opts={{ loop: true }}>
      <CarouselContent>
        {banners.map((banner, index) => (
          <CarouselItem key={banner.id}>
            {renderBanner(banner.title_en, banner.image_url, banner.link_url, index === 0)}
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious className="left-3 h-9 w-9 rounded-full bg-background/80 border-0 shadow-md" />
      <CarouselNext className="right-3 h-9 w-9 rounded-full bg-background/80 border-0 shadow-md" />
    </Carousel>
  );
};

export default HeroBanner;
