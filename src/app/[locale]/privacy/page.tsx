import { use, type ReactNode } from "react";
import type { Metadata } from "next";
import { useTranslations } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { PrivacyDelete } from "@/components/pilot/PrivacyDelete";
import { CONSENT_DATE } from "@/services/pilot/constants";
import { isValidEmail } from "@/services/report/schema";

export async function generateMetadata({ params }: PageProps<"/[locale]/privacy">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Privacy" });
  return { title: t("metaTitle") };
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

/** Plain-language privacy page (en/he). It describes exactly what the code stores; see README "Pilot". */
export default function Page({ params }: PageProps<"/[locale]/privacy">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  const t = useTranslations("Privacy");
  const contact = process.env.PRIVACY_CONTACT_EMAIL?.trim();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(`${CONSENT_DATE}T12:00:00Z`));
  const p = "leading-relaxed text-ink-soft";
  const list = "list-disc space-y-1.5 ps-5 leading-relaxed text-ink-soft";

  return (
    <Container className="max-w-2xl space-y-8">
      <header className="space-y-3">
        <h1 className="text-3xl font-extrabold sm:text-4xl">{t("title")}</h1>
        <p className="text-sm text-ink-faint">{t("updated", { date })}</p>
        <p className="text-lg leading-relaxed">{t("intro")}</p>
      </header>

      <Section title={t("defaultTitle")}>
        <p className={p}>{t("defaultBody")}</p>
      </Section>

      <Section title={t("pilotTitle")}>
        <p className={p}>{t("pilotBody")}</p>
        <ul className={list}>
          <li>{t("pilotAnswers")}</li>
          <li>{t("pilotJourney")}</li>
          <li>{t("pilotContact")}</li>
          <li>{t("pilotCookie")}</li>
          <li>{t("pilotFeedback")}</li>
          <li>{t("pilotAdvisor")}</li>
        </ul>
      </Section>

      <Section title={t("whyTitle")}>
        <p className={p}>{t("whyBody")}</p>
      </Section>

      <Section title={t("neverTitle")}>
        <ul className={list}>
          <li>{t("neverNotes")}</li>
          <li>{t("neverIp")}</li>
          <li>{t("neverReport")}</li>
          <li>{t("neverTracking")}</li>
        </ul>
      </Section>

      <Section title={t("whereTitle")}>
        <p className={p}>{t("whereBody")}</p>
      </Section>

      <Section title={t("keepTitle")}>
        <p className={p}>{t("keepBody")}</p>
      </Section>

      <Section title={t("controlTitle")}>
        <p className={p}>{t("controlBody")}</p>
      </Section>

      <Section title={t("underTitle")}>
        <p className={p}>{t("underBody")}</p>
      </Section>

      <Section title={t("feedbackTitle")}>
        <p className={p}>{t("feedbackBody")}</p>
      </Section>

      <Section title={t("advisorTitle")}>
        <p className={p}>{t("advisorBody")}</p>
      </Section>

      <Section title={t("restoreTitle")}>
        <p className={p}>{t("restoreBody")}</p>
      </Section>

      <section id="delete" className="space-y-3 rounded-card border border-line bg-card p-5 shadow-soft">
        <h2 className="text-xl font-bold">{t("deleteTitle")}</h2>
        <PrivacyDelete />
      </section>

      <Section title={t("contactTitle")}>
        <p className={p}>
          {contact && isValidEmail(contact)
            ? t.rich("contactEmail", {
                email: contact,
                a: (chunks) => (
                  <a href={`mailto:${contact}`} dir="ltr" className="font-semibold text-brand underline underline-offset-4">
                    {chunks}
                  </a>
                ),
              })
            : t("contactNone")}
        </p>
      </Section>

      <p>
        <Link href="/" className="font-semibold text-brand underline-offset-4 hover:underline">
          {t("back")}
        </Link>
      </p>
    </Container>
  );
}
