import { Injectable, signal } from '@angular/core';

export interface DialogRequest {
  kind: 'confirm' | 'prompt';
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  /** Campos do modo prompt. */
  inputLabel?: string;
  inputType?: 'number' | 'text';
  initialValue?: string;
  placeholder?: string;
  resolve: (value: string | boolean | null) => void;
}

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}

export interface PromptOptions extends ConfirmOptions {
  inputLabel: string;
  inputType?: 'number' | 'text';
  initialValue?: string | number | null;
  placeholder?: string;
}

/** Diálogos modais (confirmação e entrada de valor) no estilo do app, sem `window.confirm`. */
@Injectable({ providedIn: 'root' })
export class DialogService {
  readonly current = signal<DialogRequest | null>(null);

  confirm(options: ConfirmOptions): Promise<boolean> {
    return new Promise((resolve) => {
      this.open({
        kind: 'confirm',
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel ?? 'Confirmar',
        cancelLabel: options.cancelLabel ?? 'Cancelar',
        danger: options.danger ?? false,
        resolve: (value) => resolve(value === true),
      });
    });
  }

  /** Abre um diálogo com campo. Retorna o texto digitado ou `null` se cancelado. */
  prompt(options: PromptOptions): Promise<string | null> {
    return new Promise((resolve) => {
      this.open({
        kind: 'prompt',
        title: options.title,
        message: options.message,
        confirmLabel: options.confirmLabel ?? 'Salvar',
        cancelLabel: options.cancelLabel ?? 'Cancelar',
        danger: options.danger ?? false,
        inputLabel: options.inputLabel,
        inputType: options.inputType ?? 'text',
        initialValue: options.initialValue == null ? '' : String(options.initialValue),
        placeholder: options.placeholder,
        resolve: (value) => resolve(typeof value === 'string' ? value : null),
      });
    });
  }

  /** Igual ao `prompt`, mas já converte para número (aceita vírgula). `null` se cancelado/inválido. */
  async promptNumber(options: PromptOptions): Promise<number | null> {
    const raw = await this.prompt({ ...options, inputType: 'number' });
    if (raw === null || raw.trim() === '') {
      return null;
    }
    const value = Number(raw.replace(',', '.'));
    return Number.isFinite(value) ? value : null;
  }

  close(value: string | boolean | null): void {
    const request = this.current();
    if (!request) {
      return;
    }
    this.current.set(null);
    request.resolve(value);
  }

  private open(request: DialogRequest): void {
    // Se já houver um diálogo aberto, ele é cancelado.
    this.current()?.resolve(null);
    this.current.set(request);
  }
}
