#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod commands;
mod error;
mod infrastructure;
mod state;

use tauri::Manager;
use commands::finance::{
    add_subscription, adjust_savings_balance, cancel_subscription, confirm_installment_payment,
    create_installment_purchase, delete_assinatura, delete_investimento, delete_transacao_pai,
    get_monthly_summary, get_opening_balance, list_installments, list_investment_goals,
    list_investments, list_projection_installments, list_subscriptions,
    list_transaction_parents, revert_installment_payment, save_investimento,
    set_opening_balance, update_assinatura, update_investimento,
    update_investment_current_value, update_parcela, update_transacao_pai,
    update_usd_investment_quote, sync_recurring_entries, stop_recurrence,
    materialize_recurring_entries, get_cdi_rate, set_cdi_rate, set_current_balance,
};
use infrastructure::db::{connect_database, initialize_database};
use state::AppState;

fn main() {
    tracing_subscriber::fmt()
        .with_max_level(tracing::Level::INFO)
        .init();

    tauri::Builder::default()
        .setup(|app| {
            let app_handle = app.handle().clone();
            
            tauri::async_runtime::block_on(async move {
                let db_dir = app_handle
                    .path()
                    .app_data_dir()
                    .unwrap_or_else(|_| std::path::PathBuf::from("."));
                
                std::fs::create_dir_all(&db_dir)
                    .expect("Falha ao criar o diretório de dados da aplicação.");

                let db_path = db_dir.join("app.db");
                tracing::info!("Inicializando SQLite em {}", db_path.display());

                let pool = connect_database(&db_path)
                    .await
                    .expect("Falha ao conectar no SQLite local.");

                initialize_database(&pool)
                    .await
                    .expect("Falha ao inicializar o schema do banco.");

                if let Err(error) = materialize_recurring_entries(&pool).await {
                    tracing::error!("Falha ao gerar ocorrências recorrentes: {error}");
                }
                
                app_handle.manage(AppState { db: pool });
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            create_installment_purchase,
            add_subscription,
            list_subscriptions,
            cancel_subscription,
            update_transacao_pai,
            update_parcela,
            update_assinatura,
            list_investments,
            list_investment_goals,
            save_investimento,
            update_usd_investment_quote,
            confirm_installment_payment,
            list_transaction_parents,
            list_installments,
            list_projection_installments,
            get_monthly_summary,
            delete_transacao_pai,
            delete_assinatura,
            delete_investimento,
            revert_installment_payment,
            get_opening_balance,
            set_opening_balance,
            update_investimento,
            update_investment_current_value,
            adjust_savings_balance,
            sync_recurring_entries,
            stop_recurrence,
            get_cdi_rate,
            set_cdi_rate,
            set_current_balance
        ])
        .run(tauri::generate_context!())
        .expect("Falha ao iniciar a aplicação Tauri");
}
