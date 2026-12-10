"use client";

import Link from "next/link";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { collection, query, where } from "firebase/firestore";
import { AtSign, BellRing, Building2, CalendarClock, Check, Crown, ExternalLink, Gavel, Mail, MessageSquare, Pencil, Plus, Share2, Sparkles, Trash2, Trophy, UserCheck, X } from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery } from "@/lib/data/live";
import { useMyHackathons } from "@/lib/data/hooks";
import { api } from "@/lib/api-client";
import { formatInZone, toDate, toMillis } from "@/lib/domain/dates";
import { buildWinnersWhatsAppText, triggerWhatsAppWinnerShare, type WhatsAppWinnerItem } from "@/lib/domain/whatsapp";
import {
  Avatar,
  Button,
  CardSkeleton,
  CopyButton,
  EmptyState,
  Input,
  NotConfigured,
  PageHeader,
  StatusBadge,
  Tabs,
  useToast,
} from "@/components/ui";
import type { JudgeInvite, SubmissionWithMeta } from "@/types";

type WinnerDoc = WhatsAppWinnerItem & { id: string; hackathonId: string };

type WinnerSelection = { submissionId: string; prizeName: string; prizeId?: string; rank: number };

type JudgeRequestDoc = {
  id: string;
  uid: string;
  email: string;
  username?: string;
  photoURL?: string;
  company?: string;
  name: string;
  expertise?: string;
  linkedinUrl?: string;
  note?: string;
  status: "pending" | "approved" | "declined";
};

type LookupUser = {
  uid: string;
  username: string;
  name: string;
  email: string;
  photoURL?: string;
  company?: string;
  linkedinUrl?: string;
};

function JudgingInner() {
  const { firebaseUser, notConfigured } = useAuth();
  const params = useSearchParams();
  const toast = useToast();
  const uid = firebaseUser?.uid;

  const { data: events } = useMyHackathons(uid);
  const [hackathonId, setHackathonId] = useState(params.get("hackathonId") ?? "");
  const [tab, setTab] = useState(params.get("tab") === "scores" ? "scores" : "judges");

  const [judgeIdentifier, setJudgeIdentifier] = useState("");
  const [judgeName, setJudgeName] = useState("");
  const [judgeCompany, setJudgeCompany] = useState("");
  const [editingJudgeEmail, setEditingJudgeEmail] = useState<string | null>(null);
  const [addingJudge, setAddingJudge] = useState(false);
  const [lookupMatches, setLookupMatches] = useState<LookupUser[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<LookupUser | null>(null);

  const [enrichedJudges, setEnrichedJudges] = useState<JudgeInvite[] | null>(null);
  const [requests, setRequests] = useState<JudgeRequestDoc[]>([]);
  const [reqActionId, setReqActionId] = useState<string | null>(null);
  const [notifyingStart, setNotifyingStart] = useState(false);

  const [picks, setPicks] = useState<WinnerSelection[]>([]);
  const [publishing, setPublishing] = useState(false);
  const autoCheckedIdsRef = useRef<Set<string>>(new Set());

  const { data: rawPublishedWinners } = useLiveQuery<WinnerDoc>(
    ["org-winners", hackathonId || null],
    hackathonId && firebaseReady()
      ? () => query(collection(clientDb(), COLLECTIONS.WINNERS), where("hackathonId", "==", hackathonId))
      : null
  );
  const publishedWinners = useMemo(
    () =>
      [...(rawPublishedWinners ?? [])].sort(
        (a, b) => (a.rank ?? Number.MAX_SAFE_INTEGER) - (b.rank ?? Number.MAX_SAFE_INTEGER)
      ),
    [rawPublishedWinners]
  );

  useEffect(() => {
    const qId = params.get("hackathonId");
    if (qId) setHackathonId(qId);
    if (params.get("tab") === "scores") setTab("scores");
  }, [params]);

  useEffect(() => {
    if (!hackathonId && events && events.length > 0) setHackathonId(events[0].id);
  }, [events, hackathonId]);

  const activeHackathon = (events ?? []).find((e) => e.id === hackathonId);
  const displayedJudges = enrichedJudges ?? activeHackathon?.judgeInvites ?? [];

  // Trigger auto-winner publication when organizer inspects an event whose judging period ended
  useEffect(() => {
    if (!activeHackathon?.id || activeHackathon.resultsPublished) return;
    if (autoCheckedIdsRef.current.has(activeHackathon.id)) return;
    const endMs =
      toMillis(activeHackathon.judgingEndDate) ??
      toMillis(activeHackathon.resultsAnnouncementDate) ??
      toMillis(activeHackathon.endDate) ??
      toMillis(activeHackathon.submissionCloseDate);
    if (!endMs || Date.now() < endMs) return;
    autoCheckedIdsRef.current.add(activeHackathon.id);
    void api(`/api/hackathons/${activeHackathon.id}/winners/check-auto`, { method: "POST" }).catch(() => {});
  }, [
    activeHackathon?.id,
    activeHackathon?.resultsPublished,
    activeHackathon?.judgingEndDate,
    activeHackathon?.resultsAnnouncementDate,
    activeHackathon?.endDate,
    activeHackathon?.submissionCloseDate,
  ]);

  const whatsappWinnerText = useMemo(() => {
    if (!activeHackathon || publishedWinners.length === 0) return "";
    return buildWinnersWhatsAppText({
      hackathonName: activeHackathon.name,
      hackathonSlug: activeHackathon.slug,
      winners: publishedWinners,
    });
  }, [activeHackathon, publishedWinners]);

  const loadJudgeData = useCallback(async () => {
    if (!hackathonId) return;
    try {
      const res = await api<{ judges?: JudgeInvite[]; requests?: JudgeRequestDoc[] }>(
        `/api/organizer/hackathons/${hackathonId}/judges`
      );
      setEnrichedJudges(res.judges ?? null);
      setRequests(res.requests ?? []);
    } catch {
      /* ignore silent reload error */
    }
  }, [hackathonId]);

  useEffect(() => {
    setEnrichedJudges(null);
    void loadJudgeData();
  }, [loadJudgeData]);

  // Live @username lookup preview when typing identifier
  useEffect(() => {
    const raw = judgeIdentifier.trim();
    if (!hackathonId || !raw || raw.includes("@") && !raw.startsWith("@")) {
      setLookupMatches([]);
      return;
    }
    const clean = raw.replace(/^@+/, "");
    if (clean.length < 2) {
      setLookupMatches([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await api<{ users?: LookupUser[] }>(
          `/api/organizer/hackathons/${hackathonId}/judges/lookup?q=${encodeURIComponent(clean)}`
        );
        setLookupMatches(res.users ?? []);
      } catch {
        setLookupMatches([]);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [hackathonId, judgeIdentifier]);

  const { data: submissions, isLoading: subsLoading } = useLiveQuery<SubmissionWithMeta>(
    ["org-judging-subs", hackathonId || null],
    hackathonId && firebaseReady()
      ? () => query(collection(clientDb(), COLLECTIONS.SUBMISSIONS), where("hackathonId", "==", hackathonId))
      : null
  );

  const validSubs = (submissions ?? [])
    .filter((s) => s.status !== "withdrawn" && s.status !== "draft")
    .sort((a, b) => (b.finalScore ?? -1) - (a.finalScore ?? -1));

  const pendingRequests = requests.filter((r) => r.status === "pending");

  async function addJudge(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = judgeIdentifier.trim();
    if (!hackathonId || !trimmed) return;
    setAddingJudge(true);
    try {
      const isEmail = trimmed.includes("@") && !trimmed.startsWith("@") && trimmed.includes(".");
      if (editingJudgeEmail && isEmail && editingJudgeEmail.toLowerCase() !== trimmed.toLowerCase()) {
        await api(`/api/organizer/hackathons/${hackathonId}/judges`, {
          method: "POST",
          body: { email: editingJudgeEmail, action: "remove" },
        }).catch(() => {});
      }
      const res = await api<{ emailSent?: boolean; judge?: JudgeInvite }>(
        `/api/organizer/hackathons/${hackathonId}/judges`,
        {
          method: "POST",
          body: {
            ...(isEmail ? { email: trimmed } : { username: trimmed.replace(/^@+/, "").toLowerCase() }),
            name: judgeName.trim() || selectedMatch?.name || undefined,
            company: judgeCompany.trim() || selectedMatch?.company || undefined,
            photoURL: selectedMatch?.photoURL || undefined,
            linkedinUrl: selectedMatch?.linkedinUrl || undefined,
            action: "add",
          },
        }
      );
      toast.success(
        editingJudgeEmail
          ? `Updated ${res.judge?.name || trimmed}`
          : res.emailSent
            ? `Added ${res.judge?.name || trimmed} & sent approval email!`
            : `Added ${res.judge?.name || trimmed} & sent in-app approval notification!`
      );
      setEditingJudgeEmail(null);
      setJudgeIdentifier("");
      setJudgeName("");
      setJudgeCompany("");
      setSelectedMatch(null);
      setLookupMatches([]);
      await loadJudgeData();
    } catch (err) {
      toast.error("Couldn't save judge", err instanceof Error ? err.message : undefined);
    } finally {
      setAddingJudge(false);
    }
  }

  async function approveRequest(req: JudgeRequestDoc) {
    if (!hackathonId) return;
    setReqActionId(req.uid);
    try {
      const res = await api<{ emailSent?: boolean }>(`/api/organizer/hackathons/${hackathonId}/judges`, {
        method: "POST",
        body: {
          email: req.email,
          name: req.name,
          company: req.company || req.expertise || undefined,
          photoURL: req.photoURL || undefined,
          linkedinUrl: req.linkedinUrl || undefined,
          requestUid: req.uid,
          action: "add",
        },
      });
      toast.success(
        res.emailSent
          ? `${req.name} approved & notified via email!`
          : `${req.name} approved & notified in-app!`
      );
      await loadJudgeData();
    } catch (err) {
      toast.error("Couldn't approve request", err instanceof Error ? err.message : undefined);
    } finally {
      setReqActionId(null);
    }
  }

  async function declineRequest(req: JudgeRequestDoc) {
    if (!hackathonId) return;
    setReqActionId(req.uid);
    try {
      await api(`/api/organizer/hackathons/${hackathonId}/judges`, {
        method: "POST",
        body: { requestUid: req.uid, email: req.email, action: "decline_request" },
      });
      toast.info("Judge request declined");
      await loadJudgeData();
    } catch (err) {
      toast.error("Couldn't decline request", err instanceof Error ? err.message : undefined);
    } finally {
      setReqActionId(null);
    }
  }

  async function removeJudge(email: string) {
    if (!hackathonId) return;
    try {
      await api(`/api/organizer/hackathons/${hackathonId}/judges`, {
        method: "POST",
        body: { email, action: "remove" },
      });
      toast.info("Judge removed");
      await loadJudgeData();
    } catch (err) {
      toast.error("Couldn't remove judge", err instanceof Error ? err.message : undefined);
    }
  }

  async function notifyJudgingStarted() {
    if (!hackathonId) return;
    setNotifyingStart(true);
    try {
      const res = await api<{ totalJudges: number; notifiedCount: number; emailSentCount: number }>(
        `/api/organizer/hackathons/${hackathonId}/judges`,
        {
          method: "POST",
          body: { action: "notify_start" },
        }
      );
      if (res.totalJudges === 0) {
        toast.info("Add at least one judge before sending start notifications.");
      } else {
        toast.success(
          `Notified ${res.totalJudges} judge(s) with direct judging links`,
          `${res.emailSentCount} email(s) and ${res.notifiedCount} in-app notification(s) sent.`
        );
      }
    } catch (err) {
      toast.error("Couldn't send notifications", err instanceof Error ? err.message : undefined);
    } finally {
      setNotifyingStart(false);
    }
  }

  function autoPickTopScored() {
    if (validSubs.length === 0) return;
    const sortedPrizes = [...(activeHackathon?.prizes ?? [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999));
    const maxWinners = Math.min(Math.max(1, sortedPrizes.length || 3), validSubs.length);
    const next: WinnerSelection[] = validSubs.slice(0, maxWinners).map((sub, idx) => {
      const rank = idx + 1;
      const prize = sortedPrizes.find((p) => p.rank === rank) ?? sortedPrizes[idx];
      return {
        submissionId: sub.id,
        prizeId: prize?.id,
        prizeName:
          prize?.name ||
          (rank === 1 ? "1st Place Winner" : rank === 2 ? "2nd Place Winner" : rank === 3 ? "3rd Place Winner" : `Winner #${rank}`),
        rank,
      };
    });
    setPicks(next);
    toast.success(`Selected top ${next.length} scored submission(s) — ready to announce!`);
  }

  function toggleWinnerPick(sub: SubmissionWithMeta) {
    setPicks((prev) => {
      if (prev.some((p) => p.submissionId === sub.id)) return prev.filter((p) => p.submissionId !== sub.id);
      const nextRank = prev.length + 1;
      const defaultPrize = activeHackathon?.prizes?.[nextRank - 1]?.name || `Winner #${nextRank}`;
      return [
        ...prev,
        { submissionId: sub.id, prizeName: defaultPrize, prizeId: activeHackathon?.prizes?.[nextRank - 1]?.id, rank: nextRank },
      ];
    });
  }

  async function publishWinners() {
    if (!hackathonId || picks.length === 0) {
      toast.error("Select at least one winning submission");
      return;
    }
    setPublishing(true);
    try {
      await api(`/api/organizer/hackathons/${hackathonId}/winners`, { method: "POST", body: { winners: picks } });
      toast.success("Winners published & participants notified!");
    } catch (err) {
      toast.error("Couldn't publish winners", err instanceof Error ? err.message : undefined);
    } finally {
      setPublishing(false);
    }
  }

  if (notConfigured) return <NotConfigured service="Firestore" />;

  return (
    <div className="space-y-6 pb-8">
      <PageHeader
        title="Judging & Winners"
        description="Add judges by HACKSYRA @username, auto-send email approvals, and publish official winners."
        actions={
          <Button
            href={hackathonId ? `/judge?hackathonId=${encodeURIComponent(hackathonId)}` : "/judge"}
            variant="secondary"
            size="sm"
            leftIcon={<ExternalLink size={14} />}
            className="!rounded-full !border-[#B3D1FF] !bg-[#F8FBFF] !text-[#1565D8] !font-bold hover:!bg-gradient-to-r hover:!from-[#1565D8] hover:!to-[#0284C7] hover:!text-white hover:!border-transparent hover:!shadow-md hover:!-translate-y-0.5 !transition-all"
          >
            Open Judge Portal
          </Button>
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 flex-wrap">
          <select className="input sm:w-80" value={hackathonId} onChange={(e) => { setHackathonId(e.target.value); setPicks([]); }}>
            {(events ?? []).map((h) => (
              <option key={h.id} value={h.id}>
                {h.name || "Untitled"}
              </option>
            ))}
          </select>
          {activeHackathon?.resultsPublished && <span className="badge-amber"><Trophy size={12} /> Results Published</span>}
        </div>

        {hackathonId && (
          <Button
            variant="primary"
            size="sm"
            loading={notifyingStart}
            onClick={() => void notifyJudgingStarted()}
            leftIcon={<BellRing size={14} />}
            className="!rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !font-bold !border-0 !shadow-[0_8px_20px_-6px_rgba(21,101,216,0.5)] hover:!shadow-[0_12px_26px_-6px_rgba(21,101,216,0.65)] hover:!-translate-y-0.5 !transition-all"
          >
            Notify Judges: Judging Started
          </Button>
        )}
      </div>

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          {
            id: "judges",
            label: "Judges Panel",
            badge: displayedJudges.length + pendingRequests.length,
          },
          { id: "scores", label: "Rankings & Publish Winners", badge: validSubs.length },
        ]}
      />

      {tab === "judges" ? (
        <div className="space-y-6">
          {pendingRequests.length > 0 && (
            <div className="card border-2 border-[#1565D8]/50 bg-[#EEF4FF]/40 p-5 space-y-3">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                  <Mail size={16} className="text-[#1565D8]" />
                  Incoming Judge Permission Requests ({pendingRequests.length})
                </h2>
                <p className="text-xs text-slate-600">Review candidates requesting judging permission from the Judge Portal.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {pendingRequests.map((req) => (
                  <div key={req.uid} className="p-4 rounded-2xl bg-white border-2 border-slate-200 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={req.photoURL} name={req.name} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-sm text-slate-900 truncate">{req.name}</p>
                            {req.username && (
                              <span className="text-[11px] font-bold text-[#1565D8] bg-[#EEF4FF] px-2 py-0.5 rounded-full">
                                @{req.username}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 truncate">{req.email}</p>
                          {(req.company || req.expertise) && (
                            <p className="text-xs font-semibold text-slate-700 mt-0.5 flex items-center gap-1 truncate">
                              <Building2 size={12} className="text-[#1565D8] shrink-0" />
                              {req.company || req.expertise}
                            </p>
                          )}
                        </div>
                      </div>
                      <StatusBadge status="pending" />
                    </div>
                    {req.note && (
                      <p className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-2.5">{req.note}</p>
                    )}
                    <div className="flex items-center gap-2 pt-1">
                      <Button
                        size="sm"
                        loading={reqActionId === req.uid}
                        onClick={() => void approveRequest(req)}
                        leftIcon={<Check size={14} />}
                      >
                        Approve &amp; Add Judge
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={reqActionId === req.uid}
                        onClick={() => void declineRequest(req)}
                        leftIcon={<X size={14} />}
                        className="text-red-600"
                      >
                        Decline
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={addJudge} className="lg:col-span-5 card border-2 border-[#1565D8]/45 p-5 space-y-4">
              <div>
                <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                  <AtSign size={16} className="text-[#1565D8]" /> Add Judge by Username or Email
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Enter a HACKSYRA <strong>@username</strong> (e.g. <code>@san</code>) to automatically pull their profile photo &amp; company and send their approval email.
                </p>
              </div>

              <div className="space-y-2">
                <Input
                  label="HACKSYRA @Username or Email *"
                  required
                  value={judgeIdentifier}
                  onChange={(e) => {
                    setJudgeIdentifier(e.target.value);
                    setSelectedMatch(null);
                  }}
                  placeholder="@san or judge@company.com"
                />

                {lookupMatches.length > 0 && (
                  <div className="rounded-xl border-2 border-[#B3D1FF] bg-[#F8FAFF] divide-y divide-slate-200 max-h-52 overflow-y-auto">
                    {lookupMatches.map((m) => (
                      <button
                        key={m.uid}
                        type="button"
                        onClick={() => {
                          setSelectedMatch(m);
                          setJudgeIdentifier(`@${m.username}`);
                          setJudgeName(m.name);
                          setJudgeCompany(m.company || "");
                          setLookupMatches([]);
                        }}
                        className="w-full p-2.5 text-left flex items-center gap-3 hover:bg-[#EEF4FF] transition-colors"
                      >
                        <Avatar src={m.photoURL} name={m.name} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-extrabold text-slate-900 truncate">{m.name}</span>
                            <span className="text-[11px] font-bold text-[#1565D8]">@{m.username}</span>
                          </div>
                          {m.company && (
                            <p className="text-[11px] text-slate-600 truncate flex items-center gap-1">
                              <Building2 size={11} /> {m.company}
                            </p>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}

                {selectedMatch && (
                  <div className="p-3 rounded-xl bg-[#EEF4FF] border border-[#B3D1FF] flex items-center gap-3">
                    <Avatar src={selectedMatch.photoURL} name={selectedMatch.name} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold text-slate-900">
                        {selectedMatch.name} <span className="text-[#1565D8]">@{selectedMatch.username}</span>
                      </p>
                      <p className="text-[11px] text-slate-600 truncate">{selectedMatch.company || selectedMatch.email}</p>
                    </div>
                  </div>
                )}
              </div>

              <Input
                label="Display Name Override (optional)"
                value={judgeName}
                onChange={(e) => setJudgeName(e.target.value)}
                placeholder="Auto-filled from @username"
              />
              <Input
                label="Company / Title (optional)"
                value={judgeCompany}
                onChange={(e) => setJudgeCompany(e.target.value)}
                placeholder="Auto-filled or e.g. Staff Engineer at Acme"
              />

              <div className="flex items-center gap-2">
                {editingJudgeEmail && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setEditingJudgeEmail(null);
                      setJudgeIdentifier("");
                      setJudgeName("");
                      setJudgeCompany("");
                    }}
                    className="!rounded-full"
                  >
                    Cancel
                  </Button>
                )}
                <Button
                  type="submit"
                  loading={addingJudge}
                  leftIcon={editingJudgeEmail ? <Check size={15} /> : <Plus size={15} />}
                  className="flex-1 !rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !border-0 !shadow-sm hover:!shadow-md"
                >
                  {editingJudgeEmail ? "Update Judge Details" : "Add & Send Approval Email"}
                </Button>
              </div>
            </form>

            <div className="lg:col-span-7 card border-2 border-slate-200 p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display font-bold text-base text-slate-900">Assigned Judges ({displayedJudges.length})</h2>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  Submissions unlocked for judges
                </span>
              </div>
              {displayedJudges.length === 0 ? (
                <EmptyState
                  icon={<UserCheck size={20} />}
                  title="No judges added yet"
                  description="Enter a judge's HACKSYRA @username on the left or approve incoming permission requests above."
                />
              ) : (
                <div className="space-y-2.5">
                  {displayedJudges.map((j) => (
                    <div
                      key={j.email}
                      className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-slate-50 border border-slate-200"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar src={j.photoURL} name={j.name || j.username || j.email} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-bold text-sm text-slate-900 truncate">{j.name || j.email}</p>
                            {j.username && (
                              <span className="text-[11px] font-bold text-[#1565D8] bg-[#EEF4FF] border border-[#B3D1FF] px-2 py-0.5 rounded-full">
                                @{j.username}
                              </span>
                            )}
                          </div>
                          {(j.company || j.title) && (
                            <p className="text-xs font-semibold text-slate-700 flex items-center gap-1 mt-0.5 truncate">
                              <Building2 size={12} className="text-[#1565D8] shrink-0" />
                              <span>{j.company || j.title}</span>
                            </p>
                          )}
                          <p className="text-[11px] text-slate-500 truncate">{j.email}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <StatusBadge status={j.status} />
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setEditingJudgeEmail(j.email);
                            setJudgeIdentifier(j.email);
                            setJudgeName(j.name || "");
                            setJudgeCompany(j.company || j.title || "");
                            setSelectedMatch(null);
                          }}
                          className="text-[#1565D8]"
                          title="Edit judge email or details"
                        >
                          <Pencil size={14} />
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => void removeJudge(j.email)} className="text-red-600">
                          <Trash2 size={14} />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : subsLoading ? (
        <CardSkeleton />
      ) : validSubs.length === 0 ? (
        <EmptyState icon={<Gavel size={22} />} title="No submissions to rank yet" description="Once participants submit projects, scores and rankings appear here live." />
      ) : (
        <div className="space-y-4">
          {/* WhatsApp Group Winner Announcement Card (when winners are published) */}
          {activeHackathon && publishedWinners.length > 0 && (
            <div className="rounded-3xl border-2 border-emerald-300 bg-gradient-to-br from-emerald-50 via-white to-[#EEF4FF] p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-900 text-[11px] font-extrabold uppercase tracking-wider">
                    <MessageSquare size={12} /> Announce Winners on WhatsApp Group
                  </span>
                  <h3 className="font-display font-extrabold text-lg text-slate-900">
                    Share {publishedWinners.length} Winner{publishedWinners.length === 1 ? "" : "s"} with Participants on WhatsApp
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600">
                    {activeHackathon.whatsappUrl
                      ? "Copies the formatted winners announcement automatically and opens your hackathon's WhatsApp group so you can paste & send immediately."
                      : "Copy the pre-formatted winners message or share directly on WhatsApp."}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {activeHackathon.whatsappUrl && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        void triggerWhatsAppWinnerShare({
                          hackathonName: activeHackathon.name,
                          hackathonSlug: activeHackathon.slug,
                          whatsappUrl: activeHackathon.whatsappUrl,
                          winners: publishedWinners,
                        }).then(({ copied }) => {
                          toast.success(
                            "Opened Hackathon WhatsApp Group!",
                            copied ? "Winner message copied — paste & send in your WhatsApp group!" : undefined
                          );
                        });
                      }}
                      leftIcon={<MessageSquare size={15} />}
                      className="!rounded-full !bg-gradient-to-r !from-emerald-600 !to-green-600 !text-white !font-bold !border-0 !shadow-[0_10px_22px_-6px_rgba(16,185,129,0.5)] hover:!shadow-[0_14px_26px_-6px_rgba(16,185,129,0.65)] hover:!-translate-y-0.5 !transition-all"
                    >
                      Open WhatsApp Group &amp; Copy Message
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      void triggerWhatsAppWinnerShare({
                        hackathonName: activeHackathon.name,
                        hackathonSlug: activeHackathon.slug,
                        winners: publishedWinners,
                        directCompose: true,
                      });
                    }}
                    leftIcon={<Share2 size={14} />}
                    className="!rounded-full !border-emerald-300 !bg-white !text-emerald-800 !font-bold hover:!bg-emerald-50"
                  >
                    Share via WhatsApp Web
                  </Button>
                  {whatsappWinnerText && <CopyButton value={whatsappWinnerText} label="Copy Message" />}
                </div>
              </div>
              {whatsappWinnerText && (
                <pre className="whitespace-pre-wrap font-sans text-xs text-slate-700 bg-white/90 border border-emerald-200/80 rounded-2xl p-3.5 max-h-44 overflow-y-auto leading-relaxed">
                  {whatsappWinnerText}
                </pre>
              )}
            </div>
          )}

          {/* Early / Auto Announcement Control Banner */}
          <div className="rounded-2xl border border-[#B3D1FF] bg-gradient-to-r from-[#F8FBFF] via-white to-amber-50/60 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1 text-xs sm:text-sm text-slate-700">
              <p className="font-display font-extrabold text-slate-900 flex items-center gap-2">
                <Crown size={16} className="text-amber-500" /> Auto &amp; Early Winner Announcement
              </p>
              <p className="text-xs text-slate-600">
                {activeHackathon?.resultsPublished
                  ? "Winners are live on the hackathon page! Re-selecting and publishing updates the announcement."
                  : activeHackathon?.judgingEndDate
                    ? `Winners auto-announce once judging ends (${formatInZone(toDate(activeHackathon.judgingEndDate), activeHackathon.eventTimezone)}). You can also announce early below${activeHackathon?.resultsAnnouncementDate ? ` before ${formatInZone(toDate(activeHackathon.resultsAnnouncementDate), activeHackathon.eventTimezone)}` : ""}.`
                    : "Select winners manually or auto-pick top judge-scored entries to announce winners immediately."}
              </p>
              {(activeHackathon?.judgingEndDate || activeHackathon?.resultsAnnouncementDate) && (
                <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold">
                  {activeHackathon?.judgingEndDate && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#EEF4FF] text-[#1565D8] border border-[#DCE9FF]">
                      <CalendarClock size={11} /> Judging Ends: {formatInZone(toDate(activeHackathon.judgingEndDate), activeHackathon.eventTimezone)}
                    </span>
                  )}
                  {activeHackathon?.resultsAnnouncementDate && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      <Trophy size={11} /> Announcement Date: {formatInZone(toDate(activeHackathon.resultsAnnouncementDate), activeHackathon.eventTimezone)}
                    </span>
                  )}
                </div>
              )}
            </div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={autoPickTopScored}
              leftIcon={<Sparkles size={14} />}
              className="shrink-0 !rounded-full !border-[#1565D8]/40 !bg-white !text-[#1565D8] !font-bold hover:!bg-gradient-to-r hover:!from-[#1565D8] hover:!to-[#0284C7] hover:!text-white hover:!border-transparent hover:!shadow-md hover:!-translate-y-0.5 !transition-all"
            >
              Auto-Pick Top Scored
            </Button>
          </div>

          <div className="space-y-3">
            {validSubs.map((s) => {
              const chosen = picks.find((p) => p.submissionId === s.id);
              return (
                <div key={s.id} className={`card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${chosen ? "border-2 border-[#1565D8]" : ""}`}>
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display font-bold text-base text-slate-900">{s.projectTitle}</span>
                      <StatusBadge status={s.status} />
                      {typeof s.finalScore === "number" && <span className="badge-blue">Score: {s.finalScore.toFixed(1)}</span>}
                    </div>
                    <p className="text-xs text-slate-500">{s.teamName || "Solo entry"}</p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {chosen && (
                      <>
                        <Input
                          value={chosen.prizeName}
                          onChange={(e) => setPicks((prev) => prev.map((p) => (p.submissionId === s.id ? { ...p, prizeName: e.target.value } : p)))}
                          placeholder="Prize label"
                          className="!py-1.5 !text-xs w-40"
                        />
                        <Input
                          type="number"
                          min={1}
                          value={chosen.rank}
                          onChange={(e) => setPicks((prev) => prev.map((p) => (p.submissionId === s.id ? { ...p, rank: Number(e.target.value) || 1 } : p)))}
                          className="!py-1.5 !text-xs w-16"
                        />
                      </>
                    )}
                    <Button
                      variant={chosen ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => toggleWinnerPick(s)}
                      leftIcon={<Trophy size={14} />}
                      className={`!rounded-full !font-bold !transition-all ${
                        chosen
                          ? "!bg-gradient-to-r !from-amber-500 !to-orange-500 !text-white !border-0 !shadow-md"
                          : "!border-[#DCE9FF] !bg-[#F8FBFF] !text-[#1565D8] hover:!bg-gradient-to-r hover:!from-[#1565D8] hover:!to-[#0284C7] hover:!text-white hover:!border-transparent"
                      }`}
                    >
                      {chosen ? "Selected Winner ✓" : "Select as Winner"}
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <Button
              size="lg"
              loading={publishing}
              disabled={picks.length === 0}
              onClick={() => void publishWinners()}
              leftIcon={<Crown size={17} />}
              className="!rounded-full !bg-gradient-to-r !from-amber-500 !via-orange-500 !to-[#1565D8] !text-white !font-extrabold !border-0 !shadow-[0_12px_28px_-6px_rgba(245,158,11,0.5)] hover:!shadow-[0_16px_34px_-6px_rgba(245,158,11,0.65)] hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all"
            >
              Announce {picks.length} Winner{picks.length === 1 ? "" : "s"} &amp; Notify All
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function OrganizerJudgingPage() {
  return (
    <Suspense fallback={<CardSkeleton />}>
      <JudgingInner />
    </Suspense>
  );
}
