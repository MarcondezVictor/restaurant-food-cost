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
          ? "Está tudo contado"
          : `${items === 1 ? "Falta" : "Faltam"} ${itemsCount(items)}`
      }
      back={back}
      screen="terminar"
    >
      {children}
      {items > 0 && (
        <>
          <p>
            Dá para terminar assim. A contagem fica parcial, e o custo da comida
            sai como estimado.
          </p>
          <Rows label="Falta contar">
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
        <Button loadingLabel="Terminando…" onClick={onFinish}>
          {items === 0 ? "Terminar contagem" : "Terminar assim mesmo"}
        </Button>
        {items > 0 && (
          <Button variant="secondary" onClick={onBack}>
            Voltar e contar
          </Button>
        )}
      </BottomBar>
    </Frame>
  );
}
