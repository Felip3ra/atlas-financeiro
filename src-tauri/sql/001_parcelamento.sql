CREATE TABLE IF NOT EXISTS transacoes_pai (
    id BIGSERIAL PRIMARY KEY,
    nome_original TEXT NOT NULL,
    categoria TEXT NOT NULL,
    tipo_transacao VARCHAR(10) NOT NULL CHECK (tipo_transacao IN ('income', 'expense')),
    valor_total NUMERIC(14, 2) NOT NULL CHECK (valor_total > 0),
    total_parcelas INTEGER NOT NULL CHECK (total_parcelas > 0),
    cartao_id VARCHAR(64),
    data_compra DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS parcelas (
    id BIGSERIAL PRIMARY KEY,
    transacao_pai_id BIGINT NOT NULL REFERENCES transacoes_pai(id) ON DELETE CASCADE,
    numero_parcela INTEGER NOT NULL CHECK (numero_parcela > 0),
    valor_parcela NUMERIC(14, 2) NOT NULL CHECK (valor_parcela > 0),
    data_vencimento DATE NOT NULL,
    status_pagamento VARCHAR(10) NOT NULL DEFAULT 'PENDENTE'
        CHECK (status_pagamento IN ('PAGO', 'PENDENTE')),
    data_pagamento DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_parcelas_transacao_numero UNIQUE (transacao_pai_id, numero_parcela)
);

CREATE INDEX IF NOT EXISTS idx_parcelas_data_vencimento ON parcelas (data_vencimento);
CREATE INDEX IF NOT EXISTS idx_parcelas_status_pagamento ON parcelas (status_pagamento);
CREATE INDEX IF NOT EXISTS idx_transacoes_pai_categoria ON transacoes_pai (categoria);
