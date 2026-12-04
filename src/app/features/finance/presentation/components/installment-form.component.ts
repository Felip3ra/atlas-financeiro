import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { todayIso } from '../../../../core/utils/date.utils';
import { FormBuilder, Validators } from '@angular/forms';
import { InstallmentListItem, UpdateInstallmentInput } from '../../domain/models/finance.models';

function today(): string {
  return todayIso();
}

@Component({
  selector: 'app-installment-form',
  templateUrl: './installment-form.component.html',
  styleUrl: './installment-form.component.scss',
})
export class InstallmentFormComponent implements OnChanges {
  private readonly formBuilder = inject(FormBuilder);

  @Input() installment: InstallmentListItem | null = null;
  @Input() saving = false;
  @Output() saveInstallment = new EventEmitter<UpdateInstallmentInput>();
  @Output() cancelEdit = new EventEmitter<void>();

  readonly form = this.formBuilder.nonNullable.group({
    amount: [0, [Validators.required, Validators.min(0.01)]],
    dueDate: [today(), Validators.required],
  });

  ngOnChanges(changes: SimpleChanges): void {
    if ((changes['installment'] || changes['saving']) && this.installment) {
      this.form.reset({
        amount: this.installment.amount,
        dueDate: this.installment.dueDate,
      });
    }
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    this.saveInstallment.emit({
      amount: Number(value.amount),
      dueDate: value.dueDate,
    });
  }
}
