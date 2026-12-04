import { Component, Input, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { todayIso } from '../../../../core/utils/date.utils';
import { FormBuilder, Validators } from '@angular/forms';
import { InvestmentType, SaveInvestmentInput } from '../../domain/models/finance.models';

function today(): string {
  return todayIso();
}

@Component({
  selector: 'app-investment-form',
  templateUrl: './investment-form.component.html',
  styleUrl: './investment-form.component.scss',
})
export class InvestmentFormComponent {
  private readonly formBuilder = inject(FormBuilder);

  @Input() saving = false;
  @Output() saveInvestment = new EventEmitter<SaveInvestmentInput>();

  readonly selectedType = signal<InvestmentType>('CDB');
  private readonly validationTick = signal(0);

  readonly showCdbFields = computed(() => this.selectedType() === 'CDB');
  readonly showPiggyBankFields = computed(() => this.selectedType() === 'COFRINHO');
  readonly showCurrencyFields = computed(() => this.selectedType() === 'MOEDA_ESTRANGEIRA');
  readonly validationHint = computed(() => {
    this.validationTick();

    if (this.showCdbFields()) {
      return 'Informe o valor aplicado, o vencimento e o percentual do CDI.';
    }

    if (this.showPiggyBankFields()) {
      return 'Informe quanto já está guardado, a meta e quanto do CDI ele rende (se render).';
    }

    return 'Informe quantos dólares comprou e a cotação paga (R$ por US$).';
  });

  readonly form = this.formBuilder.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(3)]],
    investmentType: this.formBuilder.nonNullable.control<InvestmentType>('CDB'),
    applicationDate: [today(), Validators.required],
    investedAmount: [''],
    maturityDate: [''],
    cdiPercentage: [''],
    currentAmount: [''],
    targetAmount: [''],
    quantityUsd: [''],
    purchaseQuote: [''],
  });

  constructor() {
    this.applyValidators('CDB');

    this.form.controls.investmentType.valueChanges.subscribe((type) => {
      this.selectedType.set(type);
      this.applyValidators(type);
      if (type === 'COFRINHO' && !this.form.controls.cdiPercentage.value) {
        this.form.controls.cdiPercentage.setValue('100', { emitEvent: false });
      }
    });

    this.form.valueChanges.subscribe(() => {
      this.validationTick.update((value) => value + 1);
    });
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.validationTick.update((value) => value + 1);
      return;
    }

    const raw = this.form.getRawValue();
    const payload: SaveInvestmentInput = {
      name: raw.name.trim(),
      investmentType: raw.investmentType,
      applicationDate: raw.applicationDate,
      currency: raw.investmentType === 'MOEDA_ESTRANGEIRA' ? 'USD' : 'BRL',
      investedAmount: this.showCdbFields() ? raw.investedAmount.trim() : null,
      currentAmount: this.showPiggyBankFields() ? raw.currentAmount.trim() : null,
      maturityDate: this.showCdbFields() ? raw.maturityDate : null,
      cdiPercentage: this.showCdbFields() || this.showPiggyBankFields() ? raw.cdiPercentage.trim() : null,
      targetAmount: this.showPiggyBankFields() ? raw.targetAmount.trim() : null,
      quantityUsd: this.showCurrencyFields() ? raw.quantityUsd.trim() : null,
      purchaseQuote: this.showCurrencyFields() ? raw.purchaseQuote.trim() : null,
    };

    this.saveInvestment.emit(payload);
  }

  /** Limpa o formulário — chamado pela página só depois que o cadastro deu certo. */
  resetForm(): void {
    this.form.reset({
      name: '',
      investmentType: this.form.controls.investmentType.value,
      applicationDate: today(),
      investedAmount: '',
      maturityDate: '',
      cdiPercentage: '',
      currentAmount: '',
      targetAmount: '',
      quantityUsd: '',
      purchaseQuote: '',
    });
    this.selectedType.set('CDB');
    this.applyValidators('CDB');
  }

  private applyValidators(type: InvestmentType): void {
    const requiredDecimal = [Validators.required, Validators.pattern(/^\d+([.,]\d{1,2})?$/)];

    this.form.controls.investedAmount.clearValidators();
    this.form.controls.maturityDate.clearValidators();
    this.form.controls.cdiPercentage.clearValidators();
    this.form.controls.currentAmount.clearValidators();
    this.form.controls.targetAmount.clearValidators();
    this.form.controls.quantityUsd.clearValidators();
    this.form.controls.purchaseQuote.clearValidators();

    if (type === 'CDB') {
      this.form.controls.investedAmount.setValidators(requiredDecimal);
      this.form.controls.maturityDate.setValidators([Validators.required]);
      this.form.controls.cdiPercentage.setValidators(requiredDecimal);
    }

    if (type === 'COFRINHO') {
      this.form.controls.currentAmount.setValidators(requiredDecimal);
      this.form.controls.targetAmount.setValidators(requiredDecimal);
      // Opcional: deixe em branco se o cofrinho não render.
      this.form.controls.cdiPercentage.setValidators([Validators.pattern(/^\d+([.,]\d{1,2})?$/)]);
    }

    if (type === 'MOEDA_ESTRANGEIRA') {
      this.form.controls.quantityUsd.setValidators([
        Validators.required,
        Validators.pattern(/^\d+([.,]\d{1,6})?$/),
      ]);
      this.form.controls.purchaseQuote.setValidators([
        Validators.required,
        Validators.pattern(/^\d+([.,]\d{1,6})?$/),
      ]);
    }

    this.form.controls.investedAmount.updateValueAndValidity({ emitEvent: false });
    this.form.controls.maturityDate.updateValueAndValidity({ emitEvent: false });
    this.form.controls.cdiPercentage.updateValueAndValidity({ emitEvent: false });
    this.form.controls.currentAmount.updateValueAndValidity({ emitEvent: false });
    this.form.controls.targetAmount.updateValueAndValidity({ emitEvent: false });
    this.form.controls.quantityUsd.updateValueAndValidity({ emitEvent: false });
    this.form.controls.purchaseQuote.updateValueAndValidity({ emitEvent: false });
    this.validationTick.update((value) => value + 1);
  }
}
