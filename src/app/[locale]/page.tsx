import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Card, Container } from "@/components/ui";
import { HomeActions } from "@/components/home/HomeActions";

export default function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("Home");
  const td = useTranslations("dimensions.quadrants");

  const quadrants = [
    { id: "aptitude", color: "bg-aptitude" },
    { id: "passion", color: "bg-passion" },
    { id: "attitude", color: "bg-attitude" },
    { id: "opportunity", color: "bg-opportunity" },
  ] as const;

  return (
    <Container className="space-y-14">
      <section className="space-y-6 pt-4 text-center sm:pt-10">
        <p className="text-sm font-medium text-brand">{t("eyebrow")}</p>
        <h1 className="mx-auto max-w-3xl text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{t("title")}</h1>
        <p className="mx-auto max-w-2xl text-lg text-ink-soft">{t("subtitle")}</p>
        <HomeActions />
        <p className="text-sm text-ink-soft">{t("time")}</p>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        {quadrants.map((q) => (
          <Card key={q.id} className="flex gap-4">
            <span className={`mt-1 h-3 w-3 shrink-0 rounded-full ${q.color}`} aria-hidden />
            <div>
              <h2 className="font-semibold">
                {td(`${q.id}.name`)} <span className="font-normal text-ink-soft">· {td(`${q.id}.question`)}</span>
              </h2>
              <p className="mt-1 text-sm text-ink-soft">{td(`${q.id}.description`)}</p>
            </div>
          </Card>
        ))}
      </section>

      <section>
        <h2 className="mb-4 text-xl font-semibold">{t("principlesTitle")}</h2>
        <ol className="grid gap-3 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <li key={n} className="rounded-2xl bg-brand-soft/60 p-5">
              <span className="text-sm font-semibold text-brand">0{n}</span>
              <h3 className="mt-1 font-semibold">{t(`principle${n}Title`)}</h3>
              <p className="mt-1 text-sm text-ink-soft">{t(`principle${n}Body`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <figure className="mx-auto max-w-2xl text-center">
        <blockquote className="text-lg italic text-ink-soft">{t("quote")}</blockquote>
        <figcaption className="mt-2 text-sm font-medium">{t("quoteAuthor")}</figcaption>
      </figure>
    </Container>
  );
}
