'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { cn } from '@/lib/cn';
import type { HomeSlide } from '@/lib/storefront/homeView';

const EVERY_MS = 5000;

/** Swipeable banner. It advances by itself until the visitor touches or focuses it. */
export function HomeBanner({ slides }: { slides: HomeSlide[] }) {
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [held, setHeld] = useState(false);

  const goTo = (index: number) => {
    const el = scroller.current;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el?.scrollTo({ left: index * el.clientWidth, behavior: smooth ? 'smooth' : 'auto' });
  };

  // An interval reads the real position, so an interrupted scroll cannot stop the rotation.
  useEffect(() => {
    if (held || slides.length < 2 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      const el = scroller.current;
      if (!el || document.hidden) return;
      const next = (Math.round(el.scrollLeft / el.clientWidth) + 1) % slides.length;
      el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
    }, EVERY_MS);
    return () => window.clearInterval(timer);
  }, [held, slides.length]);

  return (
    <section aria-label="Promo ZARQA" className="relative" onPointerDown={() => setHeld(true)} onFocus={() => setHeld(true)}>
      <div ref={scroller} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
        onScroll={(event) => setActive(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}>
        {slides.map((slide, index) => (
          <Link key={slide.id} href={slide.href} className="relative flex aspect-[2/1] w-full shrink-0 snap-center items-end overflow-hidden bg-accent text-white lg:aspect-[7/2]">
            {slide.image && <Image src={slide.image} alt="" fill priority={index === 0} sizes="(max-width: 1280px) 100vw, 1280px" className="object-cover" />}
            <span className="absolute inset-0 bg-gradient-to-r from-neutral-900/90 via-neutral-900/60 to-neutral-900/10" aria-hidden="true" />
            <span className="relative grid max-w-[80%] gap-1 p-4 pb-7 sm:max-w-xl sm:p-10">
              <span className="text-xs font-semibold text-highlight">{slide.eyebrow}</span>
              <span className="line-clamp-2 text-xl font-bold leading-tight sm:text-4xl">{slide.title}</span>
              <span className="line-clamp-2 text-xs text-white/90 sm:text-base">{slide.body}</span>
              <span className="mt-1 w-fit rounded bg-highlight px-3 py-1 text-xs font-semibold text-neutral-900 sm:text-sm">{slide.cta}</span>
            </span>
          </Link>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="absolute bottom-1 left-1/2 flex -translate-x-1/2">
          {slides.map((slide, index) => (
            <button key={slide.id} type="button" onClick={() => goTo(index)} aria-label={`Promo ${index + 1}: ${slide.title}`} aria-current={index === active} className="p-1.5">
              <span className={cn('block h-1.5 rounded-full', index === active ? 'w-4 bg-white' : 'w-1.5 bg-white/60')} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
