import { useTranslations } from "next-intl";
import { setRequestLocale } from "next-intl/server";
import { use } from "react";
import { Badge, Card, Container, Eyebrow } from "@/components/ui";
import { HomeActions } from "@/components/home/HomeActions";
import { ElementMark } from "@/components/visual/ElementMark";
import { ElementCompass, type CompassData } from "@/components/visual/ElementCompass";

/** Illustrative sample for the preview card (clearly labelled as an example; not engine output). */
const SAMPLE: CompassData = {
  aptitudes: [
    { score: 0.82, level: "clearer" },
    { score: 0.6, level: "emerging" },
    { score: 0.4, level: "hint" },
  ],
  passions: [
    { score: 0.78, level: "emerging" },
    { score: 0.55, level: "emerging" },
    { score: 0.35, level: "hint" },
  ],
  attitudes: [
    { score: 0.7, level: "emerging" },
    { score: 0.5, level: "hint" },
    { score: 0.6, level: "emerging" },
    { score: 0.3, level: "hint" },
  ],
  opportunityFilled: 3,
  opportunityTotal: 5,
  lensStrength: 0.7,
};

export default function HomePage({ params }: PageProps<"/[locale]">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("Home");
  const tq = useTranslations("dimensions.quadrants");
  const td = useTranslations("dimensions");
  const tp = useTranslations("Profile");
  const tpath = useTranslations("pathways");

  const quadrants = [
    { id: "aptitude", color: "bg-aptitude" },
    { id: "passion", color: "bg-passion" },
    { id: "attitude", color: "bg-attitude" },
    { id: "opportunity", color: "bg-opportunity" },
  ] as const;

  const b = (chunks: React.ReactNode) => <strong className="font-bold text-ink">{chunks}</strong>;

  return (
    <div className="space-y-20 sm:space-y-28">
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -top-24 start-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-brand/15 blur-3xl rtl:translate-x-1/2" />
        <Container className="relative grid items-center gap-10 md:grid-cols-[1.05fr_1fr]">
          <div className="animate-fade-up space-y-6 text-center md:text-start">
            <Eyebrow>{t("eyebrow")}</Eyebrow>
            <h1 className="text-4xl font-extrabold leading-[1.08] sm:text-5xl lg:text-6xl">{t("title")}</h1>
            <p className="mx-auto max-w-xl text-lg text-ink-soft md:mx-0">{t("subtitle")}</p>
            <HomeActions />
            <p className="text-sm text-ink-faint">{t("time")}</p>
          </div>
          <div className="animate-fade-up [animation-delay:150ms]" role="img" aria-label={t("illustrationAlt")}>
            <ElementMark
              labels={{
                aptitude: tq("aptitude.name"),
                passion: tq("passion.name"),
                attitude: tq("attitude.name"),
                opportunity: tq("opportunity.name"),
                element: t("elementLabel"),
              }}
            />
          </div>
        </Container>
      </section>

      {/* Journey */}
      <Container>
        <h2 className="mb-6 text-center text-2xl font-bold sm:text-3xl">{t("journeyTitle")}</h2>
        <ol className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <li key={n} className="relative rounded-card border border-line bg-card p-6 shadow-soft">
              <span className="grid h-10 w-10 place-items-center rounded-full bg-lens text-sm font-extrabold text-on-lens">{n}</span>
              <h3 className="mt-4 text-lg font-bold">{t(`journey${n}Title`)}</h3>
              <p className="mt-1 text-ink-soft">{t(`journey${n}Body`)}</p>
            </li>
          ))}
        </ol>
        <p className="mt-6 text-center text-ink-soft">
          <span className="font-semibold text-ink">{t("principle1Title")}.</span> {t("principle1Body")}
        </p>
      </Container>

      {/* Preview */}
      <Container>
        <Card className="grid items-center gap-8 overflow-hidden p-6 sm:p-10 md:grid-cols-[1fr_1.1fr]">
          <ElementCompass
            data={SAMPLE}
            labels={{ aptitude: tq("aptitude.name"), passion: tq("passion.name"), attitude: tq("attitude.name"), opportunity: tq("opportunity.name") }}
            description={t("previewTitle")}
          />
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Eyebrow>{t("previewEyebrow")}</Eyebrow>
              <Badge>{t("previewExample")}</Badge>
            </div>
            <h2 className="text-2xl font-bold sm:text-3xl">{t("previewTitle")}</h2>
            <blockquote className="border-s-4 border-brand ps-4 text-lg leading-relaxed text-ink-soft">
              {tp.rich("patternCore", { passion: td("passion.learningGrowth.name"), aptitude: td("aptitude.interpersonal.name"), b })}
            </blockquote>
            <div className="flex flex-wrap gap-2">
              <Badge tone="aptitude">{td("aptitude.interpersonal.name")}</Badge>
              <Badge tone="passion">{td("passion.learningGrowth.name")}</Badge>
              <Badge tone="brand">{tpath("uxResearch.name")}</Badge>
            </div>
            <p className="text-sm text-ink-faint">{t("previewNote")}</p>
          </div>
        </Card>
      </Container>

      {/* The four pieces */}
      <Container>
        <h2 className="mb-6 text-center text-2xl font-bold sm:text-3xl">{t("principle2Title")}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {quadrants.map((q) => (
            <div key={q.id} className="rounded-card border border-line bg-card p-5 shadow-soft">
              <span className={`block h-1.5 w-10 rounded-full ${q.color}`} aria-hidden />
              <h3 className="mt-4 font-bold">{tq(`${q.id}.name`)}</h3>
              <p className="text-sm font-medium text-ink-soft">{tq(`${q.id}.question`)}</p>
              <p className="mt-2 text-sm text-ink-faint">{tq(`${q.id}.description`)}</p>
            </div>
          ))}
        </div>
      </Container>

      <Container>
        <figure className="mx-auto max-w-2xl text-center">
          <blockquote className="text-xl font-medium leading-relaxed sm:text-2xl">
            <span className="text-lens">{t("quote")}</span>
          </blockquote>
          <figcaption className="mt-3 text-sm font-semibold text-ink-soft">{t("quoteAuthor")}</figcaption>
        </figure>
      </Container>
    </div>
  );
}
