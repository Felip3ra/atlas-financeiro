import { Component, EventEmitter, Input, Output } from '@angular/core';
import { MonthlySummary } from '../../domain/models/finance.models';

@Component({
  selector: 'app-summary-cards',
  templateUrl: './summary-cards.component.html',
  styleUrl: './summary-cards.component.scss',
})
export class SummaryCardsComponent {
  @Input({ required: true }) summary!: MonthlySummary;
  @Output() editOpeningBalance = new EventEmitter<void>();
}
