import { ConcessionsInventoryView } from "@/components/admin/concessions/concessions-inventory-view";
import { buildConcessionsDataset } from "@/lib/admin/concessions";
import {
  listPublicTheatersFromAmplify,
  listPublicVenueItemAvailabilityFromAmplify,
  listPublicVenueItemsFromAmplify,
} from "@/lib/amplify/public-server";

async function loadInventory() {
  try {
    const [itemsResult, availabilityResult, theatersResult] = await Promise.all([
      listPublicVenueItemsFromAmplify(),
      listPublicVenueItemAvailabilityFromAmplify(),
      listPublicTheatersFromAmplify(),
    ]);

    const errorMessages = [
      ...(itemsResult.errors?.map((error) => error.message) ?? []),
      ...(availabilityResult.errors?.map((error) => error.message) ?? []),
      ...(theatersResult.errors?.map((error) => error.message) ?? []),
    ];

    return {
      initialData: buildConcessionsDataset({
        items: itemsResult.data,
        availability: availabilityResult.data,
        theaters: theatersResult.data,
      }),
      initialError: errorMessages.length ? errorMessages.join("; ") : null,
    };
  } catch (error) {
    return {
      initialData: { items: [], theaters: [] },
      initialError: error instanceof Error ? error.message : "Unable to load concessions data.",
    };
  }
}

export default async function AdminConcessionsPage() {
  const inventory = await loadInventory();
  return <ConcessionsInventoryView {...inventory} />;
}
