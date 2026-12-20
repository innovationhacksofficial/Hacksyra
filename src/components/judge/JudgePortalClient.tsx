"use client";

import Link from "next/link";
import { safeExternalHref } from "@/lib/security";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { collection, query, where } from "firebase/firestore";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  Compass,
  ExternalLink,
  Gavel,
  Github,
  Globe,
  HelpCircle,
  Lock,
  Mail,
  Play,
  Save,
  Search,
  Send,
  Star,
  Trophy,
  Video,
} from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery } from "@/lib/data/live";
import { api } from "@/lib/api-client";
import { weightedScore } from "@/lib/domain/rubric";
import { formatInZone, toDate, toMillis } from "@/lib/domain/dates";
import { formatMoney } from "@/lib/domain/money";
import { Markdown } from "@/components/common/Markdown";
import {
  Button,
  CardSkeleton,
  EmptyState,
  Input,
  Modal,
  NotConfigured,
  PageHeader,
  StatusBadge,
  Textarea,
  useToast,
} from "@/components/ui";
import type { Hackathon, SubmissionWithMeta } from "@/types";

type JudgeSubmission = SubmissionWithMeta & {
  snapshot?: {
    title?: string;
    tagline?: string;
    description?: string;
    howItWorks?: string;
    challenges?: string;
    technologies?: string[];
    repositoryUrl?: string;
    liveUrl?: string;
    demoVideoUrl?: string;
    coverImage?: string;
  };
};

type AssignedHackathon = Hackathon & { submissions: JudgeSubmission[] };

type DiscoverHackathon = Pick<
  Hackathon,
  | "id"
  | "slug"
  | "name"
  | "tagline"
  | "coverImage"
  | "logoImage"
  | "organizerName"
  | "contactEmail"
  | "mode"
  | "status"
  | "startDate"
  | "endDate"
  | "judgingStartDate"
  | "judgingEndDate"
  | "totalPrizeInPaise"
  | "currency"
  | "registrationCount"
  | "submissionCount"
  | "judgingCriteria"
> & {
  requestStatus?: "pending" | "approved" | "declined" | null;
  organizerEmail?: string;
};

type JudgePortalResponse = {
  hackathons: AssignedHackathon[];
  discoverHackathons?: DiscoverHackathon[];
};

type EvaluationDoc = {
  id: string;
  submissionId: string;
  scores: { criterionId: string; score: number }[];
  totalScore: number;
  comments?: string;
  hasConflict?: boolean;
  isDraft?: boolean;
};

function getEmbedVideoUrl(url?: string): { type: "iframe" | "video"; src: string } | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const ytMatch = trimmed.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/);
  if (ytMatch) return { type: "iframe", src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  const vimeoMatch = trimmed.match(/vimeo\.com\/(\d+)/);
  if (vimeoMatch) return { type: "iframe", src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  const loomMatch = trimmed.match(/loom\.com\/share\/([a-zA-Z0-9]+)/);
  if (loomMatch) return { type: "iframe", src: `https://www.loom.com/embed/${loomMatch[1]}` };
  if (/\.(mp4|webm|ogg)(\?|$)/i.test(trimmed)) return { type: "video", src: trimmed };
  return null;
}

function rawScoreToStars(score: number, maxScore: number): number {
  if (!maxScore || score <= 0) return 0;
  return Math.max(1, Math.min(5, Math.round((score / maxScore) * 5)));
}

function starsToRawScore(stars: number, maxScore: number): number {
  if (stars <= 0) return 0;
  return Math.round(((stars / 5) * maxScore) * 100) / 100;
}

function buildGmailComposeUrl(opts: { to: string; subject: string; body: string }): string {
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: opts.to,
    su: opts.subject,
    body: opts.body,
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

export function JudgePortalClient({ filter = "all" }: { filter?: "all" | "pending" | "completed" | "request" }) {
  const { firebaseUser, user, notConfigured } = useAuth();
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const toast = useToast();
  const uid = firebaseUser?.uid;
  const queryHackId = searchParams.get("hackathonId");

  const [selectedHackId, setSelectedHackId] = useState(queryHackId ?? "");
  const [selectedSubId, setSelectedSubId] = useState("");
  const [discoverSearch, setDiscoverSearch] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [showPendingOnly, setShowPendingOnly] = useState(false);
  const [openCritTipId, setOpenCritTipId] = useState<string | null>(null);

  // Request-to-judge modal state
  const [requestTarget, setRequestTarget] = useState<DiscoverHackathon | null>(null);
  const [reqExpertise, setReqExpertise] = useState("");
  const [reqLinkedin, setReqLinkedin] = useState("");
  const [reqNote, setReqNote] = useState("");
  const [sendingRequest, setSendingRequest] = useState(false);

  // Star rating + rubric evaluation state
  const [starsMap, setStarsMap] = useState<Record<string, number>>({});
  const [hoverStarsMap, setHoverStarsMap] = useState<Record<string, number>>({});
  const [comments, setComments] = useState("");
  const [hasConflict, setHasConflict] = useState(false);
  const [saving, setSaving] = useState(false);

  const {
    data: portalData,
    isLoading: loading,
    isError,
    error,
  } = useQuery<JudgePortalResponse>({
    queryKey: ["judge-portal-data", uid ?? null],
    enabled: Boolean(uid),
    staleTime: 30_000,
    queryFn: () => api<JudgePortalResponse>("/api/judge/assignments"),
  });

  useEffect(() => {
    if (isError) {
      toast.error("Couldn't load judging assignments", error instanceof Error ? error.message : undefined);
    }
  }, [isError, error, toast]);

  const hackathons = useMemo(() => portalData?.hackathons ?? [], [portalData?.hackathons]);
  const discoverHackathons = useMemo(() => portalData?.discoverHackathons ?? [], [portalData?.discoverHackathons]);

  useEffect(() => {
    if (queryHackId && hackathons.some((h) => h.id === queryHackId)) {
      setSelectedHackId(queryHackId);
    } else if (hackathons.length > 0) {
      setSelectedHackId((prev) => (prev && hackathons.some((h) => h.id === prev) ? prev : hackathons[0].id));
    }
  }, [hackathons, queryHackId]);

  const { data: myEvals } = useLiveQuery<EvaluationDoc>(
    ["judge-my-evals", uid ?? null],
    uid && firebaseReady() ? () => query(collection(clientDb(), COLLECTIONS.EVALUATIONS), where("judgeId", "==", uid)) : null
  );

  const evalBySub = useMemo(() => {
    const m = new Map<string, EvaluationDoc>();
    (myEvals ?? []).forEach((e) => m.set(e.submissionId, e));
    return m;
  }, [myEvals]);

  const activeHackathon = hackathons.find((h) => h.id === selectedHackId) ?? hackathons[0] ?? null;

  const filteredSubmissions = useMemo(() => {
    const list = activeHackathon?.submissions ?? [];
    const byTab =
      filter === "completed"
        ? list.filter((s) => {
            const ev = evalBySub.get(s.id);
            return Boolean(ev && !ev.isDraft);
          })
        : filter === "pending" || (filter === "all" && showPendingOnly)
          ? list.filter((s) => {
              const ev = evalBySub.get(s.id);
              return !ev || Boolean(ev.isDraft);
            })
          : list;

    const q = projectSearch.trim().toLowerCase();
    if (!q) return byTab;
    return byTab.filter((s) => {
      const techs = (s.snapshot?.technologies ?? s.technologies ?? []).join(" ").toLowerCase();
      return (
        (s.snapshot?.title ?? s.projectTitle ?? "").toLowerCase().includes(q) ||
        (s.snapshot?.tagline ?? s.projectTagline ?? "").toLowerCase().includes(q) ||
        (s.teamName ?? "").toLowerCase().includes(q) ||
        techs.includes(q)
      );
    });
  }, [activeHackathon, evalBySub, filter, projectSearch, showPendingOnly]);

  const activeSubIndex = filteredSubmissions.findIndex((s) => s.id === selectedSubId);
  const activeSub = activeSubIndex >= 0 ? filteredSubmissions[activeSubIndex] : null;
  const criteria = useMemo(() => activeHackathon?.judgingCriteria ?? [], [activeHackathon]);

  useEffect(() => {
    if (!activeSub || !criteria.length) return;
    const existing = evalBySub.get(activeSub.id);
    const nextStars: Record<string, number> = {};
    criteria.forEach((c) => {
      const found = existing?.scores?.find((x) => x.criterionId === c.id);
      nextStars[c.id] = found ? rawScoreToStars(found.score, c.maxScore) : 0;
    });
    setStarsMap(nextStars);
    setHoverStarsMap({});
    setOpenCritTipId(null);
    setComments(existing?.comments ?? "");
    setHasConflict(Boolean(existing?.hasConflict));
  }, [activeSub, criteria, evalBySub]);

  const numericScoresPayload = useMemo(
    () =>
      criteria.map((c) => ({
        criterionId: c.id,
        score: starsToRawScore(starsMap[c.id] ?? 0, c.maxScore),
      })),
    [criteria, starsMap]
  );

  const liveWeightedTotal = useMemo(() => {
    if (hasConflict) return 0;
    return weightedScore(criteria, numericScoresPayload);
  }, [criteria, numericScoresPayload, hasConflict]);

  const avgStars = useMemo(() => {
    if (hasConflict || !criteria.length) return 0;
    const sum = criteria.reduce((acc, c) => acc + (starsMap[c.id] ?? 0), 0);
    return Math.round((sum / criteria.length) * 10) / 10;
  }, [criteria, starsMap, hasConflict]);

  const filteredDiscover = useMemo(() => {
    const q = discoverSearch.trim().toLowerCase();
    if (!q) return discoverHackathons;
    return discoverHackathons.filter(
      (h) =>
        h.name.toLowerCase().includes(q) ||
        (h.organizerName ?? "").toLowerCase().includes(q) ||
        (h.tagline ?? "").toLowerCase().includes(q)
    );
  }, [discoverHackathons, discoverSearch]);

  function composeGmailPayload(target: DiscoverHackathon) {
    const toEmail = target.organizerEmail || target.contactEmail || "";
    const subject = `Judge Permission Request: ${target.name}`;
    const lines = [
      reqNote.trim() || `Hi ${target.organizerName || "Organizer"}, I would love to volunteer as a judge for "${target.name}".`,
      "",
      reqExpertise.trim() ? `Role / Expertise: ${reqExpertise.trim()}` : "",
      reqLinkedin.trim() ? `LinkedIn / Portfolio: ${reqLinkedin.trim()}` : "",
      user?.username ? `HACKSYRA Username: @${user.username}` : "",
      firebaseUser?.email ? `Judge Email: ${firebaseUser.email}` : "",
    ].filter((l, i, arr) => !(l === "" && arr[i - 1] === ""));

    return {
      to: toEmail,
      subject,
      body: lines.join("\n"),
    };
  }

  async function saveEvaluation(submit: boolean, advanceNext = false) {
    if (!activeHackathon || !activeSub) return;
    if (isJudgingEnded) {
      toast.error("Judging has ended", "Scores are locked now.");
      return;
    }
    if (submit && !hasConflict && criteria.some((c) => !(starsMap[c.id] > 0))) {
      toast.error(
        "Rate every criterion (1–5 stars)",
        "Click 1 to 5 stars for each judging criterion, or check recusal below."
      );
      return;
    }

    const nextCandidate =
      advanceNext && activeSubIndex >= 0 && activeSubIndex + 1 < filteredSubmissions.length
        ? filteredSubmissions[activeSubIndex + 1]
        : null;

    setSaving(true);
    try {
      await api("/api/judge/evaluate", {
        method: "POST",
        body: {
          hackathonId: activeHackathon.id,
          submissionId: activeSub.id,
          scores: numericScoresPayload,
          comments: comments.trim() || undefined,
          hasConflict,
          submit,
        },
      });
      await qc.invalidateQueries({ queryKey: ["judge-portal-data", uid ?? null] });
      if (submit && nextCandidate) {
        toast.success("Saved evaluation!", `Opening next project: ${nextCandidate.snapshot?.title || nextCandidate.projectTitle}`);
        setSelectedSubId(nextCandidate.id);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (submit) {
        toast.success("All caught up!", "Evaluation saved cleanly.");
        setSelectedSubId("");
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        toast.success("Draft saved");
      }
    } catch (e) {
      toast.error("Couldn't save evaluation", e instanceof Error ? e.message : undefined);
    } finally {
      setSaving(false);
    }
  }

  async function submitJudgeRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!requestTarget) return;

    // Open Gmail synchronously with the organizer's email & all entered content before async wait (prevents popup blocker)
    const mailPayload = composeGmailPayload(requestTarget);
    if (mailPayload.to) {
      window.open(buildGmailComposeUrl(mailPayload), "_blank", "noopener,noreferrer");
    }

    setSendingRequest(true);
    try {
      const res = await api<{ ok: boolean; emailSent?: boolean; organizerEmail?: string | null }>("/api/judge/request", {
        method: "POST",
        body: {
          hackathonId: requestTarget.id,
          expertise: reqExpertise.trim() || undefined,
          linkedinUrl: reqLinkedin.trim() || undefined,
          note: reqNote.trim() || undefined,
        },
      });
      if (!mailPayload.to && res.organizerEmail) {
        window.open(
          buildGmailComposeUrl({ ...mailPayload, to: res.organizerEmail }),
          "_blank",
          "noopener,noreferrer"
        );
      }

      qc.setQueryData<JudgePortalResponse>(["judge-portal-data", uid ?? null], (prev) =>
        prev
          ? {
              ...prev,
              discoverHackathons: (prev.discoverHackathons ?? []).map((h) =>
                h.id === requestTarget.id ? { ...h, requestStatus: "pending" } : h
              ),
            }
          : prev
      );

      toast.success(
        `Permission request sent & Gmail opened for ${requestTarget.organizerName}!`,
        "Once approved by the organizer, the hackathon moves into Current Judging."
      );
      setRequestTarget(null);
      setReqNote("");
    } catch (err) {
      toast.error("Couldn't send judging request", err instanceof Error ? err.message : undefined);
    } finally {
      setSendingRequest(false);
    }
  }

  if (notConfigured) return <NotConfigured service="Firestore" />;

  const pageMeta = {
    all: {
      title: "Current Judging",
      description: "View assigned hackathons and submitted projects, then score with the 5-star Devpost rubric.",
    },
    pending: {
      title: "Current Judging",
      description: "Submissions waiting for your star rating and rubric evaluation.",
    },
    completed: {
      title: "Judging History",
      description: "Projects you have already evaluated and submitted scores for.",
    },
    request: {
      title: "Request Judging",
      description: "Browse all live hackathons and open Gmail directly to request judging permission from organizers.",
    },
  }[filter];

  const totalHackSubs = activeHackathon?.submissions?.length ?? 0;
  const evaluatedCount = (activeHackathon?.submissions ?? []).filter((s) => {
    const ev = evalBySub.get(s.id);
    return Boolean(ev && !ev.isDraft);
  }).length;
  const pendingCount = Math.max(0, totalHackSubs - evaluatedCount);
  const judgingEndMs = activeHackathon ? toMillis(activeHackathon.judgingEndDate) : null;
  const isJudgingEnded = Boolean(
    activeHackathon &&
      ((judgingEndMs != null && Date.now() >= judgingEndMs) ||
        activeHackathon.resultsPublished ||
        activeHackathon.status === "results_announced" ||
        activeHackathon.status === "completed")
  );

  return (
    <div className="space-y-6 pb-10">
      <PageHeader title={pageMeta.title} description={pageMeta.description} />

      {loading ? (
        <CardSkeleton />
      ) : filter === "request" ? (
        /* ─────────────── REQUEST JUDGING TAB: BROWSE HACKATHONS & DIRECT GMAIL PERMISSION REQUEST ─────────────── */
        <div className="space-y-5">
          <div className="card border-2 border-[#1565D8]/45 bg-[#EEF4FF]/40 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display font-extrabold text-lg text-slate-900 flex items-center gap-2">
                <Compass size={18} className="text-[#1565D8]" />
                Browse All Hackathons &amp; Request Permission
              </h2>
              <p className="text-xs sm:text-sm font-medium text-slate-600">
                Click <strong>Request Judging Permission</strong>, enter your details, and submit to open <strong>Gmail</strong> directly to the organizer&apos;s email.
              </p>
            </div>
            <div className="relative w-full md:w-72 shrink-0">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#1565D8]" />
              <input
                type="search"
                value={discoverSearch}
                onChange={(e) => setDiscoverSearch(e.target.value)}
                placeholder="Search hackathons..."
                className="input pl-9 w-full"
              />
            </div>
          </div>

          {!filteredDiscover.length ? (
            <EmptyState
              icon={<Trophy size={22} />}
              title={discoverHackathons.length === 0 ? "You are already assigned to all live hackathons" : "No matching hackathons found"}
              description={
                discoverHackathons.length === 0
                  ? "Open Current Judging to inspect and score submissions."
                  : "Try another search term."
              }
              action={
                discoverHackathons.length === 0 && hackathons.length > 0 ? (
                  <Link href="/judge" className="btn-primary btn-sm">
                    Open Current Judging
                  </Link>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredDiscover.map((h) => {
                const jStart = toDate(h.judgingStartDate);
                const requested = h.requestStatus === "pending";
                const declined = h.requestStatus === "declined";
                return (
                  <div
                    key={h.id}
                    className="card border-2 border-[#1565D8]/40 hover:border-[#1565D8] p-5 flex flex-col justify-between gap-4 transition-all"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/hackathons/${h.slug}`}
                            className="font-display font-extrabold text-base text-slate-900 hover:text-[#1565D8] line-clamp-2"
                          >
                            {h.name}
                          </Link>
                          <p className="text-xs font-bold text-slate-500 mt-0.5 truncate">by {h.organizerName}</p>
                        </div>
                        <StatusBadge status={h.status} />
                      </div>

                      {h.tagline && <p className="text-xs text-slate-600 line-clamp-2">{h.tagline}</p>}

                      <div className="flex flex-wrap gap-2 text-[11px] font-bold text-slate-700 pt-1">
                        {jStart && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#EEF4FF] text-[#1565D8]">
                            <Calendar size={12} /> Judging {formatInZone(jStart, "Asia/Kolkata")}
                          </span>
                        )}
                        {(h.totalPrizeInPaise ?? 0) > 0 && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700">
                            <Trophy size={12} /> {formatMoney(h.totalPrizeInPaise ?? 0, h.currency || "INR", { compact: true })}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700">
                          {h.submissionCount ?? 0} submissions
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      {requested ? (
                        <span className="badge-blue w-full justify-center py-2">
                          <CheckCircle2 size={13} /> Permission Request Sent
                        </span>
                      ) : declined ? (
                        <span className="badge-gray w-full justify-center py-2">Request Declined</span>
                      ) : (
                        <Button
                          size="sm"
                          className="w-full"
                          leftIcon={<Mail size={14} />}
                          onClick={() => {
                            setRequestTarget(h);
                            setReqExpertise(user?.organization ? `Engineer / Mentor at ${user.organization}` : "");
                            setReqLinkedin(user?.linkedinUrl ?? "");
                            setReqNote(
                              `Hi ${h.organizerName || "Organizer"}, I would love to volunteer as a judge for "${h.name}" and help evaluate participant projects fairly.`
                            );
                          }}
                        >
                          Request Judging Permission
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : hackathons.length === 0 ? (
        <EmptyState
          icon={<Gavel size={22} />}
          title={filter === "completed" ? "No judging history yet" : "No judging assignments yet"}
          description="Browse all live hackathons under Request Judging and send an email request to organizers, or check back once an organizer adds your @username."
          action={
            <Link href="/judge/request" className="btn-primary btn-sm">
              <Mail size={15} /> Go to Request Judging
            </Link>
          }
        />
      ) : activeSub ? (
        /* ─────────────── PROJECT EVALUATION PANEL (DEVPOST-STYLE 5-STAR) ─────────────── */
        <div className="space-y-5">
          <div className="card border-2 border-[#1565D8]/45 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<ArrowLeft size={14} />}
                onClick={() => setSelectedSubId("")}
              >
                All Projects ({filteredSubmissions.length})
              </Button>
              <div className="text-xs font-bold text-slate-600">
                <span className="text-slate-900">{activeHackathon?.name}</span> · Project{" "}
                <span className="text-[#1565D8]">{activeSubIndex + 1}</span> of {filteredSubmissions.length}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={activeSubIndex <= 0}
                onClick={() => setSelectedSubId(filteredSubmissions[activeSubIndex - 1].id)}
                leftIcon={<ArrowLeft size={14} />}
              >
                Previous
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={activeSubIndex < 0 || activeSubIndex >= filteredSubmissions.length - 1}
                onClick={() => setSelectedSubId(filteredSubmissions[activeSubIndex + 1].id)}
                rightIcon={<ArrowRight size={14} />}
              >
                Next Project
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT: Project Details */}
            <div className="lg:col-span-7 space-y-5">
              <div className="card border-2 border-slate-200 p-5 sm:p-6 space-y-5">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={activeSub.status} />
                    {activeSub.trackIds?.length > 0 && (
                      <span className="badge-violet text-[11px]">
                        {activeHackathon?.tracks?.find((t) => t.id === activeSub.trackIds[0])?.name || "Main Track"}
                      </span>
                    )}
                    {activeHackathon?.isBlindJudging && <span className="badge-gray text-[11px]">Blind Judging</span>}
                  </div>
                  <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900 tracking-tight">
                    {activeSub.snapshot?.title || activeSub.projectTitle}
                  </h2>
                  <p className="text-xs sm:text-sm font-bold text-slate-500">
                    {activeHackathon?.isBlindJudging
                      ? "Blind Judging Submission"
                      : activeSub.teamName
                        ? `Team: ${activeSub.teamName}`
                        : "Solo Builder Submission"}
                  </p>
                  {activeSub.snapshot?.tagline && (
                    <p className="text-sm sm:text-base font-medium text-slate-700 pt-1">{activeSub.snapshot.tagline}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2.5 pt-2 border-t border-slate-100">
                  {safeExternalHref(activeSub.snapshot?.liveUrl) && !activeHackathon?.isBlindJudging ? (
                    <a href={safeExternalHref(activeSub.snapshot?.liveUrl)} target="_blank" rel="noopener noreferrer" className="btn-primary btn-sm">
                      <Globe size={14} /> Live Deployment
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-400">
                      <Globe size={14} /> {activeHackathon?.isBlindJudging ? "Hidden (Blind Judging)" : "No deployment link"}
                    </span>
                  )}

                  {safeExternalHref(activeSub.snapshot?.repositoryUrl) && !activeHackathon?.isBlindJudging ? (
                    <a
                      href={safeExternalHref(activeSub.snapshot?.repositoryUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
                    >
                      <Github size={14} /> GitHub Repository
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-400">
                      <Github size={14} /> {activeHackathon?.isBlindJudging ? "Hidden (Blind Judging)" : "No GitHub repo"}
                    </span>
                  )}

                  {safeExternalHref(activeSub.snapshot?.demoVideoUrl) && (
                    <a href={safeExternalHref(activeSub.snapshot?.demoVideoUrl)} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">
                      <Video size={14} /> Open Demo Video
                    </a>
                  )}
                </div>

                {(() => {
                  const embed = getEmbedVideoUrl(activeSub.snapshot?.demoVideoUrl);
                  if (!embed) return null;
                  return (
                    <div className="space-y-2 pt-2">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Play size={13} className="text-[#1565D8]" /> Project Demo Video
                      </p>
                      <div className="rounded-2xl overflow-hidden border-2 border-slate-200 bg-slate-950 aspect-video">
                        {embed.type === "iframe" ? (
                          <iframe
                            src={embed.src}
                            title={`${activeSub.projectTitle} demo video`}
                            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                            className="w-full h-full"
                          />
                        ) : (
                          <video src={embed.src} controls className="w-full h-full object-contain" />
                        )}
                      </div>
                    </div>
                  );
                })()}

                {((activeSub.snapshot?.technologies?.length ?? 0) > 0 || (activeSub.technologies?.length ?? 0) > 0) && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Technology Stack</p>
                    <div className="flex flex-wrap gap-2">
                      {(activeSub.snapshot?.technologies?.length ? activeSub.snapshot.technologies : activeSub.technologies ?? []).map((tech) => (
                        <span
                          key={tech}
                          className="px-3 py-1 rounded-xl bg-[#EEF4FF] border border-[#B3D1FF] text-xs font-bold text-[#1565D8]"
                        >
                          {tech}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-4 pt-2 border-t border-slate-100">
                  <div>
                    <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">Project Description</p>
                    {activeSub.snapshot?.description ? (
                      <Markdown content={activeSub.snapshot.description} />
                    ) : (
                      <p className="text-sm text-slate-500">No detailed description provided.</p>
                    )}
                  </div>

                  {activeSub.snapshot?.howItWorks && (
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Architecture &amp; How It Works</p>
                      <Markdown content={activeSub.snapshot.howItWorks} />
                    </div>
                  )}

                  {activeSub.snapshot?.challenges && (
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">Challenges &amp; Learnings</p>
                      <Markdown content={activeSub.snapshot.challenges} />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT: Sticky 5-Star Judging Panel ("Rate the submission") */}
            <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
              <div className="card border-2 border-[#1565D8]/80 p-5 sm:p-6 space-y-5 shadow-md bg-white">
                <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="font-display font-extrabold text-lg sm:text-xl text-slate-900">
                      Rate the submission
                    </h3>
                    <p className="text-xs italic text-slate-500 mt-1">
                      Click a star between one and five for each of the criteria (five is best).
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 font-extrabold text-sm">
                      <Star size={14} className="fill-amber-400 text-amber-500" />
                      <span>{avgStars.toFixed(1)} / 5</span>
                    </div>
                    <p className="text-[11px] font-bold text-slate-500 mt-1 tabular-nums">
                      Score: {liveWeightedTotal.toFixed(1)} / 100
                    </p>
                  </div>
                </div>

                {isJudgingEnded && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700 flex items-start gap-2">
                    <Lock size={14} className="shrink-0 mt-0.5" />
                    <span>
                      Judging has ended{judgingEndMs ? ` (${formatInZone(new Date(judgingEndMs), activeHackathon?.eventTimezone)})` : ""}. Evaluations are locked and can no longer be edited or submitted.
                    </span>
                  </div>
                )}

                {!hasConflict && (
                  <div className="divide-y divide-slate-200">
                    {criteria.map((c) => {
                      const currentStars = starsMap[c.id] ?? 0;
                      const hovered = hoverStarsMap[c.id] ?? 0;
                      const displayedStars = hovered || currentStars;
                      const starLabels = ["", "Needs Work", "Fair", "Good", "Great", "Outstanding"];
                      const tipOpen = openCritTipId === c.id;

                      return (
                        <div key={c.id} className="py-4 first:pt-1 last:pb-1 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div
                              className="flex items-center gap-1"
                              onMouseLeave={() => setHoverStarsMap((prev) => ({ ...prev, [c.id]: 0 }))}
                            >
                              {[1, 2, 3, 4, 5].map((starVal) => {
                                const filled = starVal <= displayedStars;
                                return (
                                  <button
                                    key={starVal}
                                    type="button"
                                    disabled={isJudgingEnded}
                                    onMouseEnter={() => !isJudgingEnded && setHoverStarsMap((prev) => ({ ...prev, [c.id]: starVal }))}
                                    onClick={() => !isJudgingEnded && setStarsMap((prev) => ({ ...prev, [c.id]: starVal }))}
                                    aria-label={`Rate ${c.name} ${starVal} out of 5 stars`}
                                    className="p-0.5 rounded-lg hover:scale-110 transition-transform focus-visible:outline-2 focus-visible:outline-[#1565D8] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:scale-100"
                                  >
                                    <Star
                                      size={28}
                                      className={
                                        filled
                                          ? "fill-amber-400 text-amber-500 drop-shadow-xs"
                                          : "text-slate-300 fill-slate-100"
                                      }
                                    />
                                  </button>
                                );
                              })}
                            </div>
                            <span className="text-xs font-bold text-amber-600 shrink-0">
                              {displayedStars > 0 ? `${displayedStars}/5 · ${starLabels[displayedStars]}` : "Not rated"}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-sm sm:text-base text-slate-900">{c.name}</span>
                            <button
                              type="button"
                              aria-label={`About ${c.name}`}
                              title={c.description || `${c.name} (${c.weight}% weight)`}
                              onClick={() => setOpenCritTipId((prev) => (prev === c.id ? null : c.id))}
                              className="text-slate-400 hover:text-[#1565D8] transition-colors cursor-pointer"
                            >
                              <HelpCircle size={15} />
                            </button>
                            <span className="ml-auto text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                              {c.weight}% weight
                            </span>
                          </div>

                          {(c.description && tipOpen) && (
                            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 leading-relaxed">
                              {c.description}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-800 font-medium cursor-pointer hover:border-amber-300">
                  <input
                    type="checkbox"
                    disabled={isJudgingEnded}
                    checked={hasConflict}
                    onChange={(e) => setHasConflict(e.target.checked)}
                    className="mt-0.5 rounded border-slate-400"
                  />
                  <span>I recuse myself from judging this submission</span>
                </label>

                <Textarea
                  label="Feedback for Team (Optional)"
                  rows={2}
                  disabled={isJudgingEnded}
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  placeholder="Share strengths, technical feedback, and suggestions..."
                />

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Button
                    loading={saving}
                    disabled={isJudgingEnded}
                    onClick={() => void saveEvaluation(true, true)}
                    rightIcon={isJudgingEnded ? <Lock size={15} /> : <ArrowRight size={15} />}
                    className="flex-1 !rounded-full !bg-gradient-to-r !from-[#1565D8] !via-[#0284C7] !to-[#2563EB] !text-white !font-bold !border-0 !shadow-[0_10px_24px_-6px_rgba(21,101,216,0.45)] hover:!shadow-[0_14px_28px_-6px_rgba(21,101,216,0.58)] hover:!-translate-y-0.5 active:!scale-[0.98]"
                  >
                    {isJudgingEnded
                      ? "Judging Ended (Locked)"
                      : activeSubIndex + 1 < filteredSubmissions.length
                        ? "Save and continue"
                        : "Save and finish"}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={saving}
                    disabled={isJudgingEnded}
                    onClick={() => void saveEvaluation(false)}
                    leftIcon={<Save size={14} />}
                    className="!rounded-full"
                  >
                    Save Draft
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ─────────────── ASSIGNED HACKATHON -> SUBMITTED PROJECTS DIRECTORY ─────────────── */
        <div className="space-y-5">
          <div className="card border-2 border-[#1565D8]/45 p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  className="input sm:w-80 font-bold"
                  value={activeHackathon?.id ?? ""}
                  onChange={(e) => {
                    setSelectedHackId(e.target.value);
                    setSelectedSubId("");
                  }}
                >
                  {hackathons.map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.name} ({h.submissions.length} submissions)
                    </option>
                  ))}
                </select>
                {activeHackathon?.isBlindJudging && <span className="badge-violet">Blind Judging Mode</span>}
                {isJudgingEnded && (
                  <span className="badge-red inline-flex items-center gap-1">
                    <Lock size={11} /> Judging Ended (Locked)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {filter === "all" && totalHackSubs > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowPendingOnly((v) => !v)}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 transition-colors"
                  >
                    {showPendingOnly ? `Show All (${totalHackSubs})` : `Pending Only (${pendingCount})`}
                  </button>
                )}
                <div className="relative w-full sm:w-56">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#1565D8]" />
                  <input
                    type="search"
                    value={projectSearch}
                    onChange={(e) => setProjectSearch(e.target.value)}
                    placeholder="Filter projects or tech..."
                    className="input pl-8 py-2 text-xs w-full"
                  />
                </div>
                <span className="px-3 py-1.5 rounded-xl bg-[#EEF4FF] border border-[#B3D1FF] text-xs font-extrabold text-[#1565D8]">
                  {evaluatedCount} / {totalHackSubs} Evaluated
                </span>
              </div>
            </div>

            {criteria.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 text-[11px]">
                <span className="font-extrabold uppercase tracking-wider text-slate-400">Judging Criteria:</span>
                {criteria.map((c) => (
                  <span key={c.id} className="px-2.5 py-1 rounded-lg bg-slate-100 font-bold text-slate-700">
                    {c.name} ({c.weight}%)
                  </span>
                ))}
              </div>
            )}
          </div>

          {!filteredSubmissions.length ? (
            <EmptyState
              title={
                filter === "completed"
                  ? "No completed evaluations yet"
                  : totalHackSubs > 0
                    ? "All submissions in this hackathon are already judged!"
                    : "No submissions in this hackathon yet"
              }
              description={
                filter === "completed"
                  ? "Submit a star rating under Current Judging to record it in your History."
                  : totalHackSubs > 0
                    ? "View or edit scored entries in History, or click Show All above."
                    : "Participants' submitted projects will appear here as soon as they submit."
              }
              action={
                totalHackSubs > 0 && filter !== "completed" && showPendingOnly ? (
                  <Button variant="secondary" onClick={() => setShowPendingOnly(false)}>
                    View All {totalHackSubs} Submissions
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredSubmissions.map((s, idx) => {
                const ev = evalBySub.get(s.id);
                const techs = (s.snapshot?.technologies?.length ? s.snapshot.technologies : s.technologies) ?? [];
                const completedStars =
                  ev && criteria.length
                    ? (
                        ev.scores.reduce((acc, sc) => {
                          const crit = criteria.find((c) => c.id === sc.criterionId);
                          return acc + (crit ? rawScoreToStars(sc.score, crit.maxScore) : 0);
                        }, 0) / criteria.length
                      ).toFixed(1)
                    : null;

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSubId(s.id)}
                    className="card border-2 border-slate-200 hover:border-[#1565D8] p-5 text-left flex flex-col justify-between gap-4 group transition-all hover:shadow-md"
                  >
                    <div className="space-y-3 w-full">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#1565D8]">
                          Project #{idx + 1}
                        </span>
                        {ev ? (
                          ev.isDraft ? (
                            <StatusBadge status="draft" />
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-700">
                              <Star size={11} className="fill-amber-400 text-amber-500" />
                              {completedStars ? `${completedStars}★` : ""} ({ev.totalScore.toFixed(0)}/100)
                            </span>
                          )
                        ) : (
                          <span className="badge-gray text-[11px]">Pending Review</span>
                        )}
                      </div>

                      <div>
                        <h3 className="font-display font-extrabold text-lg text-slate-900 group-hover:text-[#1565D8] transition-colors line-clamp-1">
                          {s.snapshot?.title || s.projectTitle}
                        </h3>
                        <p className="text-xs font-bold text-slate-500 mt-0.5 truncate">
                          {s.teamName || "Solo Builder"}
                        </p>
                      </div>

                      {(s.snapshot?.tagline || s.snapshot?.description) && (
                        <p className="text-xs text-slate-600 line-clamp-2">
                          {s.snapshot?.tagline || s.snapshot?.description}
                        </p>
                      )}

                      {techs.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {techs.slice(0, 4).map((t) => (
                            <span key={t} className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-slate-700">
                              {t}
                            </span>
                          ))}
                          {techs.length > 4 && (
                            <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[11px] font-bold text-slate-500">
                              +{techs.length - 4}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="w-full pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-extrabold text-[#1565D8]">
                      <div className="flex items-center gap-2 text-slate-400">
                        {s.snapshot?.demoVideoUrl && <Video size={13} />}
                        {s.snapshot?.repositoryUrl && <Github size={13} />}
                        {s.snapshot?.liveUrl && <ExternalLink size={13} />}
                      </div>
                      <span className="inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
                        {ev && !ev.isDraft ? "Edit Evaluation" : "Evaluate Project"} <ArrowRight size={13} />
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Request Permission Modal -> directly opens Gmail to organizer email with entered content */}
      <Modal
        open={Boolean(requestTarget)}
        onClose={() => setRequestTarget(null)}
        title={requestTarget ? `Request Permission — ${requestTarget.name}` : "Request Judging Permission"}
      >
        {requestTarget && (
          <form onSubmit={submitJudgeRequest} className="space-y-4">
            <div className="p-3 rounded-xl bg-[#EEF4FF]/70 border border-[#B3D1FF] text-xs text-slate-700 space-y-0.5">
              <p>
                <strong>To:</strong> {requestTarget.organizerName || "Organizer"}{" "}
                {(requestTarget.organizerEmail || requestTarget.contactEmail) && (
                  <span className="text-[#1565D8] font-mono">
                    ({requestTarget.organizerEmail || requestTarget.contactEmail})
                  </span>
                )}
              </p>
              <p className="text-slate-500">Submitting saves your request and opens Gmail pre-filled with your message directly.</p>
            </div>

            <Input
              label="Role / Expertise (optional)"
              value={reqExpertise}
              onChange={(e) => setReqExpertise(e.target.value)}
              placeholder="e.g. Senior ML Engineer, Founder, Staff Product Designer"
            />
            <Input
              label="LinkedIn or Portfolio URL (optional)"
              value={reqLinkedin}
              onChange={(e) => setReqLinkedin(e.target.value)}
              placeholder="https://linkedin.com/in/your-profile"
            />
            <Textarea
              label="Message to Organizer"
              rows={4}
              value={reqNote}
              onChange={(e) => setReqNote(e.target.value)}
              placeholder="Briefly share your background and why you'd like to judge this hackathon..."
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              {(requestTarget.organizerEmail || requestTarget.contactEmail) ? (
                <a
                  href={buildGmailComposeUrl(composeGmailPayload(requestTarget))}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-bold text-[#1565D8] hover:underline inline-flex items-center gap-1"
                >
                  <ExternalLink size={12} /> Preview in Gmail
                </a>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <Button type="button" variant="secondary" onClick={() => setRequestTarget(null)}>
                  Cancel
                </Button>
                <Button type="submit" loading={sendingRequest} leftIcon={<Send size={14} />}>
                  Submit &amp; Open Gmail
                </Button>
              </div>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
