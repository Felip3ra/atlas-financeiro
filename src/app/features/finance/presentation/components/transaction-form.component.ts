import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { todayIso } from '../../../../core/utils/date.utils';
import { FormBuilder, Validators } from '@angular/forms';
import {
  CreateInstallmentPurchaseInput,
  InstallmentListItem,
  UpdateTransactionParentInput,
} from '../../domain/models/finance.models';

type CreateEntryMode = 'single' | 'installment';
type TransactionPreset = {
  id: string;
  label: string;
  description: string;
  createEntryMode: CreateEntryMode;
  transactionType: 'expense' | 'income';
  category: string;
  formDescription: string;
  totalInstallments?: number;
};

function today(): string {
  return todayIso();
}

@Component({
  selector: 'app-transaction-form',
  templateUrl: './transaction-form.component.html',
  styleUrl: './transaction-form.component.scss',
})
export class TransactionFormComponent implements OnChanges {
  private readonly formBuilder = inject(FormBuilder);
  readonly quickPresets: TransactionPreset[] = [
    {
      id: 'salary',
      label: 'Registrar salário',
      description: 'Receita avulsa com categoria de trabalho.',
      createEntryMode: 'single',
      transactionType: 'income',
      category: 'Trabalho',
      formDescription: 'Salário',
    },
    {
      id: 'freelance',
      label: 'Freelance',
      description: 'Entrada única para renda extra.',
      createEntryMode: 'single',
      transactionType: 'income',
      category: 'Freelance',
      formDescription: 'Freelance',
    },
    {
      id: 'bill',
      label: 'Conta do mês',
      description: 'Despesa avulsa para boleto ou débito.',
      createEntryMode: 'single',
      transactionType: 'expense',
      category: 'Moradia',
      formDescription: 'Conta do mês',
    },
    {
      id: 'card',
      label: 'Compra no cartão',
      description: 'Despesa parcelada com vencimento separado.',
      createEntryMode: 'installment',
      transactionType: 'expense',
      category: 'Compras',
      formDescription: 'Compra parcelada',
      totalInstallments: 2,
    },
  ];
  readonly createEntryModes: Array<{ value: CreateEntryMode; label: string; description: string }> = [
    {
      value: 'single',
      label: 'Lançamento avulso',
      description: 'Para salário, freelance, pix recebido, conta única ou despesa pontual.',
    },
    {
      value: 'installment',
      label: 'Compra parcelada',
      description: 'Para compras no cartão ou receitas divididas em várias parcelas.',
    },
  ];

  @Input() mode: 'create' | 'edit' = 'create';
  @Input() transaction: InstallmentListItem | null = null;
  @Input() saving = false;
  @Output() createTransaction = new EventEmitter<CreateInstallmentPurchaseInput>();
  @Output() updateTransaction = new EventEmitter<UpdateTransactionParentInput>();
  @Output() cancelEdit = new EventEmitter<void>();

  readonly form = this.formBuilder.nonNullable.group({
    createEntryMode: this.formBuilder.nonNullable.control<CreateEntryMode>('single'),
    description: ['', [Validators.required, Validators.minLength(3)]],
    totalAmount: [0, [Validators.required, Validators.min(0.01)]],
    category: ['', [Validators.required]],
    transactionType: this.formBuilder.nonNullable.control<'expense' | 'income'>('expense', {
      validators: [Validators.required],
    }),
    totalInstallments: [1, [Validators.required, Validators.min(1)]],
    recurringMonthly: [false],
    alreadySettled: [true],
    cardId: [''],
    purchaseDate: [today(), [Validators.required]],
    firstDueDate: [today(), [Validators.required]],
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['mode'] || changes['transaction']) {
      if (this.mode === 'edit' && this.transaction) {
        this.form.reset({
          createEntryMode: 'installment',
          description: this.transaction.description,
          totalAmount: this.transaction.totalAmount,
          category: this.transaction.category,
          transactionType: this.transaction.transactionType,
          totalInstallments: this.transaction.totalInstallments,
          recurringMonthly: false,
          alreadySettled: false,
          cardId: this.transaction.cardId ?? '',
          purchaseDate: this.transaction.purchaseDate,
          firstDueDate: this.transaction.dueDate,
        });
      } else {
        this.form.reset({
          createEntryMode: 'single',
          description: '',
          totalAmount: 0,
          category: '',
          transactionType: 'expense',
          totalInstallments: 1,
          recurringMonthly: false,
          alreadySettled: true,
          cardId: '',
          purchaseDate: today(),
          firstDueDate: today(),
        });
      }
    }
  }

  get isIncome(): boolean {
    return this.form.controls.transactionType.value === 'income';
  }

  get installmentPreview(): number | null {
    const { totalAmount, totalInstallments } = this.form.getRawValue();
    return totalAmount > 0 && totalInstallments > 0 ? totalAmount / totalInstallments : null;
  }

  setType(type: 'expense' | 'income'): void {
    this.form.controls.transactionType.setValue(type);
  }

  get isCreateSingleMode(): boolean {
    return this.mode === 'create' && this.form.controls.createEntryMode.value === 'single';
  }

  get createTitle(): string {
    if (this.mode === 'edit') {
      return 'Editar lançamento';
    }

    return this.isCreateSingleMode ? 'Novo lançamento avulso' : 'Nova compra parcelada';
  }

  get createDescription(): string {
    if (this.mode === 'edit') {
      return 'Nome, categoria e tipo valem para todas as parcelas deste lançamento.';
    }

    return this.isCreateSingleMode
      ? 'Salário, pix, conta paga à vista ou qualquer valor único.'
      : 'As parcelas são geradas automaticamente, uma por mês.';
  }

  get quickCategories(): string[] {
    if (this.form.controls.transactionType.value === 'income') {
      return ['Trabalho', 'Salário', 'Freelance', 'Comissão', 'Investimentos'];
    }

    return ['Moradia', 'Mercado', 'Transporte', 'Saúde', 'Lazer', 'Compras'];
  }

  applyPreset(preset: TransactionPreset): void {
    const purchaseDate = this.form.controls.purchaseDate.value || today();
    const createEntryMode = preset.createEntryMode;

    this.form.patchValue({
      createEntryMode,
      transactionType: preset.transactionType,
      category: preset.category,
      description: preset.formDescription,
      totalInstallments: createEntryMode === 'single' ? 1 : (preset.totalInstallments ?? 2),
      recurringMonthly: preset.id === 'salary',
      cardId: createEntryMode === 'single' ? '' : this.form.controls.cardId.value,
      purchaseDate,
      firstDueDate: purchaseDate,
    });
  }

  applyCategory(category: string): void {
    this.form.controls.category.setValue(category);
    this.form.controls.category.markAsDirty();
    this.form.controls.category.markAsTouched();
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();

    if (this.mode === 'create') {
      const isSingle = raw.createEntryMode === 'single';

      this.createTransaction.emit({
        description: raw.description.trim(),
        category: raw.category.trim(),
        transactionType: raw.transactionType,
        totalAmount: raw.totalAmount,
        totalInstallments: isSingle ? 1 : raw.totalInstallments,
        recurringMonthly: isSingle ? raw.recurringMonthly : false,
        markAsPaid: isSingle ? raw.alreadySettled && raw.purchaseDate <= today() : false,
        cardId: raw.cardId.trim() ? raw.cardId.trim() : null,
        purchaseDate: raw.purchaseDate,
        firstDueDate: isSingle ? raw.purchaseDate : raw.firstDueDate,
      });

      return;
    }

    this.updateTransaction.emit({
      description: raw.description.trim(),
      category: raw.category.trim(),
      transactionType: raw.transactionType,
      cardId: raw.cardId.trim() ? raw.cardId.trim() : null,
      purchaseDate: raw.purchaseDate,
      monthlyAmount:
        this.transaction?.recurringMonthly && raw.totalAmount !== this.transaction.totalAmount
          ? raw.totalAmount
          : null,
    });
  }
}
