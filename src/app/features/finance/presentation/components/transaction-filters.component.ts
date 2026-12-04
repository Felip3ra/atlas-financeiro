import { Component, DestroyRef, EventEmitter, Input, OnChanges, OnInit, Output, SimpleChanges, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder } from '@angular/forms';
import { debounceTime } from 'rxjs';
import { currentMonthKey } from '../../../../core/utils/date.utils';
import { TransactionFilters } from '../../domain/models/finance.models';

@Component({
  selector: 'app-transaction-filters',
  templateUrl: './transaction-filters.component.html',
  styleUrl: './transaction-filters.component.scss',
})
export class TransactionFiltersComponent implements OnChanges, OnInit {
  @Input({ required: true }) filters!: TransactionFilters;
  @Input() categories: string[] = [];
  @Output() filtersChange = new EventEmitter<Partial<TransactionFilters>>();

  private readonly formBuilder = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly form = this.formBuilder.nonNullable.group({
    description: '',
    category: 'all',
    type: 'all' as TransactionFilters['type'],
    month: '',
  });

  ngOnInit(): void {
    // Aplica os filtros automaticamente (com pequena espera para a busca por texto).
    this.form.valueChanges
      .pipe(debounceTime(250), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.apply());
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['filters'] && this.filters) {
      this.form.patchValue(this.filters, { emitEvent: false });
    }
  }

  apply(): void {
    this.filtersChange.emit(this.form.getRawValue());
  }

  showAllMonths(): void {
    this.form.patchValue({ month: '' });
  }

  reset(): void {
    this.form.reset({
      description: '',
      category: 'all',
      type: 'all',
      month: currentMonthKey(),
    });
  }
}
