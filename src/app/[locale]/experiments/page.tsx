import { use } from "react";
import { setRequestLocale } from "next-intl/server";
import { Container } from "@/components/ui";
import { ExperimentsView } from "@/components/experiments/ExperimentsView";

export default function Page({ params }: PageProps<"/[locale]/experiments">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <Container>
      <ExperimentsView />
    </Container>
  );
}
