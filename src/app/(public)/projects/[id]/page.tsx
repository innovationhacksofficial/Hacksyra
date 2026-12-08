"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { api } from "@/lib/api-client";
import { formatInZone } from "@/lib/domain/dates";
import {
  ProjectShowcaseView,
  type PreviewMember,
  type ShowcaseHackathonItem,
} from "@/components/hackathons/ProjectSubmissionPreview";
import { Button, EmptyState, Skeleton } from "@/components/ui";
import type { Project } from "@/types";

type ShowcaseApiResponse = {
  project: Project;
  teamName?: string;
  members: PreviewMember[];
  submittedHackathons: (ShowcaseHackathonItem & { submittedAtIso?: string })[];
  canEdit: boolean;
};

function extractStorySection(markdown: string, heading: string): string {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^##\\s+${escaped}\\s*\\n([\\s\\S]*?)(?=^##\\s+|(?![\\s\\S]))`, "im");
  const m = markdown.match(re);
  return m?.[1]?.trim() ?? "";
}

export default function ProjectShowcasePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<ShowcaseApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    api<ShowcaseApiResponse>(`/api/projects/${encodeURIComponent(id)}/showcase`)
      .then((res) => {
        if (active) {
          setData(res);
          setError(null);
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Could not load project.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="w-full space-y-6">
        <Skeleton className="h-52 w-full" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4">
          <Skeleton className="h-96 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (error || !data?.project) {
    return (
      <div className="container-app py-12 max-w-xl">
        <EmptyState
          title="Project unavailable"
          description={error || "This project could not be found or is private."}
          action={<Button href="/projects">Browse Projects</Button>}
        />
      </div>
    );
  }

  const p = data.project;
  const desc = p.description ?? "";
  const sections = [
    { title: "Our Idea", body: p.inspiration?.trim() || extractStorySection(desc, "Our Idea") },
    { title: "Key Features", body: p.achievements?.trim() || extractStorySection(desc, "Key Features") },
    { title: "How we developed", body: p.howItWorks?.trim() || extractStorySection(desc, "How we developed") },
    { title: "Challenges Faced", body: p.challenges?.trim() || extractStorySection(desc, "Challenges Faced") },
    { title: "Key Learnings", body: p.lessonsLearned?.trim() || extractStorySection(desc, "Key Learnings") },
    { title: "Future Plans", body: p.futurePlans?.trim() || extractStorySection(desc, "Future Plans") },
  ];

  const hackathons: ShowcaseHackathonItem[] = (data.submittedHackathons ?? []).map((h) => ({
    ...h,
    submittedAtLabel: h.submittedAtIso ? formatInZone(new Date(h.submittedAtIso)) : undefined,
  }));

  const primaryHackSlug = hackathons[0]?.hackathonSlug;

  return (
    <ProjectShowcaseView
      projectName={p.title}
      shortDescription={p.tagline ?? ""}
      heroBanner={hackathons[0]?.hackathonBanner}
      sections={sections}
      fallbackMarkdown={desc}
      technologies={p.technologies ?? []}
      githubUrl={p.repositoryUrl ?? ""}
      youtubeUrl={p.demoVideoUrl ?? ""}
      pptxUrl={p.documentationUrl ?? ""}
      liveUrl={p.liveUrl ?? ""}
      teamName={data.teamName}
      teamMembers={data.members ?? []}
      submittedHackathons={hackathons}
      onBack={() => router.back()}
      backLabel="Back"
      editHref={
        data.canEdit
          ? primaryHackSlug
            ? `/hackathons/${primaryHackSlug}/register`
            : "/dashboard/projects"
          : undefined
      }
    />
  );
}
