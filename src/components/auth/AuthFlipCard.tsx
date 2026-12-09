"use client";

import "./auth-motion.css";
import { forwardRef, useCallback, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import Link from "next/link";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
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
  Mail,
  Lock,
  User as UserIcon,
  AtSign,
  Loader2,
} from "lucide-react";
import { clientAuth } from "@/lib/firebase/client";
import { completeSignIn, authErrorMessage } from "@/lib/auth/client-flow";
import { normalizeRole, resolvePostSignInPath } from "@/lib/auth/roles";
import { useAuth } from "@/components/providers/AuthProvider";
import { publicEnv } from "@/lib/env";
import { NotConfigured } from "@/components/ui";
import { AuthStatsPanel } from "@/components/auth/AuthStatsPanel";
import { PasswordStrength } from "@/components/auth/PasswordStrength";
import type { RobotMood, RobotPrivacy } from "@/components/auth/RobotMascot";

const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(2, "Enter your email or HACKSYRA username.")
    .refine(
      (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || /^@?[a-zA-Z0-9_]{3,20}$/.test(v),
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
type AuthViewType = "student" | "organizer" | "judge";
type SparkleDot = { id: number; sx: string; sy: string; color: string };

const ROLE_CHOICES: {
  id: AuthViewType;
  label: string;
  icon: typeof GraduationCap;
}[] = [
  { id: "student", label: "Student", icon: GraduationCap },
  { id: "organizer", label: "Organizer", icon: Trophy },
  { id: "judge", label: "Judge", icon: Gavel },
];

const SPARKLE_VECTORS: { sx: string; sy: string; color: string }[] = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  const dist = i % 2 === 0 ? 54 : 38;
  return {
    sx: `${Math.round(Math.cos(angle) * dist)}px`,
    sy: `${Math.round(Math.sin(angle) * dist * 0.68)}px`,
    color: i % 3 === 0 ? "#FFFFFF" : i % 2 === 0 ? "#0384C8" : "#1A7BE8",
  };
});

function requestedRoleForView(view: AuthViewType): "participant" | "organizer" | "judge" {
  if (view === "organizer") return "organizer";
  if (view === "judge") return "judge";
  return "participant";
}

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
    </svg>
  );
}

function GithubIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-2.1c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.18 1.18.92-.26 1.91-.39 2.89-.39.98 0 1.97.13 2.89.39 2.21-1.49 3.18-1.18 3.18-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.66.79.55C20.21 21.39 23.5 17.08 23.5 12 23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

type AuthFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label: string;
  icon: ReactNode;
  error?: string;
  rightAdornment?: ReactNode;
  stagger?: number;
  onBoxBlur?: () => void;
};

const AuthFloatingInput = forwardRef<HTMLInputElement, AuthFieldProps>(function AuthFloatingInput(
  { label, icon, error, rightAdornment, stagger = 0, onBoxBlur, id: propId, required, className = "", ...rest },
  ref
) {
  const autoId = useId();
  const id = propId || autoId;

  return (
    <div className="auth-field-wrap auth-stagger" style={{ "--stagger": stagger } as React.CSSProperties}>
      <div
        className="auth-input-box"
        onBlurCapture={(e) => {
          if (onBoxBlur && !e.currentTarget.contains(e.relatedTarget as Node)) {
            onBoxBlur();
          }
        }}
      >
        <span className="auth-input-icon" aria-hidden="true">
          {icon}
        </span>
        <input
          ref={ref}
          id={id}
          aria-invalid={error ? true : undefined}
          className={`auth-input ${rightAdornment ? "has-right" : ""} ${className}`}
          {...rest}
        />
        <label htmlFor={id} className="auth-float-label">
          {label}
          {required ? " *" : ""}
        </label>
        {rightAdornment && (
          <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-[4] flex items-center">{rightAdornment}</div>
        )}
      </div>
      {error && (
        <div role="alert" aria-live="polite" className="auth-error-bubble">
          <AlertCircle size={13} className="text-[#1065D9] shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
});

export function AuthFlipCard({ initialMode }: { initialMode: "login" | "signup" }) {
  const params = useSearchParams();
  const { firebaseUser, role: currentRole, loading, notConfigured } = useAuth();

  const nextParam = params.get("next");
  const urlRole: AuthViewType =
    params.get("role") === "judge" || nextParam?.startsWith("/judge")
      ? "judge"
      : params.get("role") === "organizer" || nextParam?.startsWith("/organizer")
        ? "organizer"
        : "student";

  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [sweeping, setSweeping] = useState(false);
  const [sweepDir, setSweepDir] = useState<"none" | "to-login" | "to-signup">("none");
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

  // Mascot & motion states
  const [focusKind, setFocusKind] = useState<"none" | "text" | "password">("none");
  const [robotMood, setRobotMood] = useState<RobotMood>("neutral");
  const [robotIdle, setRobotIdle] = useState(false);
  const [ctaHot, setCtaHot] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [sparkles, setSparkles] = useState<SparkleDot[]>([]);

  const stageRef = useRef<HTMLDivElement>(null);
  const activeSubmitRef = useRef(false);
  const triedAutoRef = useRef(false);
  const triedRedirectRef = useRef(false);
  const oauthRunRef = useRef(0);
  const sweepTimerRef = useRef<number | null>(null);
  const errorTimerRef = useRef<number | null>(null);
  const idleTimerRef = useRef<number | null>(null);
  const sparkleTimerRef = useRef<number | null>(null);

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

  // Reset idle 8s loop on any interaction, deferred via requestIdleCallback
  const bumpActivity = useCallback(() => {
    setRobotIdle(false);
    if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      setRobotIdle(true);
    }, 8000);
  }, []);

  // Lazy motion effects after first paint: cursor tracking, reduced-motion, visibility + viewport pause, 8s idle
  useEffect(() => {
    const mqReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mqDesktop = window.matchMedia("(min-width: 768px) and (pointer: fine)");
    setReducedMotion(mqReduced.matches);
    const onReducedChange = () => setReducedMotion(mqReduced.matches);
    mqReduced.addEventListener?.("change", onReducedChange);

    let rafId = 0;
    let nextPx = 0;
    let nextPy = 0;
    let pointerAttached = false;
    let observer: IntersectionObserver | null = null;
    let inView = true;
    let tabVisible = !document.hidden;

    const updatePause = () => setIsPaused(!tabVisible || !inView);
    const onVisibility = () => {
      tabVisible = !document.hidden;
      updatePause();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const onPointerMove = (e: PointerEvent) => {
      if (mqReduced.matches || !mqDesktop.matches || !stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1));
      nextPx = Math.round(nx * 40) / 10; // max 4px
      nextPy = Math.round(ny * 40) / 10;
      bumpActivity();
      if (!rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (stageRef.current) {
            stageRef.current.style.setProperty("--px", `${nextPx}px`);
            stageRef.current.style.setProperty("--py", `${nextPy}px`);
          }
        });
      }
    };

    const stageEl = stageRef.current;
    const startEffects = () => {
      if (stageEl) {
        stageEl.addEventListener("pointermove", onPointerMove, { passive: true });
        pointerAttached = true;
        if ("IntersectionObserver" in window) {
          observer = new IntersectionObserver(
            (entries) => {
              inView = entries[0]?.isIntersecting ?? true;
              updatePause();
            },
            { threshold: 0.05 }
          );
          observer.observe(stageEl);
        }
      }
      bumpActivity();
    };

    const hasRic = typeof window.requestIdleCallback === "function";
    const idleInitId = hasRic
      ? window.requestIdleCallback(startEffects, { timeout: 600 })
      : window.setTimeout(startEffects, 120);

    return () => {
      if (hasRic && typeof window.cancelIdleCallback === "function") {
        window.cancelIdleCallback(idleInitId);
      } else {
        window.clearTimeout(idleInitId);
      }
      mqReduced.removeEventListener?.("change", onReducedChange);
      document.removeEventListener("visibilitychange", onVisibility);
      if (pointerAttached && stageEl) {
        stageEl.removeEventListener("pointermove", onPointerMove);
      }
      observer?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
      if (idleTimerRef.current) window.clearTimeout(idleTimerRef.current);
      if (sweepTimerRef.current) window.clearTimeout(sweepTimerRef.current);
      if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
      if (sparkleTimerRef.current) window.clearTimeout(sparkleTimerRef.current);
    };
  }, [bumpActivity]);

  // Apply robot tilt and focus gaze toward form whenever focusKind or mode changes
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    if (focusKind === "text") {
      const towardFormTilt = mode === "signup" ? "4deg" : "-4deg";
      const towardFormX = mode === "signup" ? "3.5px" : "-3.5px";
      stage.style.setProperty("--tilt", towardFormTilt);
      stage.style.setProperty("--px", towardFormX);
      stage.style.setProperty("--py", "0.5px");
      stage.setAttribute("data-mascot-active", "true");
    } else {
      stage.style.setProperty("--tilt", "0deg");
      if (focusKind === "none") {
        stage.removeAttribute("data-mascot-active");
      } else {
        stage.setAttribute("data-mascot-active", "true");
      }
    }
  }, [focusKind, mode]);

  const triggerErrorReaction = useCallback(() => {
    setRobotMood("error");
    if (errorTimerRef.current) window.clearTimeout(errorTimerRef.current);
    errorTimerRef.current = window.setTimeout(() => {
      setRobotMood((prev) => (prev === "error" ? "neutral" : prev));
    }, 1100);
  }, []);

  const triggerSuccessBurst = useCallback(() => {
    setRobotMood("happy");
    if (reducedMotion) return;
    const base = Date.now();
    setSparkles(SPARKLE_VECTORS.map((v, i) => ({ id: base + i, ...v })));
    if (sparkleTimerRef.current) window.clearTimeout(sparkleTimerRef.current);
    sparkleTimerRef.current = window.setTimeout(() => {
      setSparkles([]);
    }, 700);
  }, [reducedMotion]);

  // Handle redirect-based OAuth return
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
        triggerErrorReaction();
      } finally {
        setCheckingRedirect(false);
      }
    })();
  }, [notConfigured, mode, signupType, loginUserType, nextParam, triggerErrorReaction]);

  // Auto-enter if already signed in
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
    if (target === mode) return;
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    cancelOAuth();
    setAuthError(null);
    setFocusKind("none");
    setRobotMood("neutral");
    bumpActivity();

    setSweepDir(target === "login" ? "to-login" : "to-signup");
    setSweeping(true);
    setMode(target);

    if (sweepTimerRef.current) window.clearTimeout(sweepTimerRef.current);
    sweepTimerRef.current = window.setTimeout(() => {
      setSweeping(false);
      setSweepDir("none");
    }, 460);

    const qs = new URLSearchParams(window.location.search);
    const search = qs.toString();
    window.history.replaceState(null, "", `/${target}${search ? `?${search}` : ""}`);
  }

  async function onLoginSubmit(values: LoginValues) {
    cancelOAuth();
    setAuthError(null);
    bumpActivity();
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
      triggerSuccessBurst();
      const { redirectTo } = await completeSignIn(cred.user, {
        requestedRole: requestedRoleForView(loginUserType),
        userType: loginUserType,
        loginView: loginUserType,
        next: nextParam,
      });
      await new Promise((r) => window.setTimeout(r, 220));
      window.location.assign(redirectTo);
    } catch (err) {
      activeSubmitRef.current = false;
      setAuthError(authErrorMessage(err));
      triggerErrorReaction();
    }
  }

  async function onSignupSubmit(values: SignupValues) {
    cancelOAuth();
    setAuthError(null);
    bumpActivity();
    activeSubmitRef.current = true;
    try {
      const checkRes = await fetch(`/api/users/check-username?username=${encodeURIComponent(values.username)}`);
      const checkJson = (await checkRes.json().catch(() => ({}))) as { available?: boolean; reason?: string };
      if (!checkRes.ok || !checkJson.available) {
        activeSubmitRef.current = false;
        signupForm.setError("username", { message: checkJson.reason || "That username is already taken. Choose another." });
        triggerErrorReaction();
        return;
      }

      const cred = await createUserWithEmailAndPassword(clientAuth(), values.email, values.password);
      await updateProfile(cred.user, { displayName: values.displayName });
      sendEmailVerification(cred.user).catch(() => {});
      triggerSuccessBurst();
      const { redirectTo } = await completeSignIn(cred.user, {
        requestedRole: requestedRoleForView(signupType),
        userType: signupType,
        loginView: signupType,
        displayName: values.displayName,
        username: values.username,
        next: nextParam,
      });
      await new Promise((r) => window.setTimeout(r, 220));
      window.location.assign(redirectTo);
    } catch (err) {
      activeSubmitRef.current = false;
      setAuthError(authErrorMessage(err));
      triggerErrorReaction();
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
    bumpActivity();
    setOauthLoading(provider);
    activeSubmitRef.current = true;
    try {
      const cred = await signInWithPopup(clientAuth(), buildOAuthProvider(provider));
      if (oauthRunRef.current !== runId) return;
      triggerSuccessBurst();
      const activeView = mode === "signup" ? signupType : loginUserType;
      const { redirectTo } = await completeSignIn(cred.user, {
        requestedRole: requestedRoleForView(activeView),
        userType: activeView,
        loginView: activeView,
        next: nextParam,
      });
      if (oauthRunRef.current !== runId) return;
      await new Promise((r) => window.setTimeout(r, 180));
      window.location.assign(redirectTo);
    } catch (err) {
      if (oauthRunRef.current !== runId) return;
      const code = (err as { code?: string })?.code;
      if (code === "auth/popup-blocked") {
        await startOAuthRedirect(provider).catch((re) => {
          activeSubmitRef.current = false;
          setAuthError(authErrorMessage(re));
          triggerErrorReaction();
        });
        return;
      }
      activeSubmitRef.current = false;
      setAuthError(authErrorMessage(err));
      triggerErrorReaction();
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
  const isLogin = mode === "login";

  const activePwVisible = isLogin ? showLoginPw : showSignupPw;
  const robotPrivacy: RobotPrivacy =
    focusKind === "password" ? (activePwVisible ? "peek" : "closed") : "open";
  const effectiveMood: RobotMood =
    robotMood === "neutral" && focusKind === "text" ? "attentive" : robotMood;

  const mobileBrandHeader = (
    <div className="md:hidden flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
      <Link href="/" className="inline-flex items-center gap-2">
        <div className="w-7 h-7 rounded-lg bg-white border border-slate-200 p-1">
          <Image src="/logos/ih_logo.png" alt="HACKSYRA" width={24} height={24} className="w-full h-full object-contain" />
        </div>
        <span className="font-display font-bold text-base text-[#0B1B3A]">
          HACK<span className="text-[#1065D9]">SYRA</span>
        </span>
      </Link>
      <span className="text-[11px] font-bold text-[#1065D9] bg-[#F8FBFF] border border-[#A4B7D5]/60 px-2.5 py-1 rounded-full">
        Innovation Hacks
      </span>
    </div>
  );

  const errorBanner = authError ? (
    <div role="alert" aria-live="polite" className="auth-error-bubble !flex !w-full">
      <AlertCircle size={15} className="text-[#1065D9] shrink-0" />
      <span>{authError}</span>
    </div>
  ) : null;

  const renderOAuth = (labelPrefix: string) => (
    <div className="space-y-1.5 auth-stagger" style={{ "--stagger": 1 } as React.CSSProperties}>
      <div className={`grid gap-2.5 ${publicEnv.githubAuthEnabled ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
        <button
          type="button"
          onClick={() => handleOAuth("google")}
          disabled={oauthBusy}
          className="auth-oauth-btn"
        >
          {oauthLoading === "google" ? <Loader2 size={15} className="animate-spin text-[#1065D9]" /> : <GoogleIcon />}
          <span>{labelPrefix} with Google</span>
        </button>
        {publicEnv.githubAuthEnabled && (
          <button
            type="button"
            onClick={() => handleOAuth("github")}
            disabled={oauthBusy}
            className="auth-oauth-btn"
          >
            {oauthLoading === "github" ? <Loader2 size={15} className="animate-spin text-[#1065D9]" /> : <GithubIcon />}
            <span>{labelPrefix} with GitHub</span>
          </button>
        )}
      </div>
      {oauthLoading && (
        <div className="flex items-center justify-between gap-2 px-1 text-[11px] text-slate-500">
          <span>Complete sign-in in the {oauthLoading === "google" ? "Google" : "GitHub"} popup...</span>
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void startOAuthRedirect(oauthLoading as "google" | "github")}
              className="font-semibold text-[#1065D9] hover:underline"
            >
              Use redirect
            </button>
            <button type="button" onClick={cancelOAuth} className="font-semibold text-slate-600 hover:underline">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const renderModeSwitcher = (current: "login" | "signup") => (
    <div className="auth-mode-pill">
      <button
        type="button"
        data-active={current === "login" ? "true" : "false"}
        onClick={() => flipTo("login")}
        className="auth-mode-btn"
      >
        Log in
      </button>
      <button
        type="button"
        data-active={current === "signup" ? "true" : "false"}
        onClick={() => flipTo("signup")}
        className="auth-mode-btn"
      >
        Register
      </button>
    </div>
  );

  const renderRoleChooser = (selected: AuthViewType, onSelect: (v: AuthViewType) => void) => (
    <div
      className="auth-role-dock auth-stagger"
      style={{ "--stagger": 0 } as React.CSSProperties}
    >
      {ROLE_CHOICES.map((opt) => {
        const active = selected === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            data-active={active ? "true" : "false"}
            onClick={() => {
              onSelect(opt.id);
              bumpActivity();
            }}
            className="auth-role-btn"
          >
            <opt.icon size={15} className={active ? "text-[#1065D9]" : "text-slate-500"} />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );

  const loginRoleLabel = ROLE_CHOICES.find((r) => r.id === loginUserType)?.label ?? "Student";
  const signupRoleLabel = ROLE_CHOICES.find((r) => r.id === signupType)?.label ?? "Student";

  return (
    <div
      ref={stageRef}
      className="auth-stage"
      data-cta-hot={ctaHot ? "true" : "false"}
      data-paused={isPaused ? "true" : "false"}
    >
      <div className="auth-card-shell">
        <div
          className="auth-card"
          data-mode={mode}
          data-sweeping={sweeping ? "true" : "false"}
          data-sweep-dir={sweepDir}
        >
          {/* Skewed diagonal sweep beam */}
          <div aria-hidden="true" className="auth-sweep-blade" />

          {/* Blue panel: left on Sign Up, mirrored right on Login */}
          <div className="auth-panel-slot">
            <AuthStatsPanel
              mode={mode}
              robotMood={effectiveMood}
              robotPrivacy={robotPrivacy}
              robotIdle={robotIdle}
            />
          </div>

          {/* Form panel: right on Sign Up, mirrored left on Login */}
          <div className="auth-form-slot p-6 sm:p-9 lg:p-10 flex flex-col justify-center">
            {mobileBrandHeader}

            <div className="auth-form-stage">
              {/* ───────────────── SIGN UP PANE ───────────────── */}
              <section
                aria-hidden={isLogin ? true : undefined}
                inert={isLogin ? true : undefined}
                data-state={isLogin ? "inactive" : "active"}
                className="auth-form-pane flex flex-col justify-center"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0B1B3A] tracking-tight">
                      Create your account
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-600 mt-1">
                      Join as a Student, Organizer, or Judge — unlock your HACKSYRA workspace.
                    </p>
                  </div>
                  {renderModeSwitcher("signup")}
                </div>

                {renderRoleChooser(signupType, setSignupType)}

                <div className="space-y-3.5">
                  {renderOAuth("Sign up")}

                  <div className="flex items-center gap-3 py-0.5">
                    <div className="flex-1 border-t border-slate-200" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      or with email
                    </span>
                    <div className="flex-1 border-t border-slate-200" />
                  </div>

                  {!isLogin && errorBanner}

                  <form
                    onSubmit={signupForm.handleSubmit(onSignupSubmit, triggerErrorReaction)}
                    className="space-y-3.5"
                    noValidate
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <AuthFloatingInput
                        label="Full Name"
                        autoComplete="name"
                        placeholder="Priya Nair"
                        required
                        stagger={2}
                        icon={<UserIcon size={16} />}
                        error={signupForm.formState.errors.displayName?.message}
                        onFocus={() => {
                          setFocusKind("text");
                          bumpActivity();
                        }}
                        onBoxBlur={() => setFocusKind("none")}
                        {...signupForm.register("displayName")}
                      />

                      <div>
                        <AuthFloatingInput
                          label="Unique Username"
                          autoComplete="username"
                          placeholder="@priya_dev"
                          required
                          stagger={3}
                          icon={<AtSign size={16} />}
                          error={signupForm.formState.errors.username?.message}
                          rightAdornment={
                            usernameStatus === "available" ? (
                              <CheckCircle2 size={16} className="text-[#1065D9]" />
                            ) : undefined
                          }
                          onFocus={() => {
                            setFocusKind("text");
                            bumpActivity();
                          }}
                          onBoxBlur={() => setFocusKind("none")}
                          {...signupForm.register("username")}
                        />
                        {usernameHint && !signupForm.formState.errors.username?.message && (
                          <p
                            className={`text-[11px] font-bold mt-1 ${
                              usernameStatus === "available"
                                ? "text-[#1065D9]"
                                : usernameStatus === "taken"
                                  ? "text-[#1252B3]"
                                  : "text-slate-500"
                            }`}
                          >
                            {usernameHint}
                          </p>
                        )}
                      </div>
                    </div>

                    <AuthFloatingInput
                      label="Email"
                      type="email"
                      autoComplete="email"
                      placeholder="priya@example.com"
                      required
                      stagger={4}
                      icon={<Mail size={16} />}
                      error={signupForm.formState.errors.email?.message}
                      onFocus={() => {
                        setFocusKind("text");
                        bumpActivity();
                      }}
                      onBoxBlur={() => setFocusKind("none")}
                      {...signupForm.register("email")}
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <AuthFloatingInput
                        label="Password"
                        type={showSignupPw ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="Min 8 chars"
                        required
                        stagger={5}
                        icon={<Lock size={16} />}
                        error={signupForm.formState.errors.password?.message}
                        rightAdornment={
                          <button
                            type="button"
                            onClick={() => {
                              setShowSignupPw((v) => !v);
                              bumpActivity();
                            }}
                            aria-label={showSignupPw ? "Hide password" : "Show password"}
                            className="text-slate-400 hover:text-[#1065D9] p-1"
                          >
                            {showSignupPw ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        }
                        onFocus={() => {
                          setFocusKind("password");
                          bumpActivity();
                        }}
                        onBoxBlur={() => setFocusKind("none")}
                        {...signupForm.register("password")}
                      />

                      <AuthFloatingInput
                        label="Confirm Password"
                        type={showSignupPw ? "text" : "password"}
                        autoComplete="new-password"
                        placeholder="Repeat password"
                        required
                        stagger={6}
                        icon={<Lock size={16} />}
                        error={signupForm.formState.errors.confirmPassword?.message}
                        onFocus={() => {
                          setFocusKind("password");
                          bumpActivity();
                        }}
                        onBoxBlur={() => setFocusKind("none")}
                        {...signupForm.register("confirmPassword")}
                      />
                    </div>

                    <PasswordStrength password={signupForm.watch("password") || ""} />

                    <div className="auth-stagger" style={{ "--stagger": 6 } as React.CSSProperties}>
                      <label className="flex items-start gap-2.5 text-xs text-slate-600 cursor-pointer pt-0.5">
                        <input
                          type="checkbox"
                          className="mt-0.5 w-4 h-4 rounded accent-[#1065D9]"
                          {...signupForm.register("terms")}
                        />
                        <span>
                          I agree to the{" "}
                          <Link href="/terms" className="text-[#1065D9] font-semibold hover:underline">
                            Terms of Service
                          </Link>{" "}
                          and{" "}
                          <Link href="/privacy" className="text-[#1065D9] font-semibold hover:underline">
                            Privacy Policy
                          </Link>
                          .
                        </span>
                      </label>
                      {signupForm.formState.errors.terms?.message && (
                        <div role="alert" aria-live="polite" className="auth-error-bubble">
                          <AlertCircle size={13} className="text-[#1065D9] shrink-0" />
                          <span>{signupForm.formState.errors.terms.message}</span>
                        </div>
                      )}
                    </div>

                    <div className="relative auth-stagger" style={{ "--stagger": 7 } as React.CSSProperties}>
                      <button
                        type="submit"
                        disabled={formBusy}
                        onMouseEnter={() => setCtaHot(true)}
                        onMouseLeave={() => setCtaHot(false)}
                        onFocus={() => setCtaHot(true)}
                        onBlur={() => setCtaHot(false)}
                        className="auth-submit-btn"
                      >
                        {signupForm.formState.isSubmitting ? (
                          <Loader2 size={17} className="animate-spin" />
                        ) : (
                          <>
                            <span>Create {signupRoleLabel} Account</span>
                            <ArrowRight size={16} />
                          </>
                        )}
                      </button>
                      {!isLogin && sparkles.length > 0 && (
                        <div aria-hidden="true" className="auth-sparkle-layer">
                          {sparkles.map((s) => (
                            <span
                              key={s.id}
                              className="auth-sparkle-dot"
                              style={{ "--sx": s.sx, "--sy": s.sy, backgroundColor: s.color } as React.CSSProperties}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </form>

                  <p className="text-center text-xs sm:text-sm text-slate-600 pt-2 border-t border-slate-100">
                    Already have an account?{" "}
                    <button
                      type="button"
                      onClick={() => flipTo("login")}
                      className="font-bold text-[#1065D9] hover:underline"
                    >
                      Log in
                    </button>
                  </p>
                </div>
              </section>

              {/* ───────────────── LOG IN PANE ───────────────── */}
              <section
                aria-hidden={!isLogin ? true : undefined}
                inert={!isLogin ? true : undefined}
                data-state={isLogin ? "active" : "inactive"}
                className="auth-form-pane flex flex-col justify-center"
              >
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <h1 className="font-display font-bold text-2xl sm:text-3xl text-[#0B1B3A] tracking-tight">
                      Log in to HACKSYRA
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-600 mt-1">
                      Select Student, Organizer, or Judge view — admin emails enter the Admin Panel directly.
                    </p>
                  </div>
                  {renderModeSwitcher("login")}
                </div>

                {renderRoleChooser(loginUserType, setLoginUserType)}

                <div className="space-y-4">
                  {renderOAuth("Continue")}

                  <div className="flex items-center gap-3 py-0.5">
                    <div className="flex-1 border-t border-slate-200" />
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      or with email
                    </span>
                    <div className="flex-1 border-t border-slate-200" />
                  </div>

                  {isLogin && errorBanner}

                  <form
                    onSubmit={loginForm.handleSubmit(onLoginSubmit, triggerErrorReaction)}
                    className="space-y-4"
                    noValidate
                  >
                    <AuthFloatingInput
                      label="Email or HACKSYRA Username"
                      type="text"
                      autoComplete="username"
                      placeholder="you@example.com or @username"
                      required
                      stagger={2}
                      icon={<Mail size={16} />}
                      error={loginForm.formState.errors.email?.message}
                      onFocus={() => {
                        setFocusKind("text");
                        bumpActivity();
                      }}
                      onBoxBlur={() => setFocusKind("none")}
                      {...loginForm.register("email")}
                    />

                    <div className="space-y-1.5 auth-stagger" style={{ "--stagger": 3 } as React.CSSProperties}>
                      <div className="flex justify-end">
                        <Link href="/forgot-password" className="text-xs font-semibold text-[#1065D9] hover:underline">
                          Forgot password?
                        </Link>
                      </div>
                      <AuthFloatingInput
                        label="Password"
                        type={showLoginPw ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Enter your password"
                        required
                        stagger={3}
                        icon={<Lock size={16} />}
                        error={loginForm.formState.errors.password?.message}
                        rightAdornment={
                          <button
                            type="button"
                            onClick={() => {
                              setShowLoginPw((v) => !v);
                              bumpActivity();
                            }}
                            aria-label={showLoginPw ? "Hide password" : "Show password"}
                            className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-[#1065D9]"
                          >
                            {showLoginPw ? <EyeOff size={16} /> : <Eye size={16} />}
                          </button>
                        }
                        onFocus={() => {
                          setFocusKind("password");
                          bumpActivity();
                        }}
                        onBoxBlur={() => setFocusKind("none")}
                        {...loginForm.register("password")}
                      />
                    </div>

                    <div className="relative auth-stagger" style={{ "--stagger": 4 } as React.CSSProperties}>
                      <button
                        type="submit"
                        disabled={formBusy}
                        onMouseEnter={() => setCtaHot(true)}
                        onMouseLeave={() => setCtaHot(false)}
                        onFocus={() => setCtaHot(true)}
                        onBlur={() => setCtaHot(false)}
                        className="auth-submit-btn"
                      >
                        {loginForm.formState.isSubmitting || autoRedirecting ? (
                          <>
                            <Loader2 size={17} className="animate-spin" />
                            <span>{autoRedirecting ? "Entering workspace..." : "Signing in..."}</span>
                          </>
                        ) : (
                          <>
                            <span>Log in as {loginRoleLabel}</span>
                            <ArrowRight size={16} />
                          </>
                        )}
                      </button>
                      {isLogin && sparkles.length > 0 && (
                        <div aria-hidden="true" className="auth-sparkle-layer">
                          {sparkles.map((s) => (
                            <span
                              key={s.id}
                              className="auth-sparkle-dot"
                              style={{ "--sx": s.sx, "--sy": s.sy, backgroundColor: s.color } as React.CSSProperties}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </form>

                  <p className="text-center text-xs sm:text-sm text-slate-600 pt-2 border-t border-slate-100">
                    New to HACKSYRA?{" "}
                    <button
                      type="button"
                      onClick={() => flipTo("signup")}
                      className="font-bold text-[#1065D9] hover:underline"
                    >
                      Sign up
                    </button>
                  </p>
                </div>
              </section>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
