"use client";

import { safeExternalHref } from "@/lib/security";
import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Crown,
  Edit3,
  ExternalLink,
  Github,
  Globe,
  Link2,
  Play,
  Presentation,
  Trophy,
  Youtube,
} from "lucide-react";
import { Markdown } from "@/components/common/Markdown";
import { StatusBadge } from "@/components/ui";

export type PreviewMember = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  email?: string | null;
  isCaptain?: boolean;
};

export type ShowcaseHackathonItem = {
  hackathonId: string;
  hackathonName: string;
  hackathonSlug?: string;
  hackathonLogo?: string;
  hackathonBanner?: string;
  status?: string;
  trackNames?: string[];
  submittedAtLabel?: string;
};

export function extractYouTubeId(rawUrl: string): string | null {
  const input = (rawUrl || "").trim();
  if (!input) return null;
  try {
    const u = new URL(input);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = u.pathname.split("/").filter(Boolean)[0];
      return id && /^[a-zA-Z0-9_-]{6,20}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      const v = u.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) return v;
      const parts = u.pathname.split("/").filter(Boolean);
      if (parts.length >= 2 && ["shorts", "embed", "live", "v"].includes(parts[0])) {
        return /^[a-zA-Z0-9_-]{6,20}$/.test(parts[1]) ? parts[1] : null;
      }
    }
  } catch {
    /* ignore invalid URL */
  }
  return null;
}

function formatLinkLabel(url: string, fallback: string): string {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return fallback;
  }
}

export function YouTubePreviewPlayer({
  url,
  title,
}: {
  url: string;
  title: string;
}) {
  const videoId = extractYouTubeId(url);
  const [playing, setPlaying] = useState(false);
  const [thumbQuality, setThumbQuality] = useState<"maxresdefault" | "hqdefault">("maxresdefault");

  if (!url.trim()) return null;

  if (!videoId) {
    const safeVideo = safeExternalHref(url);
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
          <Youtube size={18} className="text-red-600 shrink-0" />
          <span>Demo Video</span>
        </div>
        {safeVideo && (
          <a
            href={safeVideo}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1565D8] hover:underline"
          >
            Open video <ExternalLink size={13} />
          </a>
        )}
      </div>
    );
  }

  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  const thumbSrc = `https://i.ytimg.com/vi/${videoId}/${thumbQuality}.jpg`;

  return (
    <div className="space-y-2">
      <div className="relative aspect-video w-full rounded-xl overflow-hidden bg-slate-950 border border-slate-800 shadow-md">
        {playing ? (
          <iframe
            src={`https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0`}
            title={title || "YouTube demo video"}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="w-full h-full border-0"
          />
        ) : (
          <div
            role="button"
            tabIndex={0}
            aria-label={`Play ${title || "demo video"}`}
            onClick={() => setPlaying(true)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setPlaying(true);
              }
            }}
            className="group relative w-full h-full cursor-pointer select-none"
          >
            <img
              src={thumbSrc}
              alt={title || "YouTube video thumbnail"}
              onError={() => {
                if (thumbQuality === "maxresdefault") setThumbQuality("hqdefault");
              }}
              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/70 via-black/15 to-black/70" />

            {/* Top title bar */}
            <div className="absolute top-0 inset-x-0 px-4 py-3 flex items-center gap-2.5 text-white">
              <div className="w-7 h-7 rounded-full bg-red-600 flex items-center justify-center shrink-0 shadow-sm">
                <Youtube size={14} />
              </div>
              <p className="font-display font-semibold text-xs sm:text-sm truncate drop-shadow">
                {title || "Project Demo Video"}
              </p>
            </div>

            {/* Center YouTube-style Play Button */}
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="w-16 h-11 rounded-xl bg-[#FF0000] group-hover:bg-[#E60000] group-hover:scale-110 transition-all duration-200 flex items-center justify-center shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
                <Play size={22} className="text-white fill-white ml-0.5" />
              </span>
            </div>

            {/* Bottom-right Watch on YouTube badge */}
            <a
              href={watchUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-black/85 hover:bg-black text-white text-xs font-semibold border border-white/15 shadow-md transition-colors"
            >
              <span>Watch on</span>
              <span className="inline-flex items-center gap-1 font-bold">
                <Youtube size={14} className="text-[#FF0000]" /> YouTube
              </span>
            </a>
          </div>
        )}
      </div>

      {playing && (
        <div className="flex justify-end">
          <a
            href={watchUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-[#1565D8]"
          >
            <Youtube size={14} className="text-red-600" /> Watch on YouTube <ExternalLink size={12} />
          </a>
        </div>
      )}
    </div>
  );
}

export function ProjectShowcaseView({
  projectName,
  shortDescription,
  heroBanner,
  sections,
  fallbackMarkdown,
  technologies,
  githubUrl,
  youtubeUrl,
  pptxUrl,
  liveUrl,
  teamName,
  teamMembers,
  submittedHackathons,
  onBack,
  backLabel = "Back to Submission",
  onEditProject,
  editHref,
}: {
  projectName: string;
  shortDescription: string;
  heroBanner?: string;
  sections: { title: string; body: string }[];
  fallbackMarkdown?: string;
  technologies: string[];
  githubUrl: string;
  youtubeUrl: string;
  pptxUrl: string;
  liveUrl?: string;
  teamName?: string;
  teamMembers: PreviewMember[];
  submittedHackathons: ShowcaseHackathonItem[];
  onBack?: () => void;
  backLabel?: string;
  onEditProject?: () => void;
  editHref?: string;
}) {
  const nonEmptySections = sections.filter((s) => s.body.trim().length > 0);
  const effectiveBanner = heroBanner?.trim() || submittedHackathons.find((h) => h.hackathonBanner)?.hackathonBanner;

  return (
    <div className="w-full min-h-[calc(100vh-68px)] bg-white">
      {/* Hero Header (clean split alignment so banner never clips or clashes with project title) */}
      <div className="w-full border-b border-slate-200 bg-gradient-to-br from-[#F8FBFF] via-white to-[#EEF4FF]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          {effectiveBanner ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
              <div className="lg:col-span-5">
                <div className="relative aspect-video w-full rounded-2xl overflow-hidden border border-[#DCE9FF] bg-white shadow-sm">
                  <img
                    src={effectiveBanner}
                    alt={`${projectName || "Project"} hackathon banner`}
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>
              <div className="lg:col-span-7 space-y-2.5 text-center lg:text-left">
                {submittedHackathons[0]?.hackathonName && (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#DCE9FF] text-[#1565D8] text-xs font-bold">
                    <Trophy size={12} /> {submittedHackathons[0].hackathonName}
                  </span>
                )}
                <h1 className="font-display font-extrabold text-2xl sm:text-4xl tracking-tight text-slate-900">
                  {projectName || "Untitled Project"}
                </h1>
                {shortDescription && (
                  <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl mx-auto lg:mx-0">
                    {shortDescription}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center space-y-2.5 max-w-3xl mx-auto py-4">
              <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight text-slate-900">
                {projectName || "Untitled Project"}
              </h1>
              {shortDescription && (
                <p className="text-sm sm:text-lg text-slate-600 leading-relaxed">
                  {shortDescription}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Sub-navigation bar: STORY only */}
      <div className="w-full border-b border-slate-200 bg-white sticky top-[64px] md:top-[68px] z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-6 sm:gap-8 overflow-x-auto">
            <span className="py-4 text-xs sm:text-sm font-bold tracking-wider border-b-2 border-slate-900 text-slate-900 whitespace-nowrap">
              STORY
            </span>
          </div>

          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer transition-colors"
            >
              <ArrowLeft size={13} /> {backLabel}
            </button>
          )}
        </div>
      </div>

      {/* Main 2-column full-page body */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        {/* LEFT MAIN COLUMN */}
        <div className="lg:col-span-8 space-y-7">
          {/* YouTube Thumbnail + Inline Play + Watch on YouTube */}
          {youtubeUrl.trim() && <YouTubePreviewPlayer url={youtubeUrl} title={projectName} />}

          {/* Story Sections (One by One) */}
          {nonEmptySections.length > 0 ? (
            nonEmptySections.map((sec, idx) => (
              <section
                key={sec.title}
                className={idx === 0 ? "space-y-3 pt-1" : "space-y-3 pt-6 border-t border-slate-200"}
              >
                <h2 className="font-display font-bold text-2xl text-slate-900">{sec.title}</h2>
                <div className="text-sm sm:text-base text-slate-700 leading-relaxed">
                  <Markdown content={sec.body} />
                </div>
              </section>
            ))
          ) : fallbackMarkdown?.trim() ? (
            <section className="space-y-3 pt-1">
              <div className="text-sm sm:text-base text-slate-700 leading-relaxed">
                <Markdown content={fallbackMarkdown} />
              </div>
            </section>
          ) : null}

          {/* Built With */}
          {technologies.length > 0 && (
            <section className="space-y-3 pt-6 border-t border-slate-200">
              <h2 className="font-display font-bold text-2xl text-slate-900">Built With</h2>
              <div className="flex flex-wrap gap-2">
                {technologies.map((tech) => (
                  <span
                    key={tech}
                    className="px-3 py-1 rounded bg-[#F1F5F9] border border-slate-200 text-[#0B3B4E] text-xs sm:text-sm font-medium"
                  >
                    {tech}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Try it out */}
          {(githubUrl.trim() || liveUrl?.trim() || youtubeUrl.trim() || pptxUrl.trim()) && (
            <section className="space-y-3 pt-6 border-t border-slate-200">
              <h2 className="font-display font-bold text-2xl text-slate-900">Try it out</h2>
              <ul className="space-y-2.5 text-sm sm:text-base">
                {githubUrl.trim() && (
                  <li>
                    <a
                      href={githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-[#1D6FB8] hover:underline font-medium"
                    >
                      <Github size={16} className="text-slate-700 shrink-0" />
                      <span>GitHub Repo</span>
                      <ExternalLink size={13} className="opacity-70" />
                    </a>
                  </li>
                )}
                {liveUrl?.trim() && (
                  <li>
                    <a
                      href={liveUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-[#1D6FB8] hover:underline font-medium"
                    >
                      <Link2 size={16} className="text-slate-700 shrink-0" />
                      <span>{formatLinkLabel(liveUrl, "Live Deployment")}</span>
                      <ExternalLink size={13} className="opacity-70" />
                    </a>
                  </li>
                )}
                {youtubeUrl.trim() && (
                  <li>
                    <a
                      href={youtubeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-[#1D6FB8] hover:underline font-medium"
                    >
                      <Youtube size={16} className="text-red-600 shrink-0" />
                      <span>YouTube Demo Video</span>
                      <ExternalLink size={13} className="opacity-70" />
                    </a>
                  </li>
                )}
                {pptxUrl.trim() && (
                  <li>
                    <a
                      href={pptxUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-[#1D6FB8] hover:underline font-medium"
                    >
                      <Presentation size={16} className="text-slate-700 shrink-0" />
                      <span>Presentation Deck (PPTX)</span>
                      <ExternalLink size={13} className="opacity-70" />
                    </a>
                  </li>
                )}
              </ul>
            </section>
          )}
        </div>

        {/* RIGHT SIDEBAR (Edit project, SUBMITTED TO, CREATED BY) */}
        <aside className="lg:col-span-4 space-y-6">
          {onEditProject ? (
            <button
              type="button"
              onClick={onEditProject}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E73BE] hover:bg-[#185FA0] text-white text-sm font-bold shadow-xs transition-colors cursor-pointer"
            >
              <Edit3 size={15} /> Edit project
            </button>
          ) : editHref ? (
            <Link
              href={editHref}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#1E73BE] hover:bg-[#185FA0] text-white text-sm font-bold shadow-xs transition-colors"
            >
              <Edit3 size={15} /> Edit project
            </Link>
          ) : null}

          {/* SUBMITTED TO */}
          {submittedHackathons.length > 0 && (
            <div className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Submitted to</p>
              <div className="space-y-2.5">
                {submittedHackathons.map((h) => (
                  <div
                    key={h.hackathonId}
                    className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70"
                  >
                    {h.hackathonLogo ? (
                      <img
                        src={h.hackathonLogo}
                        alt={h.hackathonName}
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200 bg-white shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-[#0E4C66] text-white flex items-center justify-center shrink-0">
                        <Trophy size={18} />
                      </div>
                    )}
                    <div className="min-w-0 space-y-1">
                      {h.hackathonSlug ? (
                        <Link
                          href={`/hackathons/${h.hackathonSlug}`}
                          className="font-display font-bold text-sm text-[#1D6FB8] hover:underline leading-snug block"
                        >
                          {h.hackathonName}
                        </Link>
                      ) : (
                        <p className="font-display font-bold text-sm text-[#1D6FB8] leading-snug">{h.hackathonName}</p>
                      )}
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge status={h.status || "submitted"} />
                        {(h.trackNames ?? []).map((tr) => (
                          <span
                            key={tr}
                            className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-medium text-slate-600"
                          >
                            {tr}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CREATED BY */}
          <div className="space-y-3 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Created by</p>
              {teamName && (
                <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                  {teamName}
                </span>
              )}
            </div>

            {teamMembers.length > 0 ? (
              <div className="space-y-3">
                {teamMembers.map((m) => {
                  const initials = (m.displayName || "B")
                    .split(" ")
                    .map((part) => part[0])
                    .join("")
                    .slice(0, 2)
                    .toUpperCase();
                  return (
                    <div key={m.uid} className="flex items-center gap-3">
                      {m.photoURL ? (
                        <img
                          src={m.photoURL}
                          alt={m.displayName}
                          referrerPolicy="no-referrer"
                          className="w-11 h-11 rounded-full object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-full bg-[#1565D8] text-white text-xs font-bold flex items-center justify-center shrink-0">
                          {initials}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <p className="font-display font-bold text-sm text-[#1D6FB8] truncate">{m.displayName}</p>
                          {m.isCaptain && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-bold shrink-0">
                              <Crown size={9} /> Lead
                            </span>
                          )}
                        </div>
                        {m.email ? (
                          <p className="text-xs text-slate-500 truncate">{m.email}</p>
                        ) : (
                          <p className="text-xs text-slate-400 flex items-center gap-1">
                            <Globe size={11} /> Builder
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-slate-500">Builder team</p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
