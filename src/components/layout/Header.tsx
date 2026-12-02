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
    <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
      <Container className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <CompassMark />
          <span>{t("brand")}</span>
        </Link>

        <nav aria-label={t("menu")} className="order-3 -mx-1 flex w-full gap-1 overflow-x-auto sm:order-none sm:w-auto">
          {NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "whitespace-nowrap rounded-full px-3 py-1.5 text-sm transition-colors",
                  active ? "bg-brand-soft font-medium text-brand" : "text-ink-soft hover:bg-black/5 hover:text-ink",
                )}
              >
                {t(item.key)}
              </Link>
            );
          })}
        </nav>

        <div className="ms-auto flex items-center gap-1" role="group" aria-label={t("language")}>
          {routing.locales.map((l) => (
            <Link
              key={l}
              href={pathname}
              locale={l}
              lang={l}
              aria-current={l === locale ? "true" : undefined}
              className={cx(
                "rounded-full px-2.5 py-1 text-sm",
                l === locale ? "bg-ink text-white" : "text-ink-soft hover:bg-black/5",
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

function CompassMark() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
      <circle cx="11" cy="11" r="8" fill="var(--color-aptitude)" opacity="0.85" />
      <circle cx="21" cy="11" r="8" fill="var(--color-passion)" opacity="0.85" />
      <circle cx="11" cy="21" r="8" fill="var(--color-attitude)" opacity="0.85" />
      <circle cx="21" cy="21" r="8" fill="var(--color-opportunity)" opacity="0.85" />
      <circle cx="16" cy="16" r="3" fill="white" />
    </svg>
  );
}
