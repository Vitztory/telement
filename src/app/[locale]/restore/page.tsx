import { use } from "react";
import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Container } from "@/components/ui";
import { RestoreView } from "@/components/pilot/RestoreView";

export async function generateMetadata({ params }: PageProps<"/[locale]/restore">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Restore" });
  // A one-off landing page from an email: never indexed, and no referrer leaves it.
  return { title: t("metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

/** Magic-link landing page: confirm to open this pilot participant's data on this device. */
export default function Page({ params }: PageProps<"/[locale]/restore">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <Container>
      <RestoreView />
    </Container>
  );
}
