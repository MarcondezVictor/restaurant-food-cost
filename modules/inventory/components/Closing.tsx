"use client";

// Closing with something not counted: what is missing, and what that means.
import type { Back } from "@/components/ui/BackHeader";
import { BottomBar } from "@/components/ui/BottomBar";
import { Button } from "@/components/ui/Button";
import { Row, Rows, RowTitle } from "@/components/ui/Rows";
import { Frame } from "@/modules/items/components/Frame";
import type { Entry } from "../counting.ts";
import { itemsCount, NO_PLACE } from "../text.ts";

export function Closing({
  missing,
  nameOf,
  hasPlaces,
  back,
  onCount,
  onFinish,
  onBack,
  children,
}: {
  missing: readonly Entry[];
  nameOf: (placeId: string | null) => string;
  hasPlaces: boolean;
  back: Back;
  onCount: (entry: Entry) => void;
  onFinish: () => unknown;
  onBack: () => void;
  children?: React.ReactNode;
}) {
  const items = new Set(missing.map((one) => one.item.id)).size;
  return (
    <Frame
      title={
        items === 0
          ? "Everything is counted"
          : `${itemsCount(items)} not counted`
      }
      back={back}
      screen="terminar"
    >
      {children}
      {items > 0 && (
        <>
          <p>
            You can finish like this. The count is partial, and the food cost is
            estimated.
          </p>
          <Rows label="Not counted">
            {missing.map((one) => (
              <Row
                key={`${one.item.id} ${one.placeId}`}
                onClick={() => onCount(one)}
              >
                <RowTitle
                  title={one.item.name}
                  line={
                    hasPlaces &&
                    (one.placeId === null ? NO_PLACE : nameOf(one.placeId))
                  }
                />
              </Row>
            ))}
          </Rows>
        </>
      )}
      <BottomBar>
        <Button loadingLabel="Finishing…" onClick={onFinish}>
          {items === 0 ? "Finish count" : "Finish anyway"}
        </Button>
        {items > 0 && (
          <Button variant="secondary" onClick={onBack}>
            Go back and count
          </Button>
        )}
      </BottomBar>
    </Frame>
  );
}
