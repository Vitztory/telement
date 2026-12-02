"use client";

import { useLocale } from "next-intl";
import { collectContext, resolveRegionId } from "@/domain";
import { QUESTIONS, REGION_IDS, getRegion } from "@/content";
import { useUserState, userActions } from "./userStore";

/**
 * The regional layer currently shown: manual switch → location answer →
 * interface language (Hebrew → Israel). Never affects scoring.
 */
export function useRegion() {
  const state = useUserState();
  const locale = useLocale();
  const location = state ? collectContext(QUESTIONS, state.answers).location : undefined;
  const regionId = resolveRegionId({ manual: state?.regionId, location, locale, available: REGION_IDS });
  return { regionId, layer: getRegion(regionId), setRegion: userActions.setRegion, ready: Boolean(state) };
}
