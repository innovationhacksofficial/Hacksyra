"use client";

import { useState } from "react";
import {
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Trophy,
  Bell,
  CalendarClock,
  ExternalLink,
  Mail,
  Move,
  UserPlus,
} from "lucide-react";
import { nanoid } from "nanoid";
import { Timestamp, collection, limit, query, where } from "firebase/firestore";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { DEFAULT_JUDGING_CRITERIA, rebalanceCriteriaWeights, rubricTotal } from "@/lib/domain/rubric";
import { formatInZone, toDate, viewerTimeZone } from "@/lib/domain/dates";
import { utcToZonedInput, zonedTimeToUtc } from "@/lib/domain/timezone";
import { validateTimeline, withDerivedTimeline } from "@/lib/domain/timeline";
import { formatMajor } from "@/lib/domain/money";
import { api } from "@/lib/api-client";
import { Avatar, Button, Input, Select, StatusBadge, Textarea, useToast } from "@/components/ui";
import { BankPayoutForm } from "@/components/payments/BankPayoutForm";
import { ImageUploader } from "./WizardShared";
import type {
  EmbeddedPrize,
  EmbeddedSponsor,
  EmbeddedTrack,
  Hackathon,
  HackathonPricingDraft,
  JudgeInvite,
  JudgingCriterion,
  Organization,
  TicketTierType,
} from "@/types";
import { useLiveQuery, type WithId } from "@/lib/data/live";

type StepProps = {
  data: WithId<Hackathon>;
  patch: (p: Partial<Hackathon> & Record<string, unknown>, immediate?: boolean) => void;
};

function toLinkedinHref(raw?: string): string | null {
  const val = raw?.trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  if (val.startsWith("linkedin.com/")) return `https://${val}`;
  const clean = val.replace(/^@/, "").replace(/^in\//, "");
  return `https://www.linkedin.com/in/${encodeURIComponent(clean)}`;
}

/** Step 5: Judging Panel (Dates/Time, Brevo Auto-Notifications, Add Judge, and Criteria). */
export function Step5JudgingPanel({
  data,
  patch,
  flush,
}: StepProps & { flush: () => Promise<unknown> }) {
  const toast = useToast();
  const tz = data.eventTimezone || "Asia/Kolkata";
  const localTz = viewerTimeZone();

  const criteria: JudgingCriterion[] = data.judgingCriteria ?? [];
  const judges: JudgeInvite[] = data.judgeInvites ?? [];
  const notifyOnStart = data.notifyJudgesOnJudgingStart !== false;

  // Timeline validation strictly for judgingStartDate & judgingEndDate
  const tlIssues = validateTimeline(withDerivedTimeline(data as Record<string, unknown>), { requireFuture: false }).filter(
    (i) => i.field === "judgingStartDate" || i.field === "judgingEndDate"
  );
  const tlIssueMap = new Map(tlIssues.map((i) => [i.field, i.message]));

  function handleJudgingDateChange(key: "judgingStartDate" | "judgingEndDate", localStr: string) {
    if (!localStr) {
      patch({ [key]: null });
      return;
    }
    const utc = zonedTimeToUtc(localStr, tz);
    if (utc) patch({ [key]: Timestamp.fromDate(utc) });
  }

  // Add / Edit Judge state
  const [judgeFormOpen, setJudgeFormOpen] = useState(false);
  const [editingJudgeEmail, setEditingJudgeEmail] = useState<string | null>(null);
  const [judgeName, setJudgeName] = useState("");
  const [judgeEmail, setJudgeEmail] = useState("");
  const [judgeCompany, setJudgeCompany] = useState("");
  const [judgeLinkedin, setJudgeLinkedin] = useState("");
  const [judgePhoto, setJudgePhoto] = useState<string | undefined>(undefined);
  const [judgeError, setJudgeError] = useState<string | null>(null);
  const [savingJudge, setSavingJudge] = useState(false);
  const [uploadKey, setUploadKey] = useState(() => nanoid(6));

  function openNewJudgeForm() {
    setEditingJudgeEmail(null);
    setJudgeName("");
    setJudgeEmail("");
    setJudgeCompany("");
    setJudgeLinkedin("");
    setJudgePhoto(undefined);
    setJudgeError(null);
    setUploadKey(nanoid(6));
    setJudgeFormOpen(true);
  }

  function openEditJudgeForm(j: JudgeInvite) {
    setEditingJudgeEmail(j.email);
    setJudgeName(j.name || "");
    setJudgeEmail(j.email);
    setJudgeCompany(j.company || j.title || "");
    setJudgeLinkedin(j.linkedinUrl || "");
    setJudgePhoto(j.photoURL);
    setJudgeError(null);
    setJudgeFormOpen(true);
  }

  async function handleSaveJudge(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = judgeName.trim();
    const cleanEmail = judgeEmail.trim().toLowerCase();
    const cleanCompany = judgeCompany.trim() || undefined;
    const cleanLinkedin = judgeLinkedin.trim() || undefined;

    if (!cleanName) {
      setJudgeError("Judge full name is required.");
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setJudgeError("Please enter a valid judge email address.");
      return;
    }
    const prevLower = editingJudgeEmail?.toLowerCase() ?? null;
    if (judges.some((j) => j.email.toLowerCase() === cleanEmail && j.email.toLowerCase() !== prevLower)) {
      setJudgeError("Another judge on this panel is already using that email address.");
      return;
    }

    setJudgeError(null);
    setSavingJudge(true);
    try {
      const nextEntry: JudgeInvite = {
        email: cleanEmail,
        name: cleanName,
        company: cleanCompany,
        title: cleanCompany,
        linkedinUrl: cleanLinkedin,
        photoURL: judgePhoto || undefined,
        status: "invited",
      };

      const filtered = judges.filter(
        (j) => j.email.toLowerCase() !== (prevLower ?? cleanEmail)
      );
      patch({ judgeInvites: [...filtered, nextEntry] }, true);
      await flush();

      if (prevLower && prevLower !== cleanEmail) {
        await api(`/api/organizer/hackathons/${data.id}/judges`, {
          method: "POST",
          body: { action: "remove", email: prevLower },
        }).catch(() => {});
      }

      const res = await api<{ ok: boolean; uid: string | null; emailSent?: boolean; emailReason?: string }>(
        `/api/organizer/hackathons/${data.id}/judges`,
        {
          method: "POST",
          body: {
            action: "add",
            email: cleanEmail,
            name: cleanName,
            company: cleanCompany,
            linkedinUrl: cleanLinkedin,
            photoURL: judgePhoto,
          },
        }
      );

      if (res.emailSent) {
        toast.success("Judge added & invitation email sent via Brevo", `Sent to ${cleanEmail}`);
      } else if (res.emailReason === "not_configured") {
        toast.info(
          "Judge saved to panel",
          "Add BREVO_API_KEY in .env.local to deliver automated invitation emails."
        );
      } else {
        toast.info("Judge saved to panel", res.emailReason || "Check email delivery logs for details.");
      }

      setJudgeFormOpen(false);
      setEditingJudgeEmail(null);
      setJudgeName("");
      setJudgeEmail("");
      setJudgeCompany("");
      setJudgeLinkedin("");
      setJudgePhoto(undefined);
    } catch (err) {
      toast.error("Saved locally, could not send server invite", err instanceof Error ? err.message : undefined);
    } finally {
      setSavingJudge(false);
    }
  }

  async function handleRemoveJudge(email: string) {
    patch({ judgeInvites: judges.filter((j) => j.email.toLowerCase() !== email.toLowerCase()) }, true);
    try {
      await api(`/api/organizer/hackathons/${data.id}/judges`, {
        method: "POST",
        body: { action: "remove", email },
      });
      toast.info("Judge removed", email);
    } catch {
      /* Local patch already removed it from judgeInvites */
    }
  }

  // Devpost-style Criteria state
  const [editingCriterionId, setEditingCriterionId] = useState<string | null>(null);
  const [autoBalance, setAutoBalance] = useState(true);
  const [savingCriteria, setSavingCriteria] = useState(false);
  const totalWeight = rubricTotal(criteria);

  function addCriterion() {
    const id = nanoid(6);
    const nextRaw: JudgingCriterion[] = [
      ...criteria,
      { id, name: "New Criterion", description: "", weight: 20, maxScore: 10 },
    ];
    const next = autoBalance ? rebalanceCriteriaWeights(nextRaw) : nextRaw;
    patch({ judgingCriteria: next });
    setEditingCriterionId(id);
  }

  function removeCriterion(id: string) {
    const remaining = criteria.filter((c) => c.id !== id);
    const next = autoBalance && remaining.length > 0 ? rebalanceCriteriaWeights(remaining) : remaining;
    patch({ judgingCriteria: next });
    if (editingCriterionId === id) setEditingCriterionId(null);
  }

  function moveCriterion(idx: number, dir: -1 | 1) {
    const target = idx + dir;
    if (target < 0 || target >= criteria.length) return;
    const next = [...criteria];
    [next[idx], next[target]] = [next[target], next[idx]];
    patch({ judgingCriteria: next });
  }

  async function handleSaveCriteria() {
    setSavingCriteria(true);
    try {
      const normalized = autoBalance && totalWeight !== 100 && criteria.length > 0
        ? rebalanceCriteriaWeights(criteria)
        : criteria;
      patch({ judgingCriteria: normalized }, true);
      await flush();
      setEditingCriterionId(null);
      toast.success("Judging criteria saved", `${normalized.length} criteria (total ${rubricTotal(normalized)}%)`);
    } catch (err) {
      toast.error("Could not save judging criteria", err instanceof Error ? err.message : undefined);
    } finally {
      setSavingCriteria(false);
    }
  }

  const judgingDateFields: { key: "judgingStartDate" | "judgingEndDate"; label: string }[] = [
    { key: "judgingStartDate", label: "Judging Starts" },
    { key: "judgingEndDate", label: "Judging Ends" },
  ];

  return (
    <div className="space-y-7">
      {/* 1. Judging Date & Time */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
              <CalendarClock size={17} className="text-[#1565D8]" /> Judging Period (Date &amp; Time)
            </h3>
            <p className="text-xs text-slate-500">
              Uses event timezone <strong>{tz}</strong> (configured in Dates &amp; Timeline).
            </p>
          </div>
        </div>

        {tlIssues.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-1">
            {tlIssues.map((i) => (
              <p key={i.field} className="flex items-center gap-1.5">
                <AlertCircle size={14} className="shrink-0" /> {i.message}
              </p>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {judgingDateFields.map((f) => {
            const val = toDate(data[f.key] as never);
            const inputVal = val ? utcToZonedInput(val, tz) : "";
            const err = tlIssueMap.get(f.key);
            return (
              <div key={f.key} className="form-field">
                <label className="label">{f.label}</label>
                <input
                  type="datetime-local"
                  value={inputVal}
                  onChange={(e) => handleJudgingDateChange(f.key, e.target.value)}
                  className={`input ${err ? "input-error" : ""}`}
                />
                {val && localTz !== tz && (
                  <p className="text-[11px] text-slate-500">Your local time: {formatInZone(val, localTz)}</p>
                )}
                {err && <p className="text-xs text-red-600 font-medium">{err}</p>}
              </div>
            );
          })}
        </div>
      </div>

      {/* 2. Brevo Automated Email Notification Control */}
      <div className="pt-5 border-t border-slate-200 space-y-3">
        <button
          type="button"
          role="switch"
          aria-checked={notifyOnStart}
          onClick={() => patch({ notifyJudgesOnJudgingStart: !notifyOnStart })}
          className={`w-full text-left p-4 rounded-2xl border-2 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            notifyOnStart
              ? "bg-[#EEF4FF] border-[#1565D8]/60 text-slate-900"
              : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
          }`}
        >
          <div className="flex items-start gap-3">
            <span
              className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                notifyOnStart
                  ? "bg-[#1565D8] border-[#1565D8] text-white"
                  : "bg-white border-slate-300 text-transparent"
              }`}
            >
              ✓
            </span>
            <div>
              <p className="font-display font-bold text-sm text-slate-900 flex items-center gap-2 flex-wrap">
                <span>Send email notifications to Judges and Managers when the judging period starts</span>
              </p>
              <p className="text-xs text-slate-600 mt-1">
                Powered by <strong>Brevo automation</strong>: every added judge receives an invitation email automatically, and both Judges and Managers are emailed once the judging start date arrives.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold shrink-0 self-start sm:self-center ${
              notifyOnStart ? "bg-[#1565D8] text-white" : "bg-slate-200 text-slate-700"
            }`}
          >
            <Bell size={12} /> {notifyOnStart ? "Auto-Send ON (Default)" : "Auto-Send OFF"}
          </span>
        </button>
      </div>

      {/* 3. Judges Panel & Add Judge Button */}
      <div className="pt-5 border-t border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base text-slate-900">Judges ({judges.length})</h3>
            <p className="text-xs text-slate-500">
              Full Name and Email are required. Adding a judge automatically sends them a Brevo invitation email.
            </p>
          </div>
          <button
            type="button"
            onClick={() => (judgeFormOpen && !editingJudgeEmail ? setJudgeFormOpen(false) : openNewJudgeForm())}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-gradient-to-r from-[#1565D8] to-[#0284C7] hover:from-[#1254B8] hover:to-[#0369A1] text-white text-xs font-bold shadow-md hover:shadow-lg transition-all cursor-pointer shrink-0"
          >
            <UserPlus size={15} /> Add judge
          </button>
        </div>

        {judgeFormOpen && (
          <form onSubmit={handleSaveJudge} className="p-5 rounded-2xl border-2 border-[#B3D1FF] bg-[#F8FAFF] space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-sm text-slate-900">
                {editingJudgeEmail ? "Edit Judge Details" : "Add New Judge"}
              </h4>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1565D8]">
                <Mail size={12} /> Auto-sends Brevo email on save
              </span>
            </div>

            {judgeError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                <AlertCircle size={14} className="shrink-0" />
                <span>{judgeError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
              <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <Input
                  label="Full Name"
                  required
                  placeholder="e.g. Dr. Ananya Rao"
                  value={judgeName}
                  onChange={(e) => setJudgeName(e.target.value)}
                />
                <Input
                  label="Judge Email"
                  type="email"
                  required
                  placeholder="e.g. ananya@company.com"
                  value={judgeEmail}
                  onChange={(e) => setJudgeEmail(e.target.value)}
                />
                <Input
                  label="Title or Company"
                  placeholder="e.g. Principal Engineer at Acme AI"
                  value={judgeCompany}
                  onChange={(e) => setJudgeCompany(e.target.value)}
                />
                <Input
                  label="LinkedIn ID / Profile URL"
                  placeholder="e.g. linkedin.com/in/ananya-rao"
                  value={judgeLinkedin}
                  onChange={(e) => setJudgeLinkedin(e.target.value)}
                />
              </div>
              <div className="md:col-span-4">
                <ImageUploader
                  label="Profile Image"
                  storagePath={`hackathons/${data.id}/judges/${uploadKey}`}
                  value={judgePhoto}
                  onChange={setJudgePhoto}
                  compact
                  hint="Square avatar shown on Hackathon Judges."
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="!rounded-full"
                onClick={() => {
                  setJudgeFormOpen(false);
                  setEditingJudgeEmail(null);
                  setJudgeError(null);
                }}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                loading={savingJudge}
                leftIcon={<Mail size={14} />}
                className="!rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !border-0 !shadow-sm hover:!shadow-md"
              >
                {editingJudgeEmail ? "Update Judge & Resend Email" : "Add Judge & Send Email"}
              </Button>
            </div>
          </form>
        )}

        {judges.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {judges.map((j) => {
              const liHref = toLinkedinHref(j.linkedinUrl);
              return (
                <div
                  key={j.email}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-white flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <Avatar src={j.photoURL} name={j.name || j.email} size="md" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-sm text-slate-900 truncate">{j.name || "Panel Judge"}</p>
                        <StatusBadge status={j.status} />
                      </div>
                      <p className="text-xs text-slate-600 truncate">{j.email}</p>
                      {(j.company || j.title) && (
                        <p className="text-xs text-slate-500 truncate">{j.company || j.title}</p>
                      )}
                      {liHref && (
                        <a
                          href={liHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1565D8] hover:underline"
                        >
                          LinkedIn <ExternalLink size={10} />
                        </a>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => openEditJudgeForm(j)}
                      className="text-[#1565D8] hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleRemoveJudge(j.email)}
                      className="text-red-600 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. Judging Criteria (Devpost Image 3 Reference) */}
      <div className="pt-5 border-t border-slate-200 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h3 className="font-display font-bold text-base text-slate-900">
              <span className="text-red-500 mr-1">*</span>Criteria
            </h3>
            <p className="text-xs italic text-slate-500">
              Add criteria to help participants understand how they&apos;ll be judged
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <span
              className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                totalWeight === 100
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-red-50 text-red-700 border-red-200"
              }`}
            >
              Total weight: {totalWeight}%
            </span>
            <button
              type="button"
              onClick={() => {
                patch({ judgingCriteria: DEFAULT_JUDGING_CRITERIA.map((c) => ({ ...c })) });
                setEditingCriterionId(null);
              }}
              className="text-xs font-semibold text-[#1565D8] hover:underline"
            >
              Load 5 default criteria
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {criteria.map((c, idx) => {
            const isEditing = editingCriterionId === c.id;
            return (
              <div key={c.id} className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                {!isEditing ? (
                  <div className="p-4 flex items-start justify-between gap-4">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="flex flex-col items-center gap-0.5 pt-0.5 text-slate-400 shrink-0">
                        <Move size={15} />
                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={() => moveCriterion(idx, -1)}
                            disabled={idx === 0}
                            aria-label="Move criterion up"
                            className="p-0.5 hover:text-slate-700 disabled:opacity-25"
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveCriterion(idx, 1)}
                            disabled={idx === criteria.length - 1}
                            aria-label="Move criterion down"
                            className="p-0.5 hover:text-slate-700 disabled:opacity-25"
                          >
                            <ArrowDown size={11} />
                          </button>
                        </div>
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-display font-bold text-sm text-slate-900">{c.name || "Untitled criterion"}</p>
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">
                            {c.weight}% · Max {c.maxScore}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {c.description || "No judging description added yet."}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setEditingCriterionId(c.id)}
                        className="text-[#1565D8] hover:underline"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => removeCriterion(c.id)}
                        className="text-[#1565D8] hover:text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 bg-slate-50/70 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-6">
                        <Input
                          label="Criterion Title"
                          required
                          placeholder="e.g. Innovation & Creativity"
                          value={c.name}
                          onChange={(e) =>
                            patch({
                              judgingCriteria: criteria.map((x) => (x.id === c.id ? { ...x, name: e.target.value } : x)),
                            })
                          }
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <Input
                          label="Weight (%)"
                          type="number"
                          min={1}
                          max={100}
                          value={c.weight}
                          onChange={(e) => {
                            setAutoBalance(false);
                            patch({
                              judgingCriteria: criteria.map((x) =>
                                x.id === c.id ? { ...x, weight: Number(e.target.value) || 0 } : x
                              ),
                            });
                          }}
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <Input
                          label="Max Score"
                          type="number"
                          min={1}
                          max={100}
                          value={c.maxScore}
                          onChange={(e) =>
                            patch({
                              judgingCriteria: criteria.map((x) =>
                                x.id === c.id ? { ...x, maxScore: Number(e.target.value) || 10 } : x
                              ),
                            })
                          }
                        />
                      </div>
                    </div>
                    <Textarea
                      label="Description"
                      rows={2}
                      placeholder="Explain what judges evaluate in this criterion"
                      value={c.description}
                      onChange={(e) =>
                        patch({
                          judgingCriteria: criteria.map((x) =>
                            x.id === c.id ? { ...x, description: e.target.value } : x
                          ),
                        })
                      }
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setAutoBalance(true);
                          patch({ judgingCriteria: rebalanceCriteriaWeights(criteria) });
                        }}
                        className="text-xs font-semibold text-[#1565D8] hover:underline"
                      >
                        Equalize weights to 100%
                      </button>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => removeCriterion(c.id)}
                          className="text-red-600"
                        >
                          Remove
                        </Button>
                        <Button type="button" size="sm" onClick={() => setEditingCriterionId(null)}>
                          Done
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Devpost-style action buttons */}
        <div className="flex flex-col items-start gap-3 pt-1">
          <Button type="button" variant="primary" size="sm" leftIcon={<Plus size={14} />} onClick={addCriterion}>
            Add criteria
          </Button>
          <button
            type="button"
            onClick={() => void handleSaveCriteria()}
            disabled={savingCriteria}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#F5C542] hover:bg-[#EBB629] text-slate-900 font-semibold text-sm shadow-xs transition-colors disabled:opacity-60"
          >
            {savingCriteria ? "Saving..." : "Save"}
          </button>
        </div>
      </div>

      {/* Community Voting Option */}
      <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200">
        <label className="flex items-start gap-2.5 text-sm cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(data.hasPublicVoting)}
            onChange={(e) => patch({ hasPublicVoting: e.target.checked })}
            className="mt-1 w-4 h-4 rounded accent-[#1565D8]"
          />
          <span>
            <span className="font-semibold text-slate-900 block">Enable community likes / voting</span>
            <span className="text-xs text-slate-500">Let the community upvote public project submissions.</span>
          </span>
        </label>
      </div>
    </div>
  );
}

const PRIZE_POSITIONS = [
  { rank: 1, label: "1st Place", defaultName: "1st Place Winner" },
  { rank: 2, label: "2nd Place", defaultName: "2nd Place Winner" },
  { rank: 3, label: "3rd Place", defaultName: "3rd Place Winner" },
] as const;

function sortPrizesByRank(list: EmbeddedPrize[]): EmbeddedPrize[] {
  return [...list].sort((a, b) => {
    const ra = a.rank ?? Number.MAX_SAFE_INTEGER;
    const rb = b.rank ?? Number.MAX_SAFE_INTEGER;
    return ra - rb;
  });
}

export function Step6TracksPrizes({ data, patch }: StepProps) {
  const tracks: EmbeddedTrack[] = data.tracks ?? [];
  const prizes: EmbeddedPrize[] = data.prizes ?? [];
  const sponsors: EmbeddedSponsor[] = data.sponsors ?? [];

  function syncPrizes(nextPrizes: EmbeddedPrize[]) {
    const totalPrizeInPaise = nextPrizes.reduce(
      (sum, p) => sum + (p.type === "cash" && p.cashAmount ? Math.round(p.cashAmount * (p.winnersCount || 1) * 100) : 0),
      0
    );
    patch({ prizes: nextPrizes, totalPrizeInPaise });
  }

  function toggleRankPrize(rank: number, defaultName: string) {
    const enabled = prizes.some((p) => p.rank === rank);
    if (enabled) {
      syncPrizes(prizes.filter((p) => p.rank !== rank));
      return;
    }
    syncPrizes(
      sortPrizesByRank([
        ...prizes,
        { id: nanoid(6), rank, name: defaultName, type: "cash", cashAmount: 0, currency: "INR", winnersCount: 1 },
      ])
    );
  }

  return (
    <div className="space-y-6">
      {/* Tracks */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">Tracks *</h3>
            <p className="text-xs text-slate-500">Problem tracks builders submit into (at least 1 required).</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Plus size={14} />}
            className="!rounded-full hover:!border-[#1565D8]/50 hover:!text-[#1565D8]"
            onClick={() => patch({ tracks: [...tracks, { id: nanoid(6), name: "", description: "" }] })}
          >
            Add track
          </Button>
        </div>

        {tracks.map((t, idx) => (
          <div key={t.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-400">Track #{idx + 1}</span>
              <button
                type="button"
                onClick={() => patch({ tracks: tracks.filter((x) => x.id !== t.id) })}
                className="text-xs text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input
                label="Track Name"
                placeholder="e.g. Generative AI Agents"
                value={t.name}
                onChange={(e) => patch({ tracks: tracks.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)) })}
              />
              <Input
                label="Sponsor (optional)"
                placeholder="e.g. AWS"
                value={t.sponsorName || ""}
                onChange={(e) =>
                  patch({ tracks: tracks.map((x) => (x.id === t.id ? { ...x, sponsorName: e.target.value } : x)) })
                }
              />
            </div>
            <Input
              label="Description"
              placeholder="What makes a winning project in this track?"
              value={t.description}
              onChange={(e) =>
                patch({ tracks: tracks.map((x) => (x.id === t.id ? { ...x, description: e.target.value } : x)) })
              }
            />
          </div>
        ))}
      </div>

      {/* Prizes */}
      <div className="pt-4 border-t border-slate-200 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">Prizes *</h3>
            <p className="text-xs text-slate-500">
              Total cash pool: <strong className="text-[#1565D8]">{formatMajor((data.totalPrizeInPaise ?? 0) / 100)}</strong>
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Trophy size={14} />}
            className="!rounded-full hover:!border-[#1565D8]/50 hover:!text-[#1565D8]"
            onClick={() =>
              syncPrizes([
                ...prizes,
                { id: nanoid(6), name: "", type: "cash", cashAmount: 0, currency: "INR", winnersCount: 1 },
              ])
            }
          >
            Add prize
          </Button>
        </div>

        {/* Enable / Disable 1st, 2nd, 3rd Place Options */}
        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-slate-800">Winner Positions (Optional)</p>
            <p className="text-[11px] text-slate-500">Click to enable or disable 1st, 2nd, and 3rd prize slots.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {PRIZE_POSITIONS.map((pos) => {
              const active = prizes.some((p) => p.rank === pos.rank);
              return (
                <button
                  key={pos.rank}
                  type="button"
                  role="switch"
                  aria-checked={active}
                  onClick={() => toggleRankPrize(pos.rank, pos.defaultName)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    active
                      ? "bg-[#1565D8] text-white border-[#1565D8] shadow-xs"
                      : "bg-white text-slate-700 border-slate-300 hover:border-[#1565D8] hover:text-[#1565D8]"
                  }`}
                >
                  <span>{active ? "✓" : "+"}</span>
                  <span>{pos.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {prizes.map((p, idx) => (
          <div key={p.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-500">
                {p.rank ? `${p.rank === 1 ? "1st" : p.rank === 2 ? "2nd" : p.rank === 3 ? "3rd" : `${p.rank}th`} Place Prize` : `Prize #${idx + 1}`}
              </span>
              <button
                type="button"
                onClick={() => syncPrizes(prizes.filter((x) => x.id !== p.id))}
                className="text-xs text-red-600 hover:underline"
              >
                Remove
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-3">
                <Select
                  label="Position"
                  value={p.rank ? String(p.rank) : ""}
                  onChange={(e) => {
                    const nextRank = e.target.value ? Number(e.target.value) : undefined;
                    const posMatch = PRIZE_POSITIONS.find((item) => item.rank === nextRank);
                    const wasDefault = !p.name.trim() || PRIZE_POSITIONS.some((item) => item.defaultName === p.name.trim());
                    syncPrizes(
                      sortPrizesByRank(
                        prizes.map((x) =>
                          x.id === p.id
                            ? {
                                ...x,
                                rank: nextRank,
                                ...(posMatch && wasDefault ? { name: posMatch.defaultName } : {}),
                              }
                            : x
                        )
                      )
                    );
                  }}
                >
                  <option value="">Custom / Special</option>
                  <option value="1">1st Place</option>
                  <option value="2">2nd Place</option>
                  <option value="3">3rd Place</option>
                  <option value="4">4th Place</option>
                </Select>
              </div>
              <div className="sm:col-span-4">
                <Input
                  label="Prize Title"
                  placeholder="e.g. 1st Place Grand Winner"
                  value={p.name}
                  onChange={(e) => syncPrizes(prizes.map((x) => (x.id === p.id ? { ...x, name: e.target.value } : x)))}
                />
              </div>
              <div className="sm:col-span-3">
                <Select
                  label="Kind"
                  value={p.type}
                  onChange={(e) =>
                    syncPrizes(
                      prizes.map((x) =>
                        x.id === p.id ? { ...x, type: e.target.value as "cash" | "non_cash" } : x
                      )
                    )
                  }
                >
                  <option value="cash">Cash (₹)</option>
                  <option value="non_cash">Credits / Swag / Non-cash</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                {p.type === "cash" ? (
                  <Input
                    label="Amount (₹)"
                    type="number"
                    min={0}
                    value={p.cashAmount ?? 0}
                    onChange={(e) =>
                      syncPrizes(prizes.map((x) => (x.id === p.id ? { ...x, cashAmount: Number(e.target.value) || 0 } : x)))
                    }
                  />
                ) : (
                  <Input
                    label="Winners"
                    type="number"
                    min={1}
                    value={p.winnersCount ?? 1}
                    onChange={(e) =>
                      syncPrizes(prizes.map((x) => (x.id === p.id ? { ...x, winnersCount: Number(e.target.value) || 1 } : x)))
                    }
                  />
                )}
              </div>
            </div>
            <Input
              label="Prize Details / Perks (optional)"
              placeholder="e.g. ₹50,000 + 1 Month Claude Pro + Global Remote Internship + 1 Year .com Domain"
              hint="Tip: Separate multiple perks with + or | to show stacked highlight rows on the 3D prize podium."
              value={p.description || ""}
              onChange={(e) =>
                syncPrizes(prizes.map((x) => (x.id === p.id ? { ...x, description: e.target.value } : x)))
              }
            />
          </div>
        ))}
      </div>

      {/* Sponsors */}
      <div className="pt-4 border-t border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">Sponsors &amp; Partners (Optional)</h3>
            <p className="text-xs text-slate-500">Showcase partner brands on your event page.</p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Plus size={14} />}
            className="!rounded-full hover:!border-[#1565D8]/50 hover:!text-[#1565D8]"
            onClick={() => patch({ sponsors: [...sponsors, { id: nanoid(6), name: "", tier: "gold" }] })}
          >
            Add sponsor
          </Button>
        </div>

        {sponsors.map((sp) => (
          <div key={sp.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Input
                label="Sponsor Name"
                value={sp.name}
                onChange={(e) =>
                  patch({ sponsors: sponsors.map((x) => (x.id === sp.id ? { ...x, name: e.target.value } : x)) })
                }
              />
              <Select
                label="Tier"
                value={sp.tier}
                onChange={(e) =>
                  patch({
                    sponsors: sponsors.map((x) =>
                      x.id === sp.id ? { ...x, tier: e.target.value as EmbeddedSponsor["tier"] } : x
                    ),
                  })
                }
              >
                <option value="title">Title</option>
                <option value="platinum">Platinum</option>
                <option value="gold">Gold</option>
                <option value="silver">Silver</option>
                <option value="partner">Partner</option>
                <option value="community">Community</option>
              </Select>
              <Input
                label="Website"
                placeholder="https://..."
                value={sp.website || ""}
                onChange={(e) =>
                  patch({ sponsors: sponsors.map((x) => (x.id === sp.id ? { ...x, website: e.target.value } : x)) })
                }
              />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex-1">
                <ImageUploader
                  label="Logo (optional)"
                  storagePath={`hackathons/${data.id}/sponsors/${sp.id}`}
                  value={sp.logoUrl}
                  onChange={(url) =>
                    patch({ sponsors: sponsors.map((x) => (x.id === sp.id ? { ...x, logoUrl: url } : x)) }, true)
                  }
                  aspect="aspect-[16/7]"
                />
              </div>
              <Button variant="ghost" size="sm" onClick={() => patch({ sponsors: sponsors.filter((x) => x.id !== sp.id) })}>
                <Trash2 size={14} className="text-red-600" />
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Step8Pricing({ data, patch }: StepProps) {
  const { firebaseUser, user } = useAuth();
  const pricing: HackathonPricingDraft = data.pricingDraft ?? { isFree: true, currency: "INR", tiers: [], coupons: [] };

  const { data: orgs } = useLiveQuery<Organization>(
    ["step8-org", firebaseUser?.uid ?? null],
    firebaseUser?.uid && firebaseReady()
      ? () => query(collection(clientDb(), COLLECTIONS.ORGANIZATIONS), where("ownerId", "==", firebaseUser.uid), limit(1))
      : null
  );
  const org = orgs?.[0];

  function updatePricing(next: HackathonPricingDraft) {
    patch({ pricingDraft: next, isFree: next.isFree, currency: "INR" });
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {[
          { free: true, title: "Free Mode (No registration fee)", sub: "Instant free tickets for participants. No bank account details required." },
          { free: false, title: "Paid Mode (Razorpay INR tickets)", sub: "Create early-bird, student, or team tiers. Bank account & phone details required." },
        ].map((opt) => {
          const active = pricing.isFree === opt.free;
          return (
            <button
              key={String(opt.free)}
              type="button"
              onClick={() => updatePricing({ ...pricing, isFree: opt.free })}
              className={`p-5 rounded-2xl border-2 text-left transition-all ${
                active ? "border-[#1565D8] bg-[#EEF4FF]/70 shadow-xs" : "border-[#1565D8]/35 bg-white hover:border-[#1565D8]"
              }`}
            >
              <p className="font-display font-extrabold text-base text-slate-900">{opt.title}</p>
              <p className="text-xs sm:text-sm font-bold text-slate-700 mt-1">{opt.sub}</p>
            </button>
          );
        })}
      </div>

      {pricing.isFree ? (
        <div className="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-500 flex items-center gap-3">
          <CheckCircle2 size={20} className="text-emerald-700 shrink-0" />
          <p className="text-xs sm:text-sm font-bold text-emerald-900">
            Free Mode active — participants register for ₹0 and no bank account details are needed.
          </p>
        </div>
      ) : (
        <BankPayoutForm
          org={org}
          user={user}
          compact
          headerAction={
            <Button size="sm" variant="secondary" href="/organizer/settings" className="font-bold shrink-0">
              View in Organizer Console
            </Button>
          }
        />
      )}

      {!pricing.isFree && (
        <>
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-sm text-slate-900">Ticket Tiers (INR)</h3>
                <p className="text-xs text-slate-500">All paid tickets go through HACKSYRA&apos;s platform Razorpay checkout.</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Plus size={14} />}
                className="!rounded-full hover:!border-[#1565D8]/50 hover:!text-[#1565D8]"
                onClick={() =>
                  updatePricing({
                    ...pricing,
                    tiers: [
                      ...pricing.tiers,
                      { id: `tier_${nanoid(8)}`, name: "Standard Pass", type: "standard", price: 19900, perPersonLimit: 1 },
                    ],
                  })
                }
              >
                Add tier
              </Button>
            </div>

            {pricing.tiers.map((t) => (
              <div key={t.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <Input
                    label="Tier Name"
                    value={t.name}
                    onChange={(e) =>
                      updatePricing({
                        ...pricing,
                        tiers: pricing.tiers.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)),
                      })
                    }
                  />
                  <Select
                    label="Type"
                    value={t.type}
                    onChange={(e) =>
                      updatePricing({
                        ...pricing,
                        tiers: pricing.tiers.map((x) =>
                          x.id === t.id ? { ...x, type: e.target.value as TicketTierType } : x
                        ),
                      })
                    }
                  >
                    <option value="early_bird">Early Bird</option>
                    <option value="student">Student</option>
                    <option value="standard">Standard</option>
                    <option value="team">Team</option>
                    <option value="vip">VIP</option>
                  </Select>
                  <Input
                    label="Price (₹)"
                    type="number"
                    min={0}
                    value={Math.round(t.price / 100)}
                    onChange={(e) =>
                      updatePricing({
                        ...pricing,
                        tiers: pricing.tiers.map((x) =>
                          x.id === t.id ? { ...x, price: Math.max(0, Math.round(Number(e.target.value || 0) * 100)) } : x
                        ),
                      })
                    }
                  />
                  <Input
                    label="Capacity (optional)"
                    type="number"
                    min={1}
                    placeholder="Unlimited"
                    value={t.capacity ?? ""}
                    onChange={(e) =>
                      updatePricing({
                        ...pricing,
                        tiers: pricing.tiers.map((x) =>
                          x.id === t.id ? { ...x, capacity: e.target.value ? Number(e.target.value) : undefined } : x
                        ),
                      })
                    }
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => updatePricing({ ...pricing, tiers: pricing.tiers.filter((x) => x.id !== t.id) })}
                    className="text-xs text-red-600 hover:underline"
                  >
                    Remove tier
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-bold text-sm text-slate-900">Coupon Codes (Optional)</h3>
                <p className="text-xs text-slate-500">Stored securely on the server when you submit.</p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                leftIcon={<Plus size={14} />}
                className="!rounded-full hover:!border-[#1565D8]/50 hover:!text-[#1565D8]"
                onClick={() =>
                  updatePricing({
                    ...pricing,
                    coupons: [
                      ...pricing.coupons,
                      { id: `cpn_${nanoid(8)}`, code: "EARLY20", type: "percentage", value: 20 },
                    ],
                  })
                }
              >
                Add coupon
              </Button>
            </div>

            {pricing.coupons.map((c) => (
              <div key={c.id} className="p-4 rounded-2xl border border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <Input
                  label="Code"
                  value={c.code}
                  onChange={(e) =>
                    updatePricing({
                      ...pricing,
                      coupons: pricing.coupons.map((x) =>
                        x.id === c.id ? { ...x, code: e.target.value.toUpperCase() } : x
                      ),
                    })
                  }
                />
                <Select
                  label="Discount Type"
                  value={c.type}
                  onChange={(e) =>
                    updatePricing({
                      ...pricing,
                      coupons: pricing.coupons.map((x) =>
                        x.id === c.id ? { ...x, type: e.target.value as "percentage" | "fixed" } : x
                      ),
                    })
                  }
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Fixed (₹)</option>
                </Select>
                <Input
                  label={c.type === "percentage" ? "Percent (1–100)" : "Amount (₹)"}
                  type="number"
                  min={1}
                  value={c.type === "percentage" ? c.value : Math.round(c.value / 100)}
                  onChange={(e) =>
                    updatePricing({
                      ...pricing,
                      coupons: pricing.coupons.map((x) =>
                        x.id === c.id
                          ? {
                              ...x,
                              value:
                                x.type === "percentage"
                                  ? Math.min(100, Math.max(1, Number(e.target.value || 1)))
                                  : Math.max(100, Math.round(Number(e.target.value || 1) * 100)),
                            }
                          : x
                      ),
                    })
                  }
                />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => updatePricing({ ...pricing, coupons: pricing.coupons.filter((x) => x.id !== c.id) })}
                >
                  <Trash2 size={14} className="text-red-600" /> Remove
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
