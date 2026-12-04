import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  effect,
  inject,
} from '@angular/core';
import { Chart, registerables } from 'chart.js';
import { DialogService } from '../../../../core/services/dialog.service';
import { ThemeService } from '../../../../core/services/theme.service';
import { FinanceFacade } from '../../application/facades/finance.facade';
import { CashflowProjectionItem } from '../../domain/models/finance.models';

Chart.register(...registerables);

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BRL_COMPACT = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

@Component({
  selector: 'app-dashboard-page',
  templateUrl: './dashboard-page.component.html',
  styleUrl: './dashboard-page.component.scss',
})
export class DashboardPageComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('chartCanvas') private chartCanvas?: ElementRef<HTMLCanvasElement>;

  readonly finance = inject(FinanceFacade);
  private readonly dialog = inject(DialogService);
  private readonly theme = inject(ThemeService);
  private chart: Chart | null = null;
  private viewReady = false;

  readonly monthLabel = computed(() => {
    const month = this.finance.filters().month;
    if (!month) {
      return 'Todos os meses';
    }
    const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(
      new Date(`${month}-01T12:00:00`)
    );
    return label.charAt(0).toUpperCase() + label.slice(1);
  });

  readonly projectionEnd = computed(() => {
    const items = this.finance.cashflowProjection();
    return items.length ? items[items.length - 1] : null;
  });

  readonly upcomingInstallments = computed(() =>
    this.finance
      .transactionRows()
      .filter((row) => row.paymentStatus === 'PENDENTE')
      .sort((left, right) => left.dueDate.localeCompare(right.dueDate))
      .slice(0, 6)
  );

  constructor() {
    // Redesenha o gráfico quando os dados OU o tema mudam.
    effect(() => {
      const projection = this.finance.cashflowProjection();
      this.theme.isDarkMode();
      if (this.viewReady) {
        // Espera o navegador aplicar as novas variáveis CSS do tema.
        requestAnimationFrame(() => this.renderChart(projection));
      }
    });
  }

  async ngOnInit(): Promise<void> {
    await this.finance.initialize();
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    this.renderChart(this.finance.cashflowProjection());
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
    this.chart = null;
  }

  async editOpeningBalance(): Promise<void> {
    const amount = await this.dialog.promptNumber({
      title: 'Saldo em conta hoje',
      message:
        'Digite o saldo que aparece hoje no app do seu banco (use - se estiver negativo). ' +
        'O que você já marcou como pago/recebido até hoje é considerado parte desse valor — não é descontado de novo.',
      inputLabel: 'Saldo de hoje (R$)',
      initialValue: this.finance.summary().currentBalance.toFixed(2).replace('.', ','),
    });

    if (amount !== null) {
      await this.finance.setCurrentBalance(amount);
    }
  }

  private renderChart(projection: CashflowProjectionItem[]): void {
    const canvas = this.chartCanvas?.nativeElement;
    if (!canvas || !projection.length) {
      return;
    }

    const textColor = cssVar('--chart-text');
    const gridColor = cssVar('--chart-grid');
    const lineColor = cssVar('--chart-line');
    const fillColor = cssVar('--chart-fill');
    const dangerColor = cssVar('--danger');

    this.chart?.destroy();
    this.chart = new Chart(canvas, {
      type: 'line',
      data: {
        labels: projection.map((item) => item.monthLabel),
        datasets: [
          {
            label: 'Saldo previsto',
            data: projection.map((item) => item.saldo),
            borderColor: lineColor,
            backgroundColor: fillColor,
            pointBackgroundColor: projection.map((item) => (item.saldo < 0 ? dangerColor : lineColor)),
            pointRadius: 4,
            pointHoverRadius: 6,
            borderWidth: 2,
            fill: true,
            tension: 0.35,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: (context) => ` ${BRL.format(Number(context.parsed.y))}`,
            },
          },
        },
        scales: {
          x: {
            ticks: { color: textColor },
            grid: { display: false },
            border: { display: false },
          },
          y: {
            ticks: {
              color: textColor,
              callback: (value) => BRL_COMPACT.format(Number(value)),
            },
            grid: { color: gridColor },
            border: { display: false },
          },
        },
      },
    });
  }
}
