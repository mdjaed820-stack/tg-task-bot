import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Calendar, CheckCircle2, Sparkles, Tag } from 'lucide-react';
import releasesData from '@/src/data/releases.json';

type ReleaseBadge = 'LATEST' | 'STABLE' | 'MAJOR' | 'BETA';

interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  badge: ReleaseBadge;
  highlights: string[];
}

interface ReleasesFeed {
  project: string;
  latest_version: string;
  updated_at: string;
  releases: ReleaseEntry[];
}

const feed = releasesData as ReleasesFeed;

export const metadata: Metadata = {
  title: `Release Notes — ${feed.project}`,
  description: `Latest updates, new features, and improvements for ${feed.project} (${feed.latest_version}).`,
};

function formatReleaseDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function badgeClasses(badge: ReleaseBadge): string {
  switch (badge) {
    case 'LATEST':
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35';
    case 'MAJOR':
      return 'bg-indigo-500/15 text-indigo-300 border-indigo-400/35';
    case 'BETA':
      return 'bg-amber-500/15 text-amber-300 border-amber-400/35';
    case 'STABLE':
    default:
      return 'bg-white/[0.06] text-zinc-200 border-white/15';
  }
}

export default function ReleasesPage() {
  return (
    <div className="min-h-[75vh] bg-[#0b0c12] rounded-3xl border border-white/10 p-5 sm:p-8 lg:p-10 space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-5 pb-6 border-b border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 hover:text-zinc-100 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to {feed.project}</span>
          </Link>

          <div className="inline-flex items-center gap-2 rounded-full bg-indigo-500/15 border border-indigo-400/30 px-3.5 py-1.5 text-xs font-semibold text-indigo-200">
            <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
            <span>Current Version</span>
            <span className="font-mono text-emerald-300">{feed.latest_version}</span>
          </div>
        </div>

        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-zinc-50">
            {feed.project} Release Notes
          </h1>
          <p className="text-sm text-zinc-400 max-w-2xl leading-relaxed">
            Every feature upgrade, speed improvement, and reliability refinement shipped for{' '}
            {feed.project} — kept transparent and up to date.
          </p>
          <p className="text-xs text-zinc-500 inline-flex items-center gap-1.5 pt-0.5">
            <Calendar className="w-3.5 h-3.5 text-zinc-500" />
            <span>Last updated {formatReleaseDate(feed.updated_at)}</span>
          </p>
        </div>
      </div>

      {/* Vertical Release Timeline */}
      <ol className="relative space-y-6 before:content-[''] before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-px before:bg-white/10">
        {feed.releases.map((release, index) => {
          const isCurrent = release.version === feed.latest_version || index === 0;
          return (
            <li
              key={release.version}
              id={release.version}
              className="relative pl-10 sm:pl-12"
            >
              {/* Timeline node */}
              <span
                aria-hidden="true"
                className={`absolute left-[9px] top-6 w-3.5 h-3.5 rounded-full border-2 ${
                  isCurrent
                    ? 'bg-emerald-400 border-[#0b0c12] ring-4 ring-emerald-500/20'
                    : 'bg-indigo-400 border-[#0b0c12] ring-4 ring-indigo-500/15'
                }`}
              />

              {/* Release Card */}
              <article
                className={`rounded-2xl border p-5 sm:p-6 space-y-4 transition-colors ${
                  isCurrent
                    ? 'bg-[#11131e] border-indigo-400/30'
                    : 'bg-[#0f111a] border-white/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-zinc-50 bg-white/[0.05] border border-white/10 px-2.5 py-1 rounded-lg">
                      <Tag className="w-3.5 h-3.5 text-indigo-400" />
                      {release.version}
                    </span>

                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[11px] font-semibold tracking-wider uppercase ${badgeClasses(
                        release.badge
                      )}`}
                    >
                      {release.badge}
                    </span>
                  </div>

                  <time
                    dateTime={release.date}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400"
                  >
                    <Calendar className="w-3.5 h-3.5 text-zinc-500" />
                    {formatReleaseDate(release.date)}
                  </time>
                </div>

                <h2 className="text-base sm:text-lg font-semibold text-zinc-100 leading-snug">
                  {release.title}
                </h2>

                <ul className="space-y-2.5 pt-1">
                  {release.highlights.map((item, i) => (
                    <li
                      key={i}
                      className="flex items-start gap-2.5 text-sm text-zinc-300 leading-relaxed"
                    >
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
