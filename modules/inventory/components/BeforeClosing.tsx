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
        isUpdated
          ? `Contagem de ${day} atualizada`
          : `A contagem de ${day} mudou`
      }
      back={back}
      screen={`antes ${isUpdated}`}
    >
      {children}
      <p>
        {isUpdated
          ? "Agora é só terminar. Esta contagem começa dos custos novos."
          : `${changedPhrase(before.changed, `a contagem de ${day}`)} Esta contagem começa dos custos dela.`}
      </p>
      <BottomBar>
        {isUpdated ? (
          <Button key="finish" loadingLabel="Terminando…" onClick={onFinish}>
            Terminar contagem
          </Button>
        ) : (
          <>
            <Button key="update" loadingLabel="Atualizando…" onClick={onUpdate}>
              Atualizar a de {day}
            </Button>
            <Button
              variant="secondary"
              loadingLabel="Terminando…"
              onClick={onFinish}
            >
              Terminar sem atualizar
            </Button>
          </>
        )}
      </BottomBar>
    </Frame>
  );
}
