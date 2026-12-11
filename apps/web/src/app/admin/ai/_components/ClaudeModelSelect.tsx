"use client";

import { Button, Input, Select, SelectItem, Tooltip } from "@heroui/react";
import { RefreshCw } from "lucide-react";
import { trpc } from "@/lib/trpc/client";

interface ClaudeModelSelectProps {
  value: string;
  onChange: (value: string) => void;
  defaultValue: string;
}

/**
 * Model picker for Admin → AI. The list comes live from Anthropic's Models API
 * (via config.listClaudeModels), so newly released models show up without a
 * Forkd update. It refetches every time the page is opened and on demand via
 * the refresh button. If the list can't be loaded (no key yet, network error)
 * it falls back to a plain text field so the setting is never stuck.
 */
export function ClaudeModelSelect({ value, onChange, defaultValue }: ClaudeModelSelectProps) {
  const { data, isFetching, refetch } = trpc.config.listClaudeModels.useQuery(undefined, {
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    staleTime: 0,
  });

  const refreshButton = (
    <Tooltip content="Refresh model list">
      <Button
        isIconOnly
        variant="flat"
        aria-label="Refresh model list"
        isDisabled={isFetching}
        onPress={() => void refetch()}
        className="h-14 w-14 shrink-0"
      >
        <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
      </Button>
    </Tooltip>
  );

  if (!data || data.status !== "ok") {
    const hint = !data
      ? "Loading available models…"
      : data.status === "not_configured"
        ? "Set the API key above to load the list of models."
        : `Couldn't load models (${data.error}). You can still type a model id.`;
    return (
      <div className="flex items-start gap-2">
        <Input
          label="Model"
          value={value}
          onValueChange={onChange}
          placeholder={defaultValue}
          description={hint}
          className="flex-1"
        />
        {refreshButton}
      </div>
    );
  }

  const selected = value || defaultValue;
  const known = data.models.some((m) => m.id === selected);
  // Keep a saved model visible even if the API no longer lists it (retired,
  // or not available to this key), so the field never silently changes.
  const options = known
    ? data.models
    : [
        { id: selected, displayName: `${selected} (not in current list)`, createdAt: null },
        ...data.models,
      ];

  return (
    <div className="flex items-start gap-2">
      <Select
        label="Model"
        selectedKeys={new Set([selected])}
        disallowEmptySelection
        onSelectionChange={(keys) => {
          const next = Array.from(keys)[0];
          if (typeof next === "string") onChange(next);
        }}
        description={`${data.models.length} models available to this API key`}
        className="flex-1"
      >
        {options.map((m) => (
          <SelectItem key={m.id} textValue={m.displayName}>
            <div className="flex flex-col">
              <span>{m.displayName}</span>
              <span className="text-xs text-default-400">{m.id}</span>
            </div>
          </SelectItem>
        ))}
      </Select>
      {refreshButton}
    </div>
  );
}
