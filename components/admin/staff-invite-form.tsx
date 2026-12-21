"use client";

import { useActionState } from "react";

import { createStaffInviteFromSettingsAction, type StaffInviteActionState } from "@/app/(admin)/admin/settings/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const initialState: StaffInviteActionState = {};

export function StaffInviteForm() {
  const [state, formAction, isPending] = useActionState(
    createStaffInviteFromSettingsAction,
    initialState
  );

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <label className="flex flex-col gap-2">
        <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.22em] text-primary">
          Staff email
        </span>
        <Input
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={state.email}
          required
        />
      </label>

      {state.sent && <p role="status">Invitation sent to {state.email}.</p>}

      {state.error ? (
        <p className="text-sm text-destructive">{state.error}</p>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Creating invite..." : "Email invitation"}
        </Button>
      </div>
    </form>
  );
}
