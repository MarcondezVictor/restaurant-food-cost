"use client";

// What changed after a count closed: the costs it has stored are not the ones
// of today. Here and on the count that starts from it.
import { Button, ButtonLink } from "@/components/ui/Button";
import { StatusLine } from "@/components/ui/StatusLine";
import type {
  CostChanges,
  PendingCount,
  StockTotal,
  StockValue,
} from "../types.ts";
import { changedPhrase, updatePhrase } from "../value.ts";

const CARD =
  "flex flex-col gap-3 rounded-card border border-simulated bg-surface p-4";

export type CostProps = {
  dayOf: (date: string) => string;
  // "/empresa/…/estoque"
  listPath: string;
  onUpdate: () => Promise<unknown>;
};

export function CostNotices({
  now,
  changes,
  before,
  dayOf,
  listPath,
  onUpdate,
}: CostProps & {
  now: Pick<StockTotal, "value" | "known">;
  changes: Awaited<StockValue["changes"]>;
  before: Awaited<StockValue["before"]>;
}) {
  return (
    <>
      {(!changes || !before) && (
        <StatusLine tone="danger">
          Could not check now whether a cost changed. Refresh the page to try
          again.
        </StatusLine>
      )}
      {/* First: updating it changes what this one is compared with. */}
      {before && before !== "none" && (
        <BeforeCard before={before} day={dayOf(before.date)} path={listPath} />
      )}
      {changes && changes.changed > 0 && (
        <UpdateCard now={now} changes={changes} onUpdate={onUpdate} />
      )}
    </>
  );
}

function BeforeCard({
  before,
  day,
  path,
}: {
  before: PendingCount;
  day: string;
  path: string;
}) {
  return (
    <section className={CARD}>
      <p>
        <strong>{changedPhrase(before.changed, `the count of ${day}`)}</strong>{" "}
        This one starts from its costs. Update the one of {day} first.
      </p>
      <ButtonLink href={`${path}/${before.id}`} variant="secondary">
        See the count of {day}
      </ButtonLink>
    </section>
  );
}

function UpdateCard({
  now,
  changes,
  onUpdate,
}: {
  now: Pick<StockTotal, "value" | "known">;
  changes: CostChanges;
  onUpdate: () => Promise<unknown>;
}) {
  return (
    <section className={CARD}>
      <p>
        <strong>{changedPhrase(changes.changed)}</strong>{" "}
        {updatePhrase(now, changes.total)}
      </p>
      <Button variant="secondary" loadingLabel="Updating…" onClick={onUpdate}>
        Update the value
      </Button>
    </section>
  );
}
