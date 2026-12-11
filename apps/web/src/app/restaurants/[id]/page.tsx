import { notFound } from "next/navigation";
import { Chip } from "@heroui/react";
import { LinkButton } from "@/components/LinkButton";
import { TRPCError } from "@trpc/server";
import {
  RESTAURANT_STATUS_COLORS,
  RESTAURANT_STATUS_LABELS,
  formatRelativeTime,
  formatPriceLevel,
  getCountryName,
  getTodayHours,
  safeExternalUrl,
  socialPlatformLabel,
  type OpeningHours,
} from "@forkd/shared";
import { serverTrpc } from "@/lib/trpc/server";
import { RestaurantActionsMenu } from "./_components/RestaurantActionsMenu";
import { DetailMap } from "./_components/DetailMap";
import { RatingDisplay } from "./_components/RatingDisplay";
import { RefreshGoogleRatingButton } from "./_components/RefreshGoogleRatingButton";
import { ReviewCard } from "./_components/ReviewCard";
import { AddReviewButton } from "./_components/AddReviewButton";
import { PhotoGallery } from "./_components/PhotoGallery";
import { PhotoUploadButton } from "./_components/PhotoUploadButton";
import { OpenInMapsButton } from "@/components/OpenInMapsButton";
import { ExternalLinkButton } from "@/components/ExternalLinkButton";
import { photoUrl } from "@/lib/photoUrl";

interface Props {
  params: Promise<{ id: string }>;
}

export default async function RestaurantDetailPage({ params }: Props) {
  const { id } = await params;
  const caller = await serverTrpc();

  let row: Awaited<ReturnType<typeof caller.restaurants.get>>;
  try {
    row = await caller.restaurants.get({ id });
  } catch (err) {
    if (err instanceof TRPCError && err.code === "NOT_FOUND") notFound();
    throw err;
  }

  const { configured: googlePlacesConfigured } = await caller.restaurants.googlePlacesConfigured();

  let currentUser: Awaited<ReturnType<typeof caller.auth.me>> | null = null;
  try {
    currentUser = await caller.auth.me();
  } catch {
    // not signed in — page still renders, just no actions
  }

  const canDelete =
    currentUser !== null &&
    (currentUser.isAdmin || currentUser.isOwner || row.addedByUserId === currentUser.id);

  const myReview = currentUser
    ? (row.reviews.find((r) => r.userId === currentUser.id) ?? null)
    : null;
  const otherReviews = currentUser
    ? row.reviews.filter((r) => r.userId !== currentUser.id)
    : row.reviews;

  // Stored URLs are rendered only when they are plain http(s) links — a
  // `javascript:` URL in an href would run script when tapped.
  const websiteUrl = safeExternalUrl(row.website);
  const socialUrl = safeExternalUrl(row.socialUrl);

  const statusColor = RESTAURANT_STATUS_COLORS[row.status];
  const priceLabel = formatPriceLevel(row.googlePriceLevel);
  const todayHours = getTodayHours(row.googleOpeningHours as OpeningHours | null);
  const addedBy = row.addedBy
    ? [row.addedBy.firstName, row.addedBy.lastName].filter(Boolean).join(" ")
    : null;

  const coverPhoto = row.coverPhotoId
    ? row.photos.find((p) => p.id === row.coverPhotoId)
    : row.photos[0];
  const detailCoverPhotoUrl = coverPhoto ? photoUrl(row.id, coverPhoto.id, "thumb") : null;

  return (
    <main className="mx-auto max-w-2xl p-6">
      <LinkButton href="/" variant="light" size="sm" className="mb-4 -ml-2">
        ← All restaurants
      </LinkButton>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{row.name}</h1>
        <Chip color={statusColor.color} className={statusColor.className}>
          {RESTAURANT_STATUS_LABELS[row.status]}
        </Chip>
        {priceLabel && (
          <Chip variant="flat" color="success">
            {priceLabel}
          </Chip>
        )}
        <RatingDisplay average={row.familyAverage} count={row.reviewCount} />
      </div>

      <div className="mb-4 flex flex-wrap gap-3">
        <RestaurantActionsMenu id={id} canDelete={canDelete} />
        <RefreshGoogleRatingButton
          restaurantId={id}
          googlePlacesConfigured={googlePlacesConfigured}
        />
        <OpenInMapsButton
          name={row.name}
          address={row.address}
          latitude={row.latitude}
          longitude={row.longitude}
        />
        {socialUrl && (
          <ExternalLinkButton href={socialUrl}>{socialPlatformLabel(socialUrl)}</ExternalLinkButton>
        )}
      </div>

      {(row.latitude === null || row.longitude === null) && (
        <p className="mb-4 text-sm text-warning">
          No map coordinates — use &ldquo;Refresh metadata&rdquo; to fetch them so this restaurant
          appears on the map.
        </p>
      )}

      <div className="mb-6 rounded-lg border p-4">
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          <dt className="font-medium text-default-500">Address</dt>
          <dd className="break-words">{row.address}</dd>

          {row.state && (
            <>
              <dt className="font-medium text-default-500">State</dt>
              <dd>{row.state}</dd>
            </>
          )}

          <dt className="font-medium text-default-500">Country</dt>
          <dd>{getCountryName(row.country)}</dd>

          <dt className="font-medium text-default-500">Cuisine</dt>
          <dd>{row.cuisineType?.name ?? "—"}</dd>

          {websiteUrl && (
            <>
              <dt className="font-medium text-default-500">Website</dt>
              <dd>
                <a
                  href={websiteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline break-all"
                >
                  {row.website}
                </a>
              </dd>
            </>
          )}

          {row.description && (
            <>
              <dt className="font-medium text-default-500">Description</dt>
              <dd className="max-w-prose break-words">{row.description}</dd>
            </>
          )}

          <dt className="font-medium text-default-500">Google rating</dt>
          <dd>
            {row.googleRating !== null ? `${parseFloat(row.googleRating)} / 5` : "—"}
            {row.googleRatingFetchedAt && (
              <span className="ml-2 text-xs text-default-400">
                (updated {formatRelativeTime(row.googleRatingFetchedAt)})
              </span>
            )}
          </dd>

          {todayHours.todayLabel && (
            <>
              <dt className="font-medium text-default-500">Hours today</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span>{todayHours.todayLabel}</span>
                {todayHours.openNow !== null && (
                  <Chip size="sm" variant="flat" color={todayHours.openNow ? "success" : "default"}>
                    {todayHours.openNow ? "Open now" : "Closed"}
                  </Chip>
                )}
              </dd>
            </>
          )}
        </dl>
      </div>

      <p className="mb-4 text-sm text-default-400">
        Added{addedBy ? ` by ${addedBy}` : ""} · {formatRelativeTime(row.createdAt)}
      </p>

      {row.latitude !== null && row.longitude !== null && (
        <div className="relative isolate mb-8 overflow-hidden rounded-lg border">
          <DetailMap
            id={row.id}
            name={row.name}
            status={row.status}
            latitude={row.latitude}
            longitude={row.longitude}
            googleRating={row.googleRating}
            googleRatingsTotal={row.googleRatingsTotal}
            coverPhotoUrl={detailCoverPhotoUrl}
          />
        </div>
      )}

      <section className="mb-8">
        <h2 className="mb-4 text-xl font-semibold">Reviews</h2>

        {/* mb-4 so the "Leave a review" button doesn't touch the first family
            member's review card below it. */}
        <div className="mb-4">
          {myReview ? (
            <ReviewCard review={myReview} isOwnReview={true} />
          ) : (
            currentUser && <AddReviewButton restaurantId={id} />
          )}
        </div>

        {otherReviews.map((r) => (
          <ReviewCard key={r.id} review={r} isOwnReview={false} />
        ))}

        {row.reviews.length === 0 && (
          <p className="mt-2 text-sm text-default-400">No reviews yet.</p>
        )}
      </section>

      <section className="mb-8">
        <h2 className="mb-4 text-xl font-semibold">Photos</h2>
        {currentUser && (
          <div className="mb-4">
            <PhotoUploadButton restaurantId={id} photoCount={row.photos.length} />
          </div>
        )}
        {row.photos.length > 0 ? (
          <PhotoGallery
            restaurantId={id}
            photos={row.photos}
            currentUserId={currentUser?.id ?? ""}
            isAdmin={currentUser?.isAdmin ?? false}
            isOwner={currentUser?.isOwner ?? false}
            coverPhotoId={row.coverPhotoId ?? null}
          />
        ) : (
          <p className="mt-2 text-sm text-default-400">No photos yet.</p>
        )}
      </section>
    </main>
  );
}
