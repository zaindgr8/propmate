import { ImageResponse } from "next/og";
import { BRAND, FACE } from "@/components/logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon for iPhone and iPad: Nova's face (the Orqad AI CRM mark) on cream, since iOS needs a solid tile. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: BRAND.cream }}>
        <svg width={132} height={132} viewBox="0 0 100 100">
          <circle {...FACE.head} fill={BRAND.coral} />
          {FACE.eyes.map((e, i) => <rect key={i} {...e} fill={BRAND.ink} />)}
          <path d={FACE.smile} fill="none" stroke={BRAND.ink} strokeWidth={6.5} strokeLinecap="round" />
          <circle {...FACE.tail} fill={BRAND.violet} />
        </svg>
      </div>
    ),
    size,
  );
}
