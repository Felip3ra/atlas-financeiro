import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { FinanceFacade } from '../../application/facades/finance.facade';
import { CreateInstallmentPurchaseInput } from '../../domain/models/finance.models';

@Component({
  selector: 'app-transaction-form-page',
  templateUrl: './transaction-form-page.component.html',
  styleUrl: './transaction-form-page.component.scss',
})
export class TransactionFormPageComponent {
  private readonly router = inject(Router);
  readonly finance = inject(FinanceFacade);

  async submit(input: CreateInstallmentPurchaseInput): Promise<void> {
    // Erros (com a mensagem real do backend) aparecem como toast pelo facade.
    if (await this.finance.createInstallmentPurchase(input)) {
      await this.router.navigateByUrl('/transactions');
    }
  }
}
