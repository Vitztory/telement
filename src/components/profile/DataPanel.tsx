"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Analysis, UserState } from "@/domain";
import { buildTextSummary, downloadExport, readImportFile } from "@/services/profile/exportImport";
import { Button, Card } from "@/components/ui";
import { useLabels } from "@/components/shared/labels";
import { userActions } from "@/state/userStore";

/** Export / import / copy-summary / reset. */
export function DataPanel({ state, analysis }: { state: UserState; analysis: Analysis }) {
  const t = useTranslations("Data");
  const L = useLabels();
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const copySummary = async () => {
    const text = buildTextSummary(analysis, state, {
      heading: t("summaryHeading"),
      aptitudes: t("summaryAptitudes"),
      passions: t("summaryPassions"),
      pathways: t("summaryPathways"),
      adjacent: t("summaryAdjacent"),
      experiments: t("summaryExperiments"),
      dimension: L.dimension,
      level: L.level,
      cluster: L.cluster,
      experiment: L.experiment,
    });
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ kind: "ok", text: t("copied") });
    } catch {
      window.prompt("", text);
    }
  };

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    const result = await readImportFile(file);
    if (fileRef.current) fileRef.current.value = "";
    if (!result.ok) {
      setMessage({ kind: "error", text: t(`errors.${result.error}`) });
      return;
    }
    if (!window.confirm(t("importConfirm"))) return;
    userActions.replaceState(result.state);
    setMessage({ kind: "ok", text: t("importSuccess") });
  };

  return (
    <Card className="space-y-4 bg-transparent">
      <div>
        <h2 className="font-semibold">{t("title")}</h2>
        <p className="text-sm text-ink-soft">{t("body")}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => downloadExport(state, analysis)}>
          {t("export")}
        </Button>
        <Button variant="secondary" size="sm" onClick={copySummary}>
          {t("copySummary")}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>
          {t("import")}
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => onImport(e.target.files?.[0])}
        />
        <Button
          variant="danger"
          size="sm"
          onClick={() => {
            if (window.confirm(t("resetConfirm"))) userActions.clearAll();
          }}
        >
          {t("reset")}
        </Button>
      </div>
      {message && (
        <p role="status" className={message.kind === "ok" ? "text-sm text-opportunity" : "text-sm text-red-700"}>
          {message.text}
        </p>
      )}
    </Card>
  );
}
