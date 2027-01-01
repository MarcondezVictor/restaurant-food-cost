"use client";

// The packages of a saved item: how much fits in each one, and taking one out
// in one tap. One that is in use does not go away: its own screen says where
// it is used and leads there.
import { Button } from "@/components/ui/Button";
import { Rows } from "@/components/ui/Rows";
import { usesOf } from "../changes.ts";
import type { StoredItem } from "../stored.ts";
import { LOOSE_LABELS, quantityAnswer } from "../summary.ts";
import { oneOf } from "../text.ts";
import { BACK_TO_ITEM } from "./AnswerScreen.tsx";
import { BringBackList } from "./BringBackList.tsx";
import { Frame } from "./Frame.tsx";
import { openStep } from "./openStep.ts";
import { usePackageArchive } from "./useArchive.ts";

export const REMOVED_STEP = "embalagens-tiradas";
const IN_USE = "tirar-";

type Ids = { companyId: string; itemId: string };
type One = StoredItem["packages"][number];
type Notes = Record<string, string>;

// The package of the address, while something uses it.
export function usedPackage(item: StoredItem, step: string): One | undefined {
  return item.packages.find(
    ({ id }) => step === IN_USE + id && usesOf(item, [id]) !== null,
  );
}

// One tap takes it out, or opens what keeps it there.
function useTakeOut(ids: Ids, item: StoredItem) {
  const { remove } = usePackageArchive(ids);
  return async ({ id }: One): Promise<boolean> => {
    if (!usesOf(item, [id])) return remove(id);
    openStep(IN_USE + id);
    return false;
  };
}

export function Packages({
  ids,
  item,
  notes,
  row,
}: {
  ids: Ids;
  item: StoredItem;
  notes: Notes;
  // The answer of one package.
  row: (packageId: string) => React.ReactNode;
}) {
  const takeOut = useTakeOut(ids, item);
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-subtitle font-semibold">Packages</h2>
      {item.packages.length === 0 && (
        <p className="text-muted">{LOOSE_LABELS[item.kind]}.</p>
      )}
      {item.packages.map((one) => (
        <Rows key={one.id} label={one.name}>
          {row(one.id)}
          <li className="px-4 py-1">
            {notes[one.id] && !usesOf(item, [one.id]) && (
              <p className="pt-2 text-caption text-muted">{notes[one.id]}</p>
            )}
            <Button
              variant="dangerLink"
              loadingLabel="Removing…"
              onClick={() => takeOut(one)}
            >
              Remove this package<span className="sr-only"> {one.name}</span>
            </Button>
          </li>
        </Rows>
      ))}
      <div className="flex flex-wrap justify-between gap-x-4">
        <Button variant="link" onClick={() => openStep("embalagem")}>
          {item.packages.length > 0 ? "Another package" : "Add package"}
        </Button>
        {item.removed.length > 0 && (
          <Button variant="link" onClick={() => openStep(REMOVED_STEP)}>
            Removed packages
          </Button>
        )}
      </div>
    </section>
  );
}

export function InUse({
  ids,
  item,
  used,
  notes,
}: {
  ids: Ids;
  item: StoredItem;
  used: One;
  notes: Notes;
}) {
  const takeOut = useTakeOut(ids, item);
  const { counted, holders } = usesOf(item, [used.id])!;
  return (
    <Frame
      title={`“${used.name}” is still in use`}
      back={BACK_TO_ITEM}
      note={item.name}
      screen={IN_USE + used.id}
    >
      <p>Sort this out first, then remove this package.</p>
      {counted && (
        <>
          <p>You count the stock by {oneOf(used.name)}.</p>
          <Button variant="secondary" onClick={() => openStep("contagem")}>
            Count in something else
          </Button>
        </>
      )}
      {holders.map((one) => (
        <div key={one.id} className="flex flex-col gap-4">
          <p>
            {item.kind === "purchased" ? "It comes" : "It goes"} inside 1{" "}
            {oneOf(one.name)}.
            {!usesOf(item, [one.id]) && notes[one.id] && ` ${notes[one.id]}`}
          </p>
          <Button
            variant="secondary"
            loadingLabel="Removing…"
            onClick={async () => {
              if (await takeOut(one)) openStep(null);
            }}
          >
            Remove {oneOf(one.name)}
          </Button>
        </div>
      ))}
    </Frame>
  );
}

export function Removed({ ids, item }: { ids: Ids; item: StoredItem }) {
  const { restore } = usePackageArchive(ids);
  return (
    <Frame
      title="Removed packages"
      back={BACK_TO_ITEM}
      note={item.name}
      screen={REMOVED_STEP}
      question={false}
    >
      <BringBackList
        label="Removed packages"
        empty="No removed packages."
        rows={item.removed.map((one) => ({
          id: one.id,
          name: one.name,
          line:
            one.quantity.value === null
              ? "Quantity missing"
              : quantityAnswer(one, item.baseUnit),
        }))}
        onRestore={restore}
      />
    </Frame>
  );
}
