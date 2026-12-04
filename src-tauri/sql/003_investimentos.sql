CREATE TABLE IF NOT EXISTS investimentos (
    id BIGSERIAL PRIMARY KEY,
    nome TEXT NOT NULL,
    tipo VARCHAR(32) NOT NULL
        CHECK (tipo IN ('CDB', 'COFRINHO', 'MOEDA_ESTRANGEIRA')),
    valor_aplicado NUMERIC(18, 2) NOT NULL CHECK (valor_aplicado >= 0),
    valor_atual NUMERIC(18, 2) NOT NULL CHECK (valor_atual >= 0),
    taxa_rendimento VARCHAR(80),
    data_aplicacao DATE NOT NULL,
    moeda VARCHAR(3) NOT NULL CHECK (moeda IN ('BRL', 'USD')),
    data_vencimento DATE,
    percentual_cdi NUMERIC(8, 2),
    quantidade_moeda NUMERIC(18, 6),
    cotacao_compra NUMERIC(18, 6),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS historico_rendimento (
    id BIGSERIAL PRIMARY KEY,
    investimento_id BIGINT NOT NULL REFERENCES investimentos(id) ON DELETE CASCADE,
    data_referencia DATE NOT NULL,
    valor_patrimonio NUMERIC(18, 2) NOT NULL CHECK (valor_patrimonio >= 0),
    rendimento_periodo NUMERIC(18, 2) NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS metas_investimento (
    id BIGSERIAL PRIMARY KEY,
    investimento_id BIGINT NOT NULL UNIQUE REFERENCES investimentos(id) ON DELETE CASCADE,
    nome_meta TEXT NOT NULL,
    valor_objetivo NUMERIC(18, 2) NOT NULL CHECK (valor_objetivo > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_investimentos_tipo ON investimentos (tipo);
CREATE INDEX IF NOT EXISTS idx_investimentos_moeda ON investimentos (moeda);
CREATE INDEX IF NOT EXISTS idx_historico_rendimento_referencia ON historico_rendimento (data_referencia);
