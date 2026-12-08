"use client";

import { Suspense, useEffect, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { doc, updateDoc, serverTimestamp } from "firebase/firestore";
import {
  User,
  BookOpen,
  Code2,
  Target,
  Rocket,
  ChevronRight,
  ChevronLeft,
  Check,
  SkipForward,
  Search,
} from "lucide-react";
import { clientDb, firebaseReady } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { homeForRole, safeNext } from "@/lib/auth/roles";
import { Button, Input, Select, Textarea, useToast } from "@/components/ui";
import type { SocialLink } from "@/types";

const STEPS = [
  { id: 1, title: "About you", icon: User, description: "Your bio, location and coding level" },
  { id: 2, title: "Background", icon: BookOpen, description: "College, company and social links" },
  { id: 3, title: "Skills", icon: Code2, description: "Tools and languages you build with" },
  { id: 4, title: "Interests", icon: Target, description: "Domains that excite you" },
  { id: 5, title: "All set!", icon: Rocket, description: "Ready to compete or host" },
];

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

const EXPERIENCE_OPTIONS = [
  { value: "beginner", label: "Beginner", description: "0–1 years coding" },
  { value: "intermediate", label: "Intermediate", description: "1–3 years" },
  { value: "advanced", label: "Advanced", description: "3–5 years" },
  { value: "expert", label: "Expert", description: "5+ years" },
] as const;

function OnboardingInner() {
  const router = useRouter();
  const params = useSearchParams();
  const reduced = useReducedMotion();
  const toast = useToast();
  const { firebaseUser, user, role, isAdmin, loading } = useAuth();

  const nextUrl = safeNext(params.get("next")) ?? homeForRole(role);

  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [skillSearch, setSkillSearch] = useState("");
  const [formData, setFormData] = useState({
    bio: "",
    country: "IN",
    college: "",
    degree: "",
    graduationYear: "",
    organization: "",
    experienceLevel: "",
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

        const cleanExp = formData.experienceLevel || undefined;
        await Promise.all([
          updateDoc(doc(db, COLLECTIONS.USERS, uid), {
            bio: formData.bio.trim(),
            country: formData.country,
            college: formData.college.trim(),
            degree: formData.degree.trim(),
            graduationYear: formData.graduationYear.trim(),
            organization: formData.organization.trim(),
            ...(cleanExp ? { experienceLevel: cleanExp } : {}),
            skills: formData.skills,
            interests: formData.interests,
            lookingForTeam: formData.lookingForTeam,
            githubUrl: formData.githubUrl.trim(),
            linkedinUrl: formData.linkedinUrl.trim(),
            onboardingComplete: true,
            updatedAt: now,
          }),
          updateDoc(doc(db, COLLECTIONS.USER_PROFILES, uid), {
            bio: formData.bio.trim(),
            country: formData.country,
            college: formData.college.trim(),
            degree: formData.degree.trim(),
            graduationYear: formData.graduationYear.trim(),
            organization: formData.organization.trim(),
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

  const progress = ((step - 1) / (STEPS.length - 1)) * 100;
  const currentStep = STEPS[step - 1];
  const filteredSkills = SKILL_OPTIONS.filter((s) => s.toLowerCase().includes(skillSearch.trim().toLowerCase()));

  return (
    <div className="min-h-screen w-full bg-[#F0F5FF] flex flex-col">
      {/* Full-Width Horizontal Top Bar + Stepper */}
      <header className="w-full bg-white border-b-2 border-[#1565D8] sticky top-0 z-20">
        <div className="w-full max-w-7xl 3xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-10 py-3.5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-white border-2 border-[#1565D8] p-1 shadow-xs">
              <Image src="/logos/ih_logo.png" alt="HACKSYRA" width={32} height={32} className="w-full h-full object-contain" />
            </div>
            <div>
              <span className="font-display font-extrabold text-xl text-slate-900 block leading-none">
                HACK<span className="text-[#1565D8]">SYRA</span>
              </span>
              <span className="text-[10px] font-bold text-[#1565D8] uppercase tracking-wider mt-0.5 block">
                Onboarding
              </span>
            </div>
          </div>

          {/* Horizontal 5-Step Stepper (Desktop/Tablet) */}
          <nav aria-label="Onboarding steps" className="hidden lg:grid grid-cols-5 gap-2 flex-1 max-w-3xl mx-4">
            {STEPS.map((s) => {
              const active = s.id === step;
              const completed = s.id < step;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStep(s.id)}
                  className={`flex items-center justify-center gap-2 px-3 py-2 rounded-xl border-2 text-xs font-bold transition-all ${
                    active
                      ? "border-[#1565D8] bg-[#1565D8] text-white shadow-sm"
                      : completed
                        ? "border-[#1565D8] bg-[#EEF4FF] text-[#1565D8]"
                        : "border-[#1565D8]/30 bg-white text-slate-800 hover:border-[#1565D8]"
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                      active
                        ? "bg-white text-[#1565D8]"
                        : completed
                          ? "bg-[#1565D8] text-white"
                          : "bg-[#EEF4FF] text-[#1565D8]"
                    }`}
                  >
                    {completed ? <Check size={11} /> : s.id}
                  </span>
                  <span className="truncate">{s.title}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            disabled={saving}
            onClick={() => saveAndContinue(true)}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1565D8] border-2 border-[#1565D8] hover:bg-[#EEF4FF] transition-colors py-2 px-3.5 rounded-xl shrink-0"
          >
            <SkipForward size={14} /> Skip for now
          </button>
        </div>

        {/* Thin Blue Progress Line */}
        <div className="w-full h-1.5 bg-[#DCE9FF]">
          <motion.div
            className="h-full bg-[#1565D8]"
            animate={{ width: `${Math.max(10, progress)}%` }}
            transition={{ duration: reduced ? 0.01 : 0.35 }}
          />
        </div>
      </header>

      {/* Full-Screen Horizontal Main Content */}
      <main className="flex-1 w-full max-w-7xl 3xl:max-w-[1520px] mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 pb-24 sm:pb-10 flex flex-col justify-center">
        {/* Mobile Step Pills */}
        <div className="lg:hidden flex items-center gap-2 overflow-x-auto scrollbar-none pb-4">
          {STEPS.map((s) => {
            const active = s.id === step;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border-2 text-xs font-bold ${
                  active
                    ? "border-[#1565D8] bg-[#1565D8] text-white"
                    : "border-[#1565D8]/40 bg-white text-slate-900"
                }`}
              >
                <span>{s.id}.</span>
                <span>{s.title}</span>
              </button>
            );
          })}
        </div>

        {/* Main Card */}
        <div className="w-full bg-white rounded-3xl border-2 border-[#1565D8] p-6 sm:p-8 lg:p-10 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6 pb-5 border-b-2 border-[#1565D8]/20">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-[#EEF4FF] border-2 border-[#1565D8] text-[#1565D8] flex items-center justify-center shrink-0">
                <currentStep.icon size={22} />
              </div>
              <div>
                <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-900">{currentStep.title}</h1>
                <p className="text-xs sm:text-sm font-bold text-slate-700">{currentStep.description}</p>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border-2 border-[#1565D8] bg-[#EEF4FF] text-xs font-extrabold text-[#1565D8] self-start sm:self-auto">
              <span>Step {step} of {STEPS.length}</span>
              <span>·</span>
              <span>{Math.round(progress)}%</span>
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={step}
              initial={reduced ? { opacity: 0 } : { opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={reduced ? { opacity: 0 } : { opacity: 0, x: -16 }}
              transition={{ duration: reduced ? 0.01 : 0.2 }}
            >
              {step === 1 && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-6 space-y-5">
                    <Textarea
                      label="Short bio"
                      rows={5}
                      maxLength={220}
                      placeholder="Full-stack builder exploring AI agents and developer tools..."
                      value={formData.bio}
                      onChange={(e) => setFormData((f) => ({ ...f, bio: e.target.value }))}
                      hint={`${formData.bio.length}/220 characters`}
                      className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
                    />
                  </div>

                  <div className="lg:col-span-6 space-y-5">
                    <Select
                      label="Country"
                      value={formData.country}
                      onChange={(e) => setFormData((f) => ({ ...f, country: e.target.value }))}
                      className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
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

                    <div className="form-field">
                      <span className="label !font-extrabold !text-[#1565D8]">Experience Level</span>
                      <div className="grid grid-cols-2 gap-3">
                        {EXPERIENCE_OPTIONS.map((opt) => {
                          const active = formData.experienceLevel === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => setFormData((f) => ({ ...f, experienceLevel: opt.value }))}
                              className={`p-3.5 rounded-xl border-2 text-left transition-all ${
                                active
                                  ? "border-[#1565D8] bg-[#EEF4FF] text-[#1565D8] shadow-xs"
                                  : "border-[#1565D8]/40 bg-white text-slate-900 hover:border-[#1565D8]"
                              }`}
                            >
                              <p className="text-sm font-extrabold">{opt.label}</p>
                              <p className="text-xs font-bold text-slate-600 mt-0.5">{opt.description}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-6 space-y-4">
                    <Input
                      label="College / University"
                      placeholder="e.g. Anna University, IIT Madras, VIT"
                      value={formData.college}
                      onChange={(e) => setFormData((f) => ({ ...f, college: e.target.value }))}
                      className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        label="Degree / Course"
                        placeholder="e.g. B.Tech Computer Science"
                        value={formData.degree}
                        onChange={(e) => setFormData((f) => ({ ...f, degree: e.target.value }))}
                        className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
                      />
                      <Input
                        label="Graduation Year"
                        placeholder="e.g. 2027"
                        value={formData.graduationYear}
                        onChange={(e) => setFormData((f) => ({ ...f, graduationYear: e.target.value }))}
                        className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
                      />
                    </div>
                    <Input
                      label="Organization / Company (optional)"
                      placeholder="e.g. Innovation Hacks, Acme Corp"
                      value={formData.organization}
                      onChange={(e) => setFormData((f) => ({ ...f, organization: e.target.value }))}
                      className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
                    />
                  </div>

                  <div className="lg:col-span-6 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <Input
                        label="GitHub URL"
                        type="url"
                        placeholder="https://github.com/username"
                        value={formData.githubUrl}
                        onChange={(e) => setFormData((f) => ({ ...f, githubUrl: e.target.value }))}
                        className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
                      />
                      <Input
                        label="LinkedIn URL"
                        type="url"
                        placeholder="https://linkedin.com/in/username"
                        value={formData.linkedinUrl}
                        onChange={(e) => setFormData((f) => ({ ...f, linkedinUrl: e.target.value }))}
                        className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
                      />
                    </div>
                    <label className="flex items-start gap-3 p-4 rounded-2xl bg-[#EEF4FF]/70 border-2 border-[#1565D8] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.lookingForTeam}
                        onChange={(e) => setFormData((f) => ({ ...f, lookingForTeam: e.target.checked }))}
                        className="mt-1 w-4 h-4 rounded accent-[#1565D8]"
                      />
                      <span>
                        <span className="text-sm font-extrabold text-slate-900 block">Open to joining teams</span>
                        <span className="text-xs font-bold text-slate-700">Appear in the Looking-for-Team board so builders can invite you.</span>
                      </span>
                    </label>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex-1 max-w-md">
                      <Input
                        placeholder="Filter skills..."
                        leftAdornment={<Search size={15} />}
                        value={skillSearch}
                        onChange={(e) => setSkillSearch(e.target.value)}
                        className="border-2 border-[#1565D8]/50 focus:border-[#1565D8] font-bold text-slate-900"
                      />
                    </div>
                    <p className="text-xs font-extrabold text-[#1565D8] px-3.5 py-2 rounded-xl border-2 border-[#1565D8] bg-[#EEF4FF]">
                      {formData.skills.length}/10 skills selected
                    </p>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5">
                    {filteredSkills.map((skill) => {
                      const active = formData.skills.includes(skill);
                      return (
                        <button
                          key={skill}
                          type="button"
                          onClick={() => setFormData((f) => ({ ...f, skills: toggleItem(f.skills, skill, 10) }))}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-extrabold border-2 transition-all min-h-[42px] ${
                            active
                              ? "bg-[#1565D8] text-white border-[#1565D8] shadow-xs"
                              : "bg-white text-slate-900 border-[#1565D8]/40 hover:border-[#1565D8]"
                          }`}
                        >
                          {active && <Check size={13} />}
                          <span className="truncate">{skill}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="space-y-4">
                  <p className="text-sm font-bold text-slate-800">Pick themes and tracks you care about:</p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                    {INTEREST_OPTIONS.map((interest) => {
                      const active = formData.interests.includes(interest);
                      return (
                        <button
                          key={interest}
                          type="button"
                          onClick={() => setFormData((f) => ({ ...f, interests: toggleItem(f.interests, interest) }))}
                          className={`inline-flex items-center justify-center gap-1.5 px-3 py-3 rounded-xl text-xs font-extrabold border-2 transition-all min-h-[46px] text-center ${
                            active
                              ? "bg-[#1565D8] text-white border-[#1565D8] shadow-xs"
                              : "bg-white text-slate-900 border-[#1565D8]/40 hover:border-[#1565D8]"
                          }`}
                        >
                          {active && <Check size={13} />}
                          <span>{interest}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {step === 5 && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center py-4">
                  <div className="lg:col-span-6 flex flex-col sm:flex-row lg:flex-col items-center lg:items-start text-center sm:text-left gap-4">
                    <div className="w-20 h-20 rounded-3xl bg-gradient-to-br from-[#1565D8] to-[#0284C7] border-2 border-[#1565D8] text-white flex items-center justify-center shadow-brand shrink-0">
                      <Rocket size={34} />
                    </div>
                    <div>
                      <h2 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-900">
                        You&apos;re ready, {(user?.displayName || firebaseUser?.displayName || "Builder").split(" ")[0]}!
                      </h2>
                      <p className="text-sm font-bold text-slate-700 mt-1.5">
                        Your builder profile is ready. Explore live hackathons or host your own.
                      </p>
                    </div>
                  </div>
                  <div className="lg:col-span-6 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3.5">
                    {[
                      {
                        label: "Experience",
                        value:
                          EXPERIENCE_OPTIONS.find((e) => e.value === formData.experienceLevel)?.label ?? "Builder",
                      },
                      { label: "Skills", value: formData.skills.length },
                      { label: "Interests", value: formData.interests.length },
                      { label: "Team Ready", value: formData.lookingForTeam ? "Yes" : "Solo" },
                    ].map((s) => (
                      <div key={s.label} className="p-4 rounded-2xl bg-[#EEF4FF]/60 border-2 border-[#1565D8]">
                        <p className="font-display font-extrabold text-xl text-[#1565D8]">{s.value}</p>
                        <p className="text-xs font-bold text-slate-700 mt-0.5">{s.label}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Desktop / Tablet footer actions */}
          <div className="hidden sm:flex items-center justify-between mt-8 pt-6 border-t-2 border-[#1565D8]/20">
            <Button
              variant="outline"
              disabled={step === 1 || saving}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              leftIcon={<ChevronLeft size={16} />}
              className="font-bold"
            >
              Back
            </Button>

            {step < STEPS.length ? (
              <Button onClick={() => setStep((s) => s + 1)} rightIcon={<ChevronRight size={16} />} className="font-bold border-2 border-[#1565D8]">
                Continue
              </Button>
            ) : (
              <Button onClick={() => saveAndContinue(false)} loading={saving} rightIcon={<Check size={16} />} className="font-bold border-2 border-[#1565D8]">
                Finish setup
              </Button>
            )}
          </div>
        </div>
      </main>

      {/* Sticky mobile bottom action bar */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur-xl border-t-2 border-[#1565D8] p-3 flex items-center gap-3 z-nav safe-bottom">
        <Button
          variant="outline"
          disabled={step === 1 || saving}
          onClick={() => setStep((s) => Math.max(1, s - 1))}
          leftIcon={<ChevronLeft size={16} />}
          className="flex-1 font-bold"
        >
          Back
        </Button>
        {step < STEPS.length ? (
          <Button onClick={() => setStep((s) => s + 1)} rightIcon={<ChevronRight size={16} />} className="flex-1 font-bold">
            Next
          </Button>
        ) : (
          <Button onClick={() => saveAndContinue(false)} loading={saving} className="flex-1 font-bold">
            Finish
          </Button>
        )}
      </div>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F0F5FF] flex items-center justify-center"><div className="w-8 h-8 border-2 border-slate-300 border-t-[#1565D8] rounded-full animate-spin" /></div>}>
      <OnboardingInner />
    </Suspense>
  );
}
