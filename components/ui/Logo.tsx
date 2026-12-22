// The Pumpkin logo, symbol and name (#81). Name and logo are placeholders.
// Ink on light; the light version for the dark theme is in public/brand/.
// Never stretched, recolored or rotated: always this file, at its own ratio.
import Image from "next/image";

export function Logo({ height = 32 }: { height?: number }) {
  return (
    <Image
      src="/brand/pumpkin-horizontal.svg"
      alt="Pumpkin"
      // The SVG's own box is 242 × 72.
      width={Math.round((height * 242) / 72)}
      height={height}
      priority
    />
  );
}
