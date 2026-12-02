import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

/** Redirects "/" to the best-matching locale and keeps the locale in the URL. */
export default createMiddleware(routing);

export const config = {
  // Everything except API routes, Next internals and files with an extension.
  matcher: "/((?!api|_next|_vercel|.*\\..*).*)",
};
