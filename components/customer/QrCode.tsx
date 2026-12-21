'use client';

import { useEffect, useState } from 'react';

type ToSvg = (options: Record<string, unknown>) => string;

/** A scannable QR drawn on the page from the payment's QR text. */
export function QrCode({ value, label }: { value: string; label: string }) {
  const [state, setState] = useState<{ value: string; svg: string | null }>({ value: '', svg: null });

  useEffect(() => {
    let live = true;
    import('bwip-js/browser').then((bwipjs) => {
      const toSVG = bwipjs.toSVG as unknown as ToSvg;
      const svg = toSVG({ bcid: 'qrcode', text: value, scale: 1, eclevel: 'M', paddingwidth: 4, paddingheight: 4, backgroundcolor: 'FFFFFF' });
      if (live) setState({ value, svg });
    }).catch(() => { if (live) setState({ value, svg: '' }); });
    return () => { live = false; };
  }, [value]);

  const svg = state.value === value ? state.svg : null;
  if (svg === null) return <div role="status" className="mx-auto h-56 w-56 animate-pulse rounded-lg bg-neutral-100" aria-label="Memuat kode QR" />;
  if (!svg) return <p role="alert" className="text-center text-sm text-red-700">Kode QR belum bisa ditampilkan. Muat ulang halaman.</p>;
  return (
    <div
      role="img"
      aria-label={label}
      className="mx-auto w-56 [&>svg]:h-auto [&>svg]:w-full"
      // The SVG is drawn locally by bwip-js from the provider's QR text.
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
