import { Component, OnInit, ViewChild, computed, inject } from '@angular/core';
import { DialogService } from '../../../../core/services/dialog.service';
import { FinanceFacade } from '../../application/facades/finance.facade';
import { SaveInvestmentInput } from '../../domain/models/finance.models';
import { InvestmentFormComponent } from '../components/investment-form.component';

@Component({
  selector: 'app-investment-management-page',
  templateUrl: './investment-management-page.component.html',
  styleUrl: './investment-management-page.component.scss',
})
export class InvestmentManagementPageComponent implements OnInit {
  readonly finance = inject(FinanceFacade);
  private readonly dialog = inject(DialogService);
  @ViewChild(InvestmentFormComponent) private form?: InvestmentFormComponent;

  readonly totalInvested = computed(() =>
    this.finance.investments().reduce((sum, item) => sum + item.investedAmount, 0)
  );
  readonly totalCurrent = computed(() =>
    this.finance.investmentCards().reduce((sum, item) => sum + item.estimatedAmount, 0)
  );
  readonly hasCdiInvestments = computed(() => this.finance.investments().some((item) => !!item.cdiPercentage));

  async editCdiRate(): Promise<void> {
    const rate = await this.dialog.promptNumber({
      title: 'Taxa CDI',
      message:
        'Informe o CDI anual atual (veja no app do seu banco ou no site do Banco Central). Ele é usado para estimar o rendimento de cofrinhos e CDBs.',
      inputLabel: 'CDI ao ano (%)',
      placeholder: 'Ex.: 14,90',
      initialValue: this.finance.cdiRate() !== null ? String(this.finance.cdiRate()).replace('.', ',') : '',
    });
    if (rate !== null) {
      await this.finance.setCdiRate(rate);
    }
  }

  async ngOnInit(): Promise<void> {
    await this.finance.initialize();
  }

  async saveInvestment(input: SaveInvestmentInput): Promise<void> {
    if (await this.finance.saveInvestment(input)) {
      this.form?.resetForm();
    }
  }
}
