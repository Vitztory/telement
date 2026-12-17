"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import { LOCALE_NAMES, routing } from "@/i18n/routing";
import { Container, cx } from "@/components/ui";
import { TelementMark } from "@/components/brand/TelementMark";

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
        <Link href="/" className="flex min-h-11 shrink-0 items-center gap-2.5 rounded-xl">
          <TelementMark className="h-10 w-10 shrink-0" />
          <span className="flex flex-col items-start leading-none">
            <span lang="en" dir="ltr" className="text-[1.3rem] font-extrabold tracking-tight text-ink">
              {t("brand")}
            </span>
            <span className="mt-1 text-[0.8rem] font-medium tracking-tight text-ink-soft">{t("brandTagline")}</span>
          </span>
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
