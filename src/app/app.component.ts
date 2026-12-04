import { Component, inject } from '@angular/core';
import { IconName } from './core/components/icon/icon.component';
import { ThemeService } from './core/services/theme.service';

interface MenuItem {
  path: string;
  label: string;
  icon: IconName;
  exact: boolean;
}

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrl: './app.component.scss',
})
export class AppComponent {
  private readonly themeService = inject(ThemeService);
  readonly isDark = this.themeService.isDarkMode;

  readonly menu: MenuItem[] = [
    { path: '/', label: 'Visão geral', icon: 'dashboard', exact: true },
    { path: '/transactions', label: 'Transações', icon: 'list', exact: true },
    { path: '/transactions/new', label: 'Novo lançamento', icon: 'plus', exact: true },
    { path: '/subscriptions', label: 'Assinaturas', icon: 'repeat', exact: false },
    { path: '/investments', label: 'Investimentos', icon: 'trending', exact: false },
  ];

  toggleTheme(): void {
    this.themeService.toggleTheme();
  }
}
