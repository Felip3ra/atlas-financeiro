import { CommonModule } from '@angular/common';
import { NgModule } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { IconComponent } from '../../core/components/icon/icon.component';
import { FinanceFacade } from './application/facades/finance.facade';
import { FinanceRoutingModule } from './finance-routing.module';
import { FinanceService } from './infrastructure/services/finance.service';
import { SummaryCardsComponent } from './presentation/components/summary-cards.component';
import { InvestmentCardsComponent } from './presentation/components/investment-cards.component';
import { InvestmentFormComponent } from './presentation/components/investment-form.component';
import { InstallmentFormComponent } from './presentation/components/installment-form.component';
import { SubscriptionFormComponent } from './presentation/components/subscription-form.component';
import { TransactionFormComponent } from './presentation/components/transaction-form.component';
import { TransactionFiltersComponent } from './presentation/components/transaction-filters.component';
import { TransactionTableComponent } from './presentation/components/transaction-table.component';
import { DashboardPageComponent } from './presentation/pages/dashboard-page.component';
import { InvestmentManagementPageComponent } from './presentation/pages/investment-management-page.component';
import { SubscriptionManagementPageComponent } from './presentation/pages/subscription-management-page.component';
import { TransactionFormPageComponent } from './presentation/pages/transaction-form-page.component';
import { TransactionListPageComponent } from './presentation/pages/transaction-list-page.component';

@NgModule({
  declarations: [
    DashboardPageComponent,
    InvestmentManagementPageComponent,
    SubscriptionManagementPageComponent,
    TransactionListPageComponent,
    TransactionFormPageComponent,
    SummaryCardsComponent,
    InvestmentCardsComponent,
    InvestmentFormComponent,
    TransactionFormComponent,
    InstallmentFormComponent,
    SubscriptionFormComponent,
    TransactionFiltersComponent,
    TransactionTableComponent,
  ],
  imports: [CommonModule, ReactiveFormsModule, FinanceRoutingModule, IconComponent],
  providers: [FinanceService, FinanceFacade],
})
export class FinanceModule {}
