import type { ReactNode } from "react";

// Server actions inherit the calling page's limit. A page export alone won't cover child routes.
export const maxDuration = 300;

export default function GenerationLayout({ children }: { children: ReactNode }) {
  return children;
}
