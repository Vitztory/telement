import { useTranslations } from "next-intl";
import { Container } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { FeedbackTrigger } from "@/components/pilot/FeedbackDialog";

export function Footer() {
  const t = useTranslations("Footer");
  return (
    <footer className="mt-16 border-t border-line py-8 text-sm text-ink-soft">
      <Container className="space-y-1">
        <p>{t("disclaimer")}</p>
        <p className="text-ink-faint">
          {t("privacy")}{" "}
          <Link href="/privacy" className="font-semibold text-ink-soft underline underline-offset-4 hover:text-ink">
            {t("privacyLink")}
          </Link>
        </p>
        <FeedbackTrigger className="text-sm" />
      </Container>
    </footer>
  );
}
