import { Injectable } from '@angular/core';
import { invoke } from '@tauri-apps/api/core';
import { accrueCdi } from '../../../../core/utils/cdi.utils';
import {
  addMonthsToDate,
  addMonthsToKey,
  currentMonthKey,
  todayIso,
  upcomingMonthKeys,
} from '../../../../core/utils/date.utils';
import {
  CreateInstallmentPurchaseInput,
  CreateSubscriptionInput,
  Installment,
  Investment,
  InvestmentGoal,
  MonthlySummary,
  SaveInvestmentInput,
  SaveInvestmentResult,
  Subscription,
  TransactionFilters,
  TransactionParent,
  UpdateInstallmentInput,
  UpdateInvestmentInput,
  UpdateSubscriptionInput,
  UpdateTransactionParentInput,
} from '../../domain/models/finance.models';

const PROJECTION_MONTHS_AHEAD = 6;

/* ------------------------------------------------------------------ */
/* Dados de demonstração usados quando o app roda fora do Tauri        */
/* (ex.: `npm start` no navegador). As datas são relativas ao mês      */
/* atual para que o dashboard sempre tenha conteúdo.                    */
/* ------------------------------------------------------------------ */

const THIS_MONTH = currentMonthKey();
const LAST_MONTH = addMonthsToKey(THIS_MONTH, -1);
const day = (monthKey: string, dayOfMonth: number) =>
  `${monthKey}-${String(dayOfMonth).padStart(2, '0')}`;

const MOCK_PARENTS: TransactionParent[] = [
  {
    id: 1,
    originalName: 'Salário principal',
    category: 'Trabalho',
    transactionType: 'income',
    totalAmount: 7800,
    totalInstallments: 1,
    cardId: null,
    purchaseDate: day(LAST_MONTH, 5),
    recurringMonthly: true,
  },
  {
    id: 2,
    originalName: 'Notebook Studio',
    category: 'Tecnologia',
    transactionType: 'expense',
    totalAmount: 4800,
    totalInstallments: 4,
    cardId: 'VISA-001',
    purchaseDate: day(LAST_MONTH, 10),
    recurringMonthly: false,
  },
  {
    id: 3,
    originalName: 'Freelance UX',
    category: 'Freelance',
    transactionType: 'income',
    totalAmount: 1800,
    totalInstallments: 3,
    cardId: null,
    purchaseDate: day(LAST_MONTH, 12),
    recurringMonthly: false,
  },
  {
    id: 4,
    originalName: 'Mercado do mês',
    category: 'Mercado',
    transactionType: 'expense',
    totalAmount: 860.45,
    totalInstallments: 1,
    cardId: null,
    purchaseDate: day(THIS_MONTH, 3),
    recurringMonthly: false,
  },
];

const MOCK_INSTALLMENTS: Installment[] = [
  { id: 101, parentTransactionId: 1, installmentNumber: 1, amount: 7800, dueDate: day(LAST_MONTH, 5), paymentStatus: 'PAGO', paidAt: day(LAST_MONTH, 5) },
  { id: 201, parentTransactionId: 2, installmentNumber: 1, amount: 1200, dueDate: day(LAST_MONTH, 20), paymentStatus: 'PAGO', paidAt: day(LAST_MONTH, 20) },
  { id: 202, parentTransactionId: 2, installmentNumber: 2, amount: 1200, dueDate: day(THIS_MONTH, 20), paymentStatus: 'PENDENTE', paidAt: null },
  { id: 203, parentTransactionId: 2, installmentNumber: 3, amount: 1200, dueDate: addMonthsToDate(day(THIS_MONTH, 20), 1), paymentStatus: 'PENDENTE', paidAt: null },
  { id: 204, parentTransactionId: 2, installmentNumber: 4, amount: 1200, dueDate: addMonthsToDate(day(THIS_MONTH, 20), 2), paymentStatus: 'PENDENTE', paidAt: null },
  { id: 301, parentTransactionId: 3, installmentNumber: 1, amount: 600, dueDate: day(LAST_MONTH, 15), paymentStatus: 'PAGO', paidAt: day(LAST_MONTH, 15) },
  { id: 302, parentTransactionId: 3, installmentNumber: 2, amount: 600, dueDate: day(THIS_MONTH, 15), paymentStatus: 'PENDENTE', paidAt: null },
  { id: 303, parentTransactionId: 3, installmentNumber: 3, amount: 600, dueDate: addMonthsToDate(day(THIS_MONTH, 15), 1), paymentStatus: 'PENDENTE', paidAt: null },
  { id: 401, parentTransactionId: 4, installmentNumber: 1, amount: 860.45, dueDate: day(THIS_MONTH, 3), paymentStatus: 'PAGO', paidAt: day(THIS_MONTH, 3) },
];

const MOCK_SUBSCRIPTIONS: Subscription[] = [
  {
    id: 501,
    name: 'Spotify Família',
    amount: 34.9,
    dueDay: 12,
    category: 'Entretenimento',
    startDate: day(addMonthsToKey(THIS_MONTH, -6), 12),
    status: 'ATIVO',
    cancellationDate: null,
  },
  {
    id: 502,
    name: 'Internet Fibra',
    amount: 119.9,
    dueDay: 18,
    category: 'Casa',
    startDate: day(addMonthsToKey(THIS_MONTH, -4), 18),
    status: 'ATIVO',
    cancellationDate: null,
  },
];

const MOCK_INVESTMENTS: Investment[] = [
  {
    id: 801,
    name: 'CDB Banco Azul',
    investmentType: 'CDB',
    investedAmount: 15000,
    currentAmount: 15840.55,
    yieldRate: '110% do CDI',
    applicationDate: day(addMonthsToKey(THIS_MONTH, -10), 5),
    currency: 'BRL',
    maturityDate: day(addMonthsToKey(THIS_MONTH, 14), 5),
    cdiPercentage: 110,
    currencyQuantity: null,
    purchaseQuote: null,
    valuationDate: day(addMonthsToKey(THIS_MONTH, -1), 5),
  },
  {
    id: 802,
    name: 'Viagem Europa',
    investmentType: 'COFRINHO',
    investedAmount: 3400,
    currentAmount: 3480.2,
    yieldRate: '100% do CDI',
    applicationDate: day(addMonthsToKey(THIS_MONTH, -8), 1),
    currency: 'BRL',
    maturityDate: null,
    cdiPercentage: 100,
    currencyQuantity: null,
    purchaseQuote: null,
    valuationDate: day(addMonthsToKey(THIS_MONTH, -1), 20),
  },
  {
    id: 803,
    name: 'Reserva em Dólar',
    investmentType: 'MOEDA_ESTRANGEIRA',
    investedAmount: 5420,
    currentAmount: 5740,
    yieldRate: null,
    applicationDate: day(addMonthsToKey(THIS_MONTH, -5), 18),
    currency: 'USD',
    maturityDate: null,
    cdiPercentage: null,
    currencyQuantity: 1000,
    purchaseQuote: 5.42,
    valuationDate: day(THIS_MONTH, 1),
  },
];

const MOCK_INVESTMENT_GOALS: InvestmentGoal[] = [
  { id: 901, investmentId: 802, goalName: 'Meta Viagem Europa', targetAmount: 5000 },
];

const MOCK_OPENING_BALANCE = 2500;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function buildRecurringDueDate(monthKey: string, dueDay: number): string {
  const [year, month] = monthKey.split('-').map(Number);
  const lastDay = new Date(year, month, 0).getDate();
  return `${monthKey}-${String(Math.min(dueDay, lastDay)).padStart(2, '0')}`;
}

function isSubscriptionChargeInMonth(subscription: Subscription, monthKey: string): boolean {
  const dueDate = buildRecurringDueDate(monthKey, subscription.dueDay);
  if (dueDate < subscription.startDate) {
    return false;
  }
  return !(subscription.cancellationDate && dueDate > subscription.cancellationDate);
}

function splitAmount(totalAmount: number, totalInstallments: number): number[] {
  const totalCents = Math.round(totalAmount * 100);
  const base = Math.floor(totalCents / totalInstallments);
  const remainder = totalCents % totalInstallments;

  return Array.from({ length: totalInstallments }, (_, index) => (base + (index < remainder ? 1 : 0)) / 100);
}

function mockError(message: string): never {
  throw new Error(message);
}

@Injectable()
export class FinanceService {
  private readonly isTauriRuntime =
    typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);

  private mockParents = [...MOCK_PARENTS];
  private mockInstallments = [...MOCK_INSTALLMENTS];
  private mockSubscriptions = [...MOCK_SUBSCRIPTIONS];
  private mockInvestments = [...MOCK_INVESTMENTS];
  private mockInvestmentGoals = [...MOCK_INVESTMENT_GOALS];
  private mockOpeningBalance = MOCK_OPENING_BALANCE;
  private mockCdiRate: number | null = null;

  /* ---------------------------- Leitura ---------------------------- */

  async listTransactionParents(): Promise<TransactionParent[]> {
    if (!this.isTauriRuntime) {
      return [...this.mockParents];
    }
    return invoke<TransactionParent[]>('list_transaction_parents');
  }

  async listInstallments(filters: TransactionFilters): Promise<Installment[]> {
    if (!this.isTauriRuntime) {
      return this.applyInstallmentFilters(filters);
    }
    return invoke<Installment[]>('list_installments', { filters });
  }

  /** Parcelas dos próximos meses + pendentes atrasadas (entram no 1º mês da projeção). */
  async listProjectionInstallments(monthsAhead = PROJECTION_MONTHS_AHEAD): Promise<Installment[]> {
    if (!this.isTauriRuntime) {
      const keys = new Set(upcomingMonthKeys(monthsAhead));
      const start = currentMonthKey();
      return this.mockInstallments.filter((item) => {
        const monthKey = item.dueDate.slice(0, 7);
        return keys.has(monthKey) || (item.paymentStatus === 'PENDENTE' && monthKey < start);
      });
    }
    return invoke<Installment[]>('list_projection_installments', { monthsAhead });
  }

  async listSubscriptions(): Promise<Subscription[]> {
    if (!this.isTauriRuntime) {
      return [...this.mockSubscriptions].sort((left, right) => {
        if (left.status === right.status) {
          return left.dueDay - right.dueDay;
        }
        return left.status === 'ATIVO' ? -1 : 1;
      });
    }
    return invoke<Subscription[]>('list_subscriptions');
  }

  async listInvestments(): Promise<Investment[]> {
    if (!this.isTauriRuntime) {
      return [...this.mockInvestments];
    }
    return invoke<Investment[]>('list_investments');
  }

  async listInvestmentGoals(): Promise<InvestmentGoal[]> {
    if (!this.isTauriRuntime) {
      return [...this.mockInvestmentGoals];
    }
    return invoke<InvestmentGoal[]>('list_investment_goals');
  }

  async getCdiRate(): Promise<number | null> {
    if (!this.isTauriRuntime) {
      return this.mockCdiRate;
    }
    return invoke<number | null>('get_cdi_rate');
  }

  async setCdiRate(rate: number): Promise<number> {
    if (!this.isTauriRuntime) {
      if (!(rate > 0 && rate < 100)) mockError('Informe a taxa CDI anual em %, por exemplo 14,90.');
      this.mockCdiRate = Math.round(rate * 10000) / 10000;
      return this.mockCdiRate;
    }
    return invoke<number>('set_cdi_rate', { rate });
  }

  async getOpeningBalance(): Promise<number> {
    if (!this.isTauriRuntime) {
      return this.mockOpeningBalance;
    }
    return invoke<number>('get_opening_balance');
  }

  async getMonthlySummary(referenceMonth: string): Promise<MonthlySummary> {
    if (!this.isTauriRuntime) {
      const parentsById = new Map(this.mockParents.map((parent) => [parent.id, parent]));
      const installments = this.mockInstallments.filter((item) => item.dueDate.startsWith(referenceMonth));
      const subscriptions = this.mockSubscriptions.filter((item) =>
        isSubscriptionChargeInMonth(item, referenceMonth)
      );
      const recurring = this.mockParents.filter(
        (parent) =>
          parent.recurringMonthly &&
          referenceMonth >= addMonthsToKey(parent.purchaseDate.slice(0, 7), 1) &&
          !installments.some((item) => item.parentTransactionId === parent.id)
      );

      const sumBy = (type: 'income' | 'expense') =>
        installments
          .filter((item) => parentsById.get(item.parentTransactionId)?.transactionType === type)
          .reduce((sum, item) => sum + item.amount, 0) +
        recurring.filter((item) => item.transactionType === type).reduce((sum, item) => sum + item.totalAmount, 0);

      const income = sumBy('income');
      const expense = sumBy('expense') + subscriptions.reduce((sum, item) => sum + item.amount, 0);
      const today = todayIso();
      const realized = this.mockInstallments
        .filter((item) => item.paymentStatus === 'PAGO' && (item.paidAt ?? item.dueDate) <= today)
        .reduce((sum, item) => {
          const parent = parentsById.get(item.parentTransactionId);
          return sum + (parent?.transactionType === 'income' ? item.amount : -item.amount);
        }, 0);

      return {
        income: round2(income),
        expense: round2(expense),
        balance: round2(income - expense),
        currentBalance: round2(this.mockOpeningBalance + realized),
        transactions: installments.length + subscriptions.length + recurring.length,
      };
    }
    return invoke<MonthlySummary>('get_monthly_summary', { referenceMonth });
  }

  /* --------------------------- Lançamentos -------------------------- */

  /** Gera as ocorrências reais dos recorrentes até o mês atual (passadas = pagas). */
  async syncRecurringEntries(): Promise<number> {
    if (!this.isTauriRuntime) {
      const currentMonth = currentMonthKey();
      let created = 0;
      for (const parent of this.mockParents.filter((item) => item.recurringMonthly)) {
        const own = this.mockInstallments.filter((item) => item.parentTransactionId === parent.id);
        const first = own.find((item) => item.installmentNumber === 1);
        if (!first) {
          continue;
        }
        let number = Math.max(...own.map((item) => item.installmentNumber)) + 1;
        for (;;) {
          const dueDate = addMonthsToDate(first.dueDate, number - 1);
          if (dueDate.slice(0, 7) > currentMonth) {
            break;
          }
          const settled = dueDate.slice(0, 7) < currentMonth;
          this.mockInstallments = [
            {
              id: parent.id * 1000 + number,
              parentTransactionId: parent.id,
              installmentNumber: number,
              amount: parent.totalAmount,
              dueDate,
              paymentStatus: settled ? 'PAGO' : 'PENDENTE',
              paidAt: settled ? dueDate : null,
            },
            ...this.mockInstallments,
          ];
          created++;
          number++;
        }
      }
      return created;
    }
    return invoke<number>('sync_recurring_entries');
  }

  async stopRecurrence(id: number): Promise<TransactionParent> {
    if (!this.isTauriRuntime) {
      const nextMonth = addMonthsToKey(currentMonthKey(), 1);
      this.mockParents = this.mockParents.map((item) => (item.id === id ? { ...item, recurringMonthly: false } : item));
      this.mockInstallments = this.mockInstallments.filter(
        (item) =>
          !(item.parentTransactionId === id && item.paymentStatus === 'PENDENTE' && item.dueDate.slice(0, 7) >= nextMonth)
      );
      return this.mockParents.find((item) => item.id === id)!;
    }
    return invoke<TransactionParent>('stop_recurrence', { id });
  }

  async createInstallmentPurchase(input: CreateInstallmentPurchaseInput): Promise<TransactionParent> {
    if (!this.isTauriRuntime) {
      if (!input.description.trim()) mockError('A descrição é obrigatória.');
      if (!(input.totalAmount > 0)) mockError('O valor total deve ser maior que zero.');

      const parentId = Date.now();
      const parent: TransactionParent = {
        id: parentId,
        originalName: input.description.trim(),
        category: input.category,
        transactionType: input.transactionType,
        totalAmount: round2(input.totalAmount),
        totalInstallments: input.totalInstallments,
        cardId: input.cardId,
        purchaseDate: input.purchaseDate,
        recurringMonthly: input.recurringMonthly ?? false,
      };

      const settleNow = !!input.markAsPaid && input.totalInstallments === 1 && input.firstDueDate <= todayIso();
      this.mockParents = [parent, ...this.mockParents];
      this.mockInstallments = [
        ...splitAmount(input.totalAmount, input.totalInstallments).map((amount, index) => ({
          id: parentId + index + 1,
          parentTransactionId: parentId,
          installmentNumber: index + 1,
          amount,
          dueDate: addMonthsToDate(input.firstDueDate, index),
          paymentStatus: settleNow ? ('PAGO' as const) : ('PENDENTE' as const),
          paidAt: settleNow ? input.firstDueDate : null,
        })),
        ...this.mockInstallments,
      ];
      return parent;
    }
    return invoke<TransactionParent>('create_installment_purchase', { input });
  }

  async updateTransactionParent(id: number, input: UpdateTransactionParentInput): Promise<TransactionParent> {
    if (!this.isTauriRuntime) {
      this.mockParents = this.mockParents.map((parent) =>
        parent.id === id
          ? {
              ...parent,
              originalName: input.description,
              category: input.category,
              transactionType: input.transactionType,
              cardId: input.cardId,
              purchaseDate: input.purchaseDate,
              totalAmount: parent.recurringMonthly && input.monthlyAmount ? input.monthlyAmount : parent.totalAmount,
            }
          : parent
      );
      if (input.monthlyAmount) {
        const month = currentMonthKey();
        this.mockInstallments = this.mockInstallments.map((item) =>
          item.parentTransactionId === id && item.paymentStatus === 'PENDENTE' && item.dueDate.slice(0, 7) >= month
            ? { ...item, amount: input.monthlyAmount! }
            : item
        );
      }
      return this.mockParents.find((item) => item.id === id)!;
    }
    return invoke<TransactionParent>('update_transacao_pai', { id, input });
  }

  async deleteTransactionParent(id: number): Promise<void> {
    if (!this.isTauriRuntime) {
      this.mockParents = this.mockParents.filter((item) => item.id !== id);
      this.mockInstallments = this.mockInstallments.filter((item) => item.parentTransactionId !== id);
      return;
    }
    return invoke<void>('delete_transacao_pai', { id });
  }

  async updateInstallment(id: number, input: UpdateInstallmentInput): Promise<Installment> {
    if (!this.isTauriRuntime) {
      this.mockInstallments = this.mockInstallments.map((item) =>
        item.id === id ? { ...item, amount: round2(input.amount), dueDate: input.dueDate } : item
      );
      const updated = this.mockInstallments.find((item) => item.id === id)!;
      const total = this.mockInstallments
        .filter((item) => item.parentTransactionId === updated.parentTransactionId)
        .reduce((sum, item) => sum + item.amount, 0);
      this.mockParents = this.mockParents.map((parent) =>
        parent.id === updated.parentTransactionId && !parent.recurringMonthly
          ? { ...parent, totalAmount: round2(total) }
          : parent
      );
      return updated;
    }
    return invoke<Installment>('update_parcela', { id, input });
  }

  async confirmInstallmentPayment(installmentId: number): Promise<Installment> {
    if (!this.isTauriRuntime) {
      return this.setMockPayment(installmentId, 'PAGO', todayIso());
    }
    return invoke<Installment>('confirm_installment_payment', { installmentId });
  }

  async revertInstallmentPayment(installmentId: number): Promise<Installment> {
    if (!this.isTauriRuntime) {
      return this.setMockPayment(installmentId, 'PENDENTE', null);
    }
    return invoke<Installment>('revert_installment_payment', { installmentId });
  }

  /** Informa o saldo REAL da conta hoje; o backend calcula o saldo inicial correspondente. */
  async setCurrentBalance(amount: number): Promise<number> {
    if (!this.isTauriRuntime) {
      const current = (await this.getMonthlySummary(currentMonthKey())).currentBalance;
      this.mockOpeningBalance = round2(this.mockOpeningBalance + (amount - current));
      return round2(amount);
    }
    return invoke<number>('set_current_balance', { amount });
  }

  async setOpeningBalance(amount: number): Promise<number> {
    if (!this.isTauriRuntime) {
      this.mockOpeningBalance = round2(amount);
      return this.mockOpeningBalance;
    }
    return invoke<number>('set_opening_balance', { amount });
  }

  /* --------------------------- Assinaturas -------------------------- */

  async addSubscription(input: CreateSubscriptionInput): Promise<Subscription> {
    if (!this.isTauriRuntime) {
      const subscription: Subscription = {
        id: Date.now(),
        name: input.name,
        amount: round2(input.amount),
        dueDay: input.dueDay,
        category: input.category,
        startDate: input.startDate,
        status: 'ATIVO',
        cancellationDate: null,
      };
      this.mockSubscriptions = [subscription, ...this.mockSubscriptions];
      return subscription;
    }
    return invoke<Subscription>('add_subscription', { input });
  }

  async updateSubscription(id: number, input: UpdateSubscriptionInput): Promise<Subscription> {
    if (!this.isTauriRuntime) {
      this.mockSubscriptions = this.mockSubscriptions.map((item) =>
        item.id === id ? { ...item, ...input, amount: round2(input.amount) } : item
      );
      return this.mockSubscriptions.find((item) => item.id === id)!;
    }
    return invoke<Subscription>('update_assinatura', { id, input });
  }

  async cancelSubscription(subscriptionId: number, cancellationDate?: string): Promise<Subscription> {
    if (!this.isTauriRuntime) {
      const resolvedDate = cancellationDate ?? todayIso();
      this.mockSubscriptions = this.mockSubscriptions.map((item) =>
        item.id === subscriptionId
          ? { ...item, status: 'CANCELADO' as const, cancellationDate: item.cancellationDate ?? resolvedDate }
          : item
      );
      return this.mockSubscriptions.find((item) => item.id === subscriptionId)!;
    }
    return invoke<Subscription>('cancel_subscription', { subscriptionId, cancellationDate });
  }

  async deleteSubscription(id: number): Promise<void> {
    if (!this.isTauriRuntime) {
      this.mockSubscriptions = this.mockSubscriptions.filter((item) => item.id !== id);
      return;
    }
    return invoke<void>('delete_assinatura', { id });
  }

  /* -------------------------- Investimentos ------------------------- */

  async saveInvestment(input: SaveInvestmentInput): Promise<SaveInvestmentResult> {
    if (!this.isTauriRuntime) {
      const id = Date.now();
      const num = (value?: string | null) => Number((value ?? '0').replace(',', '.'));
      const base = {
        id,
        name: input.name.trim(),
        applicationDate: input.applicationDate,
        maturityDate: null,
        cdiPercentage: null,
        currencyQuantity: null,
        purchaseQuote: null,
        yieldRate: null,
        valuationDate: input.investmentType === 'CDB' ? input.applicationDate : todayIso(),
      };

      let investment: Investment;
      if (input.investmentType === 'CDB') {
        const amount = num(input.investedAmount);
        investment = {
          ...base,
          investmentType: 'CDB',
          investedAmount: amount,
          currentAmount: amount,
          yieldRate: `${num(input.cdiPercentage)}% do CDI`,
          currency: 'BRL',
          maturityDate: input.maturityDate ?? null,
          cdiPercentage: num(input.cdiPercentage),
        };
      } else if (input.investmentType === 'COFRINHO') {
        const amount = num(input.currentAmount);
        const cdi = input.cdiPercentage?.trim() ? num(input.cdiPercentage) : null;
        investment = {
          ...base,
          investmentType: 'COFRINHO',
          investedAmount: amount,
          currentAmount: amount,
          currency: 'BRL',
          cdiPercentage: cdi,
          yieldRate: cdi ? `${cdi}% do CDI` : null,
        };
      } else {
        const quantity = num(input.quantityUsd);
        const quote = num(input.purchaseQuote);
        const amount = round2(quantity * quote);
        investment = {
          ...base,
          investmentType: 'MOEDA_ESTRANGEIRA',
          investedAmount: amount,
          currentAmount: amount,
          currency: 'USD',
          currencyQuantity: quantity,
          purchaseQuote: quote,
        };
      }

      const goal =
        input.investmentType === 'COFRINHO' && input.targetAmount
          ? { id: id + 1, investmentId: id, goalName: `Meta ${investment.name}`, targetAmount: num(input.targetAmount) }
          : null;

      this.mockInvestments = [investment, ...this.mockInvestments];
      if (goal) {
        this.mockInvestmentGoals = [goal, ...this.mockInvestmentGoals];
      }
      return { investment, goal };
    }
    return invoke<SaveInvestmentResult>('save_investimento', { input });
  }

  async updateInvestment(id: number, input: UpdateInvestmentInput): Promise<SaveInvestmentResult> {
    if (!this.isTauriRuntime) {
      const investment = this.patchMockInvestment(id, (item) =>
        input.cdiPercentage != null && item.investmentType !== 'MOEDA_ESTRANGEIRA'
          ? {
              name: input.name.trim(),
              cdiPercentage: input.cdiPercentage || null,
              yieldRate: input.cdiPercentage ? `${input.cdiPercentage}% do CDI` : null,
            }
          : { name: input.name.trim() }
      );
      let goal = this.mockInvestmentGoals.find((item) => item.investmentId === id) ?? null;
      if (investment.investmentType === 'COFRINHO' && input.targetAmount) {
        goal = {
          id: goal?.id ?? Date.now(),
          investmentId: id,
          goalName: `Meta ${investment.name}`,
          targetAmount: round2(input.targetAmount),
        };
        this.mockInvestmentGoals = [goal, ...this.mockInvestmentGoals.filter((item) => item.investmentId !== id)];
      }
      return { investment, goal };
    }
    return invoke<SaveInvestmentResult>('update_investimento', { id, input });
  }

  async deleteInvestment(id: number): Promise<void> {
    if (!this.isTauriRuntime) {
      this.mockInvestments = this.mockInvestments.filter((item) => item.id !== id);
      this.mockInvestmentGoals = this.mockInvestmentGoals.filter((item) => item.investmentId !== id);
      return;
    }
    return invoke<void>('delete_investimento', { id });
  }

  async adjustSavingsBalance(investmentId: number, amount: number): Promise<Investment> {
    if (!this.isTauriRuntime) {
      return this.patchMockInvestment(investmentId, (item) => {
        const accrued =
          item.cdiPercentage && this.mockCdiRate
            ? accrueCdi(item.currentAmount, this.mockCdiRate, item.cdiPercentage, item.valuationDate, todayIso())
            : item.currentAmount;
        if (accrued + amount < 0) mockError('A retirada é maior que o saldo do cofrinho.');
        return {
          currentAmount: round2(accrued + amount),
          investedAmount: Math.max(0, round2(item.investedAmount + amount)),
          valuationDate: todayIso(),
        };
      });
    }
    return invoke<Investment>('adjust_savings_balance', { investmentId, amount });
  }

  async updateInvestmentCurrentValue(investmentId: number, currentAmount: number): Promise<Investment> {
    if (!this.isTauriRuntime) {
      return this.patchMockInvestment(investmentId, () => ({ currentAmount: round2(currentAmount), valuationDate: todayIso() }));
    }
    return invoke<Investment>('update_investment_current_value', { investmentId, currentAmount });
  }

  async updateUsdQuote(investmentId: number, exchangeRate: number): Promise<Investment> {
    if (!this.isTauriRuntime) {
      return this.patchMockInvestment(investmentId, (item) => ({
        currentAmount: round2((item.currencyQuantity ?? 0) * exchangeRate),
        valuationDate: todayIso(),
      }));
    }
    return invoke<Investment>('update_usd_investment_quote', { investmentId, exchangeRate });
  }

  /* ----------------------------- Helpers ---------------------------- */

  private setMockPayment(installmentId: number, status: 'PAGO' | 'PENDENTE', paidAt: string | null): Installment {
    this.mockInstallments = this.mockInstallments.map((item) =>
      item.id === installmentId ? { ...item, paymentStatus: status, paidAt } : item
    );
    return this.mockInstallments.find((item) => item.id === installmentId)!;
  }

  private patchMockInvestment(id: number, patch: (item: Investment) => Partial<Investment>): Investment {
    const current = this.mockInvestments.find((item) => item.id === id) ?? mockError('Investimento não encontrado.');
    const updated = { ...current, ...patch(current) };
    this.mockInvestments = this.mockInvestments.map((item) => (item.id === id ? updated : item));
    return updated;
  }

  private applyInstallmentFilters(filters: TransactionFilters): Installment[] {
    const parentsById = new Map(this.mockParents.map((parent) => [parent.id, parent]));
    const search = filters.description.trim().toLowerCase();
    const monthFilter = filters.month.trim();

    return this.mockInstallments
      .filter((installment) => (monthFilter ? installment.dueDate.startsWith(monthFilter) : true))
      .filter((installment) => {
        const parent = parentsById.get(installment.parentTransactionId);
        if (!parent) {
          return false;
        }
        if (filters.type !== 'all' && parent.transactionType !== filters.type) {
          return false;
        }
        if (filters.category !== 'all' && parent.category !== filters.category) {
          return false;
        }
        return !search || parent.originalName.toLowerCase().includes(search);
      })
      .sort((left, right) => right.dueDate.localeCompare(left.dueDate));
  }
}
