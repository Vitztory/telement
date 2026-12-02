import { use } from "react";
import { setRequestLocale } from "next-intl/server";
import { Container } from "@/components/ui";
import { DiscoverFlow } from "@/components/discover/DiscoverFlow";

export default function Page({ params }: PageProps<"/[locale]/discover">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <Container>
      <DiscoverFlow />
    </Container>
  );
}
