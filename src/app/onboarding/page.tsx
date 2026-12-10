"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import {
  BookOpen,
  Check,
  Code2,
  Globe2,
  Rocket,
  Search,
  SkipForward,
  Sparkles,
  Target,
  Users,
} from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { homeForRole, safeNext } from "@/lib/auth/roles";
import { Button, Input, OrbLoader, Select, useToast } from "@/components/ui";
import type { SocialLink } from "@/types";

const SKILL_OPTIONS = [
  "JavaScript", "TypeScript", "Python", "React", "Next.js", "Node.js",
  "FastAPI", "Django", "Flutter", "Kotlin", "Swift", "Java",
  "Rust", "Go", "C++", "TensorFlow", "PyTorch", "Solidity",
  "AWS", "GCP", "Docker", "Kubernetes", "PostgreSQL", "MongoDB",
  "Redis", "GraphQL", "Figma", "Unity", "WebAssembly", "Tailwind CSS",
];

const INTEREST_OPTIONS = [
  "Artificial Intelligence", "Machine Learning", "Web3 / Blockchain", "FinTech",
  "HealthTech", "EdTech", "Climate Tech", "Cybersecurity", "Open Source",
  "Developer Tools", "Gaming", "Social Impact", "IoT / Embedded", "AR / VR",
];

function OnboardingInner() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const { firebaseUser, user, role, isAdmin, loading } = useAuth();

  const nextUrl = safeNext(params.get("next")) ?? homeForRole(role);

  const [saving, setSaving] = useState(false);
  const [skillSearch, setSkillSearch] = useState("");
  const [formData, setFormData] = useState({
    country: "IN",
    collegeOrOrg: "",
    graduationYear: "",
    skills: [] as string[],
    interests: [] as string[],
    lookingForTeam: true,
    githubUrl: "",
    linkedinUrl: "",
  });

  useEffect(() => {
    if (!loading && isAdmin) {
      router.replace("/admin");
      return;
    }
    if (!loading && user?.onboardingComplete) {
      router.replace(nextUrl);
    }
  }, [loading, isAdmin, user?.onboardingComplete, nextUrl, router]);

  function toggleItem(arr: string[], item: string, max?: number): string[] {
    if (arr.includes(item)) return arr.filter((i) => i !== item);
    if (max && arr.length >= max) return arr;
    return [...arr, item];
  }

  async function saveAndContinue(skip = false) {
    const uid = firebaseUser?.uid;
    if (!uid || !firebaseReady()) return;
    setSaving(true);
    try {
      const db = clientDb();
      const now = serverTimestamp();

      if (skip) {
        await updateDoc(doc(db, COLLECTIONS.USERS, uid), {
          onboardingComplete: true,
          updatedAt: now,
        });
      } else {
        const socialLinks: SocialLink[] = [];
        if (formData.githubUrl.trim()) socialLinks.push({ platform: "github", url: formData.githubUrl.trim() });
        if (formData.linkedinUrl.trim()) socialLinks.push({ platform: "linkedin", url: formData.linkedinUrl.trim() });
        const cleanOrg = formData.collegeOrOrg.trim();

        await Promise.all([
          updateDoc(doc(db, COLLECTIONS.USERS, uid), {
            country: formData.country,
            college: cleanOrg,
            organization: cleanOrg,
            graduationYear: formData.graduationYear.trim(),
            skills: formData.skills,
            interests: formData.interests,
            lookingForTeam: formData.lookingForTeam,
            githubUrl: formData.githubUrl.trim(),
            linkedinUrl: formData.linkedinUrl.trim(),
            onboardingComplete: true,
            updatedAt: now,
          }),
          updateDoc(doc(db, COLLECTIONS.USER_PROFILES, uid), {
            country: formData.country,
            college: cleanOrg,
            organization: cleanOrg,
            graduationYear: formData.graduationYear.trim(),
            skills: formData.skills,
            interests: formData.interests,
            lookingForTeam: formData.lookingForTeam,
            socialLinks,
            updatedAt: now,
          }),
        ]);
      }

      toast.success("Profile updated", "Welcome to HACKSYRA!");
      router.replace(nextUrl);
    } catch {
      toast.error("Couldn't save profile", "Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  const filteredSkills = SKILL_OPTIONS.filter((s) => s.toLowerCase().includes(skillSearch.trim().toLowerCase()));
  const firstName = (user?.displayName || firebaseUser?.displayName || "Builder").split(" ")[0];

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#EEF4FF] via-[#F7FAFF] to-white flex flex-col">
      {/* Clean Single-Page Header */}
      <header className="w-full bg-white/95 backdrop-blur-md border-b border-[#DCE9FF] sticky top-0 z-20 shadow-[0_6px_24px_-14px_rgba(21,101,216,0.22)]">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-white border border-[#B3D1FF] p-1 shadow-xs">
              <Image src="/logos/ih_logo.png" alt="HACKSYRA" width={32} height={32} className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="font-display font-extrabold text-xl text-slate-900 block leading-none">
                HACK<span className="text-[#1565D8]">SYRA</span>
              </span>
              <span className="text-[10px] font-bold text-[#1565D8] uppercase tracking-wider mt-0.5 block">
                Quick Profile Setup
              </span>
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => saveAndContinue(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border border-[#B3D1FF] bg-[#F8FBFF] text-[#1565D8] hover:bg-gradient-to-r hover:from-[#1565D8] hover:to-[#0284C7] hover:text-white hover:border-transparent hover:-translate-y-0.5 hover:shadow-md active:scale-[0.97] transition-all duration-200 cursor-pointer shrink-0"
          >
            <SkipForward size={14} /> Skip for now
          </button>
        </div>
      </header>

      {/* Single-Page Unified Setup */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-9 pb-28 sm:pb-12 space-y-6">
        {/* Welcome Header Banner */}
        <div className="rounded-3xl border border-[#DCE9FF] bg-white p-6 sm:p-7 shadow-[0_12px_36px_-18px_rgba(21,101,216,0.22)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#1565D8] to-[#0284C7] text-white flex items-center justify-center shadow-[0_10px_22px_-6px_rgba(21,101,216,0.5)] shrink-0">
              <Sparkles size={22} />
            </div>
            <div>
              <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900">
                Complete your builder profile, {firstName}!
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                Everything on one page — set your college/organization, skills, and hackathon interests in seconds.
              </p>
            </div>
          </div>
          <Button
            onClick={() => saveAndContinue(false)}
            loading={saving}
            leftIcon={<Rocket size={15} />}
            className="hidden sm:inline-flex shrink-0 !rounded-full !bg-gradient-to-r !from-[#1565D8] !via-[#0EA5E9] !to-[#0284C7] !text-white !font-extrabold !border-0 !shadow-[0_12px_26px_-6px_rgba(21,101,216,0.52)] hover:!shadow-[0_16px_32px_-6px_rgba(21,101,216,0.68)] hover:!-translate-y-0.5 active:!scale-[0.97] !transition-all ring-1 ring-inset ring-white/25"
          >
            Finish &amp; Continue
          </Button>
        </div>

        {/* Section 1 & 2: Country, College/Organization & Links */}
        <section className="rounded-3xl border border-[#DCE9FF] bg-white p-6 sm:p-7 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100">
            <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center shrink-0">
              <BookOpen size={17} />
            </div>
            <div>
              <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900">
                Location, College / Organization &amp; Links
              </h2>
              <p className="text-xs text-slate-500">Helps teammates and organizers connect with you worldwide.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Select
              label="Country"
              value={formData.country}
              onChange={(e) => setFormData((f) => ({ ...f, country: e.target.value }))}
            >
              <option value="IN">India</option>
              <option value="US">United States</option>
              <option value="GB">United Kingdom</option>
              <option value="SG">Singapore</option>
              <option value="CA">Canada</option>
              <option value="AU">Australia</option>
              <option value="DE">Germany</option>
              <option value="Other">Other</option>
            </Select>

            <Input
              label="College / Organization"
              placeholder="e.g. IIT Madras, Innovation Hacks, Acme Corp"
              value={formData.collegeOrOrg}
              onChange={(e) => setFormData((f) => ({ ...f, collegeOrOrg: e.target.value }))}
            />

            <Input
              label="Graduation Year (optional)"
              placeholder="e.g. 2027"
              value={formData.graduationYear}
              onChange={(e) => setFormData((f) => ({ ...f, graduationYear: e.target.value }))}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <Input
              label="GitHub URL (optional)"
              type="url"
              placeholder="https://github.com/username"
              value={formData.githubUrl}
              onChange={(e) => setFormData((f) => ({ ...f, githubUrl: e.target.value }))}
            />
            <Input
              label="LinkedIn URL (optional)"
              type="url"
              placeholder="https://linkedin.com/in/username"
              value={formData.linkedinUrl}
              onChange={(e) => setFormData((f) => ({ ...f, linkedinUrl: e.target.value }))}
            />
            <button
              type="button"
              role="switch"
              aria-checked={formData.lookingForTeam}
              onClick={() => setFormData((f) => ({ ...f, lookingForTeam: !f.lookingForTeam }))}
              className={`mt-2 md:mt-5 flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-left transition-all duration-200 hover:-translate-y-0.5 cursor-pointer ${
                formData.lookingForTeam
                  ? "bg-gradient-to-r from-[#EEF4FF] to-[#E0F2FE] border-[#1565D8] text-slate-900 shadow-xs"
                  : "bg-slate-50 border-slate-200 text-slate-700 hover:border-[#1565D8]/40"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Users size={16} className={formData.lookingForTeam ? "text-[#1565D8] shrink-0" : "text-slate-400 shrink-0"} />
                <span className="text-xs font-bold truncate">Open to joining teams</span>
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold shrink-0 ${
                  formData.lookingForTeam
                    ? "bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {formData.lookingForTeam ? "Active ✓" : "Off"}
              </span>
            </button>
          </div>
        </section>

        {/* Section 3: Skills */}
        <section className="rounded-3xl border border-[#DCE9FF] bg-white p-6 sm:p-7 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#EEF4FF] text-[#1565D8] flex items-center justify-center shrink-0">
                <Code2 size={17} />
              </div>
              <div>
                <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900">Your Skills</h2>
                <p className="text-xs text-slate-500">Pick up to 10 tools and stacks you build with.</p>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <div className="w-full sm:w-56">
                <Input
                  placeholder="Filter skills..."
                  leftAdornment={<Search size={14} />}
                  value={skillSearch}
                  onChange={(e) => setSkillSearch(e.target.value)}
                />
              </div>
              <span className="inline-flex items-center px-3.5 py-2 rounded-full bg-gradient-to-r from-[#EEF4FF] to-[#E0F2FE] border border-[#B3D1FF] text-xs font-extrabold text-[#1565D8] whitespace-nowrap shrink-0">
                {formData.skills.length}/10 selected
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {filteredSkills.map((skill) => {
              const active = formData.skills.includes(skill);
              return (
                <button
                  key={skill}
                  type="button"
                  onClick={() => setFormData((f) => ({ ...f, skills: toggleItem(f.skills, skill, 10) }))}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold border transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.96] cursor-pointer ${
                    active
                      ? "bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white border-transparent shadow-[0_8px_18px_-5px_rgba(21,101,216,0.48)] ring-1 ring-inset ring-white/25"
                      : "bg-[#F8FBFF] text-slate-800 border-[#DCE9FF] hover:border-[#1565D8] hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                  }`}
                >
                  {active && <Check size={13} />}
                  <span>{skill}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 4: Hackathon Interests */}
        <section className="rounded-3xl border border-[#DCE9FF] bg-white p-6 sm:p-7 shadow-xs space-y-4">
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Target size={17} />
              </div>
              <div>
                <h2 className="font-display font-extrabold text-base sm:text-lg text-slate-900">
                  Hackathon Interests &amp; Recommendations
                </h2>
                <p className="text-xs text-slate-500">We email you about new global hackathons matching your interests.</p>
              </div>
            </div>
            <span className="inline-flex items-center px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-xs font-extrabold text-amber-800 shrink-0">
              {formData.interests.length} selected
            </span>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {INTEREST_OPTIONS.map((interest) => {
              const active = formData.interests.includes(interest);
              return (
                <button
                  key={interest}
                  type="button"
                  onClick={() => setFormData((f) => ({ ...f, interests: toggleItem(f.interests, interest) }))}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full text-xs font-bold border transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.96] cursor-pointer ${
                    active
                      ? "bg-gradient-to-r from-[#1565D8] via-[#0EA5E9] to-[#0284C7] text-white border-transparent shadow-[0_8px_18px_-5px_rgba(14,165,233,0.48)] ring-1 ring-inset ring-white/25"
                      : "bg-white text-slate-800 border-[#DCE9FF] hover:border-[#1565D8] hover:bg-[#EEF4FF] hover:text-[#1565D8]"
                  }`}
                >
                  {active && <Check size={13} />}
                  <span>{interest}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Section 5: Summary & Primary CTA */}
        <section className="rounded-3xl border border-[#B3D1FF] bg-gradient-to-r from-[#F8FBFF] via-white to-[#E0F2FE]/60 p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-5 shadow-[0_12px_32px_-16px_rgba(21,101,216,0.28)]">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-white border border-[#DCE9FF] text-xs font-bold text-slate-700">
              <Globe2 size={14} className="text-[#1565D8]" /> {formData.country}
            </div>
            {formData.collegeOrOrg.trim() && (
              <div className="px-3.5 py-2 rounded-full bg-white border border-[#DCE9FF] text-xs font-bold text-slate-800 max-w-[220px] truncate">
                {formData.collegeOrOrg.trim()}
              </div>
            )}
            <div className="px-3.5 py-2 rounded-full bg-[#EEF4FF] border border-[#B3D1FF] text-xs font-extrabold text-[#1565D8]">
              {formData.skills.length} Skills
            </div>
            <div className="px-3.5 py-2 rounded-full bg-[#EEF4FF] border border-[#B3D1FF] text-xs font-extrabold text-[#1565D8]">
              {formData.interests.length} Interests
            </div>
            <div className="px-3.5 py-2 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-extrabold text-emerald-700">
              {formData.lookingForTeam ? "Looking for Team" : "Solo Mode"}
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-3 shrink-0">
            <Button
              variant="secondary"
              disabled={saving}
              onClick={() => saveAndContinue(true)}
              className="!rounded-full !border-[#DCE9FF] !bg-white !text-slate-700 !font-bold hover:!border-[#1565D8] hover:!text-[#1565D8] hover:!-translate-y-0.5 !transition-all"
            >
              Skip for now
            </Button>
            <Button
              size="lg"
              onClick={() => saveAndContinue(false)}
              loading={saving}
              leftIcon={<Rocket size={17} />}
              className="!rounded-full !bg-gradient-to-r !from-[#1565D8] !via-[#0EA5E9] !to-[#0284C7] !text-white !font-extrabold !border-0 !shadow-[0_14px_30px_-6px_rgba(21,101,216,0.55)] hover:!shadow-[0_18px_36px_-6px_rgba(21,101,216,0.7)] hover:!-translate-y-0.5 active:!scale-[0.97] !transition-all ring-1 ring-inset ring-white/25"
            >
              Finish Setup &amp; Launch
            </Button>
          </div>
        </section>
      </main>

      {/* Sticky mobile bottom action bar */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-xl border-t border-[#DCE9FF] p-3 flex items-center gap-3 z-nav safe-bottom">
        <Button
          variant="secondary"
          disabled={saving}
          onClick={() => saveAndContinue(true)}
          className="flex-1 !rounded-full !border-[#DCE9FF] !font-bold"
        >
          Skip
        </Button>
        <Button
          onClick={() => saveAndContinue(false)}
          loading={saving}
          leftIcon={<Rocket size={15} />}
          className="flex-[2] !rounded-full !bg-gradient-to-r !from-[#1565D8] !to-[#0284C7] !text-white !font-extrabold !border-0 !shadow-[0_10px_22px_-6px_rgba(21,101,216,0.5)]"
        >
          Finish Setup
        </Button>
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<OrbLoader fullScreen size="md" label="Loading Onboarding..." />}>
      <OnboardingInner />
    </Suspense>
  );
}
