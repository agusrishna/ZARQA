'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Search, ArrowLeft } from 'lucide-react';

export function SearchBar({ initialQuery = '' }: { initialQuery?: string }) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const q = value.trim();
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : '/search');
  }

  return (
    <form onSubmit={handleSubmit} className="flex items-center gap-2 border-b border-neutral-200 bg-neutral-900 px-4 py-3">
      <button type="button" onClick={() => router.back()} className="text-white">
        <ArrowLeft size={20} />
      </button>
      <div className="flex flex-1 items-center gap-2 rounded-full bg-white px-3 py-2">
        <Search size={16} className="text-neutral-400" />
        <input
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Cari produk..."
          className="flex-1 text-sm text-neutral-900 outline-none placeholder:text-neutral-400"
        />
      </div>
    </form>
  );
}
