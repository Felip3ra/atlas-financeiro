export type TransactionType = 'income' | 'expense';
export type InstallmentPaymentStatus = 'PAGO' | 'PENDENTE';
export type SubscriptionStatus = 'ATIVO' | 'CANCELADO';
export type InvestmentType = 'CDB' | 'COFRINHO' | 'MOEDA_ESTRANGEIRA';
export type CurrencyCode = 'BRL' | 'USD';

export interface TransactionParent {
  id: number;
  originalName: string;
  category: string;
  transactionType: TransactionType;
  totalAmount: number;
  totalInstallments: number;
  cardId: string | null;
  purchaseDate: string;
  recurringMonthly: boolean;
}

export interface Installment {
  id: number;
  parentTransactionId: number;
  installmentNumber: number;
  amount: number;
  dueDate: string;
  paymentStatus: InstallmentPaymentStatus;
  paidAt: string | null;
}

export interface Subscription {
  id: number;
  name: string;
  amount: number;
  dueDay: number;
  category: string;
  startDate: string;
  status: SubscriptionStatus;
  cancellationDate: string | null;
}

export interface Investment {
  id: number;
  name: string;
  investmentType: InvestmentType;
  investedAmount: number;
  currentAmount: number;
  yieldRate: string | null;
  applicationDate: string;
  currency: CurrencyCode;
  maturityDate: string | null;
  cdiPercentage: number | null;
  currencyQuantity: number | null;
  purchaseQuote: number | null;
  /** Data do último valor conhecido (base da estimativa de rendimento). */
  valuationDate: string;
}

export interface InvestmentGoal {
  id: number;
  investmentId: number;
  goalName: string;
  targetAmount: number;
}

export interface InvestmentYieldHistory {
  id: number;
  investmentId: number;
  referenceDate: string;
  patrimonyValue: number;
  periodYield: number;
}

export interface InvestmentCardItem extends Investment {
  goal: InvestmentGoal | null;
  progressPercent: number;
  /** Valor estimado hoje (rendimento do CDI desde `valuationDate`); igual a currentAmount sem CDI. */
  estimatedAmount: number;
  /** Rendimento bruto estimado por mês no valor atual, ou null sem taxa. */
  monthlyYield: number | null;
  /** Meses até a meta só com rendimento (cofrinho), ou null. */
  monthsToGoal: number | null;
}

export interface InstallmentListItem {
  installmentId: number;
  parentTransactionId: number;
  description: string;
  category: string;
  transactionType: TransactionType;
  totalAmount: number;
  totalInstallments: number;
  installmentNumber: number;
  amount: number;
  dueDate: string;
  paymentStatus: InstallmentPaymentStatus;
  paidAt: string | null;
  cardId: string | null;
  purchaseDate: string;
  recurringMonthly: boolean;
}

export interface CreateInstallmentPurchaseInput {
  description: string;
  category: string;
  transactionType: TransactionType;
  totalAmount: number;
  totalInstallments: number;
  cardId: string | null;
  purchaseDate: string;
  firstDueDate: string;
  recurringMonthly?: boolean;
  /** Lançamento avulso já pago/recebido (entra direto no saldo atual). */
  markAsPaid?: boolean;
}

export interface UpdateTransactionParentInput {
  description: string;
  category: string;
  transactionType: TransactionType;
  cardId: string | null;
  purchaseDate: string;
  /** Só para recorrentes: novo valor mensal (do mês atual em diante). */
  monthlyAmount?: number | null;
}

export interface UpdateInstallmentInput {
  amount: number;
  dueDate: string;
}

export interface CreateSubscriptionInput {
  name: string;
  amount: number;
  dueDay: number;
  category: string;
  startDate: string;
}

export interface UpdateSubscriptionInput {
  name: string;
  amount: number;
  dueDay: number;
  category: string;
  startDate: string;
}

export interface SaveInvestmentInput {
  name: string;
  investmentType: InvestmentType;
  applicationDate: string;
  currency: CurrencyCode;
  investedAmount?: string | null;
  currentAmount?: string | null;
  maturityDate?: string | null;
  cdiPercentage?: string | null;
  targetAmount?: string | null;
  quantityUsd?: string | null;
  purchaseQuote?: string | null;
}

export interface UpdateInvestmentInput {
  name: string;
  targetAmount?: number | null;
  /** % do CDI (CDB/cofrinho). 0 remove a taxa do cofrinho. */
  cdiPercentage?: number | null;
}

export const INVESTMENT_TYPE_LABELS: Record<InvestmentType, string> = {
  CDB: 'CDB',
  COFRINHO: 'Cofrinho',
  MOEDA_ESTRANGEIRA: 'Dólar',
};

export interface SaveInvestmentResult {
  investment: Investment;
  goal: InvestmentGoal | null;
}

export interface TransactionFilters {
  description: string;
  category: string;
  type: TransactionType | 'all';
  month: string;
}

export interface MonthlySummary {
  income: number;
  expense: number;
  balance: number;
  currentBalance: number;
  transactions: number;
}

export interface CashflowProjectionItem {
  monthKey: string;
  monthLabel: string;
  saldo: number;
}
