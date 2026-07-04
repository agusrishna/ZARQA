'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/cn';

export function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const [active, setActive] = useState(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const slides = images.length > 0 ? images : [''];

  function handleScroll() {
    const el = scrollerRef.current;
    if (!el) return;
    const index = Math.round(el.scrollLeft / el.clientWidth);
    setActive(index);
  }

  function goTo(index: number) {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ left: index * el.clientWidth, behavior: 'smooth' });
  }

  return (
    <div className="relative">
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex aspect-square w-full snap-x snap-mandatory overflow-x-auto bg-neutral-100"
      >
        {slides.map((src, i) => (
          <div key={i} className="relative w-full shrink-0 snap-center">
            {src && <Image src={src} alt={`${name} ${i + 1}`} fill sizes="100vw" className="object-cover" priority={i === 0} />}
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <div className="absolute bottom-2 left-1/2 flex -translate-x-1/2 gap-1.5">
          {slides.map((_, i) => (
            <button
              key={i}
              onClick={() => goTo(i)}
              aria-label={`Gambar ${i + 1}`}
              className={cn('h-1.5 rounded-full transition-all', active === i ? 'w-4 bg-white' : 'w-1.5 bg-white/60')}
            />
          ))}
        </div>
      )}
    </div>
  );
}
