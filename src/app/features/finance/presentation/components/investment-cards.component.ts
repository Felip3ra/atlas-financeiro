import { Component, Input, inject } from '@angular/core';
import { IconName } from '../../../../core/components/icon/icon.component';
import { DialogService } from '../../../../core/services/dialog.service';
import { FinanceFacade } from '../../application/facades/finance.facade';
import { INVESTMENT_TYPE_LABELS, InvestmentCardItem, InvestmentType } from '../../domain/models/finance.models';

const TYPE_ICONS: Record<InvestmentType, IconName> = {
  CDB: 'trending',
  COFRINHO: 'piggy',
  MOEDA_ESTRANGEIRA: 'dollar',
};

@Component({
  selector: 'app-investment-cards',
  templateUrl: './investment-cards.component.html',
  styleUrl: './investment-cards.component.scss',
})
export class InvestmentCardsComponent {
  @Input() investments: InvestmentCardItem[] = [];
  /** Mostra os botões de ação (depositar, atualizar, editar, excluir). */
  @Input() showActions = false;

  private readonly finance = inject(FinanceFacade);
  private readonly dialog = inject(DialogService);

  readonly typeLabels = INVESTMENT_TYPE_LABELS;

  icon(item: InvestmentCardItem): IconName {
    return TYPE_ICONS[item.investmentType];
  }

  /** Sem a taxa CDI informada, os cards mostram um aviso no lugar do rendimento. */
  get cdiMissing(): boolean {
    return this.finance.cdiRate() === null;
  }

  isEstimated(item: InvestmentCardItem): boolean {
    return Math.abs(item.estimatedAmount - item.currentAmount) >= 0.01;
  }

  formatMonths(months: number): string {
    if (months < 12) {
      return `${months} ${months === 1 ? 'mês' : 'meses'}`;
    }
    const years = Math.floor(months / 12);
    const rest = months % 12;
    return `${years} ${years === 1 ? 'ano' : 'anos'}${rest ? ` e ${rest} ${rest === 1 ? 'mês' : 'meses'}` : ''}`;
  }

  gain(item: InvestmentCardItem): number {
    return item.estimatedAmount - item.investedAmount;
  }

  gainPercent(item: InvestmentCardItem): number {
    return item.investedAmount > 0 ? this.gain(item) / item.investedAmount : 0;
  }

  /** Cotação implícita atual (R$ por US$). */
  currentQuote(item: InvestmentCardItem): number | null {
    return item.currencyQuantity ? item.currentAmount / item.currencyQuantity : null;
  }

  async deposit(item: InvestmentCardItem, direction: 1 | -1): Promise<void> {
    const amount = await this.dialog.promptNumber({
      title: direction > 0 ? `Depositar em ${item.name}` : `Retirar de ${item.name}`,
      message: direction > 0 ? undefined : `Saldo estimado no cofrinho: R$ ${item.estimatedAmount.toFixed(2).replace('.', ',')}`,
      inputLabel: 'Valor (R$)',
      placeholder: '0,00',
      confirmLabel: direction > 0 ? 'Depositar' : 'Retirar',
    });
    if (amount !== null && amount > 0) {
      await this.finance.adjustSavingsBalance(item.id, direction * amount);
    }
  }

  async updateValue(item: InvestmentCardItem): Promise<void> {
    const amount = await this.dialog.promptNumber({
      title: `Atualizar ${item.name}`,
      message: 'Informe o saldo bruto que aparece hoje no app do banco. A estimativa de rendimento recomeça a partir dele.',
      inputLabel: 'Valor atual (R$)',
      initialValue: item.estimatedAmount.toFixed(2).replace('.', ','),
    });
    if (amount !== null && amount >= 0) {
      await this.finance.updateInvestmentCurrentValue(item.id, amount);
    }
  }

  async updateQuote(item: InvestmentCardItem): Promise<void> {
    const quote = await this.dialog.promptNumber({
      title: 'Atualizar cotação do dólar',
      message: `O valor em reais de ${item.name} será recalculado com a nova cotação.`,
      inputLabel: 'Cotação atual (R$ por US$)',
      initialValue: (this.currentQuote(item) ?? item.purchaseQuote ?? 0).toFixed(4).replace('.', ','),
    });
    if (quote !== null && quote > 0) {
      await this.finance.updateUsdQuote(item.id, quote);
    }
  }

  async edit(item: InvestmentCardItem): Promise<void> {
    const name = await this.dialog.prompt({
      title: 'Renomear investimento',
      inputLabel: 'Nome',
      initialValue: item.name,
    });
    if (name === null || !name.trim()) {
      return;
    }

    let targetAmount: number | null = null;
    if (item.investmentType === 'COFRINHO') {
      targetAmount = await this.dialog.promptNumber({
        title: 'Meta do cofrinho',
        message: 'Deixe em branco para manter a meta atual.',
        inputLabel: 'Meta (R$)',
        initialValue: item.goal ? item.goal.targetAmount.toFixed(2).replace('.', ',') : '',
      });
    }

    let cdiPercentage: number | null = null;
    if (item.investmentType !== 'MOEDA_ESTRANGEIRA') {
      const raw = await this.dialog.prompt({
        title: 'Rendimento',
        message: 'Quanto do CDI ele rende? Ex.: 100. Use 0 se o cofrinho não render.',
        inputLabel: '% do CDI',
        initialValue: item.cdiPercentage != null ? String(item.cdiPercentage).replace('.', ',') : '',
        inputType: 'number',
      });
      if (raw !== null && raw.trim() !== '') {
        const value = Number(raw.replace(',', '.'));
        cdiPercentage = Number.isFinite(value) && value >= 0 ? value : null;
      }
    }

    await this.finance.updateInvestment(item.id, { name: name.trim(), targetAmount, cdiPercentage });
  }

  async remove(item: InvestmentCardItem): Promise<void> {
    const confirmed = await this.dialog.confirm({
      title: `Excluir ${item.name}?`,
      message: 'O investimento, a meta e todo o histórico de valores serão apagados. Essa ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (confirmed) {
      await this.finance.deleteInvestment(item.id);
    }
  }
}
