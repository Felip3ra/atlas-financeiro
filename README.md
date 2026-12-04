# Atlas Financeiro

App desktop de finanças pessoais feito com **Tauri 2**, **Angular 17** e **Rust**, com os dados guardados localmente em **SQLite**.

> Esta é a versão `v1-tauri`. O plano é migrar para **.NET Blazor** e montar um pipeline de CI/CD (Jenkins + IIS).

## Funcionalidades

- **Lançamentos**: receitas e despesas à vista ou parceladas (divisão em centavos sem perder valor), recorrentes mensais (ex.: salário), marcar como pago/recebido, desfazer, editar e excluir.
- **Saldo em conta**: informe o saldo que aparece no banco hoje; o que já foi pago não é descontado de novo.
- **Projeção de 6 meses**: parcelas pendentes, assinaturas e lançamentos recorrentes.
- **Assinaturas**: cadastro, cancelamento (mantendo histórico) e exclusão.
- **Investimentos**:
  - Cofrinhos com meta e rendimento em % do CDI.
  - CDBs com % do CDI.
  - Reserva em dólar com atualização de cotação.
  - O rendimento é estimado só em **dias úteis**: fins de semana e feriados nacionais (calendário ANBIMA) não rendem.
- Tema claro/escuro, valores em formato brasileiro (R$ 1.234,56).

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Interface | Angular 17 (signals, control flow `@if`/`@for`), SCSS com tokens de tema, Chart.js |
| Desktop | Tauri 2 (WebView2) |
| Backend | Rust, `sqlx` (SQLite), `chrono` |
| Dados | SQLite em `%APPDATA%\com.felip.atlasfinanceiro\app.db` |

## Pré-requisitos

- [Node.js](https://nodejs.org/) 18+ (testado com 20)
- [Rust](https://www.rust-lang.org/tools/install) (stable)
- WebView2 (já vem no Windows 10/11)

## Como rodar

```powershell
npm install
npm run tauri:dev
```

Só o frontend no navegador, em **modo demonstração** com dados fictícios (sem Rust/SQLite):

```powershell
npm start
```

Depois abra http://localhost:4200.

## Testes e build

```powershell
# Testes do backend (Rust): parcelas, recorrentes, saldo, CDI, dias úteis e feriados
cd src-tauri
cargo test

# Build de produção do frontend
cd ..
npm run build
```

## Estrutura

```
src/                          Frontend Angular
  app/core/                   Tema, diálogos, toasts, ícones, utilitários de data e CDI
  app/features/finance/
    domain/                   Modelos
    infrastructure/           FinanceService (chamadas ao Tauri + dados de demonstração)
    application/              FinanceFacade (estado e regras de tela)
    presentation/             Páginas e componentes
src-tauri/                    Backend Tauri
  src/commands/finance.rs     Comandos (lançamentos, assinaturas, investimentos, CDI) + testes
  src/infrastructure/db.rs    Conexão SQLite e migrações
```

## Seus dados

O banco fica fora do projeto, em `%APPDATA%\com.felip.atlasfinanceiro\app.db`. Ele **não vai para o repositório**. Para começar do zero, feche o app e apague esse arquivo.
