"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Input, Select, SelectItem, Textarea, Tooltip } from "@heroui/react";
import type { CreateRestaurantInput } from "@forkd/shared";
import {
  COUNTRIES,
  RESTAURANT_STATUS_LABELS,
  US_STATES,
  createRestaurantInput,
} from "@forkd/shared";
import { trpc } from "@/lib/trpc/client";
import { useZodForm } from "@/lib/useZodForm";

interface RestaurantFormProps {
  defaultValues?: Partial<CreateRestaurantInput>;
  onSubmit: (data: CreateRestaurantInput) => void;
  isSubmitting: boolean;
  submitLabel?: string;
  autoSuggest?: boolean;
  // When set, the <form> gets this id so a submit button elsewhere on the page
  // (e.g. a top "Update" button) can submit it via the `form` attribute.
  formId?: string;
}

export function RestaurantForm({
  defaultValues,
  onSubmit,
  isSubmitting,
  submitLabel = "Save restaurant",
  autoSuggest = false,
  formId,
}: RestaurantFormProps) {
  const { values, setField, errors, handleSubmit } = useZodForm(
    createRestaurantInput,
    defaultValues ?? {}
  );

  const [suggestError, setSuggestError] = useState<string | null>(null);

  const { data: cuisines } = trpc.cuisines.list.useQuery();
  const { data: aiConfig } = trpc.restaurants.claudeConfigured.useQuery();

  // The automatic suggestion only fills empty fields, so it never overwrites what
  // an import already extracted. The manual "Suggest" button always replaces.
  const fillEmptyOnly = useRef(false);
  const suggest = trpc.restaurants.suggestMetadata.useMutation({
    onSuccess(result) {
      if (result.status === "success") {
        if (!fillEmptyOnly.current || !values.description) {
          setField("description", result.description);
        }
        const match = cuisines?.find((c) => c.name.toLowerCase() === result.cuisine.toLowerCase());
        if (match && (!fillEmptyOnly.current || !values.cuisineTypeId)) {
          setField("cuisineTypeId", match.id);
        }
        setSuggestError(null);
      } else if (result.status === "failed") {
        setSuggestError("AI suggestion failed. You can fill in the fields manually.");
      }
    },
    onError() {
      setSuggestError("AI suggestion failed. You can fill in the fields manually.");
    },
  });

  const hasAutoSuggested = useRef(false);
  useEffect(() => {
    if (hasAutoSuggested.current) return;
    // aiConfig is async — on a first visit it's still undefined at mount, so an
    // empty-deps effect would never fire (the previous bug: it only worked on the
    // second visit once the query was cached). Re-run as deps resolve, but only once.
    if (autoSuggest && aiConfig?.configured && values.name) {
      hasAutoSuggested.current = true;
      fillEmptyOnly.current = true;
      suggest.mutate({ name: values.name, address: values.address, website: values.website });
    }
  }, [autoSuggest, aiConfig?.configured, values.name]); // suggest is stable; ref guards single fire

  return (
    <form id={formId} onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4">
      <Input
        label="Name"
        isRequired
        value={values.name ?? ""}
        onValueChange={(v) => setField("name", v)}
        isInvalid={!!errors.name}
        errorMessage={errors.name}
      />

      <Input
        label="Address"
        isRequired
        value={values.address ?? ""}
        onValueChange={(v) => setField("address", v)}
        isInvalid={!!errors.address}
        errorMessage={errors.address}
      />

      <Select
        label="Country"
        isRequired
        selectedKeys={new Set([values.country ?? "US"])}
        onSelectionChange={(keys) => {
          const val = Array.from(keys)[0] as string;
          setField("country", val as CreateRestaurantInput["country"]);
          // State only applies to the US — clear it when switching away.
          if (val !== "US") setField("state", null);
        }}
        isInvalid={!!errors.country}
        errorMessage={errors.country}
      >
        {COUNTRIES.map((c) => (
          <SelectItem key={c.code}>{c.name}</SelectItem>
        ))}
      </Select>

      {(values.country ?? "US") === "US" && (
        <Select
          label="State"
          isRequired
          selectedKeys={values.state ? new Set([values.state]) : new Set()}
          onSelectionChange={(keys) => {
            const val = Array.from(keys)[0] as string;
            setField("state", val as CreateRestaurantInput["state"]);
          }}
          isInvalid={!!errors.state}
          errorMessage={errors.state}
        >
          {US_STATES.map((s) => (
            <SelectItem key={s.code}>{s.name}</SelectItem>
          ))}
        </Select>
      )}

      <Select
        label="Cuisine type"
        selectedKeys={values.cuisineTypeId ? new Set([values.cuisineTypeId]) : new Set([""])}
        onSelectionChange={(keys) => {
          const val = Array.from(keys)[0] as string;
          setField("cuisineTypeId", val === "" ? null : val);
        }}
        isInvalid={!!errors.cuisineTypeId}
        errorMessage={errors.cuisineTypeId}
      >
        {[
          <SelectItem key="">Other / unknown</SelectItem>,
          ...(cuisines ?? []).map((c) => <SelectItem key={c.id}>{c.name}</SelectItem>),
        ]}
      </Select>

      <Select
        label="Status"
        isRequired
        selectedKeys={values.status ? new Set([values.status]) : new Set(["want_to_try"])}
        onSelectionChange={(keys) => {
          const val = Array.from(keys)[0] as string;
          setField("status", val as CreateRestaurantInput["status"]);
        }}
        isInvalid={!!errors.status}
        errorMessage={errors.status}
      >
        {Object.entries(RESTAURANT_STATUS_LABELS).map(([k, label]) => (
          <SelectItem key={k}>{label}</SelectItem>
        ))}
      </Select>

      <Input
        label="Website"
        type="url"
        value={values.website ?? ""}
        onValueChange={(v) => setField("website", v || null)}
        isInvalid={!!errors.website}
        errorMessage={errors.website}
      />

      <Textarea
        label="Description"
        value={values.description ?? ""}
        onValueChange={(v) => setField("description", v || null)}
        isInvalid={!!errors.description}
        errorMessage={errors.description}
      />

      <div className="flex flex-col gap-1">
        <Tooltip
          content="Configure a Claude API key in admin settings to enable AI suggestions"
          isDisabled={!!aiConfig?.configured}
        >
          <Button
            color="secondary"
            variant="flat"
            isLoading={suggest.isPending}
            isDisabled={!aiConfig?.configured || suggest.isPending}
            onPress={() => {
              fillEmptyOnly.current = false;
              suggest.mutate({
                name: values.name ?? "",
                address: values.address,
                website: values.website,
              });
            }}
          >
            Suggest cuisine &amp; description with AI
          </Button>
        </Tooltip>
        {suggestError && <p className="text-sm text-danger">{suggestError}</p>}
      </div>

      <Button type="submit" color="primary" isLoading={isSubmitting} isDisabled={isSubmitting}>
        {submitLabel}
      </Button>
    </form>
  );
}
