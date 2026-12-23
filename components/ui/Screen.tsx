// One task per screen (AGENTS.md 9.7): a title that says what the screen
// does, then its content. Phone width, 16 px side margin; the title in the serif face. An inner screen
// says where `back` goes; without it the company header stays.
import { BackHeader, type Back } from "./BackHeader.tsx";
import { Logo } from "./Logo.tsx";

// It fills the height, so a BottomBar at its end sits at the bottom.
export const MAIN =
  "mx-auto flex w-full max-w-md flex-1 flex-col gap-4 px-gutter pt-5 pb-6";

export function Screen({
  title,
  back,
  logo = false,
  children,
}: {
  title: string;
  back?: Back;
  // The logo above the title, on screens outside a company (sign-in).
  logo?: boolean;
  children: React.ReactNode;
}) {
  return (
    <>
      {back && <BackHeader back={back} />}
      <main className={MAIN}>
        {logo && <Logo />}
        <h1 className="font-serif text-section lining-nums break-words lg:text-page">
          {title}
        </h1>
        {children}
      </main>
    </>
  );
}
