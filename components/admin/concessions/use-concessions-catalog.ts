"use client";

import { useEffect, useRef, useState } from "react";

import { toast } from "sonner";

import {
  buildConcessionsDataset,
  shouldPersistAvailabilityRow,
  toVenueItemAvailabilityCreateInput,
  toVenueItemAvailabilityUpdateInput,
  toVenueItemCreateInput,
  toVenueItemUpdateInput,
  type ConcessionsCatalogItem,
  type ConcessionsDataset,
} from "@/lib/admin/concessions";
import { getAmplifyClient } from "@/lib/amplify/client";
import { createCatalogRefresh } from "./catalog-refresh";

type ModelOperationError = { message: string };
const concessionsTheaterSelection = ["id", "name"] as const;

function joinErrors(errors?: readonly ModelOperationError[]) {
  return errors?.map((error) => error.message).join("; ") ?? "An unexpected error occurred.";
}

function toUserActionErrorMessage(
  message: string,
  fallback: string
) {
  if (
    /amplify|appsync|apiKey|schema|VenueItem|VenueItemAvailability/i.test(message)
  ) {
    return fallback;
  }

  return message;
}

function getVenueItemModel(client: ReturnType<typeof getAmplifyClient>) {
  const model = (client.models as Record<string, unknown>).VenueItem;

  if (!model) {
    throw new Error(
      "Catalog items are not available right now. Refresh the page and try again."
    );
  }

  return model as typeof client.models.VenueItem;
}

function getVenueItemAvailabilityModel(client: ReturnType<typeof getAmplifyClient>) {
  const model = (client.models as Record<string, unknown>).VenueItemAvailability;

  if (!model) {
    throw new Error(
      "Item availability is not available right now. Refresh the page and try again."
    );
  }

  return model as typeof client.models.VenueItemAvailability;
}

async function fetchConcessionsDataset() {
  const client = getAmplifyClient();
  const venueItemModel = getVenueItemModel(client);
  const availabilityModel = getVenueItemAvailabilityModel(client);

  const [itemsResult, availabilityResult, theatersResult] = await Promise.all([
    venueItemModel.list({ authMode: "userPool" }),
    availabilityModel.list({ authMode: "userPool" }),
    client.models.Theater.list({
      authMode: "userPool",
      selectionSet: concessionsTheaterSelection,
    }),
  ]);

  const firstError =
    itemsResult.errors?.[0] ??
    availabilityResult.errors?.[0] ??
    theatersResult.errors?.[0];

  if (firstError) {
    throw new Error(joinErrors([firstError]));
  }

  return buildConcessionsDataset({
    items: itemsResult.data,
    availability: availabilityResult.data,
    theaters: theatersResult.data,
  });
}

async function syncAvailabilityRows(
  itemId: string,
  availability: ConcessionsCatalogItem["availability"]
) {
  const client = getAmplifyClient();
  const availabilityModel = getVenueItemAvailabilityModel(client);

  const toPersist = availability
    .map((row) => ({ ...row, itemId }))
    .filter(shouldPersistAvailabilityRow);
  const toDelete = availability
    .map((row) => ({ ...row, itemId }))
    .filter((row) => row.id && !shouldPersistAvailabilityRow(row));

  const writes = await Promise.all([
    ...toPersist.map((row) =>
      row.id
        ? availabilityModel.update(toVenueItemAvailabilityUpdateInput(row), {
            authMode: "userPool",
          })
        : availabilityModel.create(toVenueItemAvailabilityCreateInput(row), {
            authMode: "userPool",
          })
    ),
    ...toDelete.map((row) =>
      availabilityModel.delete({ id: row.id! }, { authMode: "userPool" })
    ),
  ]);

  const errors = writes.flatMap((result) => result.errors ?? []);

  if (errors.length) {
    throw new Error(joinErrors(errors));
  }
}

async function createVenueItem(input: ConcessionsCatalogItem) {
  const client = getAmplifyClient();
  const venueItemModel = getVenueItemModel(client);
  const result = await venueItemModel.create(
    toVenueItemCreateInput(input),
    { authMode: "userPool" }
  );

  if (result.errors?.length || !result.data) {
    throw new Error(joinErrors(result.errors));
  }

  await syncAvailabilityRows(result.data.id, input.availability);

  return result.data;
}

async function updateVenueItem(input: ConcessionsCatalogItem) {
  const client = getAmplifyClient();
  const venueItemModel = getVenueItemModel(client);
  const result = await venueItemModel.update(
    toVenueItemUpdateInput(input),
    { authMode: "userPool" }
  );

  if (result.errors?.length || !result.data) {
    throw new Error(joinErrors(result.errors));
  }

  await syncAvailabilityRows(result.data.id, input.availability);

  return result.data;
}

async function duplicateVenueItem(item: ConcessionsCatalogItem) {
  return createVenueItem({
    ...item,
    id: "new-item",
    name: `${item.name} Copy`,
    sku: `${item.sku}-COPY`,
    availability: item.availability.map((row) => ({
      ...row,
      id: undefined,
      itemId: "new-item",
    })),
  });
}

async function toggleVenueItemActive(item: ConcessionsCatalogItem) {
  const client = getAmplifyClient();
  const venueItemModel = getVenueItemModel(client);
  const result = await venueItemModel.update(
    {
      id: item.id,
      isActive: !item.isActive,
    },
    { authMode: "userPool" }
  );

  if (result.errors?.length) {
    throw new Error(joinErrors(result.errors));
  }
}

async function deleteVenueItem(item: ConcessionsCatalogItem) {
  const client = getAmplifyClient();
  const venueItemModel = getVenueItemModel(client);
  const availabilityModel = getVenueItemAvailabilityModel(client);

  const availabilityDeletes = item.availability
    .filter((row) => Boolean(row.id))
    .map((row) => availabilityModel.delete({ id: row.id! }, { authMode: "userPool" }));

  const availabilityResults = await Promise.all(availabilityDeletes);
  const availabilityErrors = availabilityResults.flatMap((result) => result.errors ?? []);

  if (availabilityErrors.length) {
    throw new Error(joinErrors(availabilityErrors));
  }

  const result = await venueItemModel.delete({ id: item.id }, { authMode: "userPool" });

  if (result.errors?.length) {
    throw new Error(joinErrors(result.errors));
  }
}

export function useConcessionsCatalog({
  initialData,
  initialError = null,
}: {
  initialData: ConcessionsDataset;
  initialError?: string | null;
}) {
  const [data, setData] = useState(initialData);
  const [error, setError] = useState<string | null>(initialError);
  const needsInitialFetch = !initialData.items.length && !initialData.theaters.length && !initialError;
  const [isLoading, setIsLoading] = useState(needsInitialFetch);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const catalogRefresh = useRef<ReturnType<typeof createCatalogRefresh<ConcessionsDataset>> | null>(null);

  async function refreshData(options?: { silent?: boolean }) {
    const controller = catalogRefresh.current;
    if (!controller) return;
    if (!options?.silent) {
      setIsLoading(true);
    }

    try {
      await controller.refresh();
    } finally {
      if (!options?.silent && catalogRefresh.current === controller) {
        setIsLoading(false);
      }
    }
  }

  useEffect(() => {
    let cancelled = false;
    const subscriptions: { unsubscribe(): void }[] = [];
    const controller = createCatalogRefresh(
      fetchConcessionsDataset,
      (nextData) => {
        setData(nextData);
        setError(null);
      },
      (cause) => {
        setError(cause instanceof Error ? cause.message : "Unable to load concessions data.");
      },
    );
    catalogRefresh.current = controller;

    if (needsInitialFetch) {
      void controller.refresh().finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    }

    async function subscribe() {
      const client = getAmplifyClient();
      const items = getVenueItemModel(client);
      const availability = getVenueItemAvailabilityModel(client);
      const options = { authMode: "userPool" } as const;
      subscriptions.push(items.onCreate(options).subscribe({ next: controller.schedule }));
      subscriptions.push(items.onUpdate(options).subscribe({ next: controller.schedule }));
      subscriptions.push(items.onDelete(options).subscribe({ next: controller.schedule }));
      subscriptions.push(availability.onCreate(options).subscribe({ next: controller.schedule }));
      subscriptions.push(availability.onUpdate(options).subscribe({ next: controller.schedule }));
      subscriptions.push(availability.onDelete(options).subscribe({ next: controller.schedule }));
    }

    subscribe().catch((cause: unknown) => {
      if (!cancelled) {
        setError(cause instanceof Error ? cause.message : "Unable to start concessions subscriptions.");
      }
    });

    return () => {
      cancelled = true;
      controller.dispose();
      catalogRefresh.current = null;
      subscriptions.forEach((subscription) => subscription.unsubscribe());
    };
  }, [needsInitialFetch]);

  async function saveItem(item: ConcessionsCatalogItem, mode: "create" | "edit") {
    setIsSaving(true);
    setSaveError(null);

    try {
      if (mode === "create") {
        await createVenueItem(item);
        toast.success("Catalog item created.", {
          description: "The item is ready to manage across your theaters.",
        });
      } else {
        await updateVenueItem(item);
        toast.success("Catalog item saved.", {
          description: "Your latest changes are now live in the catalog.",
        });
      }

      await refreshData({ silent: true });
    } catch (saveItemError) {
      const message =
        saveItemError instanceof Error
          ? toUserActionErrorMessage(
              saveItemError.message,
              "We couldn't save this item right now. Please try again."
            )
          : "Unable to save the catalog item.";
      setSaveError(message);
      toast.error("Save failed.", { description: message });
      throw saveItemError;
    } finally {
      setIsSaving(false);
    }
  }

  async function duplicateItem(item: ConcessionsCatalogItem) {
    try {
      await duplicateVenueItem(item);
      toast.success("Catalog item duplicated.", {
        description: "A copy has been added to the catalog.",
      });
      await refreshData({ silent: true });
    } catch (duplicateError) {
      const message =
        duplicateError instanceof Error
          ? toUserActionErrorMessage(
              duplicateError.message,
              "We couldn't duplicate this item right now. Please try again."
            )
          : "Unable to duplicate the item.";
      toast.error("Duplicate failed.", { description: message });
    }
  }

  async function toggleItemActive(item: ConcessionsCatalogItem) {
    try {
      await toggleVenueItemActive(item);
      await refreshData({ silent: true });
      toast.success(item.isActive ? "Catalog item deactivated." : "Catalog item activated.", {
        description: item.isActive
          ? "The item is no longer active in the catalog."
          : "The item is now active in the catalog.",
      });
    } catch (toggleError) {
      const message =
        toggleError instanceof Error
          ? toUserActionErrorMessage(
              toggleError.message,
              "We couldn't update this item right now. Please try again."
            )
          : "Unable to update item status.";
      toast.error("Status update failed.", { description: message });
    }
  }

  async function deleteItem(item: ConcessionsCatalogItem) {
    setIsSaving(true);
    setSaveError(null);

    try {
      await deleteVenueItem(item);
      await refreshData({ silent: true });
      toast.success("Catalog item deleted.", {
        description: "The item has been removed from the concessions catalog.",
      });
    } catch (deleteError) {
      const message =
        deleteError instanceof Error
          ? toUserActionErrorMessage(
              deleteError.message,
              "We couldn't delete this item right now. Please try again."
            )
          : "Unable to delete the item.";
      setSaveError(message);
      toast.error("Delete failed.", { description: message });
      throw deleteError;
    } finally {
      setIsSaving(false);
    }
  }

  return {
    data,
    error,
    isLoading,
    isSaving,
    saveError,
    clearSaveError: () => setSaveError(null),
    refreshData,
    saveItem,
    duplicateItem,
    toggleItemActive,
    deleteItem,
  };
}
