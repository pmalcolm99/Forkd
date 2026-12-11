"use client";

import { DEFAULT_CLAUDE_MODEL } from "@forkd/shared";
import { trpc } from "@/lib/trpc/client";
import { ConfigKeyForm, type ConfigField } from "../../_components/ConfigKeyForm";
import { ClaudeModelSelect } from "./ClaudeModelSelect";

interface AiConfigFormProps {
  initialFields: Array<{
    key: string;
    isSecret: boolean;
    isSet: boolean;
    displayValue: string;
    defaultValue: string | null;
  }>;
}

export function AiConfigForm({ initialFields }: AiConfigFormProps) {
  const utils = trpc.useUtils();
  const keyField = initialFields.find((f) => f.key === "ai.claude.api_key");
  const modelField = initialFields.find((f) => f.key === "ai.claude.model");
  const defaultModel = modelField?.defaultValue ?? DEFAULT_CLAUDE_MODEL;

  const fields: ConfigField[] = [
    {
      key: "ai.claude.api_key",
      label: "API Key",
      isSecret: true,
      isSet: keyField?.isSet ?? false,
      displayValue: keyField?.displayValue ?? "",
    },
    {
      key: "ai.claude.model",
      label: "Model",
      isSecret: false,
      isSet: modelField?.isSet ?? false,
      displayValue: modelField?.displayValue ?? "",
      defaultValue: defaultModel,
      renderInput: (value, setValue) => (
        <ClaudeModelSelect value={value} onChange={setValue} defaultValue={defaultModel} />
      ),
    },
  ];

  return (
    <ConfigKeyForm
      title="Claude (Anthropic)"
      description="Used for AI-assisted restaurant descriptions, social media import parsing, and receipt scanning."
      fields={fields}
      testProcedure="testClaude"
      onSaved={(keys) => {
        // A new key can unlock a different set of models — reload the list.
        if (keys.includes("ai.claude.api_key")) void utils.config.listClaudeModels.invalidate();
      }}
    />
  );
}
