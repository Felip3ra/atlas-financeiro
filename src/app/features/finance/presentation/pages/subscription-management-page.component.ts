import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DialogService } from '../../../../core/services/dialog.service';
import { FinanceFacade } from '../../application/facades/finance.facade';
import {
  CreateSubscriptionInput,
  Subscription,
  UpdateSubscriptionInput,
} from '../../domain/models/finance.models';

@Component({
  selector: 'app-subscription-management-page',
  templateUrl: './subscription-management-page.component.html',
  styleUrl: './subscription-management-page.component.scss',
})
export class SubscriptionManagementPageComponent implements OnInit {
  readonly finance = inject(FinanceFacade);
  private readonly dialog = inject(DialogService);

  readonly editingSubscription = signal<Subscription | null>(null);
  readonly formResetToken = signal(0);
  readonly yearlyCost = computed(() => this.finance.monthlyRecurringCost() * 12);
  readonly cancelledSubscriptions = computed(() =>
    this.finance.subscriptions().filter((item) => item.status === 'CANCELADO')
  );

  async ngOnInit(): Promise<void> {
    await this.finance.initialize();
  }

  startEditing(subscription: Subscription): void {
    this.editingSubscription.set(subscription);
  }

  stopEditing(): void {
    this.editingSubscription.set(null);
  }

  async createSubscription(input: CreateSubscriptionInput): Promise<void> {
    if (await this.finance.addSubscription(input)) {
      this.formResetToken.update((value) => value + 1);
    }
  }

  async updateSubscription(input: UpdateSubscriptionInput): Promise<void> {
    const selected = this.editingSubscription();
    if (selected && (await this.finance.updateSubscription(selected.id, input))) {
      this.editingSubscription.set(null);
    }
  }

  async cancel(subscription: Subscription): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: `Cancelar ${subscription.name}?`,
      message: 'A assinatura deixa de entrar na projeção a partir de hoje. O histórico é mantido.',
      confirmLabel: 'Cancelar assinatura',
      cancelLabel: 'Voltar',
      danger: true,
    });

    if (confirmed && (await this.finance.cancelSubscription(subscription.id))) {
      if (this.editingSubscription()?.id === subscription.id) {
        this.editingSubscription.set(null);
      }
    }
  }

  async remove(subscription: Subscription): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: `Excluir ${subscription.name}?`,
      message: 'O registro é apagado do histórico e sai de todos os cálculos, inclusive meses passados. Para só parar de cobrar, use "Cancelar".',
      confirmLabel: 'Excluir',
      danger: true,
    });

    if (confirmed && (await this.finance.deleteSubscription(subscription.id))) {
      if (this.editingSubscription()?.id === subscription.id) {
        this.editingSubscription.set(null);
      }
    }
  }
}
