use sqlx::{
    sqlite::{SqliteConnectOptions, SqliteJournalMode, SqlitePoolOptions, SqliteSynchronous},
    SqlitePool,
};
use std::{path::Path, time::Duration};

pub async fn connect_database(db_path: &Path) -> Result<SqlitePool, sqlx::Error> {
    let options = SqliteConnectOptions::new()
        .filename(db_path)
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(SqliteJournalMode::Wal)
        .synchronous(SqliteSynchronous::Normal)
        .busy_timeout(Duration::from_secs(10));

    SqlitePoolOptions::new()
        .max_connections(1)
        .acquire_timeout(Duration::from_secs(10))
        .connect_with(options)
        .await
}

pub async fn initialize_database(pool: &SqlitePool) -> Result<(), sqlx::Error> {
    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value REAL NOT NULL,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        "#,
    )
    .execute(pool)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS transacoes_pai (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome_original TEXT NOT NULL,
            categoria TEXT NOT NULL,
            tipo_transacao TEXT NOT NULL CHECK (tipo_transacao IN ('income', 'expense')),
            valor_total REAL NOT NULL CHECK (valor_total > 0),
            total_parcelas INTEGER NOT NULL CHECK (total_parcelas > 0),
            cartao_id TEXT,
            data_compra TEXT NOT NULL,
            recorrente_mensal INTEGER NOT NULL DEFAULT 0 CHECK (recorrente_mensal IN (0, 1)),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        "#,
    )
    .execute(pool)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS parcelas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            transacao_pai_id INTEGER NOT NULL REFERENCES transacoes_pai(id) ON DELETE CASCADE,
            numero_parcela INTEGER NOT NULL CHECK (numero_parcela > 0),
            valor_parcela REAL NOT NULL CHECK (valor_parcela > 0),
            data_vencimento TEXT NOT NULL,
            status_pagamento TEXT NOT NULL DEFAULT 'PENDENTE'
                CHECK (status_pagamento IN ('PAGO', 'PENDENTE')),
            data_pagamento TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            CONSTRAINT uq_parcelas_transacao_numero UNIQUE (transacao_pai_id, numero_parcela)
        )
        "#,
    )
    .execute(pool)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS assinaturas (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT NOT NULL,
            valor REAL NOT NULL CHECK (valor > 0),
            dia_vencimento INTEGER NOT NULL CHECK (dia_vencimento BETWEEN 1 AND 31),
            categoria TEXT NOT NULL,
            data_inicio TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'ATIVO'
                CHECK (status IN ('ATIVO', 'CANCELADO')),
            data_cancelamento TEXT,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        "#,
    )
    .execute(pool)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS investimentos (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            nome TEXT NOT NULL,
            tipo TEXT NOT NULL
                CHECK (tipo IN ('CDB', 'COFRINHO', 'MOEDA_ESTRANGEIRA')),
            valor_aplicado REAL NOT NULL CHECK (valor_aplicado >= 0),
            valor_atual REAL NOT NULL CHECK (valor_atual >= 0),
            taxa_rendimento TEXT,
            data_aplicacao TEXT NOT NULL,
            moeda TEXT NOT NULL CHECK (moeda IN ('BRL', 'USD')),
            data_vencimento TEXT,
            percentual_cdi REAL,
            quantidade_moeda REAL,
            cotacao_compra REAL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        "#,
    )
    .execute(pool)
    .await?;

    // Migrações de colunas adicionadas depois da primeira versão.
    // SQLite não tem "ADD COLUMN IF NOT EXISTS", então consultamos o schema antes.
    let column_migrations = [
        ("investimentos", "data_vencimento", "TEXT"),
        ("investimentos", "percentual_cdi", "REAL"),
        ("investimentos", "quantidade_moeda", "REAL"),
        ("investimentos", "cotacao_compra", "REAL"),
        // Data do último valor conhecido (para estimar o rendimento até hoje).
        ("investimentos", "data_valor", "TEXT"),
        (
            "transacoes_pai",
            "recorrente_mensal",
            "INTEGER NOT NULL DEFAULT 0 CHECK (recorrente_mensal IN (0, 1))",
        ),
    ];
    for (table, column, definition) in column_migrations {
        add_column_if_missing(pool, table, column, definition).await?;
    }

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS historico_rendimento (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            investimento_id INTEGER NOT NULL REFERENCES investimentos(id) ON DELETE CASCADE,
            data_referencia TEXT NOT NULL,
            valor_patrimonio REAL NOT NULL CHECK (valor_patrimonio >= 0),
            rendimento_periodo REAL NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        "#,
    )
    .execute(pool)
    .await?;

    sqlx::query(
        r#"
        CREATE TABLE IF NOT EXISTS metas_investimento (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            investimento_id INTEGER NOT NULL UNIQUE REFERENCES investimentos(id) ON DELETE CASCADE,
            nome_meta TEXT NOT NULL,
            valor_objetivo REAL NOT NULL CHECK (valor_objetivo > 0),
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )
        "#,
    )
    .execute(pool)
    .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_parcelas_data_vencimento ON parcelas (data_vencimento)")
        .execute(pool)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_parcelas_status_pagamento ON parcelas (status_pagamento)")
        .execute(pool)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_transacoes_pai_categoria ON transacoes_pai (categoria)")
        .execute(pool)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_assinaturas_status ON assinaturas (status)")
        .execute(pool)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_assinaturas_dia_vencimento ON assinaturas (dia_vencimento)")
        .execute(pool)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_investimentos_tipo ON investimentos (tipo)")
        .execute(pool)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_investimentos_moeda ON investimentos (moeda)")
        .execute(pool)
        .await?;

    sqlx::query("CREATE INDEX IF NOT EXISTS idx_historico_rendimento_referencia ON historico_rendimento (data_referencia)")
        .execute(pool)
        .await?;

    Ok(())
}

async fn add_column_if_missing(
    pool: &SqlitePool,
    table: &str,
    column: &str,
    definition: &str,
) -> Result<(), sqlx::Error> {
    let exists: i64 = sqlx::query_scalar(
        "SELECT COUNT(*) FROM pragma_table_info(?) WHERE name = ?",
    )
    .bind(table)
    .bind(column)
    .fetch_one(pool)
    .await?;

    if exists == 0 {
        sqlx::query(&format!("ALTER TABLE {table} ADD COLUMN {column} {definition}"))
            .execute(pool)
            .await?;
    }

    Ok(())
}
