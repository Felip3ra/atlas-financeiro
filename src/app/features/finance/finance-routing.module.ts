import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';
import { DashboardPageComponent } from './presentation/pages/dashboard-page.component';
import { InvestmentManagementPageComponent } from './presentation/pages/investment-management-page.component';
import { SubscriptionManagementPageComponent } from './presentation/pages/subscription-management-page.component';
import { TransactionFormPageComponent } from './presentation/pages/transaction-form-page.component';
import { TransactionListPageComponent } from './presentation/pages/transaction-list-page.component';

const routes: Routes = [
  {
    path: '',
    component: DashboardPageComponent,
  },
  {
    path: 'transactions',
    component: TransactionListPageComponent,
  },
  {
    path: 'transactions/new',
    component: TransactionFormPageComponent,
  },
  {
    path: 'subscriptions',
    component: SubscriptionManagementPageComponent,
  },
  {
    path: 'investments',
    component: InvestmentManagementPageComponent,
  },
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule],
})
export class FinanceRoutingModule {}
