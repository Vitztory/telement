"use client";

import { useId } from "react";
import { MARK_FULL, MARK_SMALL } from "./marks";

/**
 * The Telement mark: four interlocking rings around a two-tone compass star.
 * - "full" for 40px and up (header, hero); "small" is simplified for 16–32px.
 * - Colors follow the --mark-* tokens, so it adapts to light and dark mode.
 * - Decorative by default (the brand name sits next to it); pass `title` when it stands alone.
 */
export function TelementMark({ variant = "full", className, title }: { variant?: "full" | "small"; className?: string; title?: string }) {
  const id = "tlm" + useId().replace(/[^A-Za-z0-9_-]/g, "");
  const markup = (variant === "small" ? MARK_SMALL : MARK_FULL).replaceAll("__ID__", id);
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      focusable="false"
      // Static, generated markup (no user input): see scripts/brand/telement_mark.py.
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
