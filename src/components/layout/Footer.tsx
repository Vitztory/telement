import { useTranslations } from "next-intl";
import { Container } from "@/components/ui";

export function Footer() {
  const t = useTranslations("Footer");
  return (
    <footer className="mt-16 border-t border-line py-8 text-sm text-ink-soft">
      <Container className="space-y-1">
        <p>{t("disclaimer")}</p>
        <p className="text-ink-faint">{t("privacy")}</p>
      </Container>
    </footer>
  );
}
