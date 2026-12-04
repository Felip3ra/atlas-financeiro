import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject } from '@angular/core';
import { todayIso } from '../../../../core/utils/date.utils';
import { FormBuilder, Validators } from '@angular/forms';
import {
  CreateSubscriptionInput,
  Subscription,
  UpdateSubscriptionInput,
} from '../../domain/models/finance.models';

function today(): string {
  return todayIso();
}

@Component({
  selector: 'app-subscription-form',
  templateUrl: './subscription-form.component.html',
  styleUrl: './subscription-form.component.scss',
})
export class SubscriptionFormComponent implements OnChanges {
  private readonly formBuilder = inject(FormBuilder);

  @Input() subscription: Subscription | null = null;
  @Input() saving = false;
  /** Incrementado pela página após um cadastro bem-sucedido para limpar o formulário. */
  @Input() resetToken = 0;
  @Output() createSubscription = new EventEmitter<CreateSubscriptionInput>();
  @Output() updateSubscription = new EventEmitter<UpdateSubscriptionInput>();
  @Output() cancelEdit = new EventEmitter<void>();

  readonly form = this.formBuilder.nonNullable.group({
    name: ['', [Validators.required, Validators.maxLength(80)]],
    amount: [0, [Validators.required, Validators.min(0.01)]],
    dueDay: [1, [Validators.required, Validators.min(1), Validators.max(31)]],
    category: ['Serviços', [Validators.required, Validators.maxLength(50)]],
    startDate: [today(), Validators.required],
  });

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['subscription'] || changes['resetToken']) {
      if (this.subscription) {
        this.form.reset({
          name: this.subscription.name,
          amount: this.subscription.amount,
          dueDay: this.subscription.dueDay,
          category: this.subscription.category,
          startDate: this.subscription.startDate,
        });
      } else {
        this.form.reset({
          name: '',
          amount: 0,
          dueDay: 1,
          category: 'Serviços',
          startDate: today(),
        });
      }
    }
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const payload = {
      name: value.name.trim(),
      amount: Number(value.amount),
      dueDay: Number(value.dueDay),
      category: value.category.trim(),
      startDate: value.startDate,
    };

    if (this.subscription) {
      this.updateSubscription.emit(payload as UpdateSubscriptionInput);
      return;
    }

    this.createSubscription.emit(payload as CreateSubscriptionInput);
  }
}
