import { ImageResponse } from "next/og";

export const alt = "HACKSYRA — Global Innovation & 1st Hackathon Platform by Innovation Hacks";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          background: "linear-gradient(135deg, #0A3A8F 0%, #1565D8 55%, #0284C7 100%)",
          color: "#FFFFFF",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 28, fontWeight: 800 }}>
            <span style={{ background: "#FFFFFF", color: "#1565D8", padding: "8px 18px", borderRadius: 14 }}>IH</span>
            <span>HACKSYRA</span>
          </div>
          <span
            style={{
              background: "rgba(255,255,255,0.16)",
              border: "1px solid rgba(255,255,255,0.3)",
              padding: "8px 18px",
              borderRadius: 999,
              fontSize: 18,
              fontWeight: 700,
              color: "#E0F2FE",
            }}
          >
            GLOBAL INNOVATION PLATFORM
          </span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 60, fontWeight: 800, lineHeight: 1.08 }}>
            <span>Global 1st Hackathon</span>
            <span>&amp; Innovation Ecosystem.</span>
          </div>
          <div style={{ fontSize: 27, color: "#DCE9FF" }}>
            Discover Global Hackathons · Form Teams · Ship Projects · Auto Judging &amp; Payouts
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 22, color: "#BAE6FD" }}>
          <span>Innovation Hacks · hacksyra.innovationhacks.in</span>
          <span>support@innovationhacks.in</span>
        </div>
      </div>
    ),
    size
  );
}
