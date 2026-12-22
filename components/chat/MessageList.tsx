'use client';

import { useEffect, useRef } from 'react';
import { Check, CheckCheck } from 'lucide-react';
import { ChatPhoto } from '@/components/chat/ChatPhotos';
import { MessageCard } from '@/components/chat/ChatCards';
import { MessageText } from '@/components/chat/SharedProduct';
import { clockLabel, dayLabel, daySeparators, seenByStaff } from '@/lib/chat/room';
import type { ChatMessage, MessageSender } from '@/lib/data/shopChat';

/** The conversation as both sides see it; the viewer's own messages are on the right. */
export function MessageList({ messages, viewer, nowMs, more, onMore }: {
  messages: ChatMessage[]; viewer: MessageSender; nowMs: number; more?: boolean; onMore: () => void;
}) {
  const bottom = useRef<HTMLDivElement>(null);
  const newest = messages.at(-1)?.id;
  useEffect(() => { bottom.current?.scrollIntoView({ block: 'end' }); }, [newest]);
  const separators = daySeparators(messages.map((m) => m.at));
  const seen = seenByStaff(messages);
  return (
    <div role="log" aria-label="Riwayat pesan" className="space-y-2">
      {more && <p className="text-center"><button type="button" onClick={onMore} className="min-h-10 px-3 text-sm text-accent">Lihat pesan sebelumnya</button></p>}
      {messages.map((m, i) => {
        const mine = m.sender === viewer;
        return (
          <div key={m.id}>
            {separators[i] && m.at > 0 && <p className="my-3 text-center"><span className="rounded-md bg-white px-3 py-1 text-xs text-neutral-600 shadow-sm">{dayLabel(m.at, nowMs)}</span></p>}
            <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm shadow-sm ${mine ? 'rounded-tr-sm bg-accent-soft' : 'rounded-tl-sm bg-white'}`}>
                <span className="sr-only">{mine ? 'Anda' : viewer === 'buyer' ? 'ZARQA' : 'Pembeli'}: </span>
                {m.photo ? <ChatPhoto path={m.photo} /> : m.card ? <MessageCard card={m.card} viewer={viewer} /> : <MessageText text={m.text} />}
                <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-neutral-600">
                  {m.auto && <span className="mr-1">Balasan otomatis</span>}
                  {m.at > 0 && clockLabel(m.at)}
                  {mine && viewer === 'buyer' && (seen[i] ? <CheckCheck size={14} className="text-emerald-700" aria-label="Dibalas" /> : <Check size={14} aria-label="Terkirim" />)}
                </p>
              </div>
            </div>
          </div>
        );
      })}
      <div ref={bottom} className="scroll-mb-60" />
    </div>
  );
}
