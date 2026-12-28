// The /dev/ui gallery: every component in every state, with synthetic
// Restaurante X content only. Not a screen of the app, so it shows several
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
  { value: "admin", label: "Administrador" },
  { value: "manager", label: "Gerente" },
  { value: "chef", label: "Chef" },
];

const STOCK_COLUMNS = [
  { key: "item", label: "Insumo" },
  { key: "place", label: "Lugar" },
  { key: "counted", label: "Contado", numeric: true },
  { key: "cost", label: "Custo médio por kg, l ou un", numeric: true },
  { key: "value", label: "Valor", numeric: true },
] as const satisfies readonly Column<string>[];

type StockKey = (typeof STOCK_COLUMNS)[number]["key"];

const STOCK_ROWS: TableRow<StockKey>[] = [
  {
    id: "picanha",
    status: "real",
    cells: {
      // A row that opens something: the whole row is the target.
      item: <RowTarget href="/dev/ui">Picanha</RowTarget>,
      place: "Câmara fria",
      counted: "14,2 kg",
      cost: "R$ 89,90/kg",
      value: "R$ 1.276,58",
    },
  },
  {
    id: "limao",
    status: "informed",
    cells: {
      item: "Limão",
      place: "Bar, Cozinha",
      counted: "5 kg",
      cost: "R$ 6,00/kg",
      value: "R$ 30,00",
    },
  },
  {
    id: "bacon",
    status: "simulated",
    cells: {
      item: "Bacon em cubos",
      place: "Câmara fria",
      counted: "2,5 kg",
      cost: "R$ 35,00/kg",
      value: "R$ 87,50",
    },
  },
  {
    id: "creme",
    status: "missing",
    cells: {
      item: "Creme de leite",
      place: "Estoque seco",
      counted: "12 caixas",
      cost: "sem preço",
      value: "sem valor",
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
            Peças da tela
          </h1>
          <p className="text-body text-muted">
            Todos os componentes, em todos os estados. Dados fictícios do
            Restaurante X.
          </p>
        </header>

        <LayoutCheck />
        <RootFontSize initial={textSize} />

        <Section number={1} title="Botão">
          <ButtonStates />
          <State name="link com cara de botão">
            <ButtonLink href="/dev/ui" variant="secondary">
              Voltar para o início
            </ButtonLink>
          </State>
          <State name="botão com cara de link">
            <Button variant="link">Outra embalagem</Button>
          </State>
        </Section>

        <Section number={2} title="Campo">
          <State name="normal">
            <Field label="E-mail" name="email" type="email" />
          </State>
          <State name="com dica">
            <Field
              label="Nome do fornecedor"
              name="supplier"
              hint="Como está escrito na nota."
              defaultValue="Hortifruti Central"
            />
          </State>
          <State name="com erro">
            <Field
              label="E-mail"
              name="email-error"
              type="email"
              defaultValue="cozinha@restaurante-x"
              error="Falta o fim do e-mail. Exemplo: cozinha@restaurante-x.test"
            />
          </State>
          <State name="desabilitado">
            <Field
              label="Empresa"
              name="company"
              defaultValue="Restaurante X"
              disabled
            />
          </State>
        </Section>

        <Section number={3} title="Lista de escolha">
          <State name="nada escolhido">
            <ChoiceList label="Papel" name="role-empty" options={ROLES} />
          </State>
          <State name="com escolha">
            <ChoiceList
              label="Papel"
              name="role-picked"
              options={ROLES}
              defaultValue="manager"
            />
          </State>
          <State name="com erro">
            <ChoiceList
              label="Papel"
              name="role-error"
              options={ROLES}
              error="Escolha um papel para a pessoa."
            />
          </State>
          <State name="desabilitada">
            <ChoiceList
              label="Papel"
              name="role-disabled"
              options={ROLES}
              defaultValue="chef"
              disabled
            />
          </State>
        </Section>

        <Section number={4} title="Contador (+ e −)">
          <State name="simples, começa do valor anterior">
            <Stepper label="Garrafas de azeite" name="oil" defaultValue={6} />
          </State>
          <State name="com unidade e frações (pacote aberto)">
            <Stepper
              label="Caixas de tomate"
              name="tomato"
              unit="caixas"
              defaultValue={2.5}
              fractions
            />
          </State>
          <State name="no máximo">
            <Stepper label="Bandejas" name="trays" defaultValue={4} max={4} />
          </State>
          <State name="desabilitado">
            <Stepper
              label="Sacos de arroz"
              name="rice"
              defaultValue={3}
              disabled
            />
          </State>
        </Section>

        <Section number={5} title="Selo do dado">
          <div className="flex flex-wrap gap-2">
            {DATA_STATUSES.map((status) => (
              <StatusBadge key={status} status={status} />
            ))}
          </div>
        </Section>

        <Section number={6} title="Botão de explicação">
          <div className="flex items-center justify-between gap-3">
            <p className="text-body">Custo da comida</p>
            <InfoHint label="custo da comida">
              Quanto da venda foi gasto em comida e bebida.
            </InfoHint>
          </div>
        </Section>

        <Section number={7} title="Cartão de número">
          <NumberCard
            label="Custo da comida"
            status="real"
            value="28,4%"
            meaning="De cada R$ 100 vendidos, R$ 28,40 foram de comida."
            hint="Estoque do início + compras − estoque do fim, dividido pelas vendas."
          />
          <NumberCard
            label="Vendas do mês"
            status="informed"
            value="R$ 120.000,00"
            meaning="Total digitado pelo dono, sem taxa de serviço."
          />
          <NumberCard
            label="Custo da comida"
            status="simulated"
            value="29,1%"
            meaning="De cada R$ 100 vendidos, R$ 29,10 foram de comida."
            reason="faltam 2 notas da semana."
          />
          <NumberCard
            label="Valor do estoque"
            status="missing"
            value={null}
            meaning="Falta a contagem do estoque para calcular."
          />
        </Section>

        <Section number={8} title="Aviso com desfazer">
          <ToastDemo />
        </Section>

        <Section number={9} title="Confirmação">
          <DialogDemo />
        </Section>

        <Section number={10} title="Cabeçalho">
          <State name="da empresa, nas telas das abas">
            <AppHeader companyName="Restaurante X" roleLabel="dono" />
          </State>
          <State name="das telas de dentro, no lugar do outro">
            <BackHeader
              back={{ label: "Voltar", href: "/dev/ui" }}
              note="3 de 6"
            />
          </State>
        </Section>

        <Section number={11} title="Linhas">
          <State name="nome e detalhe">
            <Rows label="Insumos de exemplo">
              <Row href="/dev/ui" end={<StatusBadge status="missing" />}>
                <RowTitle title="Alface" line="Conta em caixa" />
              </Row>
              <Row href="/dev/ui">
                <RowTitle title="Ovo" line="Conta em bandeja" />
              </Row>
            </Rows>
          </State>
          <State name="resposta curta">
            <Rows label="Respostas de exemplo">
              <Row href="/dev/ui">
                <RowAnswer label="Conta em" answer="Bandeja" />
              </Row>
            </Rows>
          </State>
        </Section>

        <Section number={12} title="Número com medida">
          <NumberDemo />
        </Section>

        <Section number={13} title="Página do computador" wide>
          <p className="text-body text-muted">
            Do computador para cima (1024 px), o título, as ações no alto e a
            tabela. No celular, a mesma página vira coluna e a tabela vira
            lista.
          </p>
          <PageHeader
            tag="Fechada · seg 14/12"
            title="Câmara fria"
            meaning="Falta o preço de 1 insumo para dar o valor do estoque desta contagem."
            actions={
              <>
                <ButtonLink href="/dev/ui" variant="secondary">
                  Imprimir lista
                </ButtonLink>
                <ButtonLink href="/dev/ui">Ver custo da comida</ButtonLink>
              </>
            }
          />
          <PageCards label="Números da contagem">
            <NumberCard
              label="Valor do estoque"
              status="missing"
              value={null}
              meaning="Falta o preço do creme de leite para somar o que estava guardado."
            />
            <NumberCard
              label="Insumos contados"
              status="real"
              value="4 de 4"
              meaning="Todos os insumos da lista foram contados."
            />
            <NumberCard
              label="Compras do mês"
              status="informed"
              value="R$ 123.456,78"
              meaning="A soma das notas lançadas no mês."
            />
          </PageCards>
          <State name="tabela, com cada selo; a primeira linha abre algo">
            <DataTable
              label="Insumos da contagem"
              meaning="Quanto havia de cada insumo e quanto vale, pelo custo médio."
              columns={STOCK_COLUMNS}
              main="value"
              rows={STOCK_ROWS}
              empty="Nenhum insumo contado."
            />
          </State>
          <State name="tabela vazia">
            <DataTable
              label="Insumos sem contagem"
              meaning="Quanto havia de cada insumo e quanto vale, pelo custo médio."
              columns={STOCK_COLUMNS}
              main="value"
              rows={[]}
              empty="Nenhum insumo contado."
            />
          </State>
        </Section>

        <Section number={14} title="Barra de abas">
          <p className="text-body text-muted">
            Fica fixa no pé da tela, com até 5 abas. Aqui, Início é a aba atual.
            Com menos de 2 abas, a barra não aparece.
          </p>
        </Section>
        <TabBar
          tabs={[
            { label: "Início", icon: "home", href: "/dev/ui" },
            { label: "Equipe", icon: "team", href: "/dev/ui/equipe" },
          ]}
        />
      </main>
    </ToastProvider>
  );
}
