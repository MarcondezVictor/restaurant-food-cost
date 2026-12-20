// One task per screen (AGENTS.md 9.7): a title that says what the screen
// does, then its content. Phone width, 16 px side margin. An inner screen
// says where `back` goes; without it the company header stays.
import { BackHeader, type Back } from "./BackHeader.tsx";

// It fills the height, so a BottomBar at its end sits at the bottom.
export const MAIN =
  "mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-gutter pt-5 pb-6";

export function Screen({
  title,
  back,
  children,
}: {
  title: string;
  back?: Back;
  children: React.ReactNode;
}) {
  return (
    <>
      {back && <BackHeader back={back} />}
      <main className={MAIN}>
        <h1 className="text-title font-semibold break-words">{title}</h1>
        {children}
      </main>
    </>
  );
}
