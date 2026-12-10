import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

/** Redirects "/" to the best-matching locale and keeps the locale in the URL. */
export default createMiddleware(routing);

export const config = {
  // Everything except API routes, the admin area, Next internals and files with an extension.
  matcher: "/((?!api|admin|_next|_vercel|.*\\..*).*)",
};
