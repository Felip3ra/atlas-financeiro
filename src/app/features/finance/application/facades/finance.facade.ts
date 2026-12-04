import { Injectable, computed, inject, signal } from '@angular/core';
import { ToastService } from '../../../../core/services/toast.service';
import { addMonthsToKey, currentMonthKey, todayIso, upcomingMonthKeys } from '../../../../core/utils/date.utils';
import { accrueCdi, monthlyRate, monthsToReach } from '../../../../core/utils/cdi.utils';
import {
  CashflowProjectionItem,
  CreateInstallmentPurchaseInput,
  CreateSubscriptionInput,
  Installment,
  InstallmentListItem,
  Investment,
  InvestmentCardItem,
  InvestmentGoal,
  MonthlySummary,
  SaveInvestmentInput,
  Subscription,
  TransactionFilters,
  TransactionParent,
  UpdateInstallmentInput,
  UpdateInvestmentInput,
  UpdateSubscriptionInput,
  UpdateTransactionParentInput,
} from '../../domain/models/finance.models';
import { FinanceService } from '../../infrastructure/services/finance.service';

const EMPTY_SUMMARY: MonthlySummary = {
  income: 0,
  expense: 0,
  balance: 0,
  currentBalance: 0,
  transactions: 0,
};

const PROJECTION_MONTHS_AHEAD = 6;

function currentMonth(): string {
  return currentMonthKey();
}

function monthLabel(monthKey: string): string {
  const date = new Date(`${monthKey}-01T12:00:00`);
  const label = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: '2-digit' }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1).replace('.', '');
}

function monthKeys(monthsAhead = PROJECTION_MONTHS_AHEAD): string[] {
  return upcomingMonthKeys(monthsAhead);
}

function buildRecurringDueDate(monthKey: string, dueDay: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  const day = String(Math.min(dueDay, lastDay)).padStart(2, '0');
  return `${monthKey}-${day}`;
}

function isSubscriptionActiveForMonth(subscription: Subscription, monthKey: string): boolean {
  const dueDate = buildRecurringDueDate(monthKey, subscription.dueDay);

  if (dueDate < subscription.startDate) {
    return false;
  }

  if (subscription.cancellationDate && dueDate > subscription.cancellationDate) {
    return false;
  }

  return true;
}

function extractErrorMessage(error: unknown): string | null {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim();
  }

  if (typeof error === 'string' && error.trim()) {
    return error.trim();
  }

  if (typeof error === 'object' && error !== null && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim()) {
      return message.trim();
    }
  }

  return null;
}

@Injectable()
export class FinanceFacade {
  private readonly financeService = inject(FinanceService);
  private readonly toast = inject(ToastService);

  private readonly initialized = signal(false);
  private readonly parentsState = signal<TransactionParent[]>([]);
  private readonly installmentsState = signal<Installment[]>([]);
  private readonly projectionInstallmentsState = signal<Installment[]>([]);
  private readonly subscriptionsState = signal<Subscription[]>([]);
  private readonly investmentsState = signal<Investment[]>([]);
  private readonly investmentGoalsState = signal<InvestmentGoal[]>([]);
  private readonly summaryState = signal<MonthlySummary>(EMPTY_SUMMARY);
  private readonly loadingState = signal(false);
  private readonly savingState = signal(false);
  private readonly errorState = signal<string | null>(null);
  private readonly openingBalanceState = signal(0);
  private readonly cdiRateState = signal<number | null>(null);
  private readonly filtersState = signal<TransactionFilters>({
    description: '',
    category: 'all',
    type: 'all',
    month: currentMonth(),
  });

  readonly summary = this.summaryState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  readonly saving = this.savingState.asReadonly();
  readonly error = this.errorState.asReadonly();
  readonly filters = this.filtersState.asReadonly();
  readonly subscriptions = this.subscriptionsState.asReadonly();
  readonly transactionParents = this.parentsState.asReadonly();
  readonly investments = this.investmentsState.asReadonly();
  readonly investmentGoals = this.investmentGoalsState.asReadonly();
  readonly openingBalance = this.openingBalanceState.asReadonly();
  /** CDI anual em % informado pelo usuário (null = ainda não informado). */
  readonly cdiRate = this.cdiRateState.asReadonly();

  readonly activeSubscriptions = computed(() =>
    this.subscriptionsState().filter((item) => item.status === 'ATIVO')
  );

  readonly monthlyRecurringCost = computed(() =>
    this.activeSubscriptions().reduce((total, item) => total + item.amount, 0)
  );

  readonly totalInvestmentBalance = computed(() =>
    this.investmentCards()
      .filter((item) => item.investmentType !== 'COFRINHO')
      .reduce((total, item) => total + item.estimatedAmount, 0)
  );

  readonly totalSavingsBalance = computed(() =>
    this.investmentCards()
      .filter((item) => item.investmentType === 'COFRINHO')
      .reduce((total, item) => total + item.estimatedAmount, 0)
  );

  readonly totalNetWorth = computed(
    () => this.summaryState().currentBalance + this.totalInvestmentBalance() + this.totalSavingsBalance()
  );

  readonly investmentCards = computed<InvestmentCardItem[]>(() => {
    const goalsByInvestmentId = new Map(
      this.investmentGoalsState().map((goal) => [goal.investmentId, goal])
    );

    const cdi = this.cdiRateState();
    const today = todayIso();

    return this.investmentsState().map((investment) => {
      const goal = goalsByInvestmentId.get(investment.id) ?? null;
      const hasCdi = !!cdi && !!investment.cdiPercentage && investment.currency === 'BRL';
      const estimatedAmount = hasCdi
        ? Math.round(accrueCdi(investment.currentAmount, cdi!, investment.cdiPercentage!, investment.valuationDate, today) * 100) / 100
        : investment.currentAmount;
      const rate = hasCdi ? monthlyRate(cdi!, investment.cdiPercentage!) : 0;
      const progressPercent = goal
        ? Math.min(100, Number(((estimatedAmount / goal.targetAmount) * 100).toFixed(2)))
        : 0;

      return {
        ...investment,
        goal,
        progressPercent,
        estimatedAmount,
        monthlyYield: hasCdi ? Math.round(estimatedAmount * rate * 100) / 100 : null,
        monthsToGoal: goal && hasCdi ? monthsToReach(estimatedAmount, goal.targetAmount, rate) : null,
      };
    });
  });

  /** Há alguma receita cadastrada? Sem isso a projeção só tem saídas. */
  readonly hasIncome = computed(() => this.parentsState().some((item) => item.transactionType === 'income'));

  readonly categories = computed(() =>
    Array.from(new Set(this.parentsState().map((item) => item.category))).sort()
  );

  readonly transactionRows = computed<InstallmentListItem[]>(() => {
    const parentsById = new Map(this.parentsState().map((parent) => [parent.id, parent]));

    return this.installmentsState()
      .map((installment) => {
        const parent = parentsById.get(installment.parentTransactionId);
        if (!parent) {
          return null;
        }

        return {
          installmentId: installment.id,
          parentTransactionId: parent.id,
          description: parent.originalName,
          category: parent.category,
          transactionType: parent.transactionType,
          totalAmount: parent.totalAmount,
          totalInstallments: parent.totalInstallments,
          installmentNumber: installment.installmentNumber,
          amount: installment.amount,
          dueDate: installment.dueDate,
          paymentStatus: installment.paymentStatus,
          paidAt: installment.paidAt,
          cardId: parent.cardId,
          purchaseDate: parent.purchaseDate,
          recurringMonthly: parent.recurringMonthly,
        };
      })
      .filter((item): item is InstallmentListItem => item !== null);
  });

  readonly recentTransactions = computed(() => this.transactionRows().slice(0, 5));

  readonly cashflowProjection = computed<CashflowProjectionItem[]>(() => {
    const months = monthKeys();
    const parentsById = new Map(this.parentsState().map((parent) => [parent.id, parent]));
    const grouped = new Map(months.map((item) => [item, 0]));

    for (const installment of this.projectionInstallmentsState()) {
      if (installment.paymentStatus === 'PAGO') {
        continue;
      }

      const parent = parentsById.get(installment.parentTransactionId);
      if (!parent) {
        continue;
      }

      // Parcelas pendentes atrasadas ainda vão impactar o caixa: entram no mês atual.
      const monthKey = installment.dueDate.slice(0, 7) < months[0] ? months[0] : installment.dueDate.slice(0, 7);
      if (!grouped.has(monthKey)) {
        continue;
      }

      const signedAmount =
        parent.transactionType === 'income' ? installment.amount : -installment.amount;

      grouped.set(monthKey, (grouped.get(monthKey) ?? 0) + signedAmount);
    }

    // Cobranças de assinatura que já venceram até hoje já saíram da conta, então já
    // estão dentro do "saldo em conta" informado. Só as próximas entram na projeção.
    const today = todayIso();
    for (const subscription of this.subscriptionsState()) {
      for (const monthKey of months) {
        if (
          isSubscriptionActiveForMonth(subscription, monthKey) &&
          buildRecurringDueDate(monthKey, subscription.dueDay) > today
        ) {
          grouped.set(monthKey, (grouped.get(monthKey) ?? 0) - subscription.amount);
        }
      }
    }

    // Meses em que cada lançamento já tem ocorrência real (parcela) — não somar de novo.
    const realMonthsByParent = new Map<number, Set<string>>();
    for (const installment of this.projectionInstallmentsState()) {
      const months = realMonthsByParent.get(installment.parentTransactionId) ?? new Set<string>();
      months.add(installment.dueDate.slice(0, 7));
      realMonthsByParent.set(installment.parentTransactionId, months);
    }

    for (const parent of this.parentsState()) {
      if (!parent.recurringMonthly) {
        continue;
      }

      const recurringStartMonth = addMonthsToKey(parent.purchaseDate.slice(0, 7), 1);

      for (const monthKey of months) {
        if (monthKey < recurringStartMonth || realMonthsByParent.get(parent.id)?.has(monthKey)) {
          continue;
        }

        const signedAmount =
          parent.transactionType === 'income' ? parent.totalAmount : -parent.totalAmount;

        grouped.set(monthKey, (grouped.get(monthKey) ?? 0) + signedAmount);
      }
    }

    let runningBalance = this.summaryState().currentBalance;

    return months.map((monthKey) => {
      runningBalance = Number((runningBalance + (grouped.get(monthKey) ?? 0)).toFixed(2));

      return {
        monthKey,
        monthLabel: monthLabel(monthKey),
        saldo: runningBalance,
      };
    });
  });

  async initialize(force = false): Promise<void> {
    if (this.initialized() && !force) {
      return;
    }

    this.loadingState.set(true);
    this.errorState.set(null);

    try {
      // Gera as ocorrências do mês atual dos lançamentos recorrentes (ex.: salário)
      // antes de carregar a lista, para que possam ser marcadas como recebidas/pagas.
      await this.financeService.syncRecurringEntries();
      await Promise.all([
        this.refreshParents(),
        this.refreshInstallments(),
        this.refreshSummary(),
        this.refreshProjectionBasis(),
        this.refreshSubscriptions(),
        this.refreshInvestments(),
        this.refreshInvestmentGoals(),
        this.refreshOpeningBalance(),
        this.refreshCdiRate(),
      ]);
      this.initialized.set(true);
    } catch (error) {
      console.error('Falha ao inicializar os dados financeiros', error);
      this.errorState.set(
        extractErrorMessage(error) ?? 'Não foi possível carregar os dados financeiros.'
      );
    } finally {
      this.loadingState.set(false);
    }
  }

  async updateFilters(partial: Partial<TransactionFilters>): Promise<void> {
    this.filtersState.update((current) => ({ ...current, ...partial }));
    await this.run(
      () => Promise.all([this.refreshInstallments(), this.refreshSummary()]),
      null,
      'Não foi possível aplicar os filtros.'
    );
  }

  /* ----------------------------- Lançamentos ----------------------------- */

  createInstallmentPurchase(input: CreateInstallmentPurchaseInput): Promise<boolean> {
    return this.run(
      async () => {
        await this.financeService.createInstallmentPurchase(input);
        await this.reloadAll();
      },
      'Lançamento salvo.',
      'Não foi possível salvar o lançamento.',
      true
    );
  }

  updateTransactionParent(id: number, input: UpdateTransactionParentInput): Promise<boolean> {
    return this.run(
      async () => {
        await this.financeService.updateTransactionParent(id, input);
        await this.reloadAll();
      },
      'Lançamento atualizado.',
      'Não foi possível atualizar o lançamento.',
      true
    );
  }

  stopRecurrence(id: number): Promise<boolean> {
    return this.run(
      async () => {
        await this.financeService.stopRecurrence(id);
        await this.reloadAll();
      },
      'Recorrência encerrada. O histórico foi mantido.',
      'Não foi possível encerrar a recorrência.'
    );
  }

  deleteTransactionParent(id: number): Promise<boolean> {
    return this.run(
      async () => {
        await this.financeService.deleteTransactionParent(id);
        await this.reloadAll();
      },
      'Lançamento excluído.',
      'Não foi possível excluir o lançamento.'
    );
  }

  updateInstallment(id: number, input: UpdateInstallmentInput): Promise<boolean> {
    return this.run(
      async () => {
        await this.financeService.updateInstallment(id, input);
        // O total da compra pode mudar junto com a parcela.
        await this.reloadAll();
      },
      'Parcela atualizada.',
      'Não foi possível atualizar a parcela.',
      true
    );
  }

  confirmInstallmentPayment(installmentId: number): Promise<boolean> {
    return this.run(
      async () => {
        const updated = await this.financeService.confirmInstallmentPayment(installmentId);
        this.replaceInstallment(updated);
        await this.refreshSummary();
      },
      'Pagamento confirmado.',
      'Não foi possível confirmar o pagamento.'
    );
  }

  revertInstallmentPayment(installmentId: number): Promise<boolean> {
    return this.run(
      async () => {
        const updated = await this.financeService.revertInstallmentPayment(installmentId);
        this.replaceInstallment(updated);
        await this.refreshSummary();
      },
      'Pagamento desfeito.',
      'Não foi possível desfazer o pagamento.'
    );
  }

  setCurrentBalance(amount: number): Promise<boolean> {
    return this.run(
      async () => {
        await this.financeService.setCurrentBalance(amount);
        await Promise.all([this.refreshOpeningBalance(), this.refreshSummary()]);
      },
      'Saldo em conta ajustado.',
      'Não foi possível ajustar o saldo.'
    );
  }

  setOpeningBalance(amount: number): Promise<boolean> {
    return this.run(
      async () => {
        this.openingBalanceState.set(await this.financeService.setOpeningBalance(amount));
        await this.refreshSummary();
      },
      'Saldo inicial atualizado.',
      'Não foi possível salvar o saldo inicial.'
    );
  }

  /* ----------------------------- Assinaturas ----------------------------- */

  addSubscription(input: CreateSubscriptionInput): Promise<boolean> {
    return this.run(
      async () => {
        const created = await this.financeService.addSubscription(input);
        this.subscriptionsState.update((items) => [created, ...items]);
        await this.refreshSummary();
      },
      'Assinatura cadastrada.',
      'Não foi possível adicionar a assinatura.',
      true
    );
  }

  updateSubscription(id: number, input: UpdateSubscriptionInput): Promise<boolean> {
    return this.run(
      async () => {
        const updated = await this.financeService.updateSubscription(id, input);
        this.subscriptionsState.update((items) => items.map((item) => (item.id === id ? updated : item)));
        await this.refreshSummary();
      },
      'Assinatura atualizada.',
      'Não foi possível atualizar a assinatura.',
      true
    );
  }

  cancelSubscription(subscriptionId: number, cancellationDate?: string): Promise<boolean> {
    return this.run(
      async () => {
        const updated = await this.financeService.cancelSubscription(subscriptionId, cancellationDate);
        this.subscriptionsState.update((items) => items.map((item) => (item.id === subscriptionId ? updated : item)));
        await this.refreshSummary();
      },
      'Assinatura cancelada.',
      'Não foi possível cancelar a assinatura.'
    );
  }

  deleteSubscription(id: number): Promise<boolean> {
    return this.run(
      async () => {
        await this.financeService.deleteSubscription(id);
        this.subscriptionsState.update((items) => items.filter((item) => item.id !== id));
        await this.refreshSummary();
      },
      'Assinatura excluída.',
      'Não foi possível excluir a assinatura.'
    );
  }

  /* ---------------------------- Investimentos ---------------------------- */

  setCdiRate(rate: number): Promise<boolean> {
    return this.run(
      async () => this.cdiRateState.set(await this.financeService.setCdiRate(rate)),
      'Taxa CDI atualizada.',
      'Não foi possível salvar a taxa CDI.'
    );
  }

  saveInvestment(input: SaveInvestmentInput): Promise<boolean> {
    return this.run(
      async () => {
        const result = await this.financeService.saveInvestment(input);
        this.investmentsState.update((items) => [result.investment, ...items]);
        if (result.goal) {
          this.investmentGoalsState.update((items) => [result.goal!, ...items]);
        }
      },
      'Investimento cadastrado.',
      'Não foi possível salvar o investimento.',
      true
    );
  }

  updateInvestment(id: number, input: UpdateInvestmentInput): Promise<boolean> {
    return this.run(
      async () => {
        const result = await this.financeService.updateInvestment(id, input);
        this.replaceInvestment(result.investment);
        if (result.goal) {
          this.investmentGoalsState.update((items) => [
            result.goal!,
            ...items.filter((item) => item.investmentId !== id),
          ]);
        }
      },
      'Investimento atualizado.',
      'Não foi possível atualizar o investimento.'
    );
  }

  deleteInvestment(id: number): Promise<boolean> {
    return this.run(
      async () => {
        await this.financeService.deleteInvestment(id);
        this.investmentsState.update((items) => items.filter((item) => item.id !== id));
        this.investmentGoalsState.update((items) => items.filter((item) => item.investmentId !== id));
      },
      'Investimento excluído.',
      'Não foi possível excluir o investimento.'
    );
  }

  adjustSavingsBalance(investmentId: number, amount: number): Promise<boolean> {
    return this.run(
      async () => this.replaceInvestment(await this.financeService.adjustSavingsBalance(investmentId, amount)),
      amount > 0 ? 'Depósito registrado.' : 'Retirada registrada.',
      'Não foi possível movimentar o cofrinho.'
    );
  }

  updateInvestmentCurrentValue(investmentId: number, currentAmount: number): Promise<boolean> {
    return this.run(
      async () =>
        this.replaceInvestment(await this.financeService.updateInvestmentCurrentValue(investmentId, currentAmount)),
      'Valor atualizado.',
      'Não foi possível atualizar o valor.'
    );
  }

  updateUsdQuote(investmentId: number, exchangeRate: number): Promise<boolean> {
    return this.run(
      async () => this.replaceInvestment(await this.financeService.updateUsdQuote(investmentId, exchangeRate)),
      'Cotação atualizada.',
      'Não foi possível atualizar a cotação.'
    );
  }

  /* ------------------------------- Helpers ------------------------------- */

  /**
   * Executa uma ação, mostra toast de sucesso/erro e devolve `true` se deu certo.
   * A mensagem real vinda do backend (validação, banco) é exibida ao usuário.
   */
  private async run(
    action: () => Promise<unknown>,
    successMessage: string | null,
    fallbackError: string,
    marksSaving = false
  ): Promise<boolean> {
    this.errorState.set(null);
    if (marksSaving) {
      this.savingState.set(true);
    }

    try {
      await action();
      if (successMessage) {
        this.toast.show(successMessage, 'success');
      }
      return true;
    } catch (error) {
      console.error(fallbackError, error);
      this.toast.show(extractErrorMessage(error) ?? fallbackError, 'error');
      return false;
    } finally {
      if (marksSaving) {
        this.savingState.set(false);
      }
    }
  }

  private async reloadAll(): Promise<void> {
    await Promise.all([
      this.refreshParents(),
      this.refreshInstallments(),
      this.refreshSummary(),
      this.refreshProjectionBasis(),
    ]);
  }

  private replaceInstallment(updated: Installment): void {
    const replace = (items: Installment[]) => items.map((item) => (item.id === updated.id ? updated : item));
    this.installmentsState.update(replace);
    this.projectionInstallmentsState.update(replace);
  }

  private replaceInvestment(updated: Investment): void {
    this.investmentsState.update((items) => items.map((item) => (item.id === updated.id ? updated : item)));
  }

  private async refreshCdiRate(): Promise<void> {
    this.cdiRateState.set(await this.financeService.getCdiRate());
  }

  private async refreshOpeningBalance(): Promise<void> {
    this.openingBalanceState.set(await this.financeService.getOpeningBalance());
  }

  private async refreshParents(): Promise<void> {
    this.parentsState.set(await this.financeService.listTransactionParents());
  }

  private async refreshInstallments(): Promise<void> {
    this.installmentsState.set(await this.financeService.listInstallments(this.filtersState()));
  }

  private async refreshSummary(): Promise<void> {
    const referenceMonth = this.filtersState().month || currentMonth();
    this.summaryState.set(await this.financeService.getMonthlySummary(referenceMonth));
  }

  private async refreshProjectionBasis(): Promise<void> {
    this.projectionInstallmentsState.set(await this.financeService.listProjectionInstallments());
  }

  private async refreshSubscriptions(): Promise<void> {
    this.subscriptionsState.set(await this.financeService.listSubscriptions());
  }

  private async refreshInvestments(): Promise<void> {
    this.investmentsState.set(await this.financeService.listInvestments());
  }

  private async refreshInvestmentGoals(): Promise<void> {
    this.investmentGoalsState.set(await this.financeService.listInvestmentGoals());
  }
}
