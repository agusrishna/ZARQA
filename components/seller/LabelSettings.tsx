'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import {
  PAPER_LIMITS, RESI_PAPER_SIZES, RESI_TEMPLATES, isCompact, isMini, paperLabel, paperMm, type ResiDesign,
} from '@/lib/seller/resiLabel';

const field = 'mt-1 block w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm';

function sizeNote(design: ResiDesign): string {
  if (isMini(design)) return 'Tata letak paling ringkas: QR isi paket dan footer tidak dicetak. Alamat panjang atau banyak varian lanjut ke lembar berikutnya.';
  if (isCompact(design)) return 'Tata letak ringkas supaya pesanan biasa muat satu lembar. Alamat panjang atau banyak varian lanjut ke lembar berikutnya.';
  return 'Tata letak lengkap dengan QR nomor pesanan dan QR isi paket.';
}

function CustomSide({ label, value, min, max, onCommit }: {
  label: string; value: number; min: number; max: number; onCommit: (value: number) => void;
}) {
  const [text, setText] = useState(String(value));
  const number = Number(text);
  const valid = Number.isInteger(number) && number >= min && number <= max;
  return (
    <label className="text-sm text-neutral-700">{label} (mm)
      <input inputMode="numeric" value={text} aria-invalid={!valid} className={cn(field, !valid && 'border-red-600')}
        onChange={(event) => {
          setText(event.target.value);
          const next = Number(event.target.value);
          if (Number.isInteger(next) && next >= min && next <= max) onCommit(next);
        }} />
      <span className={cn('mt-1 block text-xs', valid ? 'text-neutral-600' : 'text-red-700')}>{min} sampai {max} mm</span>
    </label>
  );
}

/** Paper format and label design. Every change is saved on this device by the caller. */
export function LabelSettings({ design, onChange }: { design: ResiDesign; onChange: (patch: Partial<ResiDesign>) => void }) {
  return (
    <div className="grid grid-cols-1 gap-4">
      <fieldset>
        <legend className="text-sm font-medium text-neutral-900">Format kertas</legend>
        <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {RESI_PAPER_SIZES.map((paper) => {
            const active = design.ukuran === paper.id;
            const { w, h } = paper.id === 'custom' ? paperMm({ ...design, ukuran: 'custom' }) : paper;
            return (
              <label key={paper.id} className={cn('flex cursor-pointer flex-col items-center gap-2 rounded-lg border px-1 py-3 text-center text-xs has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent',
                active ? 'border-accent bg-accent-soft font-medium text-accent' : 'border-neutral-200 bg-white text-neutral-700')}>
                <input type="radio" name="label-paper" value={paper.id} checked={active} onChange={() => onChange({ ukuran: paper.id })} className="sr-only" />
                <span className="flex h-12 items-end" aria-hidden="true">
                  <span className={cn('block border-2', active ? 'border-accent' : 'border-neutral-400', paper.id === 'custom' && 'border-dashed')}
                    style={{ width: w * 0.24, height: h * 0.24 }} />
                </span>
                {paper.id === 'custom' ? 'Ukuran lain' : paper.label}
              </label>
            );
          })}
        </div>
        {design.ukuran === 'custom' && (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <CustomSide label="Lebar" value={design.customW} min={PAPER_LIMITS.minW} max={PAPER_LIMITS.maxW} onCommit={(customW) => onChange({ customW })} />
            <CustomSide label="Tinggi" value={design.customH} min={PAPER_LIMITS.minH} max={PAPER_LIMITS.maxH} onCommit={(customH) => onChange({ customH })} />
          </div>
        )}
        <p className="mt-2 text-xs text-neutral-600">{sizeNote(design)}</p>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm text-neutral-700">Desain
          <select value={design.template} onChange={(event) => onChange({ template: event.target.value as ResiDesign['template'] })} className={field}>
            {RESI_TEMPLATES.map((template) => <option key={template.id} value={template.id}>{template.label}</option>)}
          </select>
        </label>
        <label className="text-sm text-neutral-700">Isi paket
          <select value={design.posisiIsi} onChange={(event) => onChange({ posisiIsi: event.target.value as ResiDesign['posisiIsi'] })} className={field}>
            <option value="atas">Di atas penerima</option><option value="bawah">Di bawah penerima</option>
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-neutral-700">
        <input type="checkbox" checked={design.showWatermark} onChange={(event) => onChange({ showWatermark: event.target.checked })} className="size-4 accent-accent" />
        Watermark ZARQA
      </label>
      <p className="text-xs text-neutral-600">Saat mencetak, pilih kertas {paperLabel(design)} juga di jendela cetak, tanpa margin dan skala 100%. Pengaturan ini tersimpan di perangkat ini.</p>
    </div>
  );
}

const PX_PER_MM = 96 / 25.4;
const MAX_SHEETS_SHOWN = 3;

/** The label exactly as it prints, scaled down to fit the screen. */
export function LabelPreview({ html, design }: { html: string; design: ResiDesign }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [sheets, setSheets] = useState(1);
  const sheet = paperMm(design);
  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  function countSheets(frame: HTMLIFrameElement, tries = 40) {
    const page = frame.contentDocument;
    if (page?.documentElement.hasAttribute('data-fit')) setSheets(Math.max(1, page.querySelectorAll('.label').length));
    else if (tries > 0) setTimeout(() => countSheets(frame, tries - 1), 100);
  }

  const width = sheet.w * PX_PER_MM;
  const scale = room ? Math.min(1, room / width) : 1;
  const height = sheet.h * PX_PER_MM * Math.min(sheets, MAX_SHEETS_SHOWN);
  return (
    <div className="print:hidden">
      <p role="status" className="mb-2 text-sm text-neutral-700">Pratinjau {paperLabel(design)} · {sheets} lembar</p>
      <div ref={box} className="overflow-hidden" style={{ height: height * scale }}>
        <iframe title="Pratinjau resi ZARQA" srcDoc={html} onLoad={(event) => countSheets(event.currentTarget)} className="origin-top-left border-0 bg-white"
          style={{ width: width + (sheets > MAX_SHEETS_SHOWN ? 16 : 0), height, transform: `scale(${scale})`, outline: '1px solid #d4d4d4' }} />
      </div>
    </div>
  );
}
