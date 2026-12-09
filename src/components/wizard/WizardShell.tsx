"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { collection, limit, query, where } from "firebase/firestore";
import {
  Check,
  Cloud,
  CloudOff,
  Loader2,
  Plus,
  ArrowLeft,
  ArrowRight,
  FileEdit,
  Eye,
  ShieldCheck,
  Rocket,
  AlertCircle,
} from "lucide-react";
import { api, ApiClientError } from "@/lib/api-client";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveQuery } from "@/lib/data/live";
import { useMyHackathons } from "@/lib/data/hooks";
import { validateAllWizardSteps } from "@/lib/domain/hackathon-schema";
import { EDITABLE_STATUSES, isLive } from "@/lib/domain/status";
import { Button, EmptyState, ErrorState, PageHeader, Skeleton, StatusBadge, useToast } from "@/components/ui";
import { useHackathonDraft } from "./useHackathonDraft";
import { Step1Basics, Step2Details, Step3Location, Step4Timeline } from "./Step1To4";
import { Step5JudgingPanel, Step6TracksPrizes, Step8Pricing } from "./Step5To9";
import type { Organization } from "@/types";

const PRIMARY_BTN =
  "!rounded-full !bg-gradient-to-r !from-[#1565D8] !via-[#0284C7] !to-[#2563EB] !text-white !font-bold !border-0 !shadow-[0_10px_24px_-6px_rgba(21,101,216,0.45)] hover:!shadow-[0_14px_28px_-6px_rgba(21,101,216,0.58)] hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all !duration-200";
const SECONDARY_BTN =
  "!rounded-full !border-slate-200 !font-semibold hover:!border-[#1565D8]/50 hover:!bg-[#EEF4FF]/70 hover:!text-[#1565D8] hover:!-translate-y-0.5 active:!scale-[0.98] !transition-all !duration-200";

const STEPS = [
  { id: 1, title: "Basics" },
  { id: 2, title: "Details & Rules" },
  { id: 3, title: "Location" },
  { id: 4, title: "Dates & Timeline" },
  { id: 5, title: "Judging Panel" },
  { id: 6, title: "Tracks & Prizes" },
  { id: 7, title: "Publish" },
];

export function WizardShell() {
  const router = useRouter();
  const params = useSearchParams();
  const draftId = params.get("id");
  const toast = useToast();
  const { firebaseUser } = useAuth();

  const { data: orgs } = useLiveQuery<Organization>(
    ["wizard-org", firebaseUser?.uid ?? null],
    firebaseUser?.uid && firebaseReady()
      ? () => query(collection(clientDb(), COLLECTIONS.ORGANIZATIONS), where("ownerId", "==", firebaseUser.uid), limit(1))
      : null
  );
  const org = orgs?.[0];

  const { data: myEvents, isLoading: listLoading } = useMyHackathons(draftId ? null : firebaseUser?.uid);
  const { draft, isLoading, error, saveState, liveMode, queuePatch, flush } = useHackathonDraft(draftId);

  const [step, setStep] = useState(1);
  const [creating, setCreating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [savingRedirect, setSavingRedirect] = useState(false);
  const [publishAttempted, setPublishAttempted] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  async function createNewDraft() {
    setCreating(true);
    try {
      const res = await api<{ id: string }>("/api/hackathons/draft", { method: "POST", body: {} });
      router.replace(`/organizer/create?id=${res.id}`);
    } catch (e) {
      toast.error("Couldn't create draft", e instanceof Error ? e.message : undefined);
    } finally {
      setCreating(false);
    }
  }

  function goToStep(next: number) {
    const clamped = Math.max(1, Math.min(7, next));
    if (draft) {
      const done = Array.from(new Set([...(draft.completedSteps ?? []), step])).filter((s) => s >= 1 && s <= 7);
      // For drafts, flush step progress immediately; for live hackathons, stage it until Save Live Changes.
      queuePatch({ completedSteps: done, completionPercentage: Math.round((done.length / 7) * 100) }, !liveMode);
    }
    setPublishError(null);
    setStep(clamped);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function handleSaveAndGoHome() {
    if (!draft) return;
    setSavingRedirect(true);
    try {
      const res = await flush();
      if (!res.ok) {
        toast.error("Couldn't save changes", "Please check the fields and try again.");
        return;
      }
      const targetSlug = res.slug || draft.slug;
      toast.success("Hackathon updated!", "Redirecting to hackathon home page.");
      if (targetSlug) router.push(`/hackathons/${targetSlug}`);
      else router.push("/hackathons");
    } finally {
      setSavingRedirect(false);
    }
  }

  async function handlePublishLive() {
    if (!draft) return;
    setPublishAttempted(true);
    setPublishError(null);

    if (liveMode) {
      await handleSaveAndGoHome();
      return;
    }

    const validationIssues = validateAllWizardSteps(draft, { requireFutureDates: true });
    if (validationIssues.length > 0) {
      toast.error("Some required fields need attention", validationIssues[0].errors[0]);
      return;
    }

    setPublishing(true);
    try {
      const flushRes = await flush();
      if (!flushRes.ok) {
        throw new Error("Could not save pending changes before publishing.");
      }
      const res = await api<{ status: string; isListed: boolean; slug: string }>(
        `/api/hackathons/${draft.id}/submit`,
        { method: "POST", body: {} }
      );
      toast.success("Hackathon Created & Live!", `${draft.name} is now live.`);
      router.push(`/hackathons/${res.slug}`);
    } catch (e) {
      const msg = e instanceof ApiClientError ? e.message : e instanceof Error ? e.message : "Could not publish hackathon. Check highlighted steps.";
      setPublishError(msg);
      toast.error("Couldn't create live hackathon", msg);
    } finally {
      setPublishing(false);
    }
  }

  // No ?id → Draft Launcher / Created Hackathons Resumer
  if (!draftId) {
    const allEvents = myEvents ?? [];
    const drafts = allEvents.filter((e) => EDITABLE_STATUSES.includes(e.status) || e.status === "pending_review");
    const publishedOrOther = allEvents.filter((e) => !drafts.some((d) => d.id === e.id));

    return (
      <div className="space-y-6">
        <PageHeader
          title="Host a Hackathon"
          description="Create and launch your hackathon step by step with autosave and instant live publishing."
          badge={
            org?.verificationStatus === "verified" ? (
              <span className="badge-green">
                <ShieldCheck size={12} /> Verified Organizer
              </span>
            ) : undefined
          }
          actions={
            <Button onClick={createNewDraft} loading={creating} leftIcon={<Plus size={16} />} size="lg" className={PRIMARY_BTN}>
              Start New Hackathon
            </Button>
          }
        />

        {listLoading ? (
          <Skeleton className="h-44 rounded-2xl" />
        ) : allEvents.length === 0 ? (
          <EmptyState
            icon={<FileEdit size={22} />}
            title="No hackathons created yet"
            description="Start a new hackathon and we'll autosave every change so you can resume anytime from any device."
            action={
              <Button onClick={createNewDraft} loading={creating} leftIcon={<Plus size={16} />} className={PRIMARY_BTN}>
                Create your first hackathon
              </Button>
            }
          />
        ) : (
          <div className="space-y-6">
            {drafts.length > 0 && (
              <div className="space-y-3">
                <h2 className="font-display font-bold text-base text-slate-900">Resume an existing draft</h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {drafts.map((d) => (
                    <div key={d.id} className="card p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge status={d.status} />
                          <span className="text-xs font-mono text-slate-400">{d.completionPercentage ?? 0}%</span>
                        </div>
                        <h3 className="font-display font-bold text-base text-slate-900 truncate">
                          {d.name || "Untitled draft"}
                        </h3>
                        <p className="text-xs text-slate-500 line-clamp-2">{d.tagline || "No tagline yet"}</p>
                      </div>
                      <Button variant="secondary" size="sm" href={`/organizer/create?id=${d.id}`} className={`w-full ${SECONDARY_BTN}`}>
                        Continue editing
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {publishedOrOther.length > 0 && (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="font-display font-bold text-base text-slate-900">
                    Your Created Hackathons ({publishedOrOther.length})
                  </h2>
                  {drafts.length === 0 && (
                    <Button variant="secondary" size="sm" onClick={createNewDraft} loading={creating} leftIcon={<Plus size={14} />} className={SECONDARY_BTN}>
                      Create Another Hackathon
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {publishedOrOther.map((h) => (
                    <div key={h.id} className="card p-5 flex flex-col justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge status={h.status} />
                          <span className={h.isFree ? "badge-green" : "badge-blue"}>
                            {h.isFree ? "Free" : "Paid"}
                          </span>
                        </div>
                        <h3 className="font-display font-bold text-base text-slate-900 truncate">
                          {h.name || "Untitled Hackathon"}
                        </h3>
                        <p className="text-xs text-slate-500 line-clamp-2">{h.tagline || "Live hackathon"}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button variant="secondary" size="sm" href={`/organizer/create?id=${h.id}`} className={`flex-1 ${SECONDARY_BTN}`}>
                          Edit Event
                        </Button>
                        {h.slug && (
                          <Button variant="primary" size="sm" href={`/hackathons/${h.slug}`} leftIcon={<Eye size={14} />} className={`flex-1 ${PRIMARY_BTN}`}>
                            View Live
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-72" />
        <Skeleton className="h-96 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !draft) {
    return <ErrorState title="Hackathon draft not found" message={error?.message ?? "You may not have access to this draft."} />;
  }

  return (
    <div className="space-y-6 pb-20 lg:pb-6">
      {/* Header + Autosave state */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display font-bold text-xl sm:text-2xl text-slate-900">
              {draft.name || "New Hackathon Draft"}
            </h1>
            <StatusBadge status={draft.status} />
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Step {step} of {STEPS.length} — {STEPS[step - 1].title}
          </p>
        </div>

        <div className="flex items-center gap-2.5 text-xs font-semibold">
          {saveState === "saving" && (
            <span className="inline-flex items-center gap-1.5 text-slate-500">
              <Loader2 size={13} className="animate-spin" /> Saving...
            </span>
          )}
          {saveState === "dirty" && (
            <Button size="sm" loading={savingRedirect} onClick={() => void handleSaveAndGoHome()} className={PRIMARY_BTN}>
              Save &amp; View Hackathon Home
            </Button>
          )}
          {saveState === "saved" && (
            <span className="inline-flex items-center gap-1.5 text-emerald-700">
              <Cloud size={14} /> Saved
            </span>
          )}
          {saveState === "error" && (
            <button type="button" onClick={() => void flush()} className="inline-flex items-center gap-1.5 text-amber-700 hover:underline">
              <CloudOff size={14} /> Offline — tap to retry
            </button>
          )}
          {draft.slug && draft.isListed && (
            <Button variant="secondary" size="sm" href={`/hackathons/${draft.slug}`} leftIcon={<Eye size={13} />} className={SECONDARY_BTN}>
              View Live
            </Button>
          )}
        </div>
      </div>

      {isLive(draft.status) && (
        <div className="rounded-2xl border border-[#B3D1FF] bg-[#EEF4FF] px-4 py-3 text-xs text-slate-700">
          <strong>Live event edit mode:</strong> Updating URL slug, dates &amp; timeline, judges, WhatsApp link, or media syncs immediately across all participant pages and backend registration/submission checks.
        </div>
      )}

      {/* Mobile scrollable step pills */}
      <div className="lg:hidden flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-1">
        {STEPS.map((s) => {
          const active = s.id === step;
          const done = draft.completedSteps?.includes(s.id);
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => goToStep(s.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
                active
                  ? "bg-[#1565D8] text-white border-[#1565D8]"
                  : done
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-white text-slate-600 border-slate-200"
              }`}
            >
              <span>{s.id}.</span>
              <span>{s.title}</span>
            </button>
          );
        })}
      </div>

      {/* Desktop Top Horizontal Step Bar (evenly spaced like Devpost secondary tabs) */}
      <div className="hidden lg:block bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="grid grid-cols-7 divide-x divide-slate-100">
          {STEPS.map((s) => {
            const active = s.id === step;
            const done = draft.completedSteps?.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => goToStep(s.id)}
                className={`relative flex flex-col items-center justify-center px-2 py-3 text-center transition-colors ${
                  active
                    ? "bg-[#EEF4FF]/60 text-[#1565D8]"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
              >
                <span className={`text-xs font-semibold truncate max-w-full ${active ? "text-[#1565D8]" : ""}`}>
                  {s.title}
                </span>
                <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] italic text-slate-400">
                  {done && !active ? (
                    <span className="inline-flex items-center gap-0.5 text-emerald-600 not-italic font-semibold">
                      <Check size={10} /> Done
                    </span>
                  ) : active ? (
                    <span className="text-[#1565D8] not-italic font-semibold">Step {s.id}</span>
                  ) : (
                    `Step ${s.id}`
                  )}
                </span>
                {active && <span className="absolute bottom-0 inset-x-0 h-0.5 bg-[#1565D8]" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Step Form */}
      <div className="card p-5 sm:p-7 space-y-6">
        {step === 1 && <Step1Basics data={draft} patch={queuePatch} />}
        {step === 2 && <Step2Details data={draft} patch={queuePatch} />}
        {step === 3 && <Step3Location data={draft} patch={queuePatch} />}
        {step === 4 && <Step4Timeline data={draft} patch={queuePatch} />}
        {step === 5 && <Step5JudgingPanel data={draft} patch={queuePatch} flush={flush} />}
        {step === 6 && <Step6TracksPrizes data={draft} patch={queuePatch} />}
        {step === 7 && <Step8Pricing data={draft} patch={queuePatch} />}

        {step === 7 && publishAttempted && !liveMode && (() => {
          const issues = validateAllWizardSteps(draft, { requireFutureDates: true });
          if (issues.length === 0) return null;
          return (
            <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
              <p className="font-display font-bold text-xs sm:text-sm text-amber-950">
                Complete these required details before launching live:
              </p>
              {issues.map((item) => (
                <div key={item.step} className="flex items-start justify-between gap-3 text-xs text-amber-900">
                  <div>
                    <p className="font-bold">Step {item.step}: {item.title}</p>
                    {item.errors.map((errMsg, idx) => (
                      <p key={idx}>• {errMsg}</p>
                    ))}
                  </div>
                  <Button variant="secondary" size="sm" onClick={() => goToStep(item.step)}>
                    Fix
                  </Button>
                </div>
              ))}
            </div>
          );
        })()}

        {step === 7 && publishError && (
          <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle size={15} className="shrink-0" />
            <span>{publishError}</span>
          </div>
        )}

        {/* Desktop Footer Navigation */}
        <div className="hidden sm:flex items-center justify-between gap-3 pt-5 border-t border-slate-100">
          <Button
            variant="secondary"
            disabled={step === 1}
            onClick={() => goToStep(step - 1)}
            leftIcon={<ArrowLeft size={15} />}
            className={SECONDARY_BTN}
          >
            Previous
          </Button>
          <div className="flex items-center gap-2.5">
            {step === 4 && (
              <Button
                variant={liveMode ? "primary" : "secondary"}
                loading={savingRedirect}
                onClick={() => void handleSaveAndGoHome()}
                leftIcon={<Eye size={15} />}
                className={liveMode ? PRIMARY_BTN : SECONDARY_BTN}
              >
                Save Dates &amp; Open Hackathon Home
              </Button>
            )}
            {step < 7 ? (
              <Button onClick={() => goToStep(step + 1)} rightIcon={<ArrowRight size={15} />} className={PRIMARY_BTN}>
                Save &amp; Continue
              </Button>
            ) : (
              <Button
                onClick={() => void handlePublishLive()}
                loading={publishing || savingRedirect}
                leftIcon={liveMode ? <Eye size={15} /> : <Rocket size={15} />}
                className={PRIMARY_BTN}
              >
                {liveMode ? "Save & View Live Hackathon" : "Create Live Hackathon"}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom Navigation */}
      <div className="sm:hidden fixed bottom-[62px] inset-x-0 bg-white/95 backdrop-blur-xl border-t border-slate-200 px-4 py-2.5 flex items-center gap-3 z-20">
        <Button
          variant="secondary"
          size="sm"
          disabled={step === 1}
          onClick={() => goToStep(step - 1)}
          leftIcon={<ArrowLeft size={14} />}
          className={`flex-1 ${SECONDARY_BTN}`}
        >
          Back
        </Button>
        {step < 7 ? (
          <Button size="sm" onClick={() => goToStep(step + 1)} rightIcon={<ArrowRight size={14} />} className={`flex-1 ${PRIMARY_BTN}`}>
            Save &amp; Next
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={() => void handlePublishLive()}
            loading={publishing || savingRedirect}
            leftIcon={liveMode ? <Eye size={14} /> : <Rocket size={14} />}
            className={`flex-1 ${PRIMARY_BTN}`}
          >
            {liveMode ? "View Live" : "Create Live"}
          </Button>
        )}
      </div>
    </div>
  );
}

