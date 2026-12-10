"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Timestamp } from "firebase/firestore";
import { Check, AlertCircle, Plus, Trash2, Copy, Search, ChevronDown, X } from "lucide-react";
import { nanoid } from "nanoid";
import { slugify } from "@/lib/domain/slug";
import { listTimeZones, utcToZonedInput, zonedTimeToUtc } from "@/lib/domain/timezone";
import { formatInZone, toDate, viewerTimeZone } from "@/lib/domain/dates";
import { deriveHackathonWindow, validateTimeline, withDerivedTimeline } from "@/lib/domain/timeline";
import { CATEGORIES } from "@/lib/domain/hackathon-schema";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { MarkdownEditor } from "@/components/common/MarkdownEditor";
import { ChipInput, ImageUploader } from "./WizardShared";
import type { Hackathon, HackathonFaqItem } from "@/types";
import type { WithId } from "@/lib/data/live";

type StepProps = {
  data: WithId<Hackathon>;
  patch: (p: Partial<Hackathon> & Record<string, unknown>, immediate?: boolean) => void;
};

export function Step1Basics({ data, patch }: StepProps) {
  const [slugState, setSlugState] = useState<{ checking: boolean; available?: boolean; reason?: string }>({ checking: false });
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(data.slug));

  useEffect(() => {
    if (!data.slug || data.slug.length < 3) {
      setSlugState({ checking: false });
      return;
    }
    let cancelled = false;
    setSlugState({ checking: true });
    const t = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/hackathons/slug-check?slug=${encodeURIComponent(data.slug)}&excludeId=${encodeURIComponent(data.id)}`);
        const json = (await res.json()) as { available?: boolean; reason?: string };
        if (!cancelled) setSlugState({ checking: false, available: json.available, reason: json.reason });
      } catch {
        if (!cancelled) setSlugState({ checking: false });
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [data.slug, data.id]);

  return (
    <div className="space-y-5">
      <Input
        label="Hackathon Name"
        required
        placeholder="e.g. Bharat FinTech Hack 2026"
        value={data.name || ""}
        onChange={(e) => {
          const name = e.target.value;
          const updates: Record<string, unknown> = { name };
          if (!slugManuallyEdited) updates.slug = slugify(name);
          patch(updates);
        }}
      />

      <div>
        <Input
          label="Public URL Slug"
          required
          placeholder="bharat-fintech-hack-2026"
          value={data.slug || ""}
          onChange={(e) => {
            setSlugManuallyEdited(true);
            patch({ slug: slugify(e.target.value) });
          }}
          leftAdornment={<span className="text-xs font-mono text-slate-400">/hackathons/</span>}
          className="!pl-[104px] font-mono text-xs sm:text-sm"
          error={slugState.available === false ? slugState.reason : undefined}
        />
        {slugState.checking && <p className="text-xs text-slate-500 mt-1">Checking availability...</p>}
        {slugState.available === true && (
          <p className="text-xs text-emerald-700 font-semibold mt-1 flex items-center gap-1">
            <Check size={13} /> URL slug is available!
          </p>
        )}
      </div>

      <Input
        label="Tagline"
        required
        maxLength={160}
        placeholder="One punchy sentence describing what builders will create"
        value={data.tagline || ""}
        onChange={(e) => patch({ tagline: e.target.value })}
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Select label="Category" required value={data.category || "ai_ml"} onChange={(e) => patch({ category: e.target.value as Hackathon["category"] })}>
          {data.category && !CATEGORIES.includes(data.category as (typeof CATEGORIES)[number]) && (
            <option value={data.category}>{data.category}</option>
          )}
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c.replace(/_/g, " ").toUpperCase()}
            </option>
          ))}
        </Select>

        <Select label="Mode" required value={data.mode || "online"} onChange={(e) => patch({ mode: e.target.value as Hackathon["mode"] })}>
          <option value="online">Online</option>
          <option value="offline">In-person (Offline)</option>
          <option value="hybrid">Hybrid</option>
        </Select>

        <Select
          label="Visibility"
          value={data.visibility || "public"}
          onChange={(e) => {
            const v = e.target.value as Hackathon["visibility"];
            const updates: Record<string, unknown> = { visibility: v };
            if (v === "invite_only" && !data.inviteCode) {
              updates.inviteCode = `INV-${nanoid(6).toUpperCase()}`;
            }
            patch(updates);
          }}
        >
          <option value="public">Public (Listed)</option>
          <option value="unlisted">Unlisted (Link only)</option>
          <option value="invite_only">Invite-only (Code)</option>
          <option value="private">Private</option>
        </Select>
      </div>

      {data.visibility === "invite_only" && (
        <div className="p-4 rounded-2xl bg-[#EEF4FF]/60 border border-[#DCE9FF] flex flex-col sm:flex-row sm:items-end gap-3">
          <div className="flex-1">
            <Input
              label="Invite Code"
              value={data.inviteCode || ""}
              onChange={(e) => patch({ inviteCode: e.target.value.toUpperCase() })}
              hint="Participants must enter this code to register."
            />
          </div>
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Copy size={13} />}
            onClick={() => navigator.clipboard?.writeText(data.inviteCode || "")}
          >
            Copy code
          </Button>
        </div>
      )}

      <div>
        <ChipInput label="Themes" values={data.themes ?? []} onChange={(themes) => patch({ themes })} placeholder="e.g. Rural Health, FinTech" />
      </div>

      <div className="pt-3 border-t border-slate-200 space-y-4">
        <div>
          <h3 className="font-display font-bold text-sm text-slate-900">Host Company / Organization &amp; Branding</h3>
          <p className="text-xs text-slate-500">Shown on hackathon discovery cards and on your public event page header.</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-7">
            <Input
              label="Hosted By (Company / Organization Name)"
              placeholder="e.g. Innovation Hacks, Acme Labs, VIT Chennai"
              value={data.organizerName || ""}
              onChange={(e) => patch({ organizerName: e.target.value })}
              hint="Displayed as 'Hosted by <Company Name>' when anyone opens your hackathon."
            />
          </div>
          <div className="md:col-span-5">
            <ImageUploader
              label="Company / Host Logo"
              ratio="1:1 Square"
              storagePath={`hackathons/${data.id}/host-logo`}
              value={data.organizerPhotoURL || ""}
              onChange={(url) => patch({ organizerPhotoURL: url ?? "" }, true)}
              compact
              hint="Recommended 1:1 square ratio (400×400 px) — shown next to host name."
            />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 items-start">
        <ImageUploader
          label="Cover Image"
          ratio="16:9 Ratio"
          storagePath={`hackathons/${data.id}/cover`}
          value={data.coverImage}
          onChange={(url) => patch({ coverImage: url ?? "" }, true)}
          hint="Recommended 16:9 ratio (1600×900 px) — shown as the hero banner on your hackathon page."
        />
        <ImageUploader
          label="Thumbnail"
          ratio="1:1 Square"
          aspect="aspect-square"
          storagePath={`hackathons/${data.id}/thumbnail`}
          value={data.logoImage}
          onChange={(url) => patch({ logoImage: url ?? "" }, true)}
          hint="Recommended 1:1 square ratio (512×512 px) — shown on home & directory cards (falls back to Cover Image if omitted)."
        />
      </div>
    </div>
  );
}

export function Step2Details({ data, patch }: StepProps) {
  const faq: HackathonFaqItem[] = data.faq ?? [];

  return (
    <div className="space-y-5">
      <Textarea
        label="Executive Summary"
        required
        rows={3}
        maxLength={500}
        placeholder="Concise 2–3 sentence overview of the hackathon challenge, format, and target audience."
        value={data.summary || ""}
        onChange={(e) => patch({ summary: e.target.value })}
        hint={`${(data.summary || "").length}/500 characters (minimum 20)`}
      />

      <MarkdownEditor
        label="Full Description & Problem Statements"
        required
        rows={8}
        placeholder="## About the hackathon&#10;Describe tracks, expectations, mentor support, and submission guidelines..."
        value={data.description || ""}
        onChange={(description) => patch({ description })}
        hint="Supports GitHub-flavored Markdown (headings, tables, lists, links)."
      />

      <MarkdownEditor
        label="Official Rules & Code of Conduct"
        required
        rows={5}
        placeholder="1. All code must be written during the hackathon.&#10;2. Open-source libraries are allowed..."
        value={data.rules || ""}
        onChange={(rules) => patch({ rules })}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Input
          label="Organizer Contact Email"
          type="email"
          required
          value={data.contactEmail || ""}
          onChange={(e) => patch({ contactEmail: e.target.value })}
        />
        <Input
          label="WhatsApp Link (Updates & Winners Announcement)"
          type="url"
          required
          placeholder="https://chat.whatsapp.com/..."
          value={data.whatsappUrl || ""}
          onChange={(e) => patch({ whatsappUrl: e.target.value })}
          hint="Mandatory: participants receive live updates & winners announcements here."
        />
        <Input
          label="Discord Invite Link (Optional)"
          type="url"
          placeholder="https://discord.gg/..."
          value={data.discordUrl || ""}
          onChange={(e) => patch({ discordUrl: e.target.value })}
          hint="Optional Discord server link for team & mentor chat."
        />
      </div>

      {/* FAQ */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-sm text-slate-900">Frequently Asked Questions</h3>
            <p className="text-xs text-slate-500">Displayed on your public hackathon page.</p>
          </div>
          <button
            type="button"
            onClick={() => patch({ faq: [...faq, { id: nanoid(6), question: "", answer: "" }] })}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#1565D8] to-[#0284C7] hover:from-[#1254B8] hover:to-[#0369A1] text-white text-xs font-bold shadow-xs hover:shadow-md transition-all cursor-pointer"
          >
            <Plus size={14} /> Add FAQ
          </button>
        </div>

        {faq.map((item, idx) => (
          <div key={item.id} className="p-4 rounded-2xl border border-slate-200 bg-white space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-400">FAQ #{idx + 1}</span>
              <button
                type="button"
                onClick={() => patch({ faq: faq.filter((f) => f.id !== item.id) })}
                className="text-xs text-red-600 hover:underline inline-flex items-center gap-1"
              >
                <Trash2 size={13} /> Remove
              </button>
            </div>
            <Input
              placeholder="Question"
              value={item.question}
              onChange={(e) =>
                patch({ faq: faq.map((f) => (f.id === item.id ? { ...f, question: e.target.value } : f)) })
              }
            />
            <Textarea
              rows={2}
              placeholder="Answer"
              value={item.answer}
              onChange={(e) =>
                patch({ faq: faq.map((f) => (f.id === item.id ? { ...f, answer: e.target.value } : f)) })
              }
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Step3Location({ data, patch }: StepProps) {
  const mode = data.mode || "online";
  const needsVenue = mode === "offline" || mode === "hybrid";
  const needsOnline = mode === "online" || mode === "hybrid";

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
        <Select
          label="Location Type"
          required
          value={mode}
          onChange={(e) => patch({ mode: e.target.value as Hackathon["mode"] })}
        >
          <option value="online">Virtual (Online)</option>
          <option value="offline">Custom Location (Offline Event)</option>
          <option value="hybrid">Hybrid (Virtual + Custom Location)</option>
        </Select>

        <div className="p-3.5 rounded-xl bg-[#EEF4FF]/60 border border-[#DCE9FF] text-xs sm:text-sm text-slate-700">
          {mode === "online"
            ? "Virtual event — participants join online."
            : mode === "offline"
              ? "Offline event — enter your custom venue & address below."
              : "Hybrid event — enter both your virtual platform and custom venue address."}
        </div>
      </div>

      {needsOnline && (
        <Input
          label="Online Platform / Virtual Venue"
          required
          placeholder="e.g. Discord + HACKSYRA Live Stream, Zoom, Google Meet"
          value={data.onlinePlatform || ""}
          onChange={(e) => patch({ onlinePlatform: e.target.value })}
        />
      )}

      {needsVenue && (
        <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-4">
          <p className="font-display font-bold text-sm text-slate-900">Custom Location &amp; Offline Address</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Input
              label="Country"
              placeholder="India"
              value={data.country || ""}
              onChange={(e) => patch({ country: e.target.value })}
            />
            <Input
              label="City"
              required
              placeholder="Bengaluru"
              value={data.city || ""}
              onChange={(e) => patch({ city: e.target.value })}
            />
            <Input
              label="Venue Name"
              required
              placeholder="e.g. IIT Madras Research Park"
              value={data.venueName || ""}
              onChange={(e) => patch({ venueName: e.target.value })}
            />
            <Input
              label="Offline Event Address"
              placeholder="Enter full street address, landmark, PIN code"
              value={data.venueAddress || ""}
              onChange={(e) => patch({ venueAddress: e.target.value })}
            />
          </div>
        </div>
      )}
    </div>
  );
}

const TIMEZONE_ALIASES: Record<string, string> = {
  "Asia/Kolkata": "india ist kolkata mumbai delhi bengaluru chennai",
  "Asia/Calcutta": "india ist kolkata",
  UTC: "utc gmt universal coordinated",
  "Europe/London": "uk britain england london bst gmt",
  "America/New_York": "us usa est edt eastern new york",
  "America/Los_Angeles": "us usa pst pdt pacific los angeles california",
  "America/Chicago": "us usa cst cdt central chicago",
  "Asia/Singapore": "singapore sgt",
  "Asia/Dubai": "uae dubai gst",
  "Asia/Tokyo": "japan tokyo jst",
  "Australia/Sydney": "australia sydney aest",
  "Europe/Berlin": "germany berlin cet",
};

function TimezoneSearchSelect({
  value,
  zones,
  localTz,
  onChange,
}: {
  value: string;
  zones: string[];
  localTz: string;
  onChange: (tz: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return zones;
    const matches = zones.filter((z) => {
      const alias = TIMEZONE_ALIASES[z] ?? "";
      return z.toLowerCase().includes(q) || alias.includes(q);
    });
    // Prioritize zones with explicit alias match (e.g. typing "india" shows Asia/Kolkata first)
    return matches.sort((a, b) => {
      const aAlias = (TIMEZONE_ALIASES[a] ?? "").includes(q) ? 0 : 1;
      const bAlias = (TIMEZONE_ALIASES[b] ?? "").includes(q) ? 0 : 1;
      return aAlias - bAlias;
    });
  }, [zones, query]);

  const quickPicks = useMemo(
    () => Array.from(new Set(["Asia/Kolkata", localTz, "UTC", "America/New_York", "Europe/London", "Asia/Singapore"])).filter((z) =>
      zones.includes(z)
    ),
    [zones, localTz]
  );

  return (
    <div ref={containerRef} className="form-field relative">
      <label className="label">
        Event Timezone <span className="text-red-500">*</span>
      </label>
      <div
        className={`input flex items-center gap-2 cursor-text ${
          open ? "border-2 border-[#1565D8] ring-2 ring-[#1565D8]/15" : ""
        }`}
        onClick={() => {
          setOpen(true);
          inputRef.current?.focus();
        }}
      >
        <Search size={15} className="text-[#1565D8] shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={open ? query : value}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            if (!open) setOpen(true);
            setQuery(e.target.value);
          }}
          placeholder={`Search timezone (selected: ${value})...`}
          aria-label="Search Event Timezone"
          className="flex-1 min-w-0 bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 outline-none"
        />
        {open && query ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setQuery("");
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
          >
            <X size={14} />
          </button>
        ) : (
          <ChevronDown
            size={16}
            className={`text-slate-400 shrink-0 transition-transform ${open ? "rotate-180 text-[#1565D8]" : ""}`}
          />
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full mt-2 z-30 bg-white rounded-2xl border-2 border-[#1565D8]/40 shadow-2xl overflow-hidden">
          {!query && quickPicks.length > 0 && (
            <div className="px-2.5 py-2 border-b border-slate-100 flex flex-wrap gap-1.5 bg-slate-50/70">
              {quickPicks.map((qp) => (
                <button
                  key={qp}
                  type="button"
                  onClick={() => {
                    onChange(qp);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                    qp === value
                      ? "bg-[#1565D8] text-white border-[#1565D8]"
                      : "bg-white text-[#1565D8] border-[#DCE9FF] hover:bg-[#EEF4FF]"
                  }`}
                >
                  {qp === localTz ? `${qp} (Local)` : qp}
                </button>
              ))}
            </div>
          )}

          <div className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <p className="px-3 py-4 text-center text-xs text-slate-500">No matching timezones for &ldquo;{query}&rdquo;</p>
            ) : (
              filtered.map((z) => {
                const selected = z === value;
                return (
                  <button
                    key={z}
                    type="button"
                    onClick={() => {
                      onChange(z);
                      setOpen(false);
                      setQuery("");
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs sm:text-sm text-left transition-colors ${
                      selected ? "bg-[#EEF4FF] text-[#1565D8] font-bold" : "text-slate-700 hover:bg-slate-50 font-medium"
                    }`}
                  >
                    <span className="truncate">{z}</span>
                    {selected && <Check size={14} className="shrink-0 text-[#1565D8]" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function Step4Timeline({ data, patch }: StepProps) {
  const tz = data.eventTimezone || "Asia/Kolkata";
  const localTz = viewerTimeZone();
  const zones = listTimeZones();

  const syncedInput = withDerivedTimeline({
    registrationOpenDate: data.registrationOpenDate,
    registrationCloseDate: data.registrationCloseDate,
    submissionOpenDate: data.submissionOpenDate,
    submissionCloseDate: data.submissionCloseDate,
  });
  const step4Fields = new Set<string>([
    "registrationOpenDate",
    "registrationCloseDate",
    "submissionOpenDate",
    "submissionCloseDate",
  ]);
  const issues = validateTimeline(syncedInput, { requireFuture: false })
    .filter((i) => step4Fields.has(i.field) || i.field === "endDate")
    .map((i) =>
      i.field === "endDate"
        ? { field: "submissionCloseDate" as const, message: "Project submissions close must be after registration closes and submissions open." }
        : i
    );
  const issueMap = new Map(issues.map((i) => [i.field, i.message]));

  const dateFields: { key: "registrationOpenDate" | "registrationCloseDate" | "submissionOpenDate" | "submissionCloseDate"; label: string }[] = [
    { key: "registrationOpenDate", label: "Registration Opens" },
    { key: "registrationCloseDate", label: "Registration Closes" },
    { key: "submissionOpenDate", label: "Project Submissions Open" },
    { key: "submissionCloseDate", label: "Project Submissions Close" },
  ];

  function handleDateChange(key: "registrationOpenDate" | "registrationCloseDate" | "submissionOpenDate" | "submissionCloseDate", localStr: string) {
    let nextVal: Timestamp | null = null;
    if (localStr) {
      const utc = zonedTimeToUtc(localStr, tz);
      if (!utc) return;
      nextVal = Timestamp.fromDate(utc);
    }

    const nextDates = {
      registrationOpenDate: key === "registrationOpenDate" ? nextVal : data.registrationOpenDate,
      registrationCloseDate: key === "registrationCloseDate" ? nextVal : data.registrationCloseDate,
      submissionOpenDate: key === "submissionOpenDate" ? nextVal : data.submissionOpenDate,
      submissionCloseDate: key === "submissionCloseDate" ? nextVal : data.submissionCloseDate,
    };
    const derived = deriveHackathonWindow(nextDates);
    const derivedStart = toDate(derived.startDate);
    const derivedEnd = toDate(derived.endDate);

    const update: Record<string, unknown> = {
      [key]: nextVal,
      startDate: derivedStart ? Timestamp.fromDate(derivedStart) : null,
      endDate: derivedEnd ? Timestamp.fromDate(derivedEnd) : null,
    };
    patch(update);
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
        <TimezoneSearchSelect
          value={tz}
          zones={zones}
          localTz={localTz}
          onChange={(nextTz) => patch({ eventTimezone: nextTz })}
        />
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
          Inputs below are in <strong>{tz}</strong>. Your local device timezone is <strong>{localTz}</strong>.
        </div>
      </div>

      {issues.length > 0 && (
        <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-700 space-y-1">
          {issues.map((i) => (
            <p key={i.field} className="flex items-center gap-1.5">
              <AlertCircle size={14} className="shrink-0" /> {i.message}
            </p>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {dateFields.map((f) => {
          const val = toDate(data[f.key] as never);
          const inputVal = val ? utcToZonedInput(val, tz) : "";
          const err = issueMap.get(f.key);
          return (
            <div key={f.key} className="form-field">
              <label className="label">
                {f.label} <span className="text-red-500">*</span>
              </label>
              <input
                type="datetime-local"
                value={inputVal}
                onChange={(e) => handleDateChange(f.key, e.target.value)}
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
  );
}
