import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

const ScrollToTop = () => {
  const { pathname } = useLocation();
  const prevPathname = useRef(pathname);

  useEffect(() => {
    if (prevPathname.current === pathname) return;
    prevPathname.current = pathname;

    // Stop the browser from restoring the previous page's scroll position
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    const scrollToTop = () => {
      window.scrollTo(0, 0);
      const scrollContainers = document.querySelectorAll('[data-scroll-container], main');
      scrollContainers.forEach((container) => {
        if (container.scrollTop > 0) {
          container.scrollTo(0, 0);
        }
      });
    };

    // Immediate + rAF for DOM update timing
    scrollToTop();
    requestAnimationFrame(() => {
      scrollToTop();
      // Delayed attempts for lazy-loaded (Suspense) content
      setTimeout(scrollToTop, 150);
      setTimeout(scrollToTop, 400);
      setTimeout(scrollToTop, 800);
    });
  }, [pathname]);

  return null;
};

export default ScrollToTop;
