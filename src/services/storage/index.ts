export type { ProfileRepository } from "./types";
export { localStorageRepository, STORAGE_KEY } from "./localStorageRepository";
import { localStorageRepository } from "./localStorageRepository";

/** Swap this for a remote repository when a database is added. */
export const profileRepository = localStorageRepository;
