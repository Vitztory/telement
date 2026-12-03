"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { LOCALE_NAMES, routing } from "@/i18n/routing";
import { Container, cx } from "@/components/ui";

const NAV = [
  { href: "/discover", key: "discover" },
  { href: "/profile", key: "profile" },
  { href: "/pathways", key: "pathways" },
  { href: "/experiments", key: "experiments" },
] as const;

export function Header() {
  const t = useTranslations("Nav");
  const pathname = usePathname();
  const locale = useLocale();

  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-paper/80 backdrop-blur-md">
      <Container className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
        <Link href="/" className="flex min-h-11 items-center gap-2.5 font-extrabold tracking-tight">
          <BrandMark />
          <span>{t("brand")}</span>
        </Link>

        <nav aria-label={t("menu")} className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto pb-1 sm:order-none sm:w-auto sm:pb-0">
          {NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex min-h-10 items-center whitespace-nowrap rounded-full px-3.5 text-sm font-semibold transition-colors",
                  active ? "bg-ink text-paper" : "text-ink-soft hover:bg-sunken hover:text-ink",
                )}
              >
                {t(item.key)}
              </Link>
            );
          })}
        </nav>

        <div className="ms-auto flex items-center rounded-full border border-line bg-card p-0.5" role="group" aria-label={t("language")}>
          {routing.locales.map((l) => (
            <Link
              key={l}
              href={pathname}
              locale={l}
              lang={l}
              aria-current={l === locale ? "true" : undefined}
              className={cx(
                "flex min-h-9 items-center rounded-full px-3 text-sm font-semibold transition-colors",
                l === locale ? "bg-brand-soft text-brand" : "text-ink-soft hover:text-ink",
              )}
            >
              {LOCALE_NAMES[l]}
            </Link>
          ))}
        </div>
      </Container>
    </header>
  );
}

/** Small lens mark: aptitude ∩ passion. */
function BrandMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8 flip-rtl" aria-hidden>
      <circle cx="12.5" cy="16" r="9" fill="none" stroke="var(--aptitude)" strokeWidth="2.6" />
      <circle cx="19.5" cy="16" r="9" fill="none" stroke="var(--passion)" strokeWidth="2.6" />
      <path d="M16 8.6a9 9 0 0 1 0 14.8 9 9 0 0 1 0-14.8Z" fill="var(--brand)" />
    </svg>
  );
}
