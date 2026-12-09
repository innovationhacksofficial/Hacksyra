"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, query, where } from "firebase/firestore";
import { ArrowRight, Code2, ExternalLink, Github, Play, Search, Youtube } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery } from "@/lib/data/live";
import { extractYouTubeId } from "@/components/hackathons/ProjectSubmissionPreview";
import { Button, CardSkeleton, EmptyState, Input, NotConfigured } from "@/components/ui";
import type { Project } from "@/types";

function ProjectsGalleryInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");
  const { firebaseUser, role, isAdmin, loading: authLoading, notConfigured } = useAuth();

  const [search, setSearch] = useState("");
  const [techFilter, setTechFilter] = useState("all");

  useEffect(() => {
    if (highlightId) {
      router.replace(`/projects/${encodeURIComponent(highlightId)}`);
    }
  }, [highlightId, router]);

  const { data: rawProjects, isLoading } = useLiveQuery<Project>(
    ["my-projects", firebaseUser?.uid ?? null, isAdmin ? "admin" : "user"],
    firebaseUser?.uid
      ? () =>
          isAdmin
            ? query(collection(clientDb(), COLLECTIONS.PROJECTS))
            : query(
                collection(clientDb(), COLLECTIONS.PROJECTS),
                where("memberIds", "array-contains", firebaseUser.uid)
              )
      : null
  );

  const projects = useMemo(
    () =>
      rawProjects
        ? [...rawProjects]
            .filter((p) => !p.deletedAt)
            .sort((a, b) => (b.likesCount ?? 0) - (a.likesCount ?? 0))
            .slice(0, 80)
        : undefined,
    [rawProjects]
  );

  const allTechs = useMemo(() => {
    const s = new Set<string>();
    (projects ?? []).forEach((p) => (p.technologies ?? []).forEach((t) => s.add(t)));
    return Array.from(s).slice(0, 12);
  }, [projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (projects ?? []).filter((p) => {
      if (techFilter !== "all" && !(p.technologies ?? []).includes(techFilter)) return false;
      if (q && !`${p.title} ${p.tagline ?? ""} ${(p.technologies ?? []).join(" ")}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [projects, search, techFilter]);

  if (highlightId) {
    return (
      <div className="container-app py-10 grid grid-cols-1 md:grid-cols-3 gap-5">
        <CardSkeleton />
        <CardSkeleton />
        <CardSkeleton />
      </div>
    );
  }

  return (
    <div className="container-app py-8 sm:py-10 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <span className="section-tag">My Projects</span>
          <h1 className="font-display font-bold text-3xl sm:text-4xl text-slate-900">Your Submitted Projects</h1>
          <p className="text-sm sm:text-base text-slate-600 mt-1">
            Only team members who submitted a project can see it here. Organizers review all entries via Submissions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {(role === "organizer" || role === "super_admin") && (
            <Button
              href="/organizer/submissions"
              variant="secondary"
              className="!rounded-full !border-[#1565D8]/40 !text-[#1565D8]"
            >
              Organizer Submissions
            </Button>
          )}
          <Button
            href="/dashboard/projects"
            className="!rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !border-0 !shadow-md hover:!shadow-lg"
          >
            Submit Your Project
          </Button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1">
          <Input
            placeholder="Search projects or technologies..."
            leftAdornment={<Search size={16} />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select value={techFilter} onChange={(e) => setTechFilter(e.target.value)} className="input sm:w-48">
          <option value="all">All technologies</option>
          {allTechs.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {notConfigured ? (
        <NotConfigured service="Firestore" />
      ) : authLoading || (firebaseUser && isLoading) ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : !firebaseUser ? (
        <EmptyState
          icon={<Code2 size={22} />}
          title="Projects are private to their creators"
          description="Log in to view the projects you submitted. Organizers can inspect all hackathon submissions from the Organizer Submissions console."
          action={<Button href="/login?next=/projects">Log in to View Projects</Button>}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Code2 size={22} />}
          title="No submitted projects yet"
          description="Submitted projects are visible only to team members who submitted them, and to organizers inside Organizer Submissions."
          action={
            role === "organizer" ? (
              <Button href="/organizer/submissions">Go to Organizer Submissions</Button>
            ) : (
              <Button href="/dashboard/projects">Submit a Project</Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((p) => {
            const ytId = p.demoVideoUrl ? extractYouTubeId(p.demoVideoUrl) : null;
            const previewImg = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : p.coverImage;
            return (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="group card-hover overflow-hidden flex flex-col justify-between bg-white"
              >
                <div>
                  <div className="relative h-40 w-full bg-gradient-to-br from-[#0A2540] via-[#0F3C70] to-[#1565D8] overflow-hidden">
                    {previewImg ? (
                      <img
                        src={previewImg}
                        alt={p.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-white/85">
                        <Code2 size={32} />
                      </div>
                    )}
                    {ytId && (
                      <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold shadow-sm">
                        <Play size={11} className="fill-white" /> Video Demo
                      </span>
                    )}
                  </div>

                  <div className="p-5 pb-3 space-y-1.5">
                    <h3 className="font-display font-bold text-lg text-slate-900 group-hover:text-[#1565D8] transition-colors line-clamp-1">
                      {p.title}
                    </h3>
                    {p.tagline && <p className="text-xs sm:text-sm text-slate-600 line-clamp-2">{p.tagline}</p>}
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2 space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(p.technologies ?? []).slice(0, 4).map((t) => (
                      <span
                        key={t}
                        className="px-2.5 py-0.5 rounded-full bg-[#EEF4FF] border border-[#DCE9FF] text-[#1565D8] text-[11px] font-semibold"
                      >
                        {t}
                      </span>
                    ))}
                  </div>

                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-500">
                      {p.repositoryUrl && (
                        <span className="inline-flex items-center gap-1">
                          <Github size={12} /> Repo
                        </span>
                      )}
                      {p.demoVideoUrl && (
                        <span className="inline-flex items-center gap-1 text-red-600">
                          <Youtube size={12} /> Video
                        </span>
                      )}
                      {p.liveUrl && (
                        <span className="inline-flex items-center gap-1 text-emerald-700">
                          <ExternalLink size={12} /> Live
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 font-bold text-[#1565D8] group-hover:translate-x-0.5 transition-transform">
                      View Project <ArrowRight size={13} />
                    </span>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function ProjectsGalleryPage() {
  return (
    <Suspense
      fallback={
        <div className="container-app py-10 grid grid-cols-1 md:grid-cols-3 gap-5">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      }
    >
      <ProjectsGalleryInner />
    </Suspense>
  );
}
