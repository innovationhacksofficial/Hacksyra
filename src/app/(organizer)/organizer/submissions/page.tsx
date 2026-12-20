"use client";

import { useEffect, useMemo, useState } from "react";
import { collection, doc, query, where } from "firebase/firestore";
import { Clock, Download, ExternalLink, FileCode2, Github, Presentation, Search, Trophy, Users, Youtube } from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { api } from "@/lib/api-client";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveDoc, useLiveQuery } from "@/lib/data/live";
import { sortByTime, useMyHackathons } from "@/lib/data/hooks";
import { csvCell, safeExternalHref } from "@/lib/security";
import { formatInZone, toDate } from "@/lib/domain/dates";
import { Markdown } from "@/components/common/Markdown";
import { YouTubePreviewPlayer } from "@/components/hackathons/ProjectSubmissionPreview";
import { Button, CardSkeleton, DataList, EmptyState, Input, Modal, NotConfigured, PageHeader, StatusBadge } from "@/components/ui";
import type { SubmissionWithMeta } from "@/types";

type SnapshotProject = {
  title?: string;
  tagline?: string;
  description?: string;
  inspiration?: string;
  howItWorks?: string;
  challenges?: string;
  achievements?: string;
  lessonsLearned?: string;
  futurePlans?: string;
  technologies?: string[];
  repositoryUrl?: string;
  liveUrl?: string;
  demoVideoUrl?: string;
  documentationUrl?: string;
  coverImage?: string;
};

type SnapshotDoc = {
  project?: SnapshotProject;
};

type SubmissionMember = {
  uid: string;
  displayName: string;
  photoURL: string | null;
  email: string | null;
  isCaptain: boolean;
};

type OrganizerSubmissionRow = SubmissionWithMeta & {
  trackNames?: string[];
  submittedAtIso?: string;
  snapshotProject?: SnapshotProject | null;
  members?: SubmissionMember[];
};

type OrganizerSubmissionsResponse = {
  hackathons: { id: string; name: string }[];
  submissions: OrganizerSubmissionRow[];
};

export default function OrganizerSubmissionsPage() {
  const { firebaseUser, notConfigured } = useAuth();
  const uid = firebaseUser?.uid;
  const ready = Boolean(uid && firebaseReady());

  const { data: events } = useMyHackathons(uid);
  const [hackathonId, setHackathonId] = useState("all");
  useEffect(() => {
    const paramHid = new URLSearchParams(window.location.search).get("hackathonId");
    if (paramHid) setHackathonId(paramHid);
  }, []);
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<OrganizerSubmissionRow | null>(null);
  const [apiData, setApiData] = useState<OrganizerSubmissionsResponse | null>(null);
  const [apiLoading, setApiLoading] = useState(false);

  const { data: rawSubs, isLoading: liveLoading } = useLiveQuery<SubmissionWithMeta>(
    ["org-submissions", uid ?? null],
    ready ? () => query(collection(clientDb(), COLLECTIONS.SUBMISSIONS), where("organizerId", "==", uid)) : null
  );

  useEffect(() => {
    if (!uid) {
      setApiData(null);
      return;
    }
    let cancelled = false;
    setApiLoading(true);
    api<OrganizerSubmissionsResponse>("/api/organizer/submissions")
      .then((res) => {
        if (!cancelled) setApiData(res);
      })
      .catch(() => {
        if (!cancelled) setApiData(null);
      })
      .finally(() => {
        if (!cancelled) setApiLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [uid]);

  const hackathonOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of apiData?.hackathons ?? []) map.set(h.id, h.name || "Untitled");
    for (const h of events ?? []) {
      if (!map.has(h.id)) map.set(h.id, h.name || "Untitled");
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [apiData, events]);

  const subs = useMemo(() => {
    const map = new Map<string, OrganizerSubmissionRow>();
    for (const s of apiData?.submissions ?? []) {
      map.set(s.id, s);
    }
    for (const s of rawSubs ?? []) {
      if (!map.has(s.id)) map.set(s.id, s);
    }
    return sortByTime(Array.from(map.values()), (s) => s.submittedAtIso ?? s.submittedAt ?? s.updatedAt, "desc");
  }, [apiData, rawSubs]);

  const { data: liveSnapshot } = useLiveDoc<SnapshotDoc>(
    ["org-snap", selected?.snapshotId ?? null],
    selected?.snapshotId && !selected.snapshotProject && firebaseReady()
      ? () => doc(clientDb(), COLLECTIONS.SUBMISSION_SNAPSHOTS, selected.snapshotId!)
      : null
  );

  const selectedProject = selected?.snapshotProject ?? liveSnapshot?.project ?? null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (subs ?? []).filter((s) => {
      if (hackathonId !== "all" && s.hackathonId !== hackathonId) return false;
      if (statusFilter !== "all" && s.status !== statusFilter) return false;
      if (q) {
        const snap = s.snapshotProject;
        const memberText = (s.members ?? []).map((m) => `${m.displayName} ${m.email ?? ""}`).join(" ");
        const techText = (snap?.technologies ?? s.technologies ?? []).join(" ");
        const haystack = `${s.projectTitle ?? ""} ${snap?.tagline ?? s.projectTagline ?? ""} ${s.teamName ?? ""} ${s.hackathonName ?? ""} ${memberText} ${techText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [subs, hackathonId, statusFilter, search]);

  const activeHackathon = useMemo(
    () => (hackathonId !== "all" ? (events ?? []).find((e) => e.id === hackathonId) ?? null : null),
    [events, hackathonId]
  );

  function exportCsv() {
    const headers = [
      "Project Title",
      "Tagline",
      "Hackathon",
      "Status",
      "Rank",
      "Final Score",
      "Tracks",
      "Team Name",
      "Team Lead",
      "Team Members",
      "Member Emails",
      "Technologies",
      "GitHub Repo URL",
      "Live Deployment URL",
      "Demo Video URL",
      "PPTX / Docs URL",
      "Description",
      "Our Idea",
      "Key Features",
      "Target Audience",
      "Challenges",
      "USP",
      "Future Scope",
      "Submitted At",
    ];
    const escape = (v: string) => csvCell(v);
    const rows = filtered.map((s) => {
      const sp = s.snapshotProject;
      const members = s.members ?? [];
      const lead = members.find((m) => m.isCaptain)?.displayName || members[0]?.displayName || "";
      const memberNames = members.map((m) => m.displayName).join("; ");
      const memberEmails = members.map((m) => m.email || "").filter(Boolean).join("; ");
      const techs = (sp?.technologies ?? s.technologies ?? []).join("; ");
      const tracks = (s.trackNames?.length ? s.trackNames : s.trackIds ?? []).join("; ");
      return [
        sp?.title || s.projectTitle || "",
        sp?.tagline || s.projectTagline || "",
        s.hackathonName || "",
        s.status || "",
        s.rank != null ? `#${s.rank}` : "",
        typeof s.finalScore === "number" ? s.finalScore.toFixed(2) : "",
        tracks,
        s.teamName || "Solo Entry",
        lead,
        memberNames,
        memberEmails,
        techs,
        sp?.repositoryUrl || "",
        sp?.liveUrl || "",
        sp?.demoVideoUrl || "",
        sp?.documentationUrl || "",
        sp?.description || "",
        sp?.inspiration || "",
        sp?.howItWorks || "",
        sp?.challenges || "",
        sp?.achievements || "",
        sp?.lessonsLearned || "",
        sp?.futurePlans || "",
        formatInZone(toDate(s.submittedAtIso ?? s.submittedAt ?? s.updatedAt)),
      ]
        .map(escape)
        .join(",");
    });
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `submissions-${hackathonId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const isLoading = (apiLoading && apiData === null) || (liveLoading && (subs?.length ?? 0) === 0);

  if (notConfigured) return <NotConfigured service="Firestore" />;

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Project Submissions"
        description="Inspect full project submissions, export CSV reports, and download records within 3 days of winner announcement."
        actions={
          <Button
            variant="secondary"
            onClick={exportCsv}
            disabled={filtered.length === 0}
            leftIcon={<Download size={15} />}
          >
            Export CSV ({filtered.length})
          </Button>
        }
      />

      <div className="p-3.5 rounded-2xl bg-[#EEF4FF]/70 border border-[#DCE9FF] flex items-start gap-2.5 text-xs text-slate-700">
        <Clock size={15} className="text-[#1565D8] shrink-0 mt-0.5" />
        <span>
          {activeHackathon?.dataPurgedAt ? (
            <strong>Retention notice: Registration &amp; submission data for this hackathon was auto-deleted 3 days after winner announcement.</strong>
          ) : activeHackathon?.dataRetentionDeleteAt ? (
            <>
              <strong>Auto-delete scheduled:</strong> Winners announced — all submission &amp; registration data will be automatically deleted on{" "}
              <strong className="text-[#1565D8]">{formatInZone(toDate(activeHackathon.dataRetentionDeleteAt))}</strong> (3 days after announcement). Export CSV to save a copy.
            </>
          ) : (
            <>
              <strong>Data retention policy:</strong> Submission and registration records are automatically deleted <strong>3 days after winners are announced</strong>. Export CSV anytime to keep a local record.
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Input
          placeholder="Search project, team, email, tech..."
          leftAdornment={<Search size={15} />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="input" value={hackathonId} onChange={(e) => setHackathonId(e.target.value)}>
          <option value="all">All hackathons</option>
          {hackathonOptions.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
        <select className="input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">All statuses</option>
          <option value="submitted">Submitted</option>
          <option value="judged">Judged</option>
          <option value="winner">Winner</option>
        </select>
      </div>

      {isLoading ? (
        <CardSkeleton />
      ) : filtered.length === 0 ? (
        <EmptyState icon={<FileCode2 size={22} />} title="No submissions received yet" description="Teams and solo builders submitting to your hackathons appear here live." />
      ) : (
        <DataList
          items={filtered}
          keyExtractor={(s) => s.id}
          onRowClick={(s) => setSelected(s)}
          columns={[
            {
              key: "title",
              header: "Project",
              cell: (s) => (
                <div>
                  <p className="font-semibold text-slate-900">{s.projectTitle}</p>
                  <p className="text-xs text-slate-500">
                    {s.teamName || "Solo entry"}
                    {s.members && s.members.length > 0 ? ` · ${s.members.map((m) => m.displayName).join(", ")}` : ""}
                  </p>
                </div>
              ),
            },
            {
              key: "event",
              header: "Hackathon",
              cell: (s) => <span className="text-xs sm:text-sm text-slate-700">{s.hackathonName}</span>,
            },
            {
              key: "status",
              header: "Status",
              cell: (s) => (
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={s.status} />
                  {s.rank && (
                    <span className="badge-amber">
                      <Trophy size={11} /> #{s.rank}
                    </span>
                  )}
                </div>
              ),
            },
            {
              key: "score",
              header: "Score",
              cell: (s) => <span className="font-bold tabular-nums text-[#1565D8]">{typeof s.finalScore === "number" ? s.finalScore.toFixed(1) : "—"}</span>,
            },
            {
              key: "date",
              header: "Submitted",
              cell: (s) => <span className="text-xs text-slate-500">{formatInZone(toDate(s.submittedAtIso ?? s.submittedAt ?? s.updatedAt))}</span>,
            },
          ]}
        />
      )}

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.projectTitle} maxWidth="max-w-4xl">
        {selected && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <StatusBadge status={selected.status} />
              <span>{selected.teamName ? `Team: ${selected.teamName}` : "Solo entry"}</span>
              {selected.trackNames && selected.trackNames.length > 0 && (
                <span className="badge-slate">{selected.trackNames.join(" · ")}</span>
              )}
              {typeof selected.finalScore === "number" && <span className="badge-blue">Score: {selected.finalScore.toFixed(1)}</span>}
            </div>

            {selected.members && selected.members.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                  <Users size={13} className="text-[#1565D8]" /> Team Members
                </p>
                <div className="flex flex-wrap gap-2">
                  {selected.members.map((m) => (
                    <div key={m.uid} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5">
                      {m.photoURL ? (
                        <img src={m.photoURL} alt={m.displayName} className="h-6 w-6 rounded-full object-cover" />
                      ) : (
                        <div className="h-6 w-6 rounded-full bg-[#1565D8] text-white text-[10px] font-bold flex items-center justify-center">
                          {m.displayName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="text-xs">
                        <span className="font-semibold text-slate-800">{m.displayName}</span>
                        {m.isCaptain && <span className="ml-1.5 text-[10px] font-bold text-[#1565D8]">Lead</span>}
                        {m.email && <p className="text-[11px] text-slate-500">{m.email}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedProject ? (
              <>
                {selectedProject.tagline && <p className="text-sm font-medium text-slate-700">{selectedProject.tagline}</p>}

                {selectedProject.demoVideoUrl && (
                  <YouTubePreviewPlayer
                    url={selectedProject.demoVideoUrl}
                    title={selectedProject.title || selected.projectTitle || "Project"}
                  />
                )}

                <div className="flex flex-wrap gap-2">
                  {safeExternalHref(selectedProject.liveUrl) && (
                    <a href={safeExternalHref(selectedProject.liveUrl)} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm">
                      <ExternalLink size={13} /> Live Deployment
                    </a>
                  )}
                  {safeExternalHref(selectedProject.repositoryUrl) && (
                    <a
                      href={safeExternalHref(selectedProject.repositoryUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      <Github size={13} /> GitHub Repo <ExternalLink size={11} />
                    </a>
                  )}
                  {safeExternalHref(selectedProject.demoVideoUrl) && (
                    <a
                      href={safeExternalHref(selectedProject.demoVideoUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                    >
                      <Youtube size={13} /> Watch on YouTube <ExternalLink size={11} />
                    </a>
                  )}
                  {safeExternalHref(selectedProject.documentationUrl) && (
                    <a
                      href={safeExternalHref(selectedProject.documentationUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#1565D8] text-white text-xs font-semibold hover:bg-[#1254B8]"
                    >
                      <Presentation size={13} /> PPTX Link <ExternalLink size={11} />
                    </a>
                  )}
                </div>

                {(selectedProject.technologies?.length ?? 0) > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-bold text-slate-700 flex items-center gap-1">
                      <FileCode2 size={12} className="text-[#1565D8]" /> Technologies Used
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedProject.technologies!.map((tech) => (
                        <span
                          key={tech}
                          className="px-2.5 py-0.5 rounded-lg bg-[#EEF4FF] border border-[#B3D1FF] text-[#1565D8] text-xs font-semibold"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {selectedProject.description && (
                  <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-sm">
                    <Markdown content={selectedProject.description} />
                  </div>
                )}

                {[
                  { label: "Our Idea", value: selectedProject.inspiration },
                  { label: "Key Features", value: selectedProject.howItWorks },
                  { label: "Target Audience", value: selectedProject.challenges },
                  { label: "Challenges", value: selectedProject.achievements },
                  { label: "USP", value: selectedProject.lessonsLearned },
                  { label: "Future Scope", value: selectedProject.futurePlans },
                ]
                  .filter((s) => Boolean(s.value?.trim()))
                  .map((sec) => (
                    <div key={sec.label} className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-1.5">
                      <p className="text-xs font-bold uppercase tracking-wider text-slate-500">{sec.label}</p>
                      <div className="text-sm">
                        <Markdown content={sec.value!} />
                      </div>
                    </div>
                  ))}
              </>
            ) : (
              <p className="text-sm text-slate-500">
                Snapshot captured · Tracks: {(selected.trackNames?.length ? selected.trackNames : selected.trackIds ?? []).join(", ") || "General"}
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
