"use client";

import { useEffect, useState } from "react";
import Script from "next/script";
import Link from "next/link";
import { ShieldCheck, X } from "lucide-react";
import { getAnalyticsConsent, setAnalyticsConsent } from "@/lib/analytics";

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim() || "";
const GTM_ID = process.env.NEXT_PUBLIC_GTM_ID?.trim() || "";
const CLARITY_ID = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID?.trim() || "";
const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim() || "";

const HAS_ANY_TRACKER = Boolean(GA_ID || GTM_ID || CLARITY_ID || META_PIXEL_ID);

export function AnalyticsProvider() {
  const [consent, setConsent] = useState<"granted" | "denied" | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    setConsent(getAnalyticsConsent());
  }, []);

  if (!HAS_ANY_TRACKER) return null;

  const enabled = consent === "granted";

  return (
    <>
      {enabled && GA_ID && (
        <>
          <Script
            src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`}
            strategy="afterInteractive"
          />
          <Script id="hacksyra-ga4" strategy="afterInteractive">
            {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${GA_ID.replace(/'/g, "")}',{anonymize_ip:true});`}
          </Script>
        </>
      )}

      {enabled && GTM_ID && (
        <Script id="hacksyra-gtm" strategy="afterInteractive">
          {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM_ID.replace(/'/g, "")}');`}
        </Script>
      )}

      {enabled && CLARITY_ID && (
        <Script id="hacksyra-clarity" strategy="afterInteractive">
          {`(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,"clarity","script","${CLARITY_ID.replace(/'/g, "")}");`}
        </Script>
      )}

      {enabled && META_PIXEL_ID && (
        <Script id="hacksyra-meta-pixel" strategy="afterInteractive">
          {`!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${META_PIXEL_ID.replace(/'/g, "")}');fbq('track','PageView');`}
        </Script>
      )}

      {mounted && consent === null && (
        <div
          role="dialog"
          aria-label="Analytics consent preferences"
          className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:max-w-sm z-50 rounded-2xl bg-white border border-slate-200 shadow-[0_14px_40px_-10px_rgba(15,23,42,0.22)] p-4 flex flex-col gap-3"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldCheck size={18} className="text-[#1565D8] shrink-0 mt-0.5" />
              <p className="text-xs text-slate-600 leading-relaxed">
                We use privacy-safe analytics to improve discovery and registration flows. No personal info is shared.{" "}
                <Link href="/privacy" className="text-[#1565D8] font-semibold hover:underline">
                  Privacy Policy
                </Link>
              </p>
            </div>
            <button
              type="button"
              aria-label="Decline analytics"
              onClick={() => {
                setAnalyticsConsent("denied");
                setConsent("denied");
              }}
              className="text-slate-400 hover:text-slate-700 p-0.5"
            >
              <X size={15} />
            </button>
          </div>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setAnalyticsConsent("denied");
                setConsent("denied");
              }}
              className="px-3 py-1.5 rounded-full text-xs font-semibold border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={() => {
                setAnalyticsConsent("granted");
                setConsent("granted");
              }}
              className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-[#1565D8] text-white hover:bg-[#0F52B0]"
            >
              Accept
            </button>
          </div>
        </div>
      )}
    </>
  );
}
