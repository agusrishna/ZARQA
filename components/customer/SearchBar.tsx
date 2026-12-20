'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Search, ArrowLeft } from 'lucide-react';
import { searchHref, type SearchSort } from '@/lib/product/search';

export function SearchBar({ initialQuery = '', sort }: { initialQuery?: string; sort?: SearchSort }) {
  const router = useRouter();
  const [value, setValue] = useState(initialQuery);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const q = value.trim();
    // Keep an explicit sort when searching again; relevance is the default with a query.
    const fallback: SearchSort = q ? 'relevance' : 'newest';
    const keep = sort && sort !== 'relevance' && sort !== 'newest' ? sort : fallback;
    router.push(searchHref(q, keep));
  }

  return (
    <form role="search" onSubmit={handleSubmit} className="flex items-center gap-2 border-b border-neutral-200 bg-neutral-900 px-4 py-3">
      <button type="button" onClick={() => router.back()} aria-label="Kembali" className="text-white">
        <ArrowLeft size={20} />
      </button>
      <div className="flex flex-1 items-center gap-2 rounded-full bg-white px-3 py-2">
        <Search size={16} className="text-neutral-400" />
        <input
          autoFocus
          type="search"
          aria-label="Cari produk"
          maxLength={100}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Cari produk..."
          className="flex-1 text-sm text-neutral-900 outline-none placeholder:text-neutral-400"
        />
      </div>
    </form>
  );
}
