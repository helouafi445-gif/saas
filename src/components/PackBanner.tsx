import { useState } from 'react';
import { Globe, Megaphone, Search, Share2, Package } from 'lucide-react';
import { Pack } from '../types';
import { CORE_PACK_IDS } from '../data/defaults';

interface PackBannerProps {
  pack: Pack;
}

export function PackBanner({ pack }: PackBannerProps) {
  const [imageFailed, setImageFailed] = useState(false);

  const Icon =
    pack.id === CORE_PACK_IDS.SOCIAL
      ? Share2
      : pack.id === CORE_PACK_IDS.WEB
        ? Globe
        : pack.id === CORE_PACK_IDS.SEO
          ? Search
          : pack.id === CORE_PACK_IDS.SEA
            ? Megaphone
            : Package;

  if (pack.imageUrl && !imageFailed) {
    return (
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100 dark:bg-slate-800">
        <img
          src={pack.imageUrl}
          alt={pack.name}
          referrerPolicy="no-referrer"
          onError={() => setImageFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/30 via-transparent to-transparent"
          aria-hidden="true"
        />
      </div>
    );
  }

  return (
    <div
      className="relative flex aspect-[16/9] w-full flex-col items-center justify-center gap-2 overflow-hidden bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900"
      aria-label={pack.name}
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-xl text-white"
        style={{ backgroundColor: pack.color || '#1D4ED8' }}
      >
        <Icon className="h-6 w-6" />
      </div>
      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
        {pack.shortLabel}
      </span>
    </div>
  );
}
