import { Component, EventEmitter, Input, Output } from '@angular/core';
import { todayIso } from '../../../../core/utils/date.utils';
import { InstallmentListItem } from '../../domain/models/finance.models';

@Component({
  selector: 'app-transaction-table',
  templateUrl: './transaction-table.component.html',
  styleUrl: './transaction-table.component.scss',
})
export class TransactionTableComponent {
  @Input() transactions: InstallmentListItem[] = [];
  @Input() showActions = true;
  @Input() emptyMessage = 'Nenhum lançamento encontrado para os filtros.';
  @Output() markPaid = new EventEmitter<number>();
  @Output() revertPaid = new EventEmitter<number>();
  @Output() editParent = new EventEmitter<InstallmentListItem>();
  @Output() editInstallment = new EventEmitter<InstallmentListItem>();
  @Output() deleteParent = new EventEmitter<InstallmentListItem>();
  @Output() stopRecurrence = new EventEmitter<InstallmentListItem>();

  readonly today = todayIso();
}
