import { Injectable, signal } from '@angular/core';

export interface Toast {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

@Injectable({
  providedIn: 'root'
})
export class ToastService {
  toasts = signal<Toast[]>([]);

  show(message: string, type: 'success' | 'error' | 'info' = 'info') {
    const id = Math.random().toString(36).substring(2, 9);
    this.toasts.update((current) => [...current, { id, message, type }]);

    // Erros ficam mais tempo na tela para dar tempo de ler a mensagem.
    setTimeout(() => {
      this.dismiss(id);
    }, type === 'error' ? 8000 : 4000);
  }

  dismiss(id: string) {
    this.toasts.update((current) => current.filter((t) => t.id !== id));
  }
}
