import { use } from "react";
import { setRequestLocale } from "next-intl/server";
import { Container } from "@/components/ui";
import { PathwaysView } from "@/components/pathways/PathwaysView";

export default function Page({ params }: PageProps<"/[locale]/pathways">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <Container>
      <PathwaysView />
    </Container>
  );
}
