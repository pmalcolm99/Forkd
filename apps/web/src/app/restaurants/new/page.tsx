"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Alert, Button, Input, Link, Spinner } from "@heroui/react";
import type { CreateRestaurantInput } from "@forkd/shared";
import { countryCodeEnum, safeExternalUrl, usStateEnum } from "@forkd/shared";
import { trpc } from "@/lib/trpc/client";
import { LinkButton } from "@/components/LinkButton";
import { importDraftToPrefill } from "@/lib/importFlow";
import { RestaurantForm } from "../_components/RestaurantForm";

type Step = "search" | "form";

// useSearchParams on a statically rendered route needs a Suspense boundary.
export default function NewRestaurantPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      <NewRestaurant />
    </Suspense>
  );
}

function NewRestaurant() {
  const router = useRouter();
  // Set when arriving from a finished social-media import (?importJob=<id>): the
  // form is prefilled from the import's draft and saved like any other add.
  const importJobId = useSearchParams().get("importJob");
  const [step, setStep] = useState<Step>("search");
  const [searchQuery, setSearchQuery] = useState("");
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [prefill, setPrefill] = useState<Partial<CreateRestaurantInput>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [fromGooglePlaces, setFromGooglePlaces] = useState(false);

  const { data: gpConfig } = trpc.restaurants.googlePlacesConfigured.useQuery();
  const googlePlacesConfigured = gpConfig?.configured ?? false;

  const { data: searchData, isFetching: isSearching } =
    trpc.restaurants.searchGooglePlaces.useQuery(
      { query: searchQuery },
      { enabled: searchEnabled && searchQuery.trim().length > 0 }
    );

  const importStatus = trpc.import.status.useQuery(
    { jobId: importJobId ?? "" },
    { enabled: !!importJobId, retry: false }
  );
  const cuisines = trpc.cuisines.list.useQuery(undefined, { enabled: !!importJobId });

  const { mutate, isPending } = trpc.restaurants.create.useMutation({
    onSuccess(row) {
      router.push(`/restaurants/${row.id}`);
    },
    onError(err) {
      setSubmitError(err.message);
    },
  });

  function handleSubmit(data: CreateRestaurantInput) {
    setSubmitError(null);
    mutate(data);
  }

  if (importJobId) {
    if (importStatus.isLoading || cuisines.isLoading) {
      return (
        <div className="flex min-h-screen items-center justify-center">
          <Spinner size="lg" />
        </div>
      );
    }
    const draft = importStatus.data?.draft;
    if (!draft) {
      return (
        <main className="mx-auto max-w-xl p-6">
          <Alert color="danger" className="mb-4">
            This import couldn&apos;t be loaded. Try importing the post again, or add the restaurant
            manually.
          </Alert>
          <LinkButton href="/restaurants/new" color="primary">
            Add manually
          </LinkButton>
        </main>
      );
    }
    const postUrl = safeExternalUrl(draft.socialUrl);
    return (
      <main className="mx-auto max-w-xl p-6">
        <LinkButton href="/restaurants" variant="light" size="sm" className="mb-4 -ml-2">
          ← All restaurants
        </LinkButton>
        <h1 className="mb-6 text-2xl font-bold">Add restaurant</h1>
        <Alert color="primary" className="mb-4">
          <span>
            Imported from{" "}
            {postUrl ? (
              <Link href={postUrl} isExternal size="sm" className="break-all">
                this post
              </Link>
            ) : (
              "this post"
            )}
            . Review the details below and tap Add restaurant to save it.
          </span>
        </Alert>
        {submitError && (
          <Alert color="danger" className="mb-4">
            {submitError}
          </Alert>
        )}
        <RestaurantForm
          defaultValues={importDraftToPrefill(draft, cuisines.data ?? [])}
          onSubmit={handleSubmit}
          isSubmitting={isPending}
          submitLabel="Add restaurant"
          autoSuggest={!!draft.googlePlaceId}
        />
      </main>
    );
  }

  // Skip search step when Google Places key is not configured (gpConfig loaded = false)
  // Only skip after we know the config value (gpConfig !== undefined)
  const skipSearch = gpConfig !== undefined && !googlePlacesConfigured;

  if (skipSearch || step === "form") {
    return (
      <main className="mx-auto max-w-xl p-6">
        <LinkButton href="/restaurants" variant="light" size="sm" className="mb-4 -ml-2">
          ← All restaurants
        </LinkButton>
        <h1 className="mb-6 text-2xl font-bold">Add restaurant</h1>
        {submitError && (
          <Alert color="danger" className="mb-4">
            {submitError}
          </Alert>
        )}
        <RestaurantForm
          defaultValues={prefill}
          onSubmit={handleSubmit}
          isSubmitting={isPending}
          submitLabel="Add restaurant"
          autoSuggest={fromGooglePlaces}
        />
      </main>
    );
  }

  // Search step
  const results = searchData?.status === "success" ? searchData.results : [];
  const searchFailed = searchData?.status === "failed";
  const searched = searchEnabled && !isSearching && searchData !== undefined;

  return (
    <main className="mx-auto max-w-xl p-6">
      <LinkButton href="/restaurants" variant="light" size="sm" className="mb-4 -ml-2">
        ← All restaurants
      </LinkButton>
      <h1 className="mb-6 text-2xl font-bold">Add restaurant</h1>
      <p className="mb-4 text-sm text-default-500">
        Search Google Places to auto-fill restaurant details, or skip to enter them manually.
      </p>

      <div className="mb-4 flex gap-2">
        <Input
          label="Restaurant name and location"
          placeholder="e.g. Casa Bonita, Lakewood, CO"
          value={searchQuery}
          onValueChange={(v) => {
            setSearchQuery(v);
            setSearchEnabled(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && searchQuery.trim()) {
              e.preventDefault();
              setSearchEnabled(true);
            }
          }}
          className="flex-1"
        />
        <Button
          color="primary"
          isLoading={isSearching}
          isDisabled={!searchQuery.trim() || isSearching}
          onPress={() => setSearchEnabled(true)}
          className="self-end"
        >
          Search
        </Button>
      </div>

      {searchFailed && (
        <Alert color="warning" className="mb-4">
          Search failed. Try a different query or add the restaurant manually.
        </Alert>
      )}

      {searched && results.length === 0 && !searchFailed && (
        <p className="mb-4 text-sm text-default-500">No results found.</p>
      )}

      {results.length > 0 && (
        <div className="mb-4 flex flex-col gap-2">
          {results.map((result) => (
            <button
              key={result.placeId}
              type="button"
              className="rounded-lg border p-3 text-left hover:bg-default-100 cursor-pointer"
              onClick={() => {
                // Country/state come straight from Google address components.
                const country = countryCodeEnum.safeParse(result.countryCode).data ?? "US";
                const state =
                  country === "US" ? usStateEnum.safeParse(result.stateCode).data : undefined;
                setPrefill({
                  name: result.name,
                  address: result.formattedAddress,
                  country,
                  state,
                  website: result.website ?? undefined,
                  googlePlaceId: result.placeId,
                  googleRating: result.rating ?? undefined,
                  latitude: result.latitude,
                  longitude: result.longitude,
                });
                setFromGooglePlaces(true);
                setStep("form");
              }}
            >
              <p className="font-medium">{result.name}</p>
              <p className="text-sm text-default-500">{result.formattedAddress}</p>
              {result.rating !== null && (
                <p className="text-sm text-default-400">Google rating: {result.rating} / 5</p>
              )}
            </button>
          ))}
        </div>
      )}

      <Button
        variant="light"
        onPress={() => {
          setPrefill({});
          setFromGooglePlaces(false);
          setStep("form");
        }}
      >
        None of these — enter manually
      </Button>
    </main>
  );
}
