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
      <h2 className="text-subtitle font-semibold">Embalagens</h2>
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
              loadingLabel="Tirando…"
              onClick={() => takeOut(one)}
            >
              Tirar esta embalagem<span className="sr-only"> {one.name}</span>
            </Button>
          </li>
        </Rows>
      ))}
      <div className="flex flex-wrap justify-between gap-x-4">
        <Button variant="link" onClick={() => openStep("embalagem")}>
          {item.packages.length > 0 ? "Outra embalagem" : "Cadastrar embalagem"}
        </Button>
        {item.removed.length > 0 && (
          <Button variant="link" onClick={() => openStep(REMOVED_STEP)}>
            Embalagens tiradas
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
      title={`“${used.name}” ainda está em uso`}
      back={BACK_TO_ITEM}
      note={item.name}
      screen={IN_USE + used.id}
    >
      <p>Resolva isto primeiro e depois tire esta embalagem.</p>
      {counted && (
        <>
          <p>Você conta o estoque em {oneOf(used.name)}.</p>
          <Button variant="secondary" onClick={() => openStep("contagem")}>
            Contar em outra coisa
          </Button>
        </>
      )}
      {holders.map((one) => (
        <div key={one.id} className="flex flex-col gap-4">
          <p>
            {item.kind === "purchased" ? "Ela vem" : "Ela fica"} dentro de 1{" "}
            {oneOf(one.name)}.
            {!usesOf(item, [one.id]) && notes[one.id] && ` ${notes[one.id]}`}
          </p>
          <Button
            variant="secondary"
            loadingLabel="Tirando…"
            onClick={async () => {
              if (await takeOut(one)) openStep(null);
            }}
          >
            Tirar {oneOf(one.name)}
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
      title="Embalagens tiradas"
      back={BACK_TO_ITEM}
      note={item.name}
      screen={REMOVED_STEP}
      question={false}
    >
      <BringBackList
        label="Embalagens tiradas"
        empty="Nenhuma embalagem tirada."
        rows={item.removed.map((one) => ({
          id: one.id,
          name: one.name,
          line:
            one.quantity.value === null
              ? "Falta a quantidade"
              : quantityAnswer(one, item.baseUnit),
        }))}
        onRestore={restore}
      />
    </Frame>
  );
}
