use chrono::{Datelike, Local, Months, NaiveDate};
use serde::{Deserialize, Serialize};
use sqlx::{FromRow, Sqlite, QueryBuilder};
use tauri::State;

use crate::error::AppError;
use crate::state::AppState;

const OPENING_BALANCE_KEY: &str = "opening_balance";
const CDI_RATE_KEY: &str = "cdi_annual_rate";
/// Dias úteis por ano usados pelo mercado para o CDI.
const BUSINESS_DAYS_PER_YEAR: f64 = 252.0;

const INVESTMENT_COLUMNS: &str = r#"
    id,
    nome AS name,
    tipo AS investment_type,
    valor_aplicado AS invested_amount,
    valor_atual AS current_amount,
    taxa_rendimento AS yield_rate,
    data_aplicacao AS application_date,
    moeda AS currency,
    data_vencimento AS maturity_date,
    percentual_cdi AS cdi_percentage,
    quantidade_moeda AS currency_quantity,
    cotacao_compra AS purchase_quote,
    COALESCE(data_valor, data_aplicacao) AS valuation_date
"#;

/// Data de hoje no fuso horário local da máquina (o SQLite `CURRENT_DATE` é sempre UTC).
fn today() -> NaiveDate {
    Local::now().date_naive()
}

/// Arredonda valores monetários para centavos antes de gravar.
fn round2(value: f64) -> f64 {
    (value * 100.0).round() / 100.0
}

fn ensure_positive_amount(value: f64, field_name: &str) -> Result<f64, AppError> {
    if !value.is_finite() || value <= 0.0 {
        return Err(AppError::Validation(format!("{field_name} deve ser maior que zero.")));
    }
    Ok(round2(value))
}

fn ensure_found(rows_affected: u64, entity: &str) -> Result<(), AppError> {
    if rows_affected == 0 {
        return Err(AppError::Validation(format!("{entity} não encontrado(a).")));
    }
    Ok(())
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateInstallmentPurchaseInput {
    pub description: String,
    pub category: String,
    pub transaction_type: String,
    pub total_amount: f64,
    pub total_installments: i32,
    pub card_id: Option<String>,
    pub purchase_date: String,
    pub first_due_date: String,
    #[serde(default)]
    pub recurring_monthly: bool,
    /// Lançamento à vista já pago/recebido: a parcela única nasce como PAGO.
    #[serde(default)]
    pub mark_as_paid: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateTransactionParentInput {
    pub description: String,
    pub category: String,
    pub transaction_type: String,
    pub card_id: Option<String>,
    pub purchase_date: String,
    /// Só para lançamentos recorrentes: novo valor mensal (vale do mês atual em diante).
    #[serde(default)]
    pub monthly_amount: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInstallmentInput {
    pub amount: f64,
    pub due_date: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSubscriptionInput {
    pub name: String,
    pub amount: f64,
    pub due_day: i32,
    pub category: String,
    pub start_date: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSubscriptionInput {
    pub name: String,
    pub amount: f64,
    pub due_day: i32,
    pub category: String,
    pub start_date: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveInvestmentInput {
    pub name: String,
    pub investment_type: String,
    pub application_date: String,
    pub currency: String,
    pub invested_amount: Option<String>,
    pub current_amount: Option<String>,
    pub maturity_date: Option<String>,
    pub cdi_percentage: Option<String>,
    pub target_amount: Option<String>,
    pub quantity_usd: Option<String>,
    pub purchase_quote: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInvestmentInput {
    pub name: String,
    pub target_amount: Option<f64>,
    /// Percentual do CDI (ex.: 100 = 100% do CDI). Só para CDB e cofrinho.
    #[serde(default)]
    pub cdi_percentage: Option<f64>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TransactionFilters {
    pub description: String,
    pub category: String,
    #[serde(rename = "type")]
    pub r#type: String,
    pub month: String,
}

#[derive(Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct TransactionParentDto {
    pub id: i64,
    pub original_name: String,
    pub category: String,
    pub transaction_type: String,
    pub total_amount: f64,
    pub total_installments: i32,
    pub card_id: Option<String>,
    pub purchase_date: NaiveDate,
    pub recurring_monthly: bool,
}

#[derive(Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct InstallmentDto {
    pub id: i64,
    pub parent_transaction_id: i64,
    pub installment_number: i32,
    pub amount: f64,
    pub due_date: NaiveDate,
    pub payment_status: String,
    pub paid_at: Option<NaiveDate>,
}

#[derive(Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionDto {
    pub id: i64,
    pub name: String,
    pub amount: f64,
    pub due_day: i32,
    pub category: String,
    pub start_date: NaiveDate,
    pub status: String,
    pub cancellation_date: Option<NaiveDate>,
}

#[derive(Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct InvestmentDto {
    pub id: i64,
    pub name: String,
    pub investment_type: String,
    pub invested_amount: f64,
    pub current_amount: f64,
    pub yield_rate: Option<String>,
    pub application_date: NaiveDate,
    pub currency: String,
    pub maturity_date: Option<NaiveDate>,
    pub cdi_percentage: Option<f64>,
    pub currency_quantity: Option<f64>,
    pub purchase_quote: Option<f64>,
    /// Data do último valor conhecido (base para estimar o rendimento até hoje).
    pub valuation_date: NaiveDate,
}

#[derive(Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct InvestmentGoalDto {
    pub id: i64,
    pub investment_id: i64,
    pub goal_name: String,
    pub target_amount: f64,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveInvestmentResult {
    pub investment: InvestmentDto,
    pub goal: Option<InvestmentGoalDto>,
}

#[derive(Debug, Serialize, FromRow)]
#[serde(rename_all = "camelCase")]
pub struct MonthlySummary {
    pub income: f64,
    pub expense: f64,
    pub balance: f64,
    pub current_balance: f64,
    pub transactions: i64,
}

async fn load_opening_balance(
    executor: &sqlx::SqlitePool,
) -> Result<f64, crate::error::AppError> {
    sqlx::query_scalar::<_, f64>(
        r#"
        SELECT CAST(COALESCE(
            (
                SELECT value
                FROM app_settings
                WHERE key = $1
            ),
            0
        ) AS REAL)
        "#,
    )
    .bind(OPENING_BALANCE_KEY)
    .fetch_one(executor)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao carregar o saldo inicial: {}", e)))
}

#[tauri::command]
pub async fn create_installment_purchase(
    input: CreateInstallmentPurchaseInput,
    state: State<'_, AppState>,
) -> Result<TransactionParentDto, crate::error::AppError> {
    if input.total_installments <= 0 {
        return Err(crate::error::AppError::Validation("Total de parcelas deve ser maior que zero.".to_string()));
    }
    if input.description.trim().is_empty() {
        return Err(AppError::Validation("A descrição é obrigatória.".to_string()));
    }
    validate_transaction_type(&input.transaction_type)?;
    let total_amount = ensure_positive_amount(input.total_amount, "O valor total")?;
    if input.recurring_monthly && input.total_installments != 1 {
        return Err(AppError::Validation("Lançamentos recorrentes devem ser à vista (1 ocorrência por mês).".to_string()));
    }
    if total_amount < 0.01 * input.total_installments as f64 {
        return Err(AppError::Validation("Cada parcela precisa ter pelo menos R$ 0,01.".to_string()));
    }

    let purchase_date = parse_date(&input.purchase_date)?;
    let first_due_date = parse_date(&input.first_due_date)?;
    let amounts = split_installments(total_amount, input.total_installments as usize);
    let settle_now = input.mark_as_paid && input.total_installments == 1 && first_due_date <= today();

    let mut transaction = state
        .db
        .begin()
        .await
        .map_err(|e| crate::error::AppError::Database(format!("Falha ao iniciar a transação da compra parcelada: {}", e)))?;

    let parent = sqlx::query_as::<_, TransactionParentDto>(
        r#"
        INSERT INTO transacoes_pai
            (nome_original, categoria, tipo_transacao, valor_total, total_parcelas, cartao_id, data_compra, recorrente_mensal)
        VALUES
            ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING
            id,
            nome_original AS original_name,
            categoria AS category,
            tipo_transacao AS transaction_type,
            valor_total AS total_amount,
            total_parcelas AS total_installments,
            cartao_id AS card_id,
            data_compra AS purchase_date,
            CAST(recorrente_mensal AS INTEGER) AS recurring_monthly
        "#,
    )
    .bind(input.description.trim())
    .bind(&input.category)
    .bind(&input.transaction_type)
    .bind(total_amount)
    .bind(input.total_installments)
    .bind(&input.card_id)
    .bind(purchase_date)
    .bind(input.recurring_monthly)
    .fetch_one(&mut *transaction)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao inserir a transação pai: {}", e)))?;

    for (index, amount) in amounts.iter().enumerate() {
        let due_date = first_due_date
            .checked_add_months(Months::new(index as u32))
            .ok_or_else(|| crate::error::AppError::Validation("Erro ao calcular a data de vencimento da parcela.".to_string()))?;

        sqlx::query(
            r#"
            INSERT INTO parcelas
                (transacao_pai_id, numero_parcela, valor_parcela, data_vencimento, status_pagamento, data_pagamento)
            VALUES
                ($1, $2, $3, $4, $5, $6)
            "#,
        )
        .bind(parent.id)
        .bind((index + 1) as i32)
        .bind(*amount)
        .bind(due_date)
        .bind(if settle_now { "PAGO" } else { "PENDENTE" })
        .bind(if settle_now { Some(due_date) } else { None })
        .execute(&mut *transaction)
        .await
        .map_err(|e| crate::error::AppError::Database(format!("Falha ao inserir as parcelas: {}", e)))?;
    }

    transaction
        .commit()
        .await
        .map_err(|e| crate::error::AppError::Database(format!("Falha ao confirmar a compra parcelada: {}", e)))?;

    if input.recurring_monthly {
        // Se a data for no passado, cria logo as ocorrências até o mês atual.
        materialize_recurring_entries(&state.db).await?;
    }

    Ok(parent)
}

#[tauri::command]
pub async fn update_transacao_pai(
    id: i64,
    input: UpdateTransactionParentInput,
    state: State<'_, AppState>,
) -> Result<TransactionParentDto, crate::error::AppError> {
    if input.description.trim().is_empty() {
        return Err(AppError::Validation("A descrição é obrigatória.".to_string()));
    }
    validate_transaction_type(&input.transaction_type)?;
    let purchase_date = parse_date(&input.purchase_date)?;
    let monthly_amount = input
        .monthly_amount
        .map(|value| ensure_positive_amount(value, "O valor mensal"))
        .transpose()?;

    let mut transaction = state.db.begin().await?;

    if let Some(amount) = monthly_amount {
        // Novo valor mensal: vale para a recorrência e para as ocorrências pendentes
        // do mês atual em diante. O histórico já pago não muda.
        let (month_start, _) = projection_range(1)?;
        sqlx::query("UPDATE transacoes_pai SET valor_total = $2 WHERE id = $1 AND recorrente_mensal = 1")
            .bind(id)
            .bind(amount)
            .execute(&mut *transaction)
            .await?;
        sqlx::query(
            r#"
            UPDATE parcelas
            SET valor_parcela = $2, updated_at = CURRENT_TIMESTAMP
            WHERE transacao_pai_id = $1
              AND status_pagamento = 'PENDENTE'
              AND data_vencimento >= $3
              AND EXISTS (SELECT 1 FROM transacoes_pai WHERE id = $1 AND recorrente_mensal = 1)
            "#,
        )
        .bind(id)
        .bind(amount)
        .bind(month_start)
        .execute(&mut *transaction)
        .await?;
    }

    let parent = sqlx::query_as::<_, TransactionParentDto>(
        r#"
        UPDATE transacoes_pai
        SET
            nome_original = $2,
            categoria = $3,
            tipo_transacao = $4,
            cartao_id = $5,
            data_compra = $6,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING
            id,
            nome_original AS original_name,
            categoria AS category,
            tipo_transacao AS transaction_type,
            valor_total AS total_amount,
            total_parcelas AS total_installments,
            cartao_id AS card_id,
            data_compra AS purchase_date,
            CAST(recorrente_mensal AS INTEGER) AS recurring_monthly
        "#,
    )
    .bind(id)
    .bind(input.description.trim())
    .bind(&input.category)
    .bind(&input.transaction_type)
    .bind(&input.card_id)
    .bind(purchase_date)
    .fetch_one(&mut *transaction)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao atualizar a transação pai: {}", e)))?;

    transaction.commit().await?;
    Ok(parent)
}

#[tauri::command]
pub async fn update_parcela(
    id: i64,
    input: UpdateInstallmentInput,
    state: State<'_, AppState>,
) -> Result<InstallmentDto, crate::error::AppError> {
    let amount = ensure_positive_amount(input.amount, "O valor da parcela")?;
    let due_date = parse_date(&input.due_date)?;

    let mut transaction = state.db.begin().await?;

    let installment = sqlx::query_as::<_, InstallmentDto>(
        r#"
        UPDATE parcelas
        SET
            valor_parcela = $2,
            data_vencimento = $3,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING
            id,
            transacao_pai_id AS parent_transaction_id,
            numero_parcela AS installment_number,
            valor_parcela AS amount,
            data_vencimento AS due_date,
            status_pagamento AS payment_status,
            data_pagamento AS paid_at
        "#,
    )
    .bind(id)
    .bind(amount)
    .bind(due_date)
    .fetch_one(&mut *transaction)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao atualizar a parcela: {}", e)))?;

    // Mantém o valor total da compra coerente com a soma das parcelas.
    // (Em recorrentes, valor_total é o valor mensal: editar um mês não muda os outros.)
    sqlx::query(
        r#"
        UPDATE transacoes_pai
        SET
            valor_total = (SELECT ROUND(SUM(valor_parcela), 2) FROM parcelas WHERE transacao_pai_id = $1),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1 AND recorrente_mensal = 0
        "#,
    )
    .bind(installment.parent_transaction_id)
    .execute(&mut *transaction)
    .await?;

    transaction.commit().await?;
    Ok(installment)
}

/// Cria as ocorrências reais (parcelas) dos lançamentos recorrentes até o mês atual,
/// para que cada mês possa ser marcado como pago/recebido.
///
/// - Meses anteriores ao atual entram como PAGO (presume-se que já aconteceram).
/// - O mês atual entra como PENDENTE, aguardando a confirmação do usuário.
///
/// Retorna quantas ocorrências foram criadas.
pub async fn materialize_recurring_entries(pool: &sqlx::SqlitePool) -> Result<u64, AppError> {
    let (current_month_start, next_month_start) = projection_range(1)?;

    let parents: Vec<(i64, f64)> =
        sqlx::query_as("SELECT id, valor_total FROM transacoes_pai WHERE recorrente_mensal = 1")
            .fetch_all(pool)
            .await?;

    let mut created = 0u64;
    let mut transaction = pool.begin().await?;

    for (parent_id, monthly_amount) in parents {
        let base: Option<(NaiveDate, i32)> = sqlx::query_as(
            r#"
            SELECT
                (SELECT data_vencimento FROM parcelas WHERE transacao_pai_id = $1 AND numero_parcela = 1),
                (SELECT MAX(numero_parcela) FROM parcelas WHERE transacao_pai_id = $1)
            WHERE EXISTS (SELECT 1 FROM parcelas WHERE transacao_pai_id = $1 AND numero_parcela = 1)
            "#,
        )
        .bind(parent_id)
        .fetch_optional(&mut *transaction)
        .await?;

        let Some((first_due, last_number)) = base else {
            continue;
        };

        let mut number = last_number + 1;
        loop {
            // Sempre a partir da 1ª ocorrência, para o dia não "escorregar"
            // (ex.: dia 31 → 28/fev → continua 31/mar).
            let due = first_due
                .checked_add_months(Months::new((number - 1) as u32))
                .ok_or_else(|| AppError::Internal("Data de recorrência inválida.".to_string()))?;
            if due >= next_month_start {
                break;
            }

            let settled = due < current_month_start;
            let result = sqlx::query(
                r#"
                INSERT OR IGNORE INTO parcelas
                    (transacao_pai_id, numero_parcela, valor_parcela, data_vencimento, status_pagamento, data_pagamento)
                VALUES ($1, $2, $3, $4, $5, $6)
                "#,
            )
            .bind(parent_id)
            .bind(number)
            .bind(monthly_amount)
            .bind(due)
            .bind(if settled { "PAGO" } else { "PENDENTE" })
            .bind(if settled { Some(due) } else { None })
            .execute(&mut *transaction)
            .await?;

            created += result.rows_affected();
            number += 1;
        }
    }

    transaction.commit().await?;
    if created > 0 {
        tracing::info!("{created} ocorrência(s) recorrente(s) criada(s).");
    }
    Ok(created)
}

#[tauri::command]
pub async fn sync_recurring_entries(state: State<'_, AppState>) -> Result<u64, AppError> {
    materialize_recurring_entries(&state.db).await
}

/// Encerra a recorrência mantendo o histórico. Ocorrências pendentes de meses futuros são removidas.
#[tauri::command]
pub async fn stop_recurrence(id: i64, state: State<'_, AppState>) -> Result<TransactionParentDto, AppError> {
    let (_, next_month_start) = projection_range(1)?;
    let mut transaction = state.db.begin().await?;

    let parent = sqlx::query_as::<_, TransactionParentDto>(
        r#"
        UPDATE transacoes_pai
        SET recorrente_mensal = 0, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1 AND recorrente_mensal = 1
        RETURNING
            id,
            nome_original AS original_name,
            categoria AS category,
            tipo_transacao AS transaction_type,
            valor_total AS total_amount,
            total_parcelas AS total_installments,
            cartao_id AS card_id,
            data_compra AS purchase_date,
            CAST(recorrente_mensal AS INTEGER) AS recurring_monthly
        "#,
    )
    .bind(id)
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or_else(|| AppError::Validation("Lançamento recorrente não encontrado.".to_string()))?;

    sqlx::query(
        "DELETE FROM parcelas WHERE transacao_pai_id = $1 AND status_pagamento = 'PENDENTE' AND data_vencimento >= $2",
    )
    .bind(id)
    .bind(next_month_start)
    .execute(&mut *transaction)
    .await?;

    transaction.commit().await?;
    Ok(parent)
}

#[tauri::command]
pub async fn delete_transacao_pai(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    // As parcelas são removidas em cascata (ON DELETE CASCADE + foreign_keys ligado).
    let result = sqlx::query("DELETE FROM transacoes_pai WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    ensure_found(result.rows_affected(), "Lançamento")
}

#[tauri::command]
pub async fn revert_installment_payment(
    installment_id: i64,
    state: State<'_, AppState>,
) -> Result<InstallmentDto, AppError> {
    sqlx::query_as::<_, InstallmentDto>(
        r#"
        UPDATE parcelas
        SET
            status_pagamento = 'PENDENTE',
            data_pagamento = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING
            id,
            transacao_pai_id AS parent_transaction_id,
            numero_parcela AS installment_number,
            valor_parcela AS amount,
            data_vencimento AS due_date,
            status_pagamento AS payment_status,
            data_pagamento AS paid_at
        "#,
    )
    .bind(installment_id)
    .fetch_one(&state.db)
    .await
    .map_err(|e| AppError::Database(format!("Falha ao desfazer o pagamento da parcela: {}", e)))
}

#[tauri::command]
pub async fn get_opening_balance(state: State<'_, AppState>) -> Result<f64, AppError> {
    load_opening_balance(&state.db).await
}

/// Soma (receitas − despesas) de tudo que já foi marcado como pago/recebido até hoje.
async fn load_realized_total(db: &sqlx::SqlitePool) -> Result<f64, AppError> {
    Ok(sqlx::query_scalar::<_, f64>(
        r#"
        SELECT CAST(COALESCE(SUM(
            CASE WHEN tp.tipo_transacao = 'income' THEN p.valor_parcela ELSE -p.valor_parcela END
        ), 0) AS REAL)
        FROM parcelas p
        INNER JOIN transacoes_pai tp ON tp.id = p.transacao_pai_id
        WHERE p.status_pagamento = 'PAGO'
          AND COALESCE(p.data_pagamento, p.data_vencimento) <= $1
        "#,
    )
    .bind(today())
    .fetch_one(db)
    .await?)
}

/// O usuário informa o saldo REAL da conta hoje (o que aparece no banco).
/// Como os lançamentos já pagos até hoje estão dentro desse valor, o saldo inicial
/// guardado é: saldo de hoje − (receitas − despesas já realizadas).
#[tauri::command]
pub async fn set_current_balance(amount: f64, state: State<'_, AppState>) -> Result<f64, AppError> {
    set_current_balance_impl(&state.db, amount).await
}

pub(crate) async fn set_current_balance_impl(db: &sqlx::SqlitePool, amount: f64) -> Result<f64, AppError> {
    if !amount.is_finite() {
        return Err(AppError::Validation("Saldo inválido.".to_string()));
    }
    let realized = load_realized_total(db).await?;
    store_opening_balance(db, round2(amount - realized)).await?;
    Ok(round2(amount))
}

#[tauri::command]
pub async fn set_opening_balance(amount: f64, state: State<'_, AppState>) -> Result<f64, AppError> {
    if !amount.is_finite() {
        return Err(AppError::Validation("Saldo inicial inválido.".to_string()));
    }
    store_opening_balance(&state.db, round2(amount)).await?;
    Ok(round2(amount))
}

async fn store_opening_balance(db: &sqlx::SqlitePool, amount: f64) -> Result<(), AppError> {
    sqlx::query(
        r#"
        INSERT INTO app_settings (key, value, updated_at)
        VALUES ($1, $2, CURRENT_TIMESTAMP)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
        "#,
    )
    .bind(OPENING_BALANCE_KEY)
    .bind(amount)
    .execute(db)
    .await?;
    Ok(())
}

#[tauri::command]
pub async fn add_subscription(
    input: CreateSubscriptionInput,
    state: State<'_, AppState>,
) -> Result<SubscriptionDto, crate::error::AppError> {
    validate_subscription(&input.name, input.amount, input.due_day)?;

    let start_date = parse_date(&input.start_date)?;

    sqlx::query_as::<_, SubscriptionDto>(
        r#"
        INSERT INTO assinaturas
            (nome, valor, dia_vencimento, categoria, data_inicio, status)
        VALUES
            ($1, $2, $3, $4, $5, 'ATIVO')
        RETURNING
            id,
            nome AS name,
            valor AS amount,
            dia_vencimento AS due_day,
            categoria AS category,
            data_inicio AS start_date,
            status,
            data_cancelamento AS cancellation_date
        "#,
    )
    .bind(&input.name)
    .bind(round2(input.amount))
    .bind(input.due_day)
    .bind(&input.category)
    .bind(start_date)
    .fetch_one(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao adicionar a assinatura: {}", e)))
}

#[tauri::command]
pub async fn update_assinatura(
    id: i64,
    input: UpdateSubscriptionInput,
    state: State<'_, AppState>,
) -> Result<SubscriptionDto, crate::error::AppError> {
    validate_subscription(&input.name, input.amount, input.due_day)?;
    let start_date = parse_date(&input.start_date)?;

    sqlx::query_as::<_, SubscriptionDto>(
        r#"
        UPDATE assinaturas
        SET
            nome = $2,
            valor = $3,
            dia_vencimento = $4,
            categoria = $5,
            data_inicio = $6,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING
            id,
            nome AS name,
            valor AS amount,
            dia_vencimento AS due_day,
            categoria AS category,
            data_inicio AS start_date,
            status,
            data_cancelamento AS cancellation_date
        "#,
    )
    .bind(id)
    .bind(&input.name)
    .bind(round2(input.amount))
    .bind(input.due_day)
    .bind(&input.category)
    .bind(start_date)
    .fetch_one(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao atualizar a assinatura: {}", e)))
}

#[tauri::command]
pub async fn list_subscriptions(state: State<'_, AppState>) -> Result<Vec<SubscriptionDto>, crate::error::AppError> {
    sqlx::query_as::<_, SubscriptionDto>(
        r#"
        SELECT
            id,
            nome AS name,
            valor AS amount,
            dia_vencimento AS due_day,
            categoria AS category,
            data_inicio AS start_date,
            status,
            data_cancelamento AS cancellation_date
        FROM assinaturas
        ORDER BY
            CASE WHEN status = 'ATIVO' THEN 0 ELSE 1 END,
            dia_vencimento ASC,
            nome ASC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao listar as assinaturas: {}", e)))
}

#[tauri::command]
pub async fn list_investments(state: State<'_, AppState>) -> Result<Vec<InvestmentDto>, crate::error::AppError> {
    sqlx::query_as::<_, InvestmentDto>(&format!(
        "SELECT {INVESTMENT_COLUMNS} FROM investimentos ORDER BY data_aplicacao DESC, id DESC"
    ))
    .fetch_all(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao listar os investimentos: {}", e)))
}

#[tauri::command]
pub async fn list_investment_goals(
    state: State<'_, AppState>,
) -> Result<Vec<InvestmentGoalDto>, crate::error::AppError> {
    sqlx::query_as::<_, InvestmentGoalDto>(
        r#"
        SELECT
            id,
            investimento_id AS investment_id,
            nome_meta AS goal_name,
            valor_objetivo AS target_amount
        FROM metas_investimento
        ORDER BY id DESC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao listar as metas de investimento: {}", e)))
}

#[tauri::command]
pub async fn save_investimento(input: SaveInvestmentInput, state: State<'_, AppState>) -> Result<SaveInvestmentResult, crate::error::AppError> {
    save_investimento_impl(&state.db, input).await
}

pub(crate) async fn save_investimento_impl(db: &sqlx::SqlitePool, input: SaveInvestmentInput) -> Result<SaveInvestmentResult, crate::error::AppError> {
    if input.name.trim().is_empty() {
        return Err(AppError::Validation("O nome do investimento é obrigatório.".to_string()));
    }
    let application_date = parse_date(&input.application_date)?;
    let today = today();

    let mut transaction = db
        .begin()
        .await
        .map_err(|e| crate::error::AppError::Database(format!("Falha ao iniciar o cadastro do investimento: {}", e)))?;

    let (invested_amount, current_amount, yield_rate, maturity_date, cdi_percentage, currency_quantity, purchase_quote) =
        match input.investment_type.as_str() {
            "CDB" => {
                let invested_amount = parse_decimal(
                    input.invested_amount.as_deref(),
                    "valor aplicado do CDB",
                )?;
                let cdi_percentage = parse_decimal(
                    input.cdi_percentage.as_deref(),
                    "percentual do CDI",
                )?;
                let maturity_date = input
                    .maturity_date
                    .as_deref()
                    .map(parse_date)
                    .transpose()?
                    .ok_or_else(|| crate::error::AppError::Validation("Data de vencimento do CDB é obrigatória.".to_string()))?;

                (
                    invested_amount,
                    invested_amount,
                    Some(cdi_label(cdi_percentage)),
                    Some(maturity_date),
                    Some(cdi_percentage),
                    None,
                    None,
                )
            }
            "COFRINHO" => {
                let current_amount =
                    parse_decimal(input.current_amount.as_deref(), "valor atual do cofrinho")?;
                // % do CDI é opcional no cofrinho (ex.: caixinhas que rendem 100% do CDI).
                let cdi_percentage = match input.cdi_percentage.as_deref().map(str::trim) {
                    Some(raw) if !raw.is_empty() => Some(parse_decimal(Some(raw), "percentual do CDI")?),
                    _ => None,
                };

                (
                    current_amount,
                    current_amount,
                    cdi_percentage.map(cdi_label),
                    None,
                    cdi_percentage,
                    None,
                    None,
                )
            }
            "MOEDA_ESTRANGEIRA" => {
                let quantity =
                    parse_decimal(input.quantity_usd.as_deref(), "quantidade em USD")?;
                let quote =
                    parse_decimal(input.purchase_quote.as_deref(), "cotação de compra")?;
                let brl_amount = ((quantity * quote) * 100.0).round() / 100.0;

                (
                    brl_amount,
                    brl_amount,
                    None,
                    None,
                    None,
                    Some((quantity * 1000000.0).round() / 1000000.0),
                    Some((quote * 1000000.0).round() / 1000000.0),
                )
            }
            _ => {
                return Err(crate::error::AppError::Validation("Tipo de investimento inválido.".to_string()));
            }
        };

    // CDB: o valor informado é o da data de aplicação (rende desde então).
    // Cofrinho/dólar: o valor informado é o de hoje.
    let valuation_date = if input.investment_type == "CDB" { application_date } else { today };

    let investment = sqlx::query_as::<_, InvestmentDto>(&format!(
        r#"
        INSERT INTO investimentos
            (
                nome,
                tipo,
                valor_aplicado,
                valor_atual,
                taxa_rendimento,
                data_aplicacao,
                moeda,
                data_vencimento,
                percentual_cdi,
                quantidade_moeda,
                cotacao_compra,
                data_valor
            )
        VALUES
            ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
        RETURNING {INVESTMENT_COLUMNS}
        "#
    ))
    .bind(input.name.trim())
    .bind(&input.investment_type)
    .bind(invested_amount)
    .bind(current_amount)
    .bind(&yield_rate)
    .bind(application_date)
    .bind(&input.currency)
    .bind(maturity_date)
    .bind(cdi_percentage)
    .bind(currency_quantity)
    .bind(purchase_quote)
    .bind(valuation_date)
    .fetch_one(&mut *transaction)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao salvar o investimento: {}", e)))?;

    let goal = if input.investment_type == "COFRINHO" {
        let target_amount = parse_decimal(input.target_amount.as_deref(), "meta do cofrinho")?;

        Some(
            sqlx::query_as::<_, InvestmentGoalDto>(
                r#"
                INSERT INTO metas_investimento
                    (investimento_id, nome_meta, valor_objetivo)
                VALUES
                    ($1, $2, $3)
                RETURNING
                    id,
                    investimento_id AS investment_id,
                    nome_meta AS goal_name,
                    valor_objetivo AS target_amount
                "#,
            )
            .bind(investment.id)
            .bind(format!("Meta {}", investment.name))
            .bind(target_amount)
            .fetch_one(&mut *transaction)
            .await
            .map_err(|e| crate::error::AppError::Database(format!("Falha ao salvar a meta do cofrinho: {}", e)))?,
        )
    } else {
        None
    };

    insert_investment_history(&mut transaction, investment.id, today, current_amount, 0.0).await?;

    transaction
        .commit()
        .await
        .map_err(|e| crate::error::AppError::Database(format!("Falha ao confirmar o cadastro do investimento: {}", e)))?;

    Ok(SaveInvestmentResult { investment, goal })
}

async fn insert_investment_history(
    transaction: &mut sqlx::Transaction<'_, Sqlite>,
    investment_id: i64,
    reference_date: NaiveDate,
    patrimony: f64,
    period_yield: f64,
) -> Result<(), AppError> {
    sqlx::query(
        r#"
        INSERT INTO historico_rendimento
            (investimento_id, data_referencia, valor_patrimonio, rendimento_periodo)
        VALUES
            ($1, $2, $3, $4)
        "#,
    )
    .bind(investment_id)
    .bind(reference_date)
    .bind(round2(patrimony))
    .bind(round2(period_yield))
    .execute(&mut **transaction)
    .await
    .map_err(|e| AppError::Database(format!("Falha ao registrar o histórico do investimento: {}", e)))?;
    Ok(())
}

async fn fetch_investment(
    transaction: &mut sqlx::Transaction<'_, Sqlite>,
    investment_id: i64,
) -> Result<InvestmentDto, AppError> {
    sqlx::query_as::<_, InvestmentDto>(&format!(
        "SELECT {INVESTMENT_COLUMNS} FROM investimentos WHERE id = $1"
    ))
    .bind(investment_id)
    .fetch_optional(&mut **transaction)
    .await?
    .ok_or_else(|| AppError::Validation("Investimento não encontrado.".to_string()))
}

#[tauri::command]
pub async fn update_usd_investment_quote(
    investment_id: i64,
    exchange_rate: f64,
    state: State<'_, AppState>,
) -> Result<InvestmentDto, crate::error::AppError> {
    if !exchange_rate.is_finite() || exchange_rate <= 0.0 {
        return Err(crate::error::AppError::Validation("A cotação do dólar deve ser maior que zero.".to_string()));
    }

    let mut transaction = state.db.begin().await?;
    let previous = fetch_investment(&mut transaction, investment_id).await?;
    if previous.currency != "USD" {
        return Err(AppError::Validation("Somente investimentos em dólar têm cotação.".to_string()));
    }

    let investment = sqlx::query_as::<_, InvestmentDto>(&format!(
        r#"
        UPDATE investimentos
        SET
            valor_atual = ROUND((COALESCE(quantidade_moeda, 0) * $2), 2),
            data_valor = $3,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING {INVESTMENT_COLUMNS}
        "#
    ))
    .bind(investment_id)
    .bind(exchange_rate)
    .bind(today())
    .fetch_one(&mut *transaction)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao atualizar o investimento em dólar: {}", e)))?;

    let period_yield = investment.current_amount - previous.current_amount;
    insert_investment_history(&mut transaction, investment.id, today(), investment.current_amount, period_yield).await?;

    transaction.commit().await?;
    Ok(investment)
}

/// Atualiza o valor atual de um investimento em reais (ex.: saldo do CDB conforme extrato do banco).
#[tauri::command]
pub async fn update_investment_current_value(investment_id: i64, current_amount: f64, state: State<'_, AppState>) -> Result<InvestmentDto, AppError> {
    update_investment_current_value_impl(&state.db, investment_id, current_amount).await
}

pub(crate) async fn update_investment_current_value_impl(db: &sqlx::SqlitePool, investment_id: i64, current_amount: f64) -> Result<InvestmentDto, AppError> {
    if !current_amount.is_finite() || current_amount < 0.0 {
        return Err(AppError::Validation("O valor atual não pode ser negativo.".to_string()));
    }
    let current_amount = round2(current_amount);

    let mut transaction = db.begin().await?;
    let previous = fetch_investment(&mut transaction, investment_id).await?;
    if previous.currency != "BRL" {
        return Err(AppError::Validation("Para investimentos em dólar, atualize a cotação.".to_string()));
    }

    let investment = sqlx::query_as::<_, InvestmentDto>(&format!(
        r#"
        UPDATE investimentos
        SET valor_atual = $2, data_valor = $3, updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING {INVESTMENT_COLUMNS}
        "#
    ))
    .bind(investment_id)
    .bind(current_amount)
    .bind(today())
    .fetch_one(&mut *transaction)
    .await?;

    insert_investment_history(
        &mut transaction,
        investment.id,
        today(),
        investment.current_amount,
        investment.current_amount - previous.current_amount,
    )
    .await?;

    transaction.commit().await?;
    Ok(investment)
}

/// Depósito (valor positivo) ou retirada (valor negativo) em um cofrinho.
#[tauri::command]
pub async fn adjust_savings_balance(investment_id: i64, amount: f64, state: State<'_, AppState>) -> Result<InvestmentDto, AppError> {
    adjust_savings_balance_impl(&state.db, investment_id, amount).await
}

pub(crate) async fn adjust_savings_balance_impl(db: &sqlx::SqlitePool, investment_id: i64, amount: f64) -> Result<InvestmentDto, AppError> {
    if !amount.is_finite() || amount == 0.0 {
        return Err(AppError::Validation("Informe um valor diferente de zero.".to_string()));
    }
    let amount = round2(amount);

    let mut transaction = db.begin().await?;
    let previous = fetch_investment(&mut transaction, investment_id).await?;
    if previous.investment_type != "COFRINHO" {
        return Err(AppError::Validation("Depósitos e retiradas são apenas para cofrinhos.".to_string()));
    }
    // Antes de mexer no saldo, soma o rendimento estimado desde o último valor conhecido
    // (senão o rendimento do período "some" a cada depósito).
    let cdi_rate = load_cdi_rate(&mut transaction).await?;
    let today = today();
    let accrued = match (previous.cdi_percentage, cdi_rate) {
        (Some(percentage), Some(rate)) => {
            accrue_cdi(previous.current_amount, rate, percentage, previous.valuation_date, today)
        }
        _ => previous.current_amount,
    };
    let accrued_yield = round2(accrued - previous.current_amount);
    let new_amount = round2(accrued + amount);

    if new_amount < 0.0 {
        return Err(AppError::Validation("A retirada é maior que o saldo do cofrinho.".to_string()));
    }

    let investment = sqlx::query_as::<_, InvestmentDto>(&format!(
        r#"
        UPDATE investimentos
        SET
            valor_atual = $2,
            valor_aplicado = MAX(0, ROUND(valor_aplicado + $3, 2)),
            data_valor = $4,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING {INVESTMENT_COLUMNS}
        "#
    ))
    .bind(investment_id)
    .bind(new_amount)
    .bind(amount)
    .bind(today)
    .fetch_one(&mut *transaction)
    .await?;

    // Histórico: rendimento estimado do período + novo patrimônio após o depósito/retirada.
    insert_investment_history(&mut transaction, investment.id, today, investment.current_amount, accrued_yield).await?;

    transaction.commit().await?;
    Ok(investment)
}

#[tauri::command]
pub async fn update_investimento(id: i64, input: UpdateInvestmentInput, state: State<'_, AppState>) -> Result<SaveInvestmentResult, AppError> {
    update_investimento_impl(&state.db, id, input).await
}

pub(crate) async fn update_investimento_impl(db: &sqlx::SqlitePool, id: i64, input: UpdateInvestmentInput) -> Result<SaveInvestmentResult, AppError> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::Validation("O nome do investimento é obrigatório.".to_string()));
    }

    if let Some(percentage) = input.cdi_percentage {
        if !percentage.is_finite() || percentage < 0.0 || percentage > 1000.0 {
            return Err(AppError::Validation("Percentual do CDI inválido.".to_string()));
        }
    }

    let mut transaction = db.begin().await?;

    let investment = sqlx::query_as::<_, InvestmentDto>(&format!(
        r#"
        UPDATE investimentos
        SET
            nome = $2,
            percentual_cdi = CASE WHEN $3 IS NOT NULL AND tipo IN ('CDB', 'COFRINHO') THEN NULLIF($3, 0) ELSE percentual_cdi END,
            taxa_rendimento = CASE WHEN $3 IS NOT NULL AND tipo IN ('CDB', 'COFRINHO') THEN $4 ELSE taxa_rendimento END,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING {INVESTMENT_COLUMNS}
        "#
    ))
    .bind(id)
    .bind(name)
    .bind(input.cdi_percentage)
    .bind(input.cdi_percentage.filter(|value| *value > 0.0).map(cdi_label))
    .fetch_optional(&mut *transaction)
    .await?
    .ok_or_else(|| AppError::Validation("Investimento não encontrado.".to_string()))?;

    let goal = match (investment.investment_type.as_str(), input.target_amount) {
        ("COFRINHO", Some(target)) => {
            let target = ensure_positive_amount(target, "A meta")?;
            Some(
                sqlx::query_as::<_, InvestmentGoalDto>(
                    r#"
                    INSERT INTO metas_investimento (investimento_id, nome_meta, valor_objetivo)
                    VALUES ($1, $2, $3)
                    ON CONFLICT(investimento_id) DO UPDATE SET
                        nome_meta = excluded.nome_meta,
                        valor_objetivo = excluded.valor_objetivo,
                        updated_at = CURRENT_TIMESTAMP
                    RETURNING
                        id,
                        investimento_id AS investment_id,
                        nome_meta AS goal_name,
                        valor_objetivo AS target_amount
                    "#,
                )
                .bind(investment.id)
                .bind(format!("Meta {}", investment.name))
                .bind(target)
                .fetch_one(&mut *transaction)
                .await?,
            )
        }
        _ => {
            sqlx::query_as::<_, InvestmentGoalDto>(
                r#"
                SELECT id, investimento_id AS investment_id, nome_meta AS goal_name, valor_objetivo AS target_amount
                FROM metas_investimento WHERE investimento_id = $1
                "#,
            )
            .bind(investment.id)
            .fetch_optional(&mut *transaction)
            .await?
        }
    };

    transaction.commit().await?;
    Ok(SaveInvestmentResult { investment, goal })
}

/// Taxa CDI anual em % (ex.: 14.9). `None` enquanto o usuário não informar.
#[tauri::command]
pub async fn get_cdi_rate(state: State<'_, AppState>) -> Result<Option<f64>, AppError> {
    let mut connection = state.db.acquire().await?;
    load_cdi_rate(&mut connection).await
}

#[tauri::command]
pub async fn set_cdi_rate(rate: f64, state: State<'_, AppState>) -> Result<f64, AppError> {
    set_cdi_rate_impl(&state.db, rate).await
}

pub(crate) async fn set_cdi_rate_impl(db: &sqlx::SqlitePool, rate: f64) -> Result<f64, AppError> {
    if !rate.is_finite() || rate <= 0.0 || rate >= 100.0 {
        return Err(AppError::Validation("Informe a taxa CDI anual em %, por exemplo 14,90.".to_string()));
    }
    let rate = (rate * 10_000.0).round() / 10_000.0;
    sqlx::query(
        r#"
        INSERT INTO app_settings (key, value, updated_at)
        VALUES ($1, $2, CURRENT_TIMESTAMP)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = CURRENT_TIMESTAMP
        "#,
    )
    .bind(CDI_RATE_KEY)
    .bind(rate)
    .execute(db)
    .await?;
    Ok(rate)
}

async fn load_cdi_rate(connection: &mut sqlx::SqliteConnection) -> Result<Option<f64>, AppError> {
    Ok(sqlx::query_scalar::<_, f64>("SELECT value FROM app_settings WHERE key = $1")
        .bind(CDI_RATE_KEY)
        .fetch_optional(connection)
        .await?)
}

fn cdi_label(percentage: f64) -> String {
    format!("{}% do CDI", (percentage * 100.0).round() / 100.0)
}

/// Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher, calendário gregoriano).
fn easter_sunday(year: i32) -> NaiveDate {
    let a = year % 19;
    let b = year / 100;
    let c = year % 100;
    let d = b / 4;
    let e = b % 4;
    let f = (b + 8) / 25;
    let g = (b - f + 1) / 3;
    let h = (19 * a + b - d - g + 15) % 30;
    let i = c / 4;
    let k = c % 4;
    let l = (32 + 2 * e + 2 * i - h - k) % 7;
    let m = (a + 11 * h + 22 * l) / 451;
    let month = (h + l - 7 * m + 114) / 31;
    let day = (h + l - 7 * m + 114) % 31 + 1;
    NaiveDate::from_ymd_opt(year, month as u32, day as u32).expect("data de Páscoa válida")
}

/// Feriados nacionais do calendário usado pelo mercado (ANBIMA/B3) para contar dias úteis do CDI.
fn is_national_holiday(date: NaiveDate) -> bool {
    let fixed = [
        (1, 1),   // Confraternização Universal
        (4, 21),  // Tiradentes
        (5, 1),   // Dia do Trabalho
        (9, 7),   // Independência
        (10, 12), // Nossa Senhora Aparecida
        (11, 2),  // Finados
        (11, 15), // Proclamação da República
        (12, 25), // Natal
    ];
    if fixed.contains(&(date.month(), date.day())) {
        return true;
    }
    // Dia Nacional de Zumbi e da Consciência Negra: feriado nacional a partir de 2024.
    if date.year() >= 2024 && date.month() == 11 && date.day() == 20 {
        return true;
    }
    let easter = easter_sunday(date.year());
    let offset = (date - easter).num_days();
    // Carnaval (seg e ter), Sexta-feira Santa e Corpus Christi.
    matches!(offset, -48 | -47 | -2 | 60)
}

fn is_business_day(date: NaiveDate) -> bool {
    date.weekday().number_from_monday() <= 5 && !is_national_holiday(date)
}

/// Dias úteis depois de `from` até `to`, inclusive (sem fins de semana nem feriados nacionais).
fn business_days_between(from: NaiveDate, to: NaiveDate) -> i64 {
    if to <= from {
        return 0;
    }
    from.iter_days()
        .skip(1)
        .take_while(|day| *day <= to)
        .filter(|day| is_business_day(*day))
        .count() as i64
}

/// Valor estimado após render `percentage`% do CDI (taxa anual `cdi_annual_percent`)
/// entre `from` e `to`, com capitalização diária em dias úteis (base 252), como os bancos fazem.
fn accrue_cdi(value: f64, cdi_annual_percent: f64, percentage: f64, from: NaiveDate, to: NaiveDate) -> f64 {
    let days = business_days_between(from, to);
    if value <= 0.0 || days == 0 || percentage <= 0.0 {
        return value;
    }
    let daily_cdi = (1.0 + cdi_annual_percent / 100.0).powf(1.0 / BUSINESS_DAYS_PER_YEAR) - 1.0;
    let daily = daily_cdi * (percentage / 100.0);
    value * (1.0 + daily).powi(days as i32)
}

#[tauri::command]
pub async fn delete_investimento(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    // Histórico e meta são removidos em cascata.
    let result = sqlx::query("DELETE FROM investimentos WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    ensure_found(result.rows_affected(), "Investimento")
}

#[tauri::command]
pub async fn delete_assinatura(id: i64, state: State<'_, AppState>) -> Result<(), AppError> {
    let result = sqlx::query("DELETE FROM assinaturas WHERE id = $1")
        .bind(id)
        .execute(&state.db)
        .await?;
    ensure_found(result.rows_affected(), "Assinatura")
}

#[tauri::command]
pub async fn cancel_subscription(
    subscription_id: i64,
    cancellation_date: Option<String>,
    state: State<'_, AppState>,
) -> Result<SubscriptionDto, crate::error::AppError> {
    let parsed_cancellation_date = match cancellation_date {
        Some(value) if !value.trim().is_empty() => Some(parse_date(&value)?),
        _ => None,
    };

    sqlx::query_as::<_, SubscriptionDto>(
        r#"
        UPDATE assinaturas
        SET
            status = 'CANCELADO',
            data_cancelamento = COALESCE($2, data_cancelamento, $3),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING
            id,
            nome AS name,
            valor AS amount,
            dia_vencimento AS due_day,
            categoria AS category,
            data_inicio AS start_date,
            status,
            data_cancelamento AS cancellation_date
        "#,
    )
    .bind(subscription_id)
    .bind(parsed_cancellation_date)
    .bind(today())
    .fetch_one(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao cancelar a assinatura: {}", e)))
}

#[tauri::command]
pub async fn confirm_installment_payment(
    installment_id: i64,
    state: State<'_, AppState>,
) -> Result<InstallmentDto, crate::error::AppError> {
    sqlx::query_as::<_, InstallmentDto>(
        r#"
        UPDATE parcelas
        SET
            status_pagamento = 'PAGO',
            data_pagamento = COALESCE(data_pagamento, $2),
            updated_at = CURRENT_TIMESTAMP
        WHERE id = $1
        RETURNING
            id,
            transacao_pai_id AS parent_transaction_id,
            numero_parcela AS installment_number,
            valor_parcela AS amount,
            data_vencimento AS due_date,
            status_pagamento AS payment_status,
            data_pagamento AS paid_at
        "#,
    )
    .bind(installment_id)
    .bind(today())
    .fetch_one(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao confirmar o pagamento da parcela: {}", e)))
}

#[tauri::command]
pub async fn list_transaction_parents(
    state: State<'_, AppState>,
) -> Result<Vec<TransactionParentDto>, crate::error::AppError> {
    sqlx::query_as::<_, TransactionParentDto>(
        r#"
        SELECT
            id,
            nome_original AS original_name,
            categoria AS category,
            tipo_transacao AS transaction_type,
            valor_total AS total_amount,
            total_parcelas AS total_installments,
            cartao_id AS card_id,
            data_compra AS purchase_date,
            CAST(recorrente_mensal AS INTEGER) AS recurring_monthly
        FROM transacoes_pai
        ORDER BY data_compra DESC, id DESC
        "#,
    )
    .fetch_all(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao listar as transações pai: {}", e)))
}

#[tauri::command]
pub async fn list_installments(
    filters: TransactionFilters,
    state: State<'_, AppState>,
) -> Result<Vec<InstallmentDto>, crate::error::AppError> {
    let mut query_builder = QueryBuilder::<Sqlite>::new(
        r#"
        SELECT
            p.id,
            p.transacao_pai_id AS parent_transaction_id,
            p.numero_parcela AS installment_number,
            p.valor_parcela AS amount,
            p.data_vencimento AS due_date,
            p.status_pagamento AS payment_status,
            p.data_pagamento AS paid_at
        FROM parcelas p
        INNER JOIN transacoes_pai tp ON tp.id = p.transacao_pai_id
        WHERE 1 = 1
        "#,
    );

    if !filters.month.trim().is_empty() {
        query_builder.push(" AND substr(p.data_vencimento, 1, 7) = ");
        query_builder.push_bind(filters.month);
    }

    if !filters.description.trim().is_empty() {
        query_builder.push(" AND LOWER(tp.nome_original) LIKE ");
        query_builder.push_bind(format!("%{}%", filters.description.to_lowercase()));
    }

    if filters.category != "all" {
        query_builder.push(" AND tp.categoria = ");
        query_builder.push_bind(filters.category);
    }

    if filters.r#type != "all" {
        query_builder.push(" AND tp.tipo_transacao = ");
        query_builder.push_bind(filters.r#type);
    }

    query_builder.push(" ORDER BY p.data_vencimento DESC, p.numero_parcela DESC");

    query_builder
        .build_query_as::<InstallmentDto>()
        .fetch_all(&state.db)
        .await
        .map_err(|e| crate::error::AppError::Database(format!("Falha ao listar as parcelas: {}", e)))
}

#[tauri::command]
pub async fn list_projection_installments(
    months_ahead: Option<i32>,
    state: State<'_, AppState>,
) -> Result<Vec<InstallmentDto>, crate::error::AppError> {
    let (start_date, end_date) = projection_range(months_ahead.unwrap_or(6))?;

    // Inclui também parcelas pendentes atrasadas (vencidas antes do mês atual):
    // elas ainda vão sair/entrar do caixa e entram no primeiro mês da projeção.
    sqlx::query_as::<_, InstallmentDto>(
        r#"
        SELECT
            id,
            transacao_pai_id AS parent_transaction_id,
            numero_parcela AS installment_number,
            valor_parcela AS amount,
            data_vencimento AS due_date,
            status_pagamento AS payment_status,
            data_pagamento AS paid_at
        FROM parcelas
        WHERE (data_vencimento >= $1 AND data_vencimento < $2)
           OR (status_pagamento = 'PENDENTE' AND data_vencimento < $1)
        ORDER BY data_vencimento ASC, numero_parcela ASC
        "#,
    )
    .bind(start_date)
    .bind(end_date)
    .fetch_all(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao listar a base da projeção: {}", e)))
}

#[tauri::command]
pub async fn get_monthly_summary(
    reference_month: String,
    state: State<'_, AppState>,
) -> Result<MonthlySummary, crate::error::AppError> {
    parse_date(&format!("{reference_month}-01"))
        .map_err(|_| AppError::Validation(format!("Mês de referência inválido: '{reference_month}'.")))?;

    let opening_balance = load_opening_balance(&state.db).await?;

    // Saldo atual = saldo inicial + tudo o que já foi efetivamente pago/recebido até hoje.
    let realized = load_realized_total(&state.db).await?;

    let mut summary = sqlx::query_as::<_, MonthlySummary>(
        r#"
        WITH month_ref AS (
            SELECT
                date($1 || '-01') AS month_start,
                date($1 || '-01', '+1 month') AS next_month_start,
                CAST(strftime('%d', date($1 || '-01', '+1 month', '-1 day')) AS INTEGER) AS last_day
        ),
        installments AS (
            SELECT
                CAST(COALESCE(
                    SUM(CASE WHEN tp.tipo_transacao = 'income' THEN p.valor_parcela ELSE 0 END),
                    0
                ) AS REAL) AS income,
                CAST(COALESCE(
                    SUM(CASE WHEN tp.tipo_transacao = 'expense' THEN p.valor_parcela ELSE 0 END),
                    0
                ) AS REAL) AS expense,
                COUNT(*) AS transactions
            FROM parcelas p
            CROSS JOIN month_ref mr
            INNER JOIN transacoes_pai tp ON tp.id = p.transacao_pai_id
            WHERE p.data_vencimento >= mr.month_start
              AND p.data_vencimento < mr.next_month_start
        ),
        subscription_occurrences AS (
            SELECT
                a.id,
                a.valor
            FROM month_ref mr
            INNER JOIN assinaturas a ON a.status IN ('ATIVO', 'CANCELADO')
            WHERE date(
                    mr.month_start,
                    (
                        '+' || (MIN(a.dia_vencimento, mr.last_day) - 1) || ' days'
                    )
                ) >= a.data_inicio
              AND (
                    a.data_cancelamento IS NULL
                    OR date(
                        mr.month_start,
                        (
                            '+' || (MIN(a.dia_vencimento, mr.last_day) - 1) || ' days'
                        )
                    ) <= a.data_cancelamento
                )
        ),
        recurring_occurrences AS (
            SELECT
                tp.id,
                tp.tipo_transacao,
                tp.valor_total
            FROM month_ref mr
            INNER JOIN transacoes_pai tp
                ON tp.recorrente_mensal = 1
               AND mr.month_start >= date(tp.data_compra, 'start of month', '+1 month')
            -- Meses que já têm ocorrência real (parcela) já são contados em "installments".
            WHERE NOT EXISTS (
                SELECT 1 FROM parcelas p
                WHERE p.transacao_pai_id = tp.id
                  AND p.data_vencimento >= mr.month_start
                  AND p.data_vencimento < mr.next_month_start
            )
        ),
        subscriptions AS (
            SELECT
                CAST(COALESCE(SUM(valor), 0) AS REAL) AS recurring_expense,
                COUNT(id) AS recurring_transactions
            FROM subscription_occurrences
        ),
        recurring_totals AS (
            SELECT
                CAST(COALESCE(SUM(CASE WHEN tipo_transacao = 'income' THEN valor_total ELSE 0 END), 0) AS REAL) AS recurring_income,
                CAST(COALESCE(SUM(CASE WHEN tipo_transacao = 'expense' THEN valor_total ELSE 0 END), 0) AS REAL) AS recurring_expense,
                COUNT(id) AS recurring_transactions
            FROM recurring_occurrences
        )
        SELECT
            CAST(ROUND(installments.income + recurring_totals.recurring_income, 2) AS REAL) AS income,
            CAST(ROUND(installments.expense + subscriptions.recurring_expense + recurring_totals.recurring_expense, 2) AS REAL) AS expense,
            CAST(ROUND(
                installments.income +
                recurring_totals.recurring_income -
                installments.expense -
                subscriptions.recurring_expense -
                recurring_totals.recurring_expense,
                2
            ) AS REAL) AS balance,
            (installments.transactions + subscriptions.recurring_transactions + recurring_totals.recurring_transactions) AS transactions,
            CAST(0 AS REAL) AS current_balance
        FROM installments
        CROSS JOIN subscriptions
        CROSS JOIN recurring_totals
        "#,
    )
    .bind(reference_month)
    .fetch_one(&state.db)
    .await
    .map_err(|e| crate::error::AppError::Database(format!("Falha ao gerar o resumo mensal: {}", e)))?;

    summary.current_balance = round2(opening_balance + realized);
    Ok(summary)
}

fn parse_date(value: &str) -> Result<NaiveDate, crate::error::AppError> {
    NaiveDate::parse_from_str(value, "%Y-%m-%d")
        .map_err(|error| crate::error::AppError::DateFormat(format!("Data inválida '{value}': {error}")))
}

fn parse_decimal(value: Option<&str>, field_name: &str) -> Result<f64, crate::error::AppError> {
    let raw = value
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .ok_or_else(|| crate::error::AppError::Validation(format!("Campo obrigatório ausente: {field_name}.")))?;

    let parsed = raw
        .replace(',', ".")
        .parse::<f64>()
        .map_err(|error| crate::error::AppError::Validation(format!("Valor inválido para {field_name}: {error}")))?;

    if !parsed.is_finite() || parsed < 0.0 {
        return Err(AppError::Validation(format!("O campo {field_name} não pode ser negativo.")));
    }

    Ok(parsed)
}

fn validate_transaction_type(value: &str) -> Result<(), AppError> {
    match value {
        "income" | "expense" => Ok(()),
        other => Err(AppError::Validation(format!("Tipo de transação inválido: '{other}'."))),
    }
}

fn projection_range(months_ahead: i32) -> Result<(NaiveDate, NaiveDate), crate::error::AppError> {
    let months = months_ahead.clamp(1, 120);
    let now = today();
    let start_date = NaiveDate::from_ymd_opt(now.year(), now.month(), 1)
        .ok_or_else(|| AppError::Internal("Data atual inválida.".to_string()))?;
    let end_date = start_date
        .checked_add_months(Months::new(months as u32))
        .ok_or_else(|| crate::error::AppError::Validation("Erro ao calcular o período da projeção.".to_string()))?;

    Ok((start_date, end_date))
}

fn split_installments(total_amount: f64, total_installments: usize) -> Vec<f64> {
    let total_cents = (total_amount * 100.0).round() as i64;
    let base = total_cents / total_installments as i64;
    let remainder = total_cents % total_installments as i64;

    (0..total_installments)
        .map(|index| {
            let cents = base + if index < remainder as usize { 1 } else { 0 };
            cents as f64 / 100.0
        })
        .collect()
}

fn validate_subscription(name: &str, amount: f64, due_day: i32) -> Result<(), crate::error::AppError> {
    if name.trim().is_empty() {
        return Err(crate::error::AppError::Validation("O nome da assinatura é obrigatório.".to_string()));
    }

    if !amount.is_finite() || amount <= 0.0 {
        return Err(crate::error::AppError::Validation("O valor da assinatura deve ser maior que zero.".to_string()));
    }

    if !(1..=31).contains(&due_day) {
        return Err(crate::error::AppError::Validation("Dia de vencimento deve estar entre 1 e 31.".to_string()));
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_installments_distributes_remainder_cents() {
        let parts = split_installments(100.0, 3);
        assert_eq!(parts, vec![33.34, 33.33, 33.33]);
        let total: f64 = parts.iter().sum();
        assert_eq!(round2(total), 100.0);
    }

    #[test]
    fn parse_decimal_accepts_comma_and_rejects_negative() {
        assert_eq!(parse_decimal(Some("12,5"), "x").unwrap(), 12.5);
        assert!(parse_decimal(Some("-1"), "x").is_err());
        assert!(parse_decimal(Some("  "), "x").is_err());
    }

    async fn memory_pool() -> sqlx::SqlitePool {
        let pool = sqlx::sqlite::SqlitePoolOptions::new()
            .max_connections(1)
            .connect("sqlite::memory:")
            .await
            .unwrap();
        crate::infrastructure::db::initialize_database(&pool).await.unwrap();
        pool
    }

    #[tokio::test]
    async fn recurring_entries_are_materialized_until_current_month() {
        let pool = memory_pool().await;
        let (current_month_start, _) = projection_range(1).unwrap();
        // 1ª ocorrência há 3 meses: devem surgir 2 meses passados (PAGO) + o atual (PENDENTE).
        let first_due = current_month_start
            .checked_sub_months(Months::new(3))
            .unwrap()
            .with_day(28)
            .unwrap();

        let parent_id: i64 = sqlx::query_scalar(
            "INSERT INTO transacoes_pai (nome_original, categoria, tipo_transacao, valor_total, total_parcelas, data_compra, recorrente_mensal)
             VALUES ('Salário', 'Trabalho', 'income', 5000, 1, $1, 1) RETURNING id",
        )
        .bind(first_due)
        .fetch_one(&pool)
        .await
        .unwrap();
        sqlx::query(
            "INSERT INTO parcelas (transacao_pai_id, numero_parcela, valor_parcela, data_vencimento, status_pagamento, data_pagamento)
             VALUES ($1, 1, 5000, $2, 'PAGO', $2)",
        )
        .bind(parent_id)
        .bind(first_due)
        .execute(&pool)
        .await
        .unwrap();

        // Cria os 3 meses seguintes (2 passados + mês atual) e é idempotente.
        assert_eq!(materialize_recurring_entries(&pool).await.unwrap(), 3);
        assert_eq!(materialize_recurring_entries(&pool).await.unwrap(), 0);

        let rows: Vec<(i32, String)> = sqlx::query_as(
            "SELECT numero_parcela, status_pagamento FROM parcelas WHERE transacao_pai_id = $1 ORDER BY numero_parcela",
        )
        .bind(parent_id)
        .fetch_all(&pool)
        .await
        .unwrap();
        let statuses: Vec<&str> = rows.iter().map(|(_, status)| status.as_str()).collect();
        assert_eq!(statuses, vec!["PAGO", "PAGO", "PAGO", "PENDENTE"]);
    }

    #[test]
    fn easter_and_movable_holidays() {
        let date = |y, m, d| NaiveDate::from_ymd_opt(y, m, d).unwrap();
        assert_eq!(easter_sunday(2025), date(2025, 4, 20));
        assert_eq!(easter_sunday(2026), date(2026, 4, 5));
        assert_eq!(easter_sunday(2027), date(2027, 3, 28));
        // 2026: Carnaval 16 e 17/fev, Sexta-feira Santa 3/abr, Corpus Christi 4/jun.
        for holiday in [date(2026, 2, 16), date(2026, 2, 17), date(2026, 4, 3), date(2026, 6, 4)] {
            assert!(is_national_holiday(holiday), "{holiday}");
        }
        assert!(is_national_holiday(date(2026, 11, 20)), "Consciência Negra");
        assert!(!is_national_holiday(date(2023, 11, 20)), "antes de virar feriado nacional");
        assert!(!is_national_holiday(date(2026, 2, 18)), "Quarta-feira de Cinzas é dia útil");
    }

    #[test]
    fn holidays_do_not_count_as_business_days() {
        let date = |y, m, d| NaiveDate::from_ymd_opt(y, m, d).unwrap();
        // Qui 19/11 → seg 23/11: sexta 20 é feriado, sáb/dom não contam => só a segunda.
        assert_eq!(business_days_between(date(2026, 11, 19), date(2026, 11, 23)), 1);
        // Semana do Natal de 2026: 21–25/dez => 25 é feriado => 4 dias.
        assert_eq!(business_days_between(date(2026, 12, 20), date(2026, 12, 25)), 4);
        // Feriado não rende: de quinta a sexta-feira feriado o valor não muda.
        assert_eq!(accrue_cdi(1000.0, 14.9, 100.0, date(2026, 11, 19), date(2026, 11, 20)), 1000.0);
    }

    #[test]
    fn business_days_skip_weekends() {
        let friday = NaiveDate::from_ymd_opt(2026, 11, 20).unwrap();
        let monday = NaiveDate::from_ymd_opt(2026, 11, 23).unwrap();
        assert_eq!(business_days_between(friday, monday), 1);
        assert_eq!(business_days_between(monday, friday), 0);
        let next_friday = NaiveDate::from_ymd_opt(2026, 11, 27).unwrap();
        assert_eq!(business_days_between(friday, next_friday), 5);
    }

    #[test]
    fn cdi_accrual_matches_annual_rate_after_252_business_days() {
        // 252 dias úteis a 100% do CDI de 10% a.a. => +10%.
        let start = NaiveDate::from_ymd_opt(2026, 1, 1).unwrap();
        let mut end = start;
        while business_days_between(start, end) < 252 {
            end = end.succ_opt().unwrap();
        }
        let value = accrue_cdi(1000.0, 10.0, 100.0, start, end);
        assert!((value - 1100.0).abs() < 0.01, "{value}");
        // 50% do CDI rende metade (aprox.).
        let half = accrue_cdi(1000.0, 10.0, 50.0, start, end);
        assert!((half - 1048.8).abs() < 0.1, "{half}");
    }

    #[tokio::test]
    async fn savings_with_cdi_flow_against_real_sql() {
        let pool = memory_pool().await;
        let today = today();

        assert!(set_cdi_rate_impl(&pool, 0.0).await.is_err());
        assert_eq!(set_cdi_rate_impl(&pool, 14.9).await.unwrap(), 14.9);
        let mut connection = pool.acquire().await.unwrap();
        assert_eq!(load_cdi_rate(&mut connection).await.unwrap(), Some(14.9));
        drop(connection);

        let input = |cdi: &str| SaveInvestmentInput {
            name: "Caixinha".into(),
            investment_type: "COFRINHO".into(),
            application_date: "2026-01-01".into(),
            currency: "BRL".into(),
            invested_amount: None,
            current_amount: Some("1000".into()),
            maturity_date: None,
            cdi_percentage: Some(cdi.into()),
            target_amount: Some("2000".into()),
            quantity_usd: None,
            purchase_quote: None,
        };

        let saved = save_investimento_impl(&pool, input("100")).await.unwrap();
        let id = saved.investment.id;
        assert_eq!(saved.investment.cdi_percentage, Some(100.0));
        assert_eq!(saved.investment.yield_rate.as_deref(), Some("100% do CDI"));
        assert_eq!(saved.investment.valuation_date, today);

        let without = save_investimento_impl(&pool, input("")).await.unwrap();
        assert_eq!(without.investment.cdi_percentage, None);

        // Simula que o último valor conhecido foi há 10 dias úteis: o depósito
        // deve incorporar o rendimento estimado antes de somar o valor.
        let mut base = today;
        while business_days_between(base, today) < 10 {
            base = base.pred_opt().unwrap();
        }
        sqlx::query("UPDATE investimentos SET data_valor = $1 WHERE id = $2")
            .bind(base)
            .bind(id)
            .execute(&pool)
            .await
            .unwrap();
        let expected = round2(accrue_cdi(1000.0, 14.9, 100.0, base, today) + 200.0);
        let after_deposit = adjust_savings_balance_impl(&pool, id, 200.0).await.unwrap();
        assert_eq!(after_deposit.current_amount, expected);
        assert!(after_deposit.current_amount > 1200.0);
        assert_eq!(after_deposit.valuation_date, today);
        assert!(adjust_savings_balance_impl(&pool, id, -99_999.0).await.is_err());

        let updated = update_investment_current_value_impl(&pool, id, 1250.0).await.unwrap();
        assert_eq!((updated.current_amount, updated.valuation_date), (1250.0, today));

        let edited = update_investimento_impl(
            &pool,
            id,
            UpdateInvestmentInput { name: "Caixinha 2".into(), target_amount: Some(3000.0), cdi_percentage: Some(105.0) },
        )
        .await
        .unwrap();
        assert_eq!(edited.investment.cdi_percentage, Some(105.0));
        assert_eq!(edited.investment.yield_rate.as_deref(), Some("105% do CDI"));
        assert_eq!(edited.goal.unwrap().target_amount, 3000.0);

        // Sem informar o CDI, a taxa não muda; 0 remove a taxa.
        let kept = update_investimento_impl(
            &pool,
            id,
            UpdateInvestmentInput { name: "Caixinha 2".into(), target_amount: None, cdi_percentage: None },
        )
        .await
        .unwrap();
        assert_eq!(kept.investment.cdi_percentage, Some(105.0));
        let removed = update_investimento_impl(
            &pool,
            id,
            UpdateInvestmentInput { name: "Caixinha 2".into(), target_amount: None, cdi_percentage: Some(0.0) },
        )
        .await
        .unwrap();
        assert_eq!((removed.investment.cdi_percentage, removed.investment.yield_rate), (None, None));
    }

    #[tokio::test]
    async fn current_balance_typed_today_is_not_double_counted() {
        let pool = memory_pool().await;
        // Pós: 3 parcelas de 510 já pagas antes de hoje (como no banco do usuário).
        let parent: i64 = sqlx::query_scalar(
            "INSERT INTO transacoes_pai (nome_original, categoria, tipo_transacao, valor_total, total_parcelas, data_compra)
             VALUES ('Pós', 'Educação', 'expense', 1530, 3, '2026-09-08') RETURNING id",
        )
        .fetch_one(&pool)
        .await
        .unwrap();
        for (number, due) in [(1, "2026-09-08"), (2, "2026-10-08"), (3, "2026-11-08")] {
            sqlx::query(
                "INSERT INTO parcelas (transacao_pai_id, numero_parcela, valor_parcela, data_vencimento, status_pagamento, data_pagamento)
                 VALUES ($1, $2, 510, $3, 'PAGO', $3)",
            )
            .bind(parent)
            .bind(number)
            .bind(due)
            .execute(&pool)
            .await
            .unwrap();
        }

        // Usuário digita o saldo que vê no banco hoje.
        assert_eq!(set_current_balance_impl(&pool, 55.17).await.unwrap(), 55.17);
        let opening = load_opening_balance(&pool).await.unwrap();
        let realized = load_realized_total(&pool).await.unwrap();
        assert_eq!(opening, 1585.17);
        assert_eq!(round2(opening + realized), 55.17);
    }

    #[test]
    fn transaction_type_is_validated() {
        assert!(validate_transaction_type("income").is_ok());
        assert!(validate_transaction_type("expense").is_ok());
        assert!(validate_transaction_type("other").is_err());
    }
}
