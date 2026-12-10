"use client";

import { usePilotSync } from "@/state/pilotStore";

/** Mounted once in the layout: keeps pilot participants' events flowing (does nothing for everyone else). */
export function PilotSync() {
  usePilotSync();
  return null;
}
