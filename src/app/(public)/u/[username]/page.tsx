"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { collection, doc, limit, query, where } from "firebase/firestore";
import { Award, Code2, ExternalLink, GraduationCap, MapPin, Trophy, UserPlus } from "lucide-react";
import { clientDb } from "@/lib/firebase/client";
import { COLLECTIONS } from "@/lib/firebase/collections";
import { useAuth } from "@/components/providers/AuthProvider";
import { useLiveDoc, useLiveQuery } from "@/lib/data/live";
import { api } from "@/lib/api-client";
import { safeExternalHref } from "@/lib/security";
import { extractYouTubeId } from "@/components/hackathons/ProjectSubmissionPreview";
import { Avatar, Button, EmptyState, NotConfigured, Skeleton, useToast } from "@/components/ui";
import type { Follow, UserProfile } from "@/types";

type ProfileProjectItem = {
  id: string;
  title: string;
  tagline: string;
  technologies: string[];
  demoVideoUrl: string;
  isSubmitted: boolean;
  hackathons: { hackathonId: string; hackathonName: string; hackathonSlug?: string; status: string }[];
};

type ProfileCertItem = {
  id: string;
  serialNumber: string;
  hackathonName: string;
  type: string;
  issuedAtIso?: string;
};

export default function PublicProfilePage() {
  const { username } = useParams<{ username: string }>();
  const { firebaseUser, notConfigured } = useAuth();
  const toast = useToast();

  const { data: profiles, isLoading } = useLiveQuery<UserProfile>(
    ["profile", username],
    username
      ? () =>
          query(
            collection(clientDb(), COLLECTIONS.USER_PROFILES),
            where("username", "==", username),
            where("isPublic", "==", true),
            limit(1)
          )
      : null
  );
  const profile = profiles?.[0];

  const { data: follow } = useLiveDoc<Follow>(
    ["follow", firebaseUser?.uid ?? null, profile?.uid ?? null],
    firebaseUser?.uid && profile?.uid ? () => doc(clientDb(), COLLECTIONS.FOLLOWS, `${firebaseUser.uid}_${profile.uid}`) : null
  );

  const [projects, setProjects] = useState<ProfileProjectItem[] | null>(null);
  const [certs, setCerts] = useState<ProfileCertItem[]>([]);

  useEffect(() => {
    if (!username) return;
    let active = true;
    api<{ projects: ProfileProjectItem[]; certificates?: ProfileCertItem[] }>(
      `/api/profiles/${encodeURIComponent(username)}/projects`
    )
      .then((res) => {
        if (!active) return;
        setProjects(res.projects ?? []);
        setCerts(res.certificates ?? []);
      })
      .catch(() => {
        if (!active) return;
        setProjects([]);
        setCerts([]);
      });
    return () => {
      active = false;
    };
  }, [username, firebaseUser?.uid]);

  if (notConfigured) {
    return (
      <div className="container-app py-10">
        <NotConfigured service="Firestore" />
      </div>
    );
  }
  if (isLoading) return <div className="container-app py-10"><Skeleton className="h-64 rounded-2xl" /></div>;
  if (!profile) {
    return (
      <div className="container-app py-12 max-w-xl">
        <EmptyState title="Builder not found" description={`No public profile found for @${username}.`} action={<Button href="/builders">Browse Builders</Button>} />
      </div>
    );
  }

  async function toggleFollow() {
    if (!firebaseUser || !profile) {
      toast.info("Sign in to follow builders");
      return;
    }
    try {
      await api("/api/follows", { method: "POST", body: { targetId: profile.uid, targetType: "user" } });
    } catch (e) {
      toast.error("Couldn't follow", e instanceof Error ? e.message : undefined);
    }
  }

  return (
    <div className="container-app py-8 sm:py-10 max-w-5xl space-y-6">
      {/* Header Card */}
      <div className="card p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <Avatar name={profile.displayName} src={profile.photoURL} size="xl" />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900">{profile.displayName}</h1>
              <span className={profile.userType === "student" ? "badge-blue" : profile.userType === "organizer" ? "badge-violet" : "badge-gray"}>
                {profile.userType === "student" ? "Student" : profile.userType === "organizer" ? "Organizer" : "User"}
              </span>
              {profile.lookingForTeam && <span className="badge-green">Looking for team</span>}
            </div>
            <p className="text-sm text-slate-500">@{profile.username}</p>
            {(profile.college || profile.degree || profile.country) && (
              <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
                {profile.userType === "student" ? <GraduationCap size={13} /> : <MapPin size={12} />}
                {[profile.college, profile.degree, profile.graduationYear, profile.country].filter(Boolean).join(" · ")}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {firebaseUser?.uid !== profile.uid && (
            <Button variant={follow ? "secondary" : "primary"} size="sm" onClick={toggleFollow} leftIcon={<UserPlus size={14} />}>
              {follow ? "Following" : "Follow"}
            </Button>
          )}
          {(profile.socialLinks ?? [])
            .map((s) => ({ ...s, safeHref: safeExternalHref(s.url) }))
            .filter((s) => Boolean(s.safeHref))
            .map((s) => (
              <a key={s.platform} href={s.safeHref} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm capitalize">
                {s.platform} <ExternalLink size={12} />
              </a>
            ))}
        </div>
      </div>

      {profile.bio && (
        <div className="card p-5">
          <p className="text-sm text-slate-700 leading-relaxed">{profile.bio}</p>
        </div>
      )}

      {(profile.skills?.length ?? 0) > 0 && (
        <div className="card p-5 space-y-2">
          <h2 className="font-display font-bold text-sm uppercase tracking-wider text-slate-500">Skills &amp; Stack</h2>
          <div className="flex flex-wrap gap-2">
            {profile.skills.map((s) => (
              <span key={s} className="px-3 py-1 rounded-xl bg-[#EEF4FF] text-[#1565D8] text-xs font-semibold">
                {s}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Code2 size={17} className="text-[#1565D8]" /> Submitted &amp; Published Projects ({projects?.length ?? 0})
          </h2>
          {!projects || projects.length === 0 ? (
            <p className="text-xs text-slate-500">No submitted projects yet.</p>
          ) : (
            <div className="space-y-3">
              {projects.map((p) => {
                const ytId = p.demoVideoUrl ? extractYouTubeId(p.demoVideoUrl) : null;
                return (
                  <Link
                    key={p.id}
                    href={`/projects/${p.id}`}
                    className="flex items-start gap-3 p-3.5 rounded-xl bg-slate-50 hover:bg-[#EEF4FF]/60 border border-slate-200 hover:border-[#1565D8]/40 transition-all"
                  >
                    {ytId && (
                      <img
                        src={`https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`}
                        alt={p.title}
                        className="w-20 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display font-bold text-sm text-slate-900 truncate">{p.title}</p>
                        {p.isSubmitted && (
                          <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold shrink-0">
                            Submitted
                          </span>
                        )}
                      </div>
                      {p.tagline && <p className="text-xs text-slate-600 line-clamp-2">{p.tagline}</p>}
                      {p.hackathons.length > 0 && (
                        <p className="text-[11px] font-semibold text-[#1565D8]">
                          {p.hackathons.map((h) => h.hackathonName).join(" · ")}
                        </p>
                      )}
                      {p.technologies.length > 0 && (
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          {p.technologies.slice(0, 4).map((tech) => (
                            <span
                              key={tech}
                              className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-medium text-slate-600"
                            >
                              {tech}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <div className="card p-5 space-y-3">
          <h2 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
            <Award size={17} className="text-[#1565D8]" /> Verified Certificates ({certs?.length ?? 0})
          </h2>
          {!certs || certs.length === 0 ? (
            <p className="text-xs text-slate-500">No certificates issued yet.</p>
          ) : (
            <div className="space-y-2.5">
              {certs.map((c) => (
                <Link key={c.id} href={`/verify/${encodeURIComponent(c.serialNumber)}`} className="flex items-center justify-between p-3.5 rounded-xl bg-slate-50 hover:bg-[#EEF4FF]/50 border border-slate-200 transition-colors">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{c.hackathonName}</p>
                    <p className="text-xs text-slate-500 capitalize">{c.type.replace(/_/g, " ")}</p>
                  </div>
                  <Trophy size={16} className="text-amber-500 shrink-0" />
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

