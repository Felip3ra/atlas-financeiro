CREATE TABLE IF NOT EXISTS assinaturas (
    id BIGSERIAL PRIMARY KEY,
    nome TEXT NOT NULL,
    valor NUMERIC(14, 2) NOT NULL CHECK (valor > 0),
    dia_vencimento INTEGER NOT NULL CHECK (dia_vencimento BETWEEN 1 AND 31),
    categoria TEXT NOT NULL,
    data_inicio DATE NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'ATIVO'
        CHECK (status IN ('ATIVO', 'CANCELADO')),
    data_cancelamento DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_assinaturas_status ON assinaturas (status);
CREATE INDEX IF NOT EXISTS idx_assinaturas_dia_vencimento ON assinaturas (dia_vencimento);
