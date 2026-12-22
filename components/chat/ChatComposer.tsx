'use client';

import { useState, type ReactNode } from 'react';
import { CirclePlus, ImagePlus, SendHorizontal, Smile, X } from 'lucide-react';
import { ChatPhotoButton } from '@/components/chat/ChatPhotos';
import { EMOJIS } from '@/lib/chat/room';
import { MESSAGE_MAX_CHARS } from '@/lib/data/shopChat';

export interface ChatTool { label: string; icon: ReactNode; onClick: () => void }

/** Message box with an emoji row and a panel of things to send. */
export function ChatComposer({ draft, onDraft, onSend, onPhoto, tools, disabled, note, error, className }: {
  draft: string; onDraft: (draft: string) => void; onSend: () => void; onPhoto: (photo: Blob) => Promise<string>;
  tools: ChatTool[]; disabled: boolean; note?: string; error?: string; className?: string;
}) {
  const [panel, setPanel] = useState<'emoji' | 'tools' | null>(null);
  const tile = 'flex flex-col items-center gap-1 text-xs text-neutral-700 disabled:opacity-40';
  const face = 'flex size-12 items-center justify-center rounded-xl bg-neutral-100 text-accent';
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSend(); }} className={`border-t border-neutral-200 bg-white px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))] pt-2 ${className ?? ''}`}>
      {error && <p role="alert" className="pb-1 text-xs text-red-700">{error}</p>}
      {note && <p className="pb-1 text-xs text-neutral-600">{note}</p>}
      <div className="flex items-end gap-2">
        <button type="button" aria-label={panel === 'tools' ? 'Tutup pilihan' : 'Kirim foto, produk, atau pesanan'} aria-expanded={panel === 'tools'} onClick={() => setPanel(panel === 'tools' ? null : 'tools')}
          className="flex size-11 shrink-0 items-center justify-center text-neutral-700">{panel === 'tools' ? <X size={26} aria-hidden /> : <CirclePlus size={26} aria-hidden />}</button>
        <div className="flex min-w-0 flex-1 items-end rounded-3xl border border-neutral-300 bg-white pl-4 pr-1">
          <label htmlFor="chat-draft" className="sr-only">Tulis pesan</label>
          <textarea id="chat-draft" value={draft} rows={draft.includes('\n') ? 4 : Math.min(4, Math.ceil(draft.length / 25) || 1)} maxLength={MESSAGE_MAX_CHARS} onChange={(e) => onDraft(e.target.value)} placeholder="Tulis pesan…"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(pointer: fine)').matches) { e.preventDefault(); onSend(); } }}
            className="min-w-0 flex-1 resize-none bg-transparent py-2.5 text-base outline-none" />
          <button type="button" aria-label="Emoji" aria-expanded={panel === 'emoji'} onClick={() => setPanel(panel === 'emoji' ? null : 'emoji')} className="flex size-11 shrink-0 items-center justify-center text-neutral-600"><Smile size={24} aria-hidden /></button>
        </div>
        {draft.trim() && <button type="submit" aria-label="Kirim" disabled={disabled} className="flex size-11 shrink-0 items-center justify-center text-accent disabled:opacity-40"><SendHorizontal size={26} aria-hidden /></button>}
      </div>
      {panel === 'emoji' && (
        <div className="grid grid-cols-10 gap-1 pt-2 text-xl">
          {EMOJIS.map((emoji) => <button key={emoji} type="button" onClick={() => onDraft((draft + emoji).slice(0, MESSAGE_MAX_CHARS))} aria-label={`Sisipkan ${emoji}`}>{emoji}</button>)}
        </div>
      )}
      {panel === 'tools' && (
        <div className="grid grid-cols-5 gap-2 pb-1 pt-3">
          <ChatPhotoButton disabled={disabled} onSend={onPhoto} className={tile}><span className={face}><ImagePlus size={24} aria-hidden /></span>Foto</ChatPhotoButton>
          {tools.map((tool) => <button key={tool.label} type="button" disabled={disabled} onClick={tool.onClick} className={tile}><span className={face} aria-hidden="true">{tool.icon}</span>{tool.label}</button>)}
        </div>
      )}
    </form>
  );
}
