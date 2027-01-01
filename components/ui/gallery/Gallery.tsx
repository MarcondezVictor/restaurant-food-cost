// The /dev/ui gallery: every component in every state, with synthetic
// Restaurant X content only. Not a screen of the app, so it shows several
// primary buttons on purpose (one per state).
import { AppHeader } from "../AppHeader.tsx";
import { Button, ButtonLink } from "../Button.tsx";
import { BackHeader } from "../BackHeader.tsx";
import { ChoiceList } from "../ChoiceList.tsx";
import {
  DataTable,
  RowTarget,
  type Column,
  type TableRow,
} from "../DataTable.tsx";
import { Field } from "../Field.tsx";
import { InfoHint } from "../InfoHint.tsx";
import { Row, RowAnswer, Rows, RowTitle } from "../Rows.tsx";
import { NumberCard } from "../NumberCard.tsx";
import { PageCards, PageHeader } from "../Page.tsx";
import { DATA_STATUSES } from "../rules.ts";
import { StatusBadge } from "../StatusBadge.tsx";
import { Stepper } from "../Stepper.tsx";
import { TabBar } from "../TabBar.tsx";
import { ToastProvider } from "../Toast.tsx";
import {
  ButtonStates,
  DialogDemo,
  NumberDemo,
  RootFontSize,
  ToastDemo,
} from "./GalleryDemos.tsx";
import { LayoutCheck } from "./LayoutCheck.tsx";

const ROLES = [
  { value: "admin", label: "Admin" },
  { value: "manager", label: "Manager" },
  { value: "chef", label: "Chef" },
];

const STOCK_COLUMNS = [
  { key: "item", label: "Ingredient" },
  { key: "place", label: "Place" },
  { key: "counted", label: "Counted", numeric: true },
  { key: "cost", label: "Average cost per kg, L or unit", numeric: true },
  { key: "value", label: "Value", numeric: true },
] as const satisfies readonly Column<string>[];

type StockKey = (typeof STOCK_COLUMNS)[number]["key"];

const STOCK_ROWS: TableRow<StockKey>[] = [
  {
    id: "picanha",
    status: "real",
    cells: {
      // A row that opens something: the whole row is the target.
      item: <RowTarget href="/dev/ui">Rump cap</RowTarget>,
      place: "Walk-in",
      counted: "14.2 kg",
      cost: "R$ 89.90/kg",
      value: "R$ 1,276.58",
    },
  },
  {
    id: "lemon",
    status: "informed",
    cells: {
      item: "Lemon",
      place: "Bar, Kitchen",
      counted: "5 kg",
      cost: "R$ 6.00/kg",
      value: "R$ 30.00",
    },
  },
  {
    id: "bacon",
    status: "simulated",
    cells: {
      item: "Diced bacon",
      place: "Walk-in",
      counted: "2.5 kg",
      cost: "R$ 35.00/kg",
      value: "R$ 87.50",
    },
  },
  {
    id: "cream",
    status: "missing",
    cells: {
      item: "Cooking cream",
      place: "Dry store",
      counted: "12 boxes",
      cost: "no price",
      value: "no value",
    },
  },
];

// Wide: it uses the room of the computer. The others keep the phone column.
function Section({
  number,
  title,
  wide = false,
  children,
}: {
  number: number;
  title: string;
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`flex flex-col gap-4 border-t border-border pt-6 ${wide ? "" : "lg:max-w-md"}`}
    >
      <h2 className="text-subtitle font-semibold">
        {number}. {title}
      </h2>
      {children}
    </section>
  );
}

function State({
  name,
  children,
}: {
  name: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption text-muted">{name}</p>
      {children}
    </div>
  );
}

export function Gallery({ textSize }: { textSize?: string }) {
  return (
    <ToastProvider>
      <main className="mx-auto flex w-full max-w-md flex-col gap-8 px-gutter pt-8 pb-40 lg:max-w-content">
        <header className="flex flex-col gap-2">
          <h1 className="font-serif text-section lining-nums lg:text-page">
            Screen parts
          </h1>
          <p className="text-body text-muted">
            Every component, in every state. Invented data of Restaurant X.
          </p>
        </header>

        <LayoutCheck />
        <RootFontSize initial={textSize} />

        <Section number={1} title="Button">
          <ButtonStates />
          <State name="link that looks like a button">
            <ButtonLink href="/dev/ui" variant="secondary">
              Back to home
            </ButtonLink>
          </State>
          <State name="button that looks like a link">
            <Button variant="link">Another package</Button>
          </State>
        </Section>

        <Section number={2} title="Field">
          <State name="normal">
            <Field label="E-mail" name="email" type="email" />
          </State>
          <State name="with a hint">
            <Field
              label="Supplier name"
              name="supplier"
              hint="As written on the invoice."
              defaultValue="Green Grocer"
            />
          </State>
          <State name="with an error">
            <Field
              label="E-mail"
              name="email-error"
              type="email"
              defaultValue="kitchen@restaurante-x"
              error="The email is missing its end, like kitchen@restaurante-x.test."
            />
          </State>
          <State name="disabled">
            <Field
              label="Company"
              name="company"
              defaultValue="Restaurant X"
              disabled
            />
          </State>
        </Section>

        <Section number={3} title="Choice list">
          <State name="nothing picked">
            <ChoiceList label="Role" name="role-empty" options={ROLES} />
          </State>
          <State name="picked">
            <ChoiceList
              label="Role"
              name="role-picked"
              options={ROLES}
              defaultValue="manager"
            />
          </State>
          <State name="with an error">
            <ChoiceList
              label="Role"
              name="role-error"
              options={ROLES}
              error="Pick a role."
            />
          </State>
          <State name="disabled">
            <ChoiceList
              label="Role"
              name="role-disabled"
              options={ROLES}
              defaultValue="chef"
              disabled
            />
          </State>
        </Section>

        <Section number={4} title="Stepper (+ and −)">
          <State name="plain, starts from the last value">
            <Stepper label="Bottles of olive oil" name="oil" defaultValue={6} />
          </State>
          <State name="with a unit and fractions (open pack)">
            <Stepper
              label="Boxes of tomatoes"
              name="tomato"
              unit="boxes"
              defaultValue={2.5}
              fractions
            />
          </State>
          <State name="at the maximum">
            <Stepper label="Trays" name="trays" defaultValue={4} max={4} />
          </State>
          <State name="disabled">
            <Stepper
              label="Bags of rice"
              name="rice"
              defaultValue={3}
              disabled
            />
          </State>
        </Section>

        <Section number={5} title="Data status">
          <div className="flex flex-wrap gap-2">
            {DATA_STATUSES.map((status) => (
              <StatusBadge key={status} status={status} />
            ))}
          </div>
        </Section>

        <Section number={6} title="Info button">
          <div className="flex items-center justify-between gap-3">
            <p className="text-body">Food cost</p>
            <InfoHint label="food cost">
              How much of the sales went to food and beverage.
            </InfoHint>
          </div>
        </Section>

        <Section number={7} title="Number card">
          <NumberCard
            label="Food cost"
            status="real"
            value="28.4%"
            meaning="Sales: R$ 120,000.00."
            hint="Opening stock + purchases − closing stock, divided by the sales."
          />
          <NumberCard
            label="Sales this month"
            status="informed"
            value="R$ 120,000.00"
            meaning="Typed by the owner, without service charge."
          />
          <NumberCard
            label="Food cost"
            status="simulated"
            value="29.1%"
            meaning="Sales: R$ 120,000.00."
            reason="2 invoices of the week are missing."
          />
          <NumberCard
            label="Stock value"
            status="missing"
            value={null}
            meaning="Needs a stock count."
          />
        </Section>

        <Section number={8} title="Message with undo">
          <ToastDemo />
        </Section>

        <Section number={9} title="Confirmation">
          <DialogDemo />
        </Section>

        <Section number={10} title="Header">
          <State name="of the company, on the tab screens">
            <AppHeader companyName="Restaurant X" roleLabel="owner" />
          </State>
          <State name="of the inner screens, in its place">
            <BackHeader
              back={{ label: "Back", href: "/dev/ui" }}
              note="3 of 6"
            />
          </State>
        </Section>

        <Section number={11} title="Rows">
          <State name="name and detail">
            <Rows label="Example ingredients">
              <Row href="/dev/ui" end={<StatusBadge status="missing" />}>
                <RowTitle title="Lettuce" line="Counted by the box" />
              </Row>
              <Row href="/dev/ui">
                <RowTitle title="Egg" line="Counted by the tray" />
              </Row>
            </Rows>
          </State>
          <State name="short answer">
            <Rows label="Example answers">
              <Row href="/dev/ui">
                <RowAnswer label="Counted by" answer="Tray" />
              </Row>
            </Rows>
          </State>
        </Section>

        <Section number={12} title="Number with a unit">
          <NumberDemo />
        </Section>

        <Section number={13} title="Computer page" wide>
          <p className="text-body text-muted">
            From 1024 px up: the title, the actions at the top and the table. On
            the phone, the same page is one column and the table a list.
          </p>
          <PageHeader
            tag="Closed · Mon 14 Dec"
            title="Walk-in"
            meaning="1 ingredient has no price, so the stock value is missing."
            actions={
              <>
                <ButtonLink href="/dev/ui" variant="secondary">
                  Print list
                </ButtonLink>
                <ButtonLink href="/dev/ui">See food cost</ButtonLink>
              </>
            }
          />
          <PageCards label="Count numbers">
            <NumberCard
              label="Stock value"
              status="missing"
              value={null}
              meaning="Cooking cream has no price."
            />
            <NumberCard
              label="Ingredients counted"
              status="real"
              value="4 of 4"
              meaning="All counted."
            />
            <NumberCard
              label="Purchases this month"
              status="informed"
              value="R$ 123,456.78"
              meaning="Invoices added this month."
            />
          </PageCards>
          <State name="table, with each status; the first row opens something">
            <DataTable
              label="Ingredients of the count"
              meaning="How much of each, valued at the average cost."
              columns={STOCK_COLUMNS}
              main="value"
              rows={STOCK_ROWS}
              empty="No ingredient counted."
            />
          </State>
          <State name="empty table">
            <DataTable
              label="Ingredients not counted"
              meaning="How much of each, valued at the average cost."
              columns={STOCK_COLUMNS}
              main="value"
              rows={[]}
              empty="No ingredient counted."
            />
          </State>
        </Section>

        <Section number={14} title="Tab bar">
          <p className="text-body text-muted">
            Fixed at the bottom, with up to 5 tabs. Here Home is the current
            tab. With fewer than 2 tabs there is no bar.
          </p>
        </Section>
        <TabBar
          tabs={[
            { label: "Home", icon: "home", href: "/dev/ui" },
            { label: "Team", icon: "team", href: "/dev/ui/equipe" },
          ]}
        />
      </main>
    </ToastProvider>
  );
}
