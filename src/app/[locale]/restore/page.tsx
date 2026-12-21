import { use } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container } from "@/components/ui";
import { RestoreScreen } from "@/components/pilot/RestoreScreen";

export async function generateMetadata({ params }: PageProps<"/[locale]/restore">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Restore" });
  // A personal one-time link: never indexed, and never sent onward as a referrer.
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default function Page({ params }: PageProps<"/[locale]/restore">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <Container className="max-w-xl">
      <RestoreScreen />
    </Container>
  );
}
