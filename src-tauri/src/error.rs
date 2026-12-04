use serde::Serialize;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AppError {
    #[error("Erro no banco de dados: {0}")]
    Database(String),

    #[error("Erro de formato de data: {0}")]
    DateFormat(String),

    #[error("Erro de validação: {0}")]
    Validation(String),

    #[error("Erro interno: {0}")]
    Internal(String),
}

impl Serialize for AppError {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        serializer.serialize_str(self.to_string().as_ref())
    }
}

impl From<sqlx::Error> for AppError {
    fn from(error: sqlx::Error) -> Self {
        tracing::error!("Erro de SQLx: {:?}", error);
        AppError::Database(error.to_string())
    }
}
