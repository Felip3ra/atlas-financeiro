import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DialogService } from '../../../../core/services/dialog.service';
import { FinanceFacade } from '../../application/facades/finance.facade';
import {
  InstallmentListItem,
  TransactionFilters,
  UpdateInstallmentInput,
  UpdateTransactionParentInput,
} from '../../domain/models/finance.models';

@Component({
  selector: 'app-transaction-list-page',
  templateUrl: './transaction-list-page.component.html',
  styleUrl: './transaction-list-page.component.scss',
})
export class TransactionListPageComponent implements OnInit {
  readonly finance = inject(FinanceFacade);
  private readonly dialog = inject(DialogService);

  readonly editingParent = signal<InstallmentListItem | null>(null);
  readonly editingInstallment = signal<InstallmentListItem | null>(null);

  /** Totais da lista filtrada, exibidos acima da tabela. */
  readonly totals = computed(() => {
    const rows = this.finance.transactionRows();
    const income = rows.filter((row) => row.transactionType === 'income').reduce((sum, row) => sum + row.amount, 0);
    const expense = rows.filter((row) => row.transactionType === 'expense').reduce((sum, row) => sum + row.amount, 0);
    const pending = rows.filter((row) => row.paymentStatus === 'PENDENTE').length;
    return { income, expense, net: income - expense, pending, count: rows.length };
  });

  async ngOnInit(): Promise<void> {
    await this.finance.initialize();
  }

  async onFiltersChange(filters: Partial<TransactionFilters>): Promise<void> {
    await this.finance.updateFilters(filters);
  }

  onEditParent(transaction: InstallmentListItem): void {
    this.editingInstallment.set(null);
    this.editingParent.set(transaction);
  }

  onEditInstallment(transaction: InstallmentListItem): void {
    this.editingParent.set(null);
    this.editingInstallment.set(transaction);
  }

  clearEditing(): void {
    this.editingParent.set(null);
    this.editingInstallment.set(null);
  }

  async onSaveParent(input: UpdateTransactionParentInput): Promise<void> {
    const selected = this.editingParent();
    if (selected && (await this.finance.updateTransactionParent(selected.parentTransactionId, input))) {
      this.editingParent.set(null);
    }
  }

  async onSaveInstallment(input: UpdateInstallmentInput): Promise<void> {
    const selected = this.editingInstallment();
    if (selected && (await this.finance.updateInstallment(selected.installmentId, input))) {
      this.editingInstallment.set(null);
    }
  }

  async onMarkPaid(installmentId: number): Promise<void> {
    await this.finance.confirmInstallmentPayment(installmentId);
  }

  async onRevertPaid(installmentId: number): Promise<void> {
    await this.finance.revertInstallmentPayment(installmentId);
  }

  async onStopRecurrence(transaction: InstallmentListItem): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: `Encerrar "${transaction.description}"?`,
      message:
        'O lançamento para de se repetir nos próximos meses. Os meses já registrados (inclusive o atual) continuam no histórico.',
      confirmLabel: 'Encerrar recorrência',
      danger: true,
    });

    if (confirmed) {
      await this.finance.stopRecurrence(transaction.parentTransactionId);
    }
  }

  async onDeleteParent(transaction: InstallmentListItem): Promise<void> {
    const installments = transaction.recurringMonthly
      ? ' e todos os meses já registrados'
      : transaction.totalInstallments > 1
        ? ` e todas as ${transaction.totalInstallments} parcelas`
        : '';
    const confirmed = await this.dialog.confirm({
      title: 'Excluir lançamento?',
      message: `"${transaction.description}"${installments} serão removidos. Essa ação não pode ser desfeita.${
        transaction.recurringMonthly ? ' Para só parar de repetir, use "Encerrar recorrência".' : ''
      }`,
      confirmLabel: 'Excluir',
      danger: true,
    });

    if (confirmed && (await this.finance.deleteTransactionParent(transaction.parentTransactionId))) {
      this.clearEditing();
    }
  }
}
