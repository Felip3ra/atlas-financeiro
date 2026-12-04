import { Component, ElementRef, HostListener, ViewChild, effect, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DialogService } from '../../services/dialog.service';

@Component({
  selector: 'app-dialog',
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (dialog.current(); as request) {
      <div class="backdrop" (click)="dialog.close(null)"></div>
      <section
        class="dialog"
        role="dialog"
        aria-modal="true"
        [attr.aria-labelledby]="'dialog-title'"
      >
        <form (ngSubmit)="submit()">
          <h2 id="dialog-title">{{ request.title }}</h2>
          @if (request.message) {
            <p class="dialog__message">{{ request.message }}</p>
          }

          @if (request.kind === 'prompt') {
            <label class="field">
              <span>{{ request.inputLabel }}</span>
              <input
                #input
                name="value"
                type="text"
                [attr.inputmode]="request.inputType === 'number' ? 'decimal' : null"
                [placeholder]="request.placeholder ?? ''"
                [(ngModel)]="value"
                autocomplete="off"
              />
            </label>
          }

          <div class="dialog__actions">
            <button type="button" class="btn btn--ghost" (click)="dialog.close(null)">
              {{ request.cancelLabel }}
            </button>
            <button
              #confirmButton
              type="submit"
              class="btn"
              [class.btn--danger]="request.danger"
              [class.btn--primary]="!request.danger"
            >
              {{ request.confirmLabel }}
            </button>
          </div>
        </form>
      </section>
    }
  `,
  styleUrl: './dialog.component.scss',
})
export class DialogComponent {
  readonly dialog = inject(DialogService);
  value = '';

  @ViewChild('input') private input?: ElementRef<HTMLInputElement>;
  @ViewChild('confirmButton') private confirmButton?: ElementRef<HTMLButtonElement>;

  constructor() {
    effect(() => {
      const request = this.dialog.current();
      if (!request) {
        return;
      }
      this.value = request.initialValue ?? '';
      // Foca o campo (ou o botão principal) assim que o diálogo aparece.
      setTimeout(() => {
        if (this.input) {
          this.input.nativeElement.focus();
          this.input.nativeElement.select();
        } else {
          this.confirmButton?.nativeElement.focus();
        }
      });
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.dialog.current()) {
      this.dialog.close(null);
    }
  }

  submit(): void {
    const request = this.dialog.current();
    if (!request) {
      return;
    }
    this.dialog.close(request.kind === 'prompt' ? this.value : true);
  }
}
