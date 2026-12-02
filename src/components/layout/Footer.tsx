import { useTranslations } from "next-intl";
import { Container } from "@/components/ui";

export function Footer() {
  const t = useTranslations("Footer");
  return (
    <footer className="border-t border-line py-6 text-sm text-ink-soft">
      <Container className="space-y-1">
        <p>{t("disclaimer")}</p>
        <p>{t("privacy")}</p>
      </Container>
    </footer>
  );
}
