import { use } from "react";
import { setRequestLocale } from "next-intl/server";
import { Container } from "@/components/ui";
import { ProfileView } from "@/components/profile/ProfileView";

export default function Page({ params }: PageProps<"/[locale]/profile">) {
  const { locale } = use(params);
  setRequestLocale(locale);
  return (
    <Container>
      <ProfileView />
    </Container>
  );
}
