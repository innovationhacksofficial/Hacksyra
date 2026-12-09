"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { motion, useReducedMotion } from "framer-motion";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as fbSignOut,
  GoogleAuthProvider,
  GithubAuthProvider,
  updateProfile,
  sendEmailVerification,
} from "firebase/auth";
import {
  Eye,
  EyeOff,
  AlertCircle,
  ArrowRight,
  Trophy,
  GraduationCap,
  Gavel,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import { clientAuth } from "@/lib/firebase/client";
import { completeSignIn, authErrorMessage } from "@/lib/auth/client-flow";
import { normalizeRole, resolvePostSignInPath } from "@/lib/auth/roles";
import { useAuth } from "@/components/providers/AuthProvider";
import { publicEnv } from "@/lib/env";
import { Button, Input, NotConfigured } from "@/components/ui";
import { AuthStatsPanel } from "@/components/auth/AuthStatsPanel";
import { PasswordStrength } from "@/components/auth/PasswordStrength";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(2, "Enter your email or HACKSYRA username.")
    .refine(
      (v) =>
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || /^@?[a-zA-Z0-9_]{3,20}$/.test(v),
      "Enter a valid email or username (3–20 letters, numbers, or _)."
    ),
  password: z.string().min(1, "Enter your password."),
});

const signupSchema = z
  .object({
    displayName: z.string().trim().min(2, "Enter your full name (at least 2 characters).").max(80),
    username: z
      .string()
      .trim()
      .transform((v) => v.replace(/^@+/, "").toLowerCase())
      .refine((v) => /^[a-z0-9_]{3,20}$/.test(v), "Choose a unique username (3–20 lowercase letters, numbers, or _)."),
    email: z.string().trim().email("Enter a valid email address."),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .regex(/[A-Z]/, "Include at least one uppercase letter.")
      .regex(/[0-9]/, "Include at least one number."),
    confirmPassword: z.string(),
    terms: z.literal(true, { errorMap: () => ({ message: "Please accept the Terms of Service and Privacy Policy." }) }),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

type LoginValues = z.infer<typeof loginSchema>;
type SignupValues = z.infer<typeof signupSchema>;

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden>
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
    </svg>
  );
}

function GithubIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-2.1c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.18 1.18.92-.26 1.91-.39 2.89-.39.98 0 1.97.13 2.89.39 2.21-1.49 3.18-1.18 3.18-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.66.79.55C20.21 21.39 23.5 17.08 23.5 12 23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

type AuthViewType = "student" | "organizer" | "judge";

const ROLE_CHOICES: {
  id: AuthViewType;
  label: string;
  hint: string;
  icon: typeof GraduationCap;
  iconGradient: string;
  ctaGradient: string;
}[] = [
  {
    id: "student",
    label: "Student",
    hint: "Join hackathons, form teams, submit projects & climb the leaderboard.",
    icon: GraduationCap,
    iconGradient: "from-[#1565D8] to-[#0284C7]",
    ctaGradient: "from-[#1565D8] via-[#1D74F2] to-[#0284C7] shadow-[0_10px_26px_-6px_rgba(21,101,216,0.55)] hover:shadow-[0_14px_32px_-6px_rgba(21,101,216,0.7)]",
  },
  {
    id: "organizer",
    label: "Organizer",
    hint: "Host hackathons, manage submissions, invite judges & publish winners.",
    icon: Trophy,
    iconGradient: "from-[#4F46E5] to-[#7C3AED]",
    ctaGradient: "from-[#1565D8] via-[#4F46E5] to-[#7C3AED] shadow-[0_10px_26px_-6px_rgba(79,70,229,0.55)] hover:shadow-[0_14px_32px_-6px_rgba(79,70,229,0.7)]",
  },
  {
    id: "judge",
    label: "Judge",
    hint: "Exclusive Judging Panel access — review assigned events & score entries.",
    icon: Gavel,
    iconGradient: "from-[#0F766E] to-[#059669]",
    ctaGradient: "from-[#0F766E] via-[#0D9488] to-[#1565D8] shadow-[0_10px_26px_-6px_rgba(13,148,136,0.55)] hover:shadow-[0_14px_32px_-6px_rgba(13,148,136,0.7)]",
  },
];

function requestedRoleForView(view: AuthViewType): "participant" | "organizer" | "judge" {
  if (view === "organizer") return "organizer";
  if (view === "judge") return "judge";
  return "participant";
}

export function AuthFlipCard({ initialMode }: { initialMode: "login" | "signup" }) {
  const params = useSearchParams();
  const reduced = useReducedMotion();
  const { firebaseUser, role: currentRole, loading, notConfigured } = useAuth();

  const nextParam = params.get("next");
  const urlRole: AuthViewType =
    params.get("role") === "judge" || nextParam?.startsWith("/judge")
      ? "judge"
      : params.get("role") === "organizer" || nextParam?.startsWith("/organizer")
        ? "organizer"
        : "student";

  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [signupType, setSignupType] = useState<AuthViewType>(urlRole);
  const [loginUserType, setLoginUserType] = useState<AuthViewType>(urlRole);
  const [showLoginPw, setShowLoginPw] = useState(false);
  const [showSignupPw, setShowSignupPw] = useState(false);
  const [oauthLoading, setOauthLoading] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [usernameStatus, setUsernameStatus] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const [usernameHint, setUsernameHint] = useState<string | null>(null);
  const [autoRedirecting, setAutoRedirecting] = useState(false);
  const [checkingRedirect, setCheckingRedirect] = useState(true);
  const activeSubmitRef = useRef(false);
  const triedAutoRef = useRef(false);
  const triedRedirectRef = useRef(false);
  const oauthRunRef = useRef(0);

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const signupForm = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { displayName: "", username: "", email: "", password: "", confirmPassword: "" },
  });

  const watchedUsername = signupForm.watch("username") || "";
  useEffect(() => {
    const clean = watchedUsername.trim().replace(/^@+/, "").toLowerCase();
    if (!clean) {
      setUsernameStatus("idle");
      setUsernameHint(null);
      return;
    }
    if (!/^[a-z0-9_]{3,20}$/.test(clean)) {
      setUsernameStatus("idle");
      setUsernameHint("Use 3–20 lowercase letters, numbers, or underscores.");
      return;
    }
    setUsernameStatus("checking");
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/users/check-username?username=${encodeURIComponent(clean)}`);
        const json = (await res.json().catch(() => ({}))) as { valid?: boolean; available?: boolean; reason?: string };
        if (json.valid && json.available) {
          setUsernameStatus("available");
          setUsernameHint(`@${clean} is unique and available`);
        } else {
          setUsernameStatus("taken");
          setUsernameHint(json.reason || `@${clean} is already taken`);
        }
      } catch {
        setUsernameStatus("idle");
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [watchedUsername]);

  // Handle redirect-based OAuth return (fallback when popups are blocked or user chooses redirect).
  useEffect(() => {
    if (notConfigured || triedRedirectRef.current) return;
    triedRedirectRef.current = true;
    (async () => {
      try {
        const res = await getRedirectResult(clientAuth());
        if (res?.user) {
          activeSubmitRef.current = true;
          setAutoRedirecting(true);
          let saved: {
            mode?: "login" | "signup";
            signupType?: AuthViewType;
            loginUserType?: AuthViewType;
            next?: string | null;
          } = {};
          try {
            saved = JSON.parse(sessionStorage.getItem("hacksyra_oauth_ctx") || "{}");
            sessionStorage.removeItem("hacksyra_oauth_ctx");
          } catch {
            /* ignore */
          }
          const reqMode = saved.mode ?? mode;
          const reqSignupType = saved.signupType ?? signupType;
          const reqLoginType = saved.loginUserType ?? loginUserType;
          const activeView: AuthViewType = reqMode === "signup" ? reqSignupType : reqLoginType;
          const { redirectTo } = await completeSignIn(res.user, {
            requestedRole: requestedRoleForView(activeView),
            userType: activeView,
            loginView: activeView,
            next: saved.next ?? nextParam,
          });
          window.location.assign(redirectTo);
          return;
        }
      } catch (err) {
        setAuthError(authErrorMessage(err));
      } finally {
        setCheckingRedirect(false);
      }
    })();
  }, [notConfigured, mode, signupType, loginUserType, nextParam]);

  // If the visitor already has a Firebase user session (e.g. visited /login while signed in), verify cookie once and enter.
  useEffect(() => {
    if (loading || checkingRedirect || !firebaseUser || activeSubmitRef.current || triedAutoRef.current) return;
    triedAutoRef.current = true;
    setAutoRedirecting(true);

    (async () => {
      try {
        const sessRes = await fetch("/api/auth/session", { credentials: "same-origin" });
        const sess = (await sessRes.json().catch(() => ({}))) as { authenticated?: boolean; role?: string };
        if (sess.authenticated) {
          const dest = resolvePostSignInPath(normalizeRole(sess.role ?? currentRole), nextParam, false);
          window.location.assign(dest);
          return;
        }
        const { redirectTo } = await completeSignIn(firebaseUser, { next: nextParam });
        window.location.assign(redirectTo);
      } catch (err) {
        // Stale client session (e.g. auth_time > 5m) — sign out cleanly so the user can sign in again without looping.
        await fbSignOut(clientAuth()).catch(() => {});
        setAutoRedirecting(false);
        setAuthError(authErrorMessage(err));
      }
    })();
  }, [loading, checkingRedirect, firebaseUser, nextParam, currentRole]);

  function cancelOAuth() {
    oauthRunRef.current += 1;
    setOauthLoading(null);
    activeSubmitRef.current = false;
  }

  function flipTo(target: "login" | "signup") {
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    cancelOAuth();
    setAuthError(null);
    setMode(target);
    const qs = new URLSearchParams(window.location.search);
    const search = qs.toString();
    window.history.replaceState(null, "", `/${target}${search ? `?${search}` : ""}`);
  }

  async function onLoginSubmit(values: LoginValues) {
    cancelOAuth();
    setAuthError(null);
    activeSubmitRef.current = true;
    try {
      const rawId = values.email.trim();
      let resolvedEmail = rawId.toLowerCase();
      if (!rawId.includes("@") || rawId.startsWith("@") || !rawId.includes(".")) {
        const res = await fetch("/api/auth/resolve-identifier", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ identifier: rawId }),
        });
        const json = (await res.json().catch(() => ({}))) as { email?: string; error?: { message?: string } };
        if (!res.ok || !json.email) {
          throw new Error(json.error?.message ?? "No HACKSYRA account found with that username.");
        }
        resolvedEmail = json.email;
      }

      const cred = await signInWithEmailAndPassword(clientAuth(), resolvedEmail, values.password);
      const { redirectTo } = await completeSignIn(cred.user, {
        requestedRole: requestedRoleForView(loginUserType),
        userType: loginUserType,
        loginView: loginUserType,
        next: nextParam,
      });
      window.location.assign(redirectTo);
    } catch (err) {
      activeSubmitRef.current = false;
      setAuthError(authErrorMessage(err));
    }
  }

  async function onSignupSubmit(values: SignupValues) {
    cancelOAuth();
    setAuthError(null);
    activeSubmitRef.current = true;
    try {
      const checkRes = await fetch(`/api/users/check-username?username=${encodeURIComponent(values.username)}`);
      const checkJson = (await checkRes.json().catch(() => ({}))) as { available?: boolean; reason?: string };
      if (!checkRes.ok || !checkJson.available) {
        activeSubmitRef.current = false;
        signupForm.setError("username", { message: checkJson.reason || "That username is already taken. Choose another." });
        return;
      }

      const cred = await createUserWithEmailAndPassword(clientAuth(), values.email, values.password);
      await updateProfile(cred.user, { displayName: values.displayName });
      sendEmailVerification(cred.user).catch(() => {});
      const { redirectTo } = await completeSignIn(cred.user, {
        requestedRole: requestedRoleForView(signupType),
        userType: signupType,
        loginView: signupType,
        displayName: values.displayName,
        username: values.username,
        next: nextParam,
      });
      window.location.assign(redirectTo);
    } catch (err) {
      activeSubmitRef.current = false;
      setAuthError(authErrorMessage(err));
    }
  }

  function buildOAuthProvider(provider: "google" | "github") {
    if (provider === "google") {
      const gp = new GoogleAuthProvider();
      gp.setCustomParameters({ prompt: "select_account" });
      return gp;
    }
    return new GithubAuthProvider();
  }

  async function startOAuthRedirect(provider: "google" | "github") {
    try {
      sessionStorage.setItem(
        "hacksyra_oauth_ctx",
        JSON.stringify({ mode, signupType, loginUserType, next: nextParam })
      );
    } catch {
      /* ignore */
    }
    await signInWithRedirect(clientAuth(), buildOAuthProvider(provider));
  }

  async function handleOAuth(provider: "google" | "github") {
    const runId = ++oauthRunRef.current;
    setAuthError(null);
    setOauthLoading(provider);
    activeSubmitRef.current = true;
    try {
      const cred = await signInWithPopup(clientAuth(), buildOAuthProvider(provider));
      if (oauthRunRef.current !== runId) return;
      const activeView = mode === "signup" ? signupType : loginUserType;
      const { redirectTo } = await completeSignIn(cred.user, {
        requestedRole: requestedRoleForView(activeView),
        userType: activeView,
        loginView: activeView,
        next: nextParam,
      });
      if (oauthRunRef.current !== runId) return;
      window.location.assign(redirectTo);
    } catch (err) {
      if (oauthRunRef.current !== runId) return;
      const code = (err as { code?: string })?.code;
      if (code === "auth/popup-blocked") {
        await startOAuthRedirect(provider).catch((re) => {
          activeSubmitRef.current = false;
          setAuthError(authErrorMessage(re));
        });
        return;
      }
      activeSubmitRef.current = false;
      setAuthError(authErrorMessage(err));
    } finally {
      if (oauthRunRef.current === runId) {
        setOauthLoading(null);
      }
    }
  }

  if (notConfigured) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200 p-8 shadow-xl max-w-xl mx-auto">
        <NotConfigured
          service="Firebase Authentication"
          hint="Configure NEXT_PUBLIC_FIREBASE_* in .env.local or enable NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true and run npm run emulators."
        />
      </div>
    );
  }

  const formBusy = loginForm.formState.isSubmitting || signupForm.formState.isSubmitting || autoRedirecting;
  const oauthBusy = formBusy || !!oauthLoading;

  const mobileBrandHeader = (
    <div className="md:hidden flex items-center justify-between mb-5 pb-4 border-b border-slate-100">
      <Link href="/" className="inline-flex items-center gap-2">
        <div className="w-8 h-8 rounded-xl bg-white border border-slate-200 p-1">
          <Image src="/logos/ih_logo.png" alt="HACKSYRA" width={28} height={28} className="w-full h-full object-contain" />
        </div>
        <span className="font-display font-bold text-lg text-slate-900">
          HACK<span className="text-[#1565D8]">SYRA</span>
        </span>
      </Link>
      <span className="badge-violet text-[11px]">Innovation Hacks</span>
    </div>
  );

  const errorBanner = authError ? (
    <div
      role="alert"
      aria-live="polite"
      className="flex items-start gap-2.5 p-3 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm text-red-700"
    >
      <AlertCircle size={16} className="text-red-500 shrink-0 mt-0.5" />
      <span>{authError}</span>
    </div>
  ) : null;

  const oauthButtons = (labelPrefix: string) => (
    <div className="space-y-1.5">
      <div className={`grid gap-2.5 ${publicEnv.githubAuthEnabled ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
        <Button
          variant="secondary"
          onClick={() => handleOAuth("google")}
          loading={oauthLoading === "google"}
          disabled={oauthBusy}
          leftIcon={<GoogleIcon />}
          className="w-full !h-11 !rounded-2xl !border-2 !border-slate-200/90 !bg-white hover:!border-[#1565D8]/45 hover:!bg-[#F5F9FF] hover:!-translate-y-0.5 hover:!shadow-md !font-bold !text-slate-800 !transition-all !duration-200"
        >
          {labelPrefix} with Google
        </Button>
        {publicEnv.githubAuthEnabled && (
          <Button
            variant="secondary"
            onClick={() => handleOAuth("github")}
            loading={oauthLoading === "github"}
            disabled={oauthBusy}
            leftIcon={<GithubIcon />}
            className="w-full !h-11 !rounded-2xl !border-2 !border-slate-200/90 !bg-white hover:!border-[#1565D8]/45 hover:!bg-[#F5F9FF] hover:!-translate-y-0.5 hover:!shadow-md !font-bold !text-slate-800 !transition-all !duration-200"
          >
            {labelPrefix} with GitHub
          </Button>
        )}
      </div>
      {oauthLoading && (
        <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
          <span>Complete sign-in in the {oauthLoading === "google" ? "Google" : "GitHub"} popup...</span>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void startOAuthRedirect(oauthLoading as "google" | "github")}
              className="font-semibold text-[#1565D8] hover:underline"
            >
              Use redirect
            </button>
            <button
              type="button"
              onClick={cancelOAuth}
              className="font-semibold text-slate-600 hover:text-red-600 hover:underline"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );

  // 3D flip container: CSS perspective + Framer rotateY 0 <-> 180 (falls back to crossfade under reduced motion)
  const isFlipped = mode === "signup";
  const activeLoginChoice = ROLE_CHOICES.find((r) => r.id === loginUserType) ?? ROLE_CHOICES[0];
  const activeSignupChoice = ROLE_CHOICES.find((r) => r.id === signupType) ?? ROLE_CHOICES[0];

  const renderModeSwitcher = (current: "login" | "signup") => (
    <div className="inline-flex items-center p-1 rounded-full bg-slate-100 border border-slate-200/90 shadow-inner shrink-0">
      <button
        type="button"
        onClick={() => (current !== "login" ? flipTo("login") : undefined)}
        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
          current === "login"
            ? "bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white shadow-sm"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        Log in
      </button>
      <button
        type="button"
        onClick={() => (current !== "signup" ? flipTo("signup") : undefined)}
        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all ${
          current === "signup"
            ? "bg-gradient-to-r from-[#1565D8] to-[#0284C7] text-white shadow-sm"
            : "text-slate-600 hover:text-slate-900"
        }`}
      >
        Register
      </button>
    </div>
  );

  const renderRoleChooser = (
    selected: AuthViewType,
    onSelect: (v: AuthViewType) => void,
    pillLayoutId: string
  ) => {
    const activeRole = ROLE_CHOICES.find((r) => r.id === selected) ?? ROLE_CHOICES[0];
    return (
      <div className="mb-4 space-y-2">
        <div className="bg-slate-100/90 p-1.5 rounded-2xl grid grid-cols-3 gap-1.5 border border-slate-200/90 shadow-inner">
          {ROLE_CHOICES.map((opt) => {
            const active = selected === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelect(opt.id)}
                className={`relative flex items-center justify-center gap-2 py-2.5 px-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all min-h-[46px] ${
                  active ? "text-slate-900" : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId={pillLayoutId}
                    transition={{ duration: reduced ? 0.01 : 0.22 }}
                    className="absolute inset-0 bg-white rounded-xl shadow-[0_6px_18px_-4px_rgba(21,101,216,0.22)] border-2 border-[#1565D8]/45"
                  />
                )}
                <span className="relative z-10 flex items-center gap-2">
                  <span
                    className={`w-6 h-6 rounded-lg flex items-center justify-center transition-all ${
                      active ? `bg-gradient-to-br ${opt.iconGradient} text-white shadow-xs` : "bg-slate-200/80 text-slate-600"
                    }`}
                  >
                    <opt.icon size={14} />
                  </span>
                  <span>{opt.label}</span>
                </span>
              </button>
            );
          })}
        </div>
        <p className="flex items-center gap-1.5 text-[11px] sm:text-xs font-medium text-slate-600 px-1">
          <Sparkles size={12} className="text-[#1565D8] shrink-0" />
          <span>{activeRole.hint}</span>
        </p>
      </div>
    );
  };

  return (
    <div style={{ perspective: 1600 }} className="w-full">
      <motion.div
        initial={false}
        animate={reduced ? { opacity: 1 } : { rotateY: isFlipped ? 180 : 0 }}
        transition={{ duration: reduced ? 0.01 : 0.6, ease: [0.22, 1, 0.36, 1] }}
        style={reduced ? undefined : { transformStyle: "preserve-3d" }}
        className="grid w-full"
      >
        {/* ───────────────── FRONT FACE: LOG IN (0 deg) ───────────────── */}
        <section
          inert={isFlipped ? true : undefined}
          style={reduced ? undefined : { backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden" }}
          className={`[grid-area:1/1] ${
            isFlipped ? (reduced ? "hidden" : "pointer-events-none") : ""
          } bg-white rounded-3xl shadow-[0_24px_70px_-15px_rgba(15,23,42,0.14)] border border-slate-200/80 overflow-hidden flex flex-col md:flex-row min-h-[600px]`}
        >
          <AuthStatsPanel mode="login" />

          <div className="w-full md:w-[58%] p-6 sm:p-9 lg:p-10 flex flex-col justify-center relative bg-gradient-to-b from-white via-white to-[#F8FAFF]/60">
            {mobileBrandHeader}

            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 tracking-tight">
                  Log in to HACKSYRA
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Select Student, Organizer, or Judge view — admin emails enter the Admin Panel directly.
                </p>
              </div>
              {renderModeSwitcher("login")}
            </div>

            {renderRoleChooser(loginUserType, setLoginUserType, "login-type-pill")}

            <div className="space-y-4">
              {oauthButtons("Continue")}

              <div className="flex items-center gap-3 py-1">
                <div className="flex-1 border-t border-slate-200" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  or with email
                </span>
                <div className="flex-1 border-t border-slate-200" />
              </div>

              {mode === "login" && errorBanner}

              <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-3.5" noValidate>
                <Input
                  label="Email or HACKSYRA Username"
                  type="text"
                  autoComplete="username"
                  placeholder="you@example.com or @username"
                  required
                  error={loginForm.formState.errors.email?.message}
                  {...loginForm.register("email")}
                />

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="login-password" className="label">
                      Password <span className="text-red-500">*</span>
                    </label>
                    <Link href="/forgot-password" className="text-xs font-semibold text-[#1565D8] hover:underline">
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showLoginPw ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      aria-invalid={loginForm.formState.errors.password ? true : undefined}
                      className={`input pr-11 ${loginForm.formState.errors.password ? "input-error" : ""}`}
                      {...loginForm.register("password")}
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPw((v) => !v)}
                      aria-label={showLoginPw ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700"
                    >
                      {showLoginPw ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                  {loginForm.formState.errors.password?.message && (
                    <p className="text-xs font-medium text-red-600 mt-1" role="alert">
                      {loginForm.formState.errors.password.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  size="lg"
                  loading={loginForm.formState.isSubmitting || autoRedirecting}
                  disabled={formBusy}
                  rightIcon={<ArrowRight size={17} className="group-hover:translate-x-1 transition-transform" />}
                  className={`group w-full !h-12 !rounded-2xl !bg-gradient-to-r ${activeLoginChoice.ctaGradient} !text-white !font-bold !border-0 hover:!-translate-y-0.5 active:!translate-y-0 !transition-all !duration-200`}
                >
                  {autoRedirecting
                    ? "Entering workspace..."
                    : `Log in as ${activeLoginChoice.label}`}
                </Button>
              </form>

              <p className="text-center text-xs sm:text-sm text-slate-600 pt-2 border-t border-slate-100">
                New to HACKSYRA?{" "}
                <button
                  type="button"
                  onClick={() => flipTo("signup")}
                  className="font-bold text-[#1565D8] hover:underline"
                >
                  Create an account
                </button>
              </p>
            </div>
          </div>
        </section>

        {/* ───────────────── BACK FACE: SIGN UP (180 deg) ───────────────── */}
        <section
          inert={!isFlipped ? true : undefined}
          style={
            reduced
              ? undefined
              : {
                  backfaceVisibility: "hidden",
                  WebkitBackfaceVisibility: "hidden",
                  transform: "rotateY(180deg)",
                }
          }
          className={`[grid-area:1/1] ${
            !isFlipped ? (reduced ? "hidden" : "pointer-events-none") : ""
          } bg-white rounded-3xl shadow-[0_24px_70px_-15px_rgba(15,23,42,0.14)] border border-slate-200/80 overflow-hidden flex flex-col md:flex-row min-h-[600px]`}
        >
          <AuthStatsPanel mode="signup" />

          <div className="w-full md:w-[58%] p-6 sm:p-9 lg:p-10 flex flex-col justify-center relative bg-gradient-to-b from-white via-white to-[#F8FAFF]/60">
            {mobileBrandHeader}

            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 tracking-tight">
                  Create your account
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 mt-1">
                  Join as a Student, Organizer, or Judge to unlock your HACKSYRA workspace.
                </p>
              </div>
              {renderModeSwitcher("signup")}
            </div>

            {renderRoleChooser(signupType, setSignupType, "signup-role-pill")}

            <div className="space-y-3.5">
              {oauthButtons("Sign up")}

              <div className="flex items-center gap-3 py-0.5">
                <div className="flex-1 border-t border-slate-200" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  or with email
                </span>
                <div className="flex-1 border-t border-slate-200" />
              </div>

              {mode === "signup" && errorBanner}

              <form onSubmit={signupForm.handleSubmit(onSignupSubmit)} className="space-y-3" noValidate>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    label="Full Name"
                    autoComplete="name"
                    placeholder="Priya Nair"
                    required
                    error={signupForm.formState.errors.displayName?.message}
                    {...signupForm.register("displayName")}
                  />

                  <div>
                    <Input
                      label="Unique Username"
                      autoComplete="username"
                      placeholder="@priya_dev"
                      required
                      error={signupForm.formState.errors.username?.message}
                      rightAdornment={
                        usernameStatus === "available" ? (
                          <CheckCircle2 size={16} className="text-emerald-600" />
                        ) : undefined
                      }
                      {...signupForm.register("username")}
                    />
                    {usernameHint && !signupForm.formState.errors.username?.message && (
                      <p
                        className={`text-[11px] font-bold mt-1 ${
                          usernameStatus === "available"
                            ? "text-emerald-600"
                            : usernameStatus === "taken"
                              ? "text-red-600"
                              : "text-slate-500"
                        }`}
                      >
                        {usernameHint}
                      </p>
                    )}
                  </div>
                </div>

                <Input
                  label="Email"
                  type="email"
                  autoComplete="email"
                  placeholder="priya@example.com"
                  required
                  error={signupForm.formState.errors.email?.message}
                  {...signupForm.register("email")}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Input
                      label="Password"
                      type={showSignupPw ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="Min 8 chars"
                      required
                      error={signupForm.formState.errors.password?.message}
                      rightAdornment={
                        <button
                          type="button"
                          onClick={() => setShowSignupPw((v) => !v)}
                          aria-label={showSignupPw ? "Hide password" : "Show password"}
                          className="text-slate-400 hover:text-slate-700 p-1"
                        >
                          {showSignupPw ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      }
                      {...signupForm.register("password")}
                    />
                  </div>
                  <Input
                    label="Confirm Password"
                    type={showSignupPw ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Repeat password"
                    required
                    error={signupForm.formState.errors.confirmPassword?.message}
                    {...signupForm.register("confirmPassword")}
                  />
                </div>

                <PasswordStrength password={signupForm.watch("password") || ""} />

                <div>
                  <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      className="mt-0.5 w-4 h-4 rounded accent-[#1565D8]"
                      {...signupForm.register("terms")}
                    />
                    <span>
                      I agree to the{" "}
                      <Link href="/terms" className="text-[#1565D8] font-semibold hover:underline">
                        Terms of Service
                      </Link>{" "}
                      and{" "}
                      <Link href="/privacy" className="text-[#1565D8] font-semibold hover:underline">
                        Privacy Policy
                      </Link>
                      .
                    </span>
                  </label>
                  {signupForm.formState.errors.terms?.message && (
                    <p className="text-xs font-medium text-red-600 mt-1" role="alert">
                      {signupForm.formState.errors.terms.message}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  size="lg"
                  loading={signupForm.formState.isSubmitting}
                  disabled={formBusy}
                  rightIcon={<ArrowRight size={17} className="group-hover:translate-x-1 transition-transform" />}
                  className={`group w-full !h-12 !rounded-2xl !bg-gradient-to-r ${activeSignupChoice.ctaGradient} !text-white !font-bold !border-0 hover:!-translate-y-0.5 active:!translate-y-0 !transition-all !duration-200`}
                >
                  Create {activeSignupChoice.label} Account
                </Button>
              </form>

              <p className="text-center text-xs sm:text-sm text-slate-600 pt-2 border-t border-slate-100">
                Already have an account?{" "}
                <button
                  type="button"
                  onClick={() => flipTo("login")}
                  className="font-bold text-[#1565D8] hover:underline"
                >
                  Log in
                </button>
              </p>
            </div>
          </div>
        </section>
      </motion.div>
    </div>
  );
}
