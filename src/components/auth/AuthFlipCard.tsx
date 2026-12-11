"use client";

import "./auth-motion.css";
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import Link from "next/link";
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
  ArrowRight,
  Trophy,
  GraduationCap,
  Gavel,
  Mail,
  Lock,
  User as UserIcon,
  AtSign,
  Loader2,
  Sun,
  Moon,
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
type AnimPhase = "load-enter" | "switching" | "settled";

const ROLE_CHOICES: { id: AuthViewType; label: string; icon: typeof GraduationCap }[] = [
  { id: "student", label: "Student", icon: GraduationCap },
  { id: "organizer", label: "Organizer", icon: Trophy },
  { id: "judge", label: "Judge", icon: Gavel },
];

function requestedRoleForView(view: AuthViewType): "participant" | "organizer" | "judge" {
  if (view === "organizer") return "organizer";
  if (view === "judge") return "judge";
  return "participant";
}

function GoogleIcon() {
  return (
    <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
    </svg>
  );
}

function GithubIcon() {
  return (
    <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.57.1.78-.25.78-.55v-2.1c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.23-1.28-5.23-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.18 1.18.92-.26 1.91-.39 2.89-.39.98 0 1.97.13 2.89.39 2.21-1.49 3.18-1.18 3.18-1.18.63 1.58.23 2.75.11 3.04.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.66.79.55C20.21 21.39 23.5 17.08 23.5 12 23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

type UnderlineFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "size"> & {
  label: string;
  icon: ReactNode;
  extraRight?: ReactNode;
  error?: string;
  onGroupBlur?: () => void;
};

const UnderlineInput = forwardRef<HTMLInputElement, UnderlineFieldProps>(function UnderlineInput(
  { label, icon, extraRight, error, onGroupBlur, id: propId, className = "", ...rest },
  ref
) {
  const autoId = useId();
  const id = propId || autoId;

  return (
    <div>
      <div
        className="auth-underline-group"
        onBlurCapture={(e) => {
          if (onGroupBlur && !e.currentTarget.contains(e.relatedTarget as Node)) {
            onGroupBlur();
          }
        }}
      >
        <input
          ref={ref}
          id={id}
          placeholder=" "
          aria-invalid={error ? true : undefined}
          className={`auth-underline-input ${extraRight ? "has-two-right" : ""} ${className}`}
          {...rest}
        />
        <label htmlFor={id} className="auth-underline-label">
          {label}
        </label>
        {extraRight && (
          <div className="absolute right-7 top-1/2 -translate-y-1/2 flex items-center">{extraRight}</div>
        )}
        <span className="auth-underline-icon" aria-hidden="true">
          {icon}
        </span>
      </div>
      {error && (
        <p role="alert" aria-live="polite" className="text-[11px] font-semibold text-rose-500 mt-1">
          {error}
        </p>
      )}
    </div>
  );
});

export function AuthFlipCard({ initialMode }: { initialMode: "login" | "signup" }) {
  const params = useSearchParams();
  const { firebaseUser, role: currentRole, loading, notConfigured } = useAuth();

  const nextParam = params.get("next");
  const urlRole: AuthViewType = params.get("role") === "judge" ? "judge" : "student";

  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [phase, setPhase] = useState<AnimPhase>("load-enter");
  const [exitingMode, setExitingMode] = useState<"login" | "signup" | null>(null);
  const [sweepState, setSweepState] = useState<"idle" | "to-login" | "to-signup">("idle");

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

  const [focusKind, setFocusKind] = useState<"none" | "password">("none");
  const [robotMood, setRobotMood] = useState<RobotMood>("neutral");

  const rootRef = useRef<HTMLDivElement>(null);
  const activeSubmitRef = useRef(false);
  const triedAutoRef = useRef(false);
  const triedRedirectRef = useRef(false);
  const oauthRunRef = useRef(0);
  const phaseTimerRef = useRef<number | null>(null);
  const moodTimerRef = useRef<number | null>(null);

  const loginForm = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const signupForm = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { displayName: "", username: "", email: "", password: "", confirmPassword: "" },
  });

  // Settle initial load entrance animation
  useEffect(() => {
    const speedRaw = rootRef.current ? getComputedStyle(rootRef.current).getPropertyValue("--speed") : "1";
    const speed = Number.parseFloat(speedRaw) || 1;
    const t = window.setTimeout(() => setPhase("settled"), Math.round(1600 * speed));
    return () => window.clearTimeout(t);
  }, []);

  // Cursor eye tracking (desktop mouse only; disabled on touch devices and reduced motion)
  useEffect(() => {
    const mqReduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const mqMouse = window.matchMedia("(hover: hover) and (pointer: fine)");
    let raf = 0;
    let px = 0;
    let py = 0;

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch" || !mqMouse.matches || mqReduced.matches || !rootRef.current) return;
      const rect = rootRef.current.getBoundingClientRect();
      const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1));
      px = Math.round(nx * 40) / 10;
      py = Math.round(ny * 40) / 10;
      if (!raf) {
        raf = window.requestAnimationFrame(() => {
          raf = 0;
          if (rootRef.current) {
            rootRef.current.style.setProperty("--px", `${px}px`);
            rootRef.current.style.setProperty("--py", `${py}px`);
          }
        });
      }
    };

    const el = rootRef.current;
    el?.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      el?.removeEventListener("pointermove", onPointerMove);
      if (raf) window.cancelAnimationFrame(raf);
      if (phaseTimerRef.current) window.clearTimeout(phaseTimerRef.current);
      if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    };
  }, []);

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
          setUsernameHint(`@${clean} is available`);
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

  const triggerErrorReaction = useCallback(() => {
    setRobotMood("error");
    if (moodTimerRef.current) window.clearTimeout(moodTimerRef.current);
    moodTimerRef.current = window.setTimeout(() => setRobotMood("neutral"), 1000);
  }, []);

  // OAuth redirect return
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
          const activeView: AuthViewType = reqMode === "signup" ? saved.signupType ?? signupType : saved.loginUserType ?? loginUserType;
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

  // Existing session check
  useEffect(() => {
    if (loading || checkingRedirect || !firebaseUser || activeSubmitRef.current || triedAutoRef.current) return;
    triedAutoRef.current = true;
    setAutoRedirecting(true);

    (async () => {
      try {
        const sessRes = await fetch("/api/auth/session", { credentials: "same-origin" });
        const sess = (await sessRes.json().catch(() => ({}))) as { authenticated?: boolean; role?: string };
        if (sess.authenticated) {
          const resolvedRole = normalizeRole(sess.role ?? currentRole);
          const safeNextForRole =
            resolvedRole === "participant" && nextParam?.startsWith("/organizer") ? null : nextParam;
          const dest = resolvePostSignInPath(resolvedRole, safeNextForRole, false);
          window.location.assign(dest);
          return;
        }
        const safeNextForView =
          loginUserType === "student" && nextParam?.startsWith("/organizer") ? null : nextParam;
        const { redirectTo } = await completeSignIn(firebaseUser, {
          loginView: loginUserType,
          next: safeNextForView,
        });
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

  function clearWillChange(el: HTMLElement) {
    el.style.willChange = "auto";
  }

  const isSwitching = phase === "switching";

  function flipTo(target: "login" | "signup") {
    if (target === mode || isSwitching) return;
    if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    cancelOAuth();
    setAuthError(null);
    setFocusKind("none");
    setRobotMood("neutral");

    const speedRaw = rootRef.current ? getComputedStyle(rootRef.current).getPropertyValue("--speed") : "1";
    const speed = Number.parseFloat(speedRaw) || 1;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const totalMs = reduced ? 220 : isMobile ? Math.round(700 * speed) : Math.round(2750 * speed);

    setExitingMode(mode);
    setMode(target);
    setPhase("switching");
    setSweepState(target === "login" ? "to-login" : "to-signup");

    if (phaseTimerRef.current) window.clearTimeout(phaseTimerRef.current);
    phaseTimerRef.current = window.setTimeout(() => {
      setExitingMode(null);
      setSweepState("idle");
      setPhase("settled");
    }, totalMs);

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
      setRobotMood("happy");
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
      triggerErrorReaction();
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
        triggerErrorReaction();
        return;
      }

      const cred = await createUserWithEmailAndPassword(clientAuth(), values.email, values.password);
      await updateProfile(cred.user, { displayName: values.displayName });
      sendEmailVerification(cred.user).catch(() => {});
      setRobotMood("happy");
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
    setOauthLoading(provider);
    activeSubmitRef.current = true;
    try {
      const cred = await signInWithPopup(clientAuth(), buildOAuthProvider(provider));
      if (oauthRunRef.current !== runId) return;
      setRobotMood("happy");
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
      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xl max-w-xl mx-auto">
        <NotConfigured
          service="Firebase Authentication"
          hint="Configure NEXT_PUBLIC_FIREBASE_* in .env.local or enable NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true and run npm run emulators."
        />
      </div>
    );
  }

  const formBusy = loginForm.formState.isSubmitting || signupForm.formState.isSubmitting || autoRedirecting || isSwitching;
  const oauthBusy = formBusy || !!oauthLoading;
  const isLogin = mode === "login";

  const activePwVisible = isLogin ? showLoginPw : showSignupPw;
  const robotPrivacy: RobotPrivacy = focusKind === "password" ? (activePwVisible ? "peek" : "closed") : "open";

  function paneMotion(side: "login" | "signup", isPanel: boolean) {
    const isActive = mode === side;
    const isExit = exitingMode === side && phase === "switching";
    const visible = isActive || isExit;
    const enterDelayBase = phase === "load-enter" ? "0.2s" : "2s";
    const enterDirClass = isPanel
      ? side === "signup"
        ? "auth-item-enter-left"
        : "auth-item-enter-right"
      : side === "signup"
        ? "auth-item-enter-right"
        : "auth-item-enter-left";

    const itemClass = isExit ? "auth-item-exit" : isActive && phase !== "settled" ? enterDirClass : "";
    return {
      visible,
      isActive,
      animClass: phase !== "settled" ? "auth-pane-anim" : "",
      itemClass,
      enterDelayBase,
    };
  }

  const loginPanel = paneMotion("login", true);
  const signupPanel = paneMotion("signup", true);
  const loginFormMotion = paneMotion("login", false);
  const signupFormMotion = paneMotion("signup", false);

  const itemStyle = (idx: number, totalCount: number, enterDelayBase: string): CSSProperties => {
    const step = totalCount > 6 ? `${(0.6 / totalCount).toFixed(4)}s` : "0.1s";
    return {
      "--i": idx,
      "--step": step,
      "--enter-delay-base": enterDelayBase,
    } as CSSProperties;
  };

  const renderRoleTabs = (selected: AuthViewType, onSelect: (v: AuthViewType) => void, disabled: boolean) => (
    <div className="auth-role-tabs">
      {ROLE_CHOICES.map((opt) => {
        const active = selected === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            data-active={active ? "true" : "false"}
            onClick={() => onSelect(opt.id)}
            className="auth-role-tab"
          >
            <opt.icon size={16} />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );

  const renderOAuth = (labelPrefix: string, disabled: boolean) => (
    <div className="space-y-1.5">
      <div className={`grid gap-2 ${publicEnv.githubAuthEnabled ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1"}`}>
        <button type="button" onClick={() => handleOAuth("google")} disabled={oauthBusy || disabled} className="auth-oauth-link">
          {oauthLoading === "google" ? <Loader2 size={14} className="animate-spin text-[var(--accent)]" /> : <GoogleIcon />}
          <span>{labelPrefix} with Google</span>
        </button>
        {publicEnv.githubAuthEnabled && (
          <button type="button" onClick={() => handleOAuth("github")} disabled={oauthBusy || disabled} className="auth-oauth-link">
            {oauthLoading === "github" ? <Loader2 size={14} className="animate-spin text-[var(--accent)]" /> : <GithubIcon />}
            <span>{labelPrefix} with GitHub</span>
          </button>
        )}
      </div>
      {oauthLoading && (
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--muted)]">
          <span>Complete sign-in in popup...</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void startOAuthRedirect(oauthLoading as "google" | "github")}
              className="font-semibold text-[var(--accent)] hover:underline"
            >
              Use redirect
            </button>
            <button type="button" onClick={cancelOAuth} className="font-semibold hover:underline">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div ref={rootRef} className="auth-root" data-theme={theme}>
      {/* Floating Light / Dark theme toggle top-right (sits in white form header on mobile to avoid overlapping top banner orb) */}
      <button
        type="button"
        onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
        aria-label={`Switch to ${theme === "light" ? "dark" : "light"} theme`}
        className="absolute top-[154px] right-4 md:fixed md:top-4 md:right-5 z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border border-[var(--line)] bg-[var(--card)] text-[var(--text)] shadow-sm hover:border-[var(--accent)] transition-colors"
      >
        {theme === "light" ? <Moon size={13} className="text-[var(--accent)]" /> : <Sun size={13} className="text-[var(--accent)]" />}
        <span>{theme === "light" ? "Dark Neon" : "Light Blue"}</span>
      </button>

      <div className="auth-card" data-mode={mode} data-sweep={sweepState}>
        {/* Twin 2px accent line layer + single clip-path diagonal sweep panel */}
        <div aria-hidden="true" className="auth-panel-edge" />
        <div aria-hidden="true" className="auth-panel-fill" />

        <div className="auth-content-grid">
          {/* Colored Panel Content — Signup Side (LEFT) */}
          <aside
            aria-hidden={!signupPanel.isActive ? true : undefined}
            className={`auth-panel-pane ${signupPanel.animClass} ${!signupPanel.visible ? "auth-pane-hidden" : ""}`}
            data-side="signup"
          >
            <AuthStatsPanel
              side="signup"
              itemClass={signupPanel.itemClass}
              enterDelayBase={signupPanel.enterDelayBase}
              robotMood={robotMood}
              robotPrivacy={robotPrivacy}
              onItemEnd={clearWillChange}
            />
          </aside>

          {/* Colored Panel Content — Login Side (RIGHT) */}
          <aside
            aria-hidden={!loginPanel.isActive ? true : undefined}
            className={`auth-panel-pane ${loginPanel.animClass} ${!loginPanel.visible ? "auth-pane-hidden" : ""}`}
            data-side="login"
          >
            <AuthStatsPanel
              side="login"
              itemClass={loginPanel.itemClass}
              enterDelayBase={loginPanel.enterDelayBase}
              robotMood={robotMood}
              robotPrivacy={robotPrivacy}
              onItemEnd={clearWillChange}
            />
          </aside>

          {/* ───────────────── LOGIN FORM (LEFT) ───────────────── */}
          <section
            aria-hidden={!loginFormMotion.isActive ? true : undefined}
            inert={!loginFormMotion.isActive ? true : undefined}
            data-side="login"
            className={`auth-form-pane ${loginFormMotion.animClass} ${!loginFormMotion.visible ? "auth-pane-hidden" : ""}`}
          >
            <form
              onSubmit={loginForm.handleSubmit(onLoginSubmit, triggerErrorReaction)}
              onInvalid={triggerErrorReaction}
              className="w-full max-w-[490px] space-y-4"
            >
              {/* Item 0: Uppercase 700 Title + Auth Error */}
              <div
                className={`auth-item ${loginFormMotion.itemClass}`}
                style={itemStyle(0, 7, loginFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <h1 className="font-bold text-3xl lg:text-[34px] uppercase tracking-tight text-[var(--text)]">
                  WELCOME BACK!
                </h1>
                <p className="text-sm text-[var(--muted)] mt-1">
                  Log in as Student, Organizer, or Judge — admins enter the Admin Panel directly.
                </p>
                {isLogin && authError && (
                  <p role="alert" aria-live="polite" className="text-xs font-semibold text-[var(--accent)] mt-2">
                    {authError}
                  </p>
                )}
              </div>

              {/* Item 1: Role tabs */}
              <div
                className={`auth-item ${loginFormMotion.itemClass}`}
                style={itemStyle(1, 7, loginFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                {renderRoleTabs(loginUserType, setLoginUserType, !loginFormMotion.isActive)}
              </div>

              {/* Item 2: OAuth */}
              <div
                className={`auth-item ${loginFormMotion.itemClass}`}
                style={itemStyle(2, 7, loginFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                {renderOAuth("Continue", !loginFormMotion.isActive)}
                <div className="flex items-center gap-3 pt-2.5">
                  <div className="flex-1 border-t border-[var(--line)]/60" />
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    or with email
                  </span>
                  <div className="flex-1 border-t border-[var(--line)]/60" />
                </div>
              </div>

              {/* Item 3: Email / Username */}
              <div
                className={`auth-item ${loginFormMotion.itemClass}`}
                style={itemStyle(3, 7, loginFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <UnderlineInput
                  label="Email or Username"
                  type="text"
                  autoComplete="username"
                  required
                  disabled={!loginFormMotion.isActive}
                  icon={<UserIcon size={18} />}
                  error={loginForm.formState.errors.email?.message}
                  {...loginForm.register("email")}
                />
              </div>

              {/* Item 4: Password + Forgot password */}
              <div
                className={`auth-item ${loginFormMotion.itemClass} space-y-1`}
                style={itemStyle(4, 7, loginFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <UnderlineInput
                  label="Password"
                  type={showLoginPw ? "text" : "password"}
                  autoComplete="current-password"
                  required
                  disabled={!loginFormMotion.isActive}
                  icon={<Lock size={18} />}
                  error={loginForm.formState.errors.password?.message}
                  extraRight={
                    <button
                      type="button"
                      tabIndex={loginFormMotion.isActive ? 0 : -1}
                      onClick={() => setShowLoginPw((v) => !v)}
                      aria-label={showLoginPw ? "Hide password" : "Show password"}
                      className="text-[var(--muted)] hover:text-[var(--accent)] p-1"
                    >
                      {showLoginPw ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  }
                  onFocus={() => setFocusKind("password")}
                  onGroupBlur={() => setFocusKind("none")}
                  {...loginForm.register("password")}
                />
                <div className="flex justify-end pt-1">
                  <Link
                    href="/forgot-password"
                    tabIndex={loginFormMotion.isActive ? 0 : -1}
                    className="text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
              </div>

              {/* Item 5: Glossy Pill Submit */}
              <div
                className={`auth-item ${loginFormMotion.itemClass} pt-1`}
                style={itemStyle(5, 7, loginFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <button type="submit" disabled={formBusy || !loginFormMotion.isActive} className="auth-pill-btn">
                  {loginForm.formState.isSubmitting || autoRedirecting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>{autoRedirecting ? "Entering..." : "Logging in..."}</span>
                    </>
                  ) : (
                    <>
                      <span>Log in as {ROLE_CHOICES.find((r) => r.id === loginUserType)?.label ?? "Student"}</span>
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </div>

              {/* Item 6: Switch to Signup */}
              <p
                className={`auth-item ${loginFormMotion.itemClass} text-center text-sm text-[var(--muted)] pt-1`}
                style={itemStyle(6, 7, loginFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                Don&apos;t have an account?{" "}
                <button
                  type="button"
                  disabled={isSwitching || !loginFormMotion.isActive}
                  onClick={() => flipTo("signup")}
                  className="font-bold text-[var(--accent)] hover:underline disabled:opacity-50"
                >
                  Sign Up
                </button>
              </p>
            </form>
          </section>

          {/* ───────────────── SIGNUP FORM (RIGHT) ───────────────── */}
          <section
            aria-hidden={!signupFormMotion.isActive ? true : undefined}
            inert={!signupFormMotion.isActive ? true : undefined}
            data-side="signup"
            className={`auth-form-pane ${signupFormMotion.animClass} ${!signupFormMotion.visible ? "auth-pane-hidden" : ""}`}
          >
            <form
              onSubmit={signupForm.handleSubmit(onSignupSubmit, triggerErrorReaction)}
              onInvalid={triggerErrorReaction}
              className="w-full max-w-[500px] space-y-4"
            >
              {/* Item 0: Uppercase 700 Title + Auth Error */}
              <div
                className={`auth-item ${signupFormMotion.itemClass}`}
                style={itemStyle(0, 8, signupFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <h1 className="font-bold text-3xl lg:text-[34px] uppercase tracking-tight text-[var(--text)]">
                  SIGN UP
                </h1>
                <p className="text-sm text-[var(--muted)] mt-1">
                  Create a Student, Organizer, or Judge account to get started.
                </p>
                {!isLogin && authError && (
                  <p role="alert" aria-live="polite" className="text-xs font-semibold text-[var(--accent)] mt-1.5">
                    {authError}
                  </p>
                )}
              </div>

              {/* Item 1: Role tabs */}
              <div
                className={`auth-item ${signupFormMotion.itemClass}`}
                style={itemStyle(1, 8, signupFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                {renderRoleTabs(signupType, setSignupType, !signupFormMotion.isActive)}
              </div>

              {/* Item 2: OAuth */}
              <div
                className={`auth-item ${signupFormMotion.itemClass}`}
                style={itemStyle(2, 8, signupFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                {renderOAuth("Sign up", !signupFormMotion.isActive)}
              </div>

              {/* Item 3: Full Name + Username Row */}
              <div
                className={`auth-item ${signupFormMotion.itemClass} grid grid-cols-1 sm:grid-cols-2 gap-4`}
                style={itemStyle(3, 8, signupFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <UnderlineInput
                  label="Full Name"
                  autoComplete="name"
                  required
                  disabled={!signupFormMotion.isActive}
                  icon={<UserIcon size={18} />}
                  error={signupForm.formState.errors.displayName?.message}
                  {...signupForm.register("displayName")}
                />
                <div>
                  <UnderlineInput
                    label="Username"
                    autoComplete="username"
                    required
                    disabled={!signupFormMotion.isActive}
                    icon={<AtSign size={18} />}
                    error={signupForm.formState.errors.username?.message}
                    {...signupForm.register("username")}
                  />
                  {usernameHint && !signupForm.formState.errors.username?.message && (
                    <p
                      className={`text-xs font-semibold mt-1 ${
                        usernameStatus === "available" ? "text-[var(--accent)]" : "text-[var(--muted)]"
                      }`}
                    >
                      {usernameHint}
                    </p>
                  )}
                </div>
              </div>

              {/* Item 4: Email */}
              <div
                className={`auth-item ${signupFormMotion.itemClass}`}
                style={itemStyle(4, 8, signupFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <UnderlineInput
                  label="Email"
                  type="email"
                  autoComplete="email"
                  required
                  disabled={!signupFormMotion.isActive}
                  icon={<Mail size={18} />}
                  error={signupForm.formState.errors.email?.message}
                  {...signupForm.register("email")}
                />
              </div>

              {/* Item 5: Password + Confirm Password Row */}
              <div
                className={`auth-item ${signupFormMotion.itemClass}`}
                style={itemStyle(5, 8, signupFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <UnderlineInput
                    label="Password"
                    type={showSignupPw ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    disabled={!signupFormMotion.isActive}
                    icon={<Lock size={18} />}
                    error={signupForm.formState.errors.password?.message}
                    extraRight={
                      <button
                        type="button"
                        tabIndex={signupFormMotion.isActive ? 0 : -1}
                        onClick={() => setShowSignupPw((v) => !v)}
                        aria-label={showSignupPw ? "Hide password" : "Show password"}
                        className="text-[var(--muted)] hover:text-[var(--accent)] p-1"
                      >
                        {showSignupPw ? <EyeOff size={17} /> : <Eye size={17} />}
                      </button>
                    }
                    onFocus={() => setFocusKind("password")}
                    onGroupBlur={() => setFocusKind("none")}
                    {...signupForm.register("password")}
                  />
                  <UnderlineInput
                    label="Confirm Password"
                    type={showSignupPw ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    disabled={!signupFormMotion.isActive}
                    icon={<Lock size={18} />}
                    error={signupForm.formState.errors.confirmPassword?.message}
                    onFocus={() => setFocusKind("password")}
                    onGroupBlur={() => setFocusKind("none")}
                    {...signupForm.register("confirmPassword")}
                  />
                </div>
                <PasswordStrength password={signupForm.watch("password") || ""} />
              </div>

              {/* Item 6: Terms checkbox (native required) */}
              <div
                className={`auth-item ${signupFormMotion.itemClass}`}
                style={itemStyle(6, 8, signupFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <label className="flex items-start gap-2.5 text-[13px] text-[var(--muted)] cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    required
                    disabled={!signupFormMotion.isActive}
                    className="mt-0.5 w-4 h-4 rounded accent-[var(--accent)]"
                    {...signupForm.register("terms")}
                  />
                  <span>
                    I agree to the{" "}
                    <Link
                      href="/terms"
                      tabIndex={signupFormMotion.isActive ? 0 : -1}
                      className="text-[var(--accent)] font-semibold hover:underline"
                    >
                      Terms of Service
                    </Link>{" "}
                    and{" "}
                    <Link
                      href="/privacy"
                      tabIndex={signupFormMotion.isActive ? 0 : -1}
                      className="text-[var(--accent)] font-semibold hover:underline"
                    >
                      Privacy Policy
                    </Link>
                    .
                  </span>
                </label>
                {signupForm.formState.errors.terms?.message && (
                  <p role="alert" aria-live="polite" className="text-[11px] font-medium text-[var(--accent)] mt-0.5">
                    {signupForm.formState.errors.terms.message}
                  </p>
                )}
              </div>

              {/* Item 7: Submit CTA + Log in switch link */}
              <div
                className={`auth-item ${signupFormMotion.itemClass} space-y-2.5 pt-0.5`}
                style={itemStyle(7, 8, signupFormMotion.enterDelayBase)}
                onAnimationEnd={(e) => clearWillChange(e.currentTarget)}
                onTransitionEnd={(e) => clearWillChange(e.currentTarget)}
              >
                <button type="submit" disabled={formBusy || !signupFormMotion.isActive} className="auth-pill-btn">
                  {signupForm.formState.isSubmitting ? (
                    <Loader2 size={16} className="animate-spin" />
                  ) : (
                    <>
                      <span>Create {ROLE_CHOICES.find((r) => r.id === signupType)?.label ?? "Student"} Account</span>
                      <ArrowRight size={17} />
                    </>
                  )}
                </button>
                <p className="text-center text-sm text-[var(--muted)]">
                  Already have an account?{" "}
                  <button
                    type="button"
                    disabled={isSwitching || !signupFormMotion.isActive}
                    onClick={() => flipTo("login")}
                    className="font-bold text-[var(--accent)] hover:underline disabled:opacity-50"
                  >
                    Log in
                  </button>
                </p>
              </div>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
