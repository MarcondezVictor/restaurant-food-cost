"use client";

// Closing a count when the one it starts from has an update to make: it is
// offered here, where it still changes what this one starts from.
import type { Back } from "@/components/ui/BackHeader";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Frame } from "@/modules/items/components/Frame";
import type { PendingCount } from "../types.ts";
import { changedPhrase } from "../value.ts";

export function BeforeClosing({
  before,
  day,
  isUpdated,
  back,
  onUpdate,
  onFinish,
  children,
}: {
  before: PendingCount;
  // "31/10"
  day: string;
  isUpdated: boolean;
  back: Back;
  onUpdate: () => Promise<unknown>;
  onFinish: () => Promise<unknown>;
  children?: React.ReactNode;
}) {
  return (
    <Frame
      title={
        isUpdated ? `Count of ${day} updated` : `The count of ${day} changed`
      }
      back={back}
      screen={`antes ${isUpdated}`}
    >
      {children}
      <p>
        {isUpdated
          ? "Now just finish. This count starts from the new costs."
          : `${changedPhrase(before.changed, `the count of ${day}`)} This count starts from its costs.`}
      </p>
      <BottomBar>
        {isUpdated ? (
          <Button key="finish" loadingLabel="Finishing…" onClick={onFinish}>
            Finish count
          </Button>
        ) : (
          <>
            <Button key="update" loadingLabel="Updating…" onClick={onUpdate}>
              Update the one of {day}
            </Button>
            <Button
              variant="secondary"
              loadingLabel="Finishing…"
              onClick={onFinish}
            >
              Finish without updating
            </Button>
          </>
        )}
      </BottomBar>
    </Frame>
  );
}
