import { Routes } from '@angular/router';

export const routes: Routes = [
  // Janelas sobre o jogo (uma página cada).
  { path: 'price', loadComponent: () => import('./price-check/price-check.component').then((m) => m.PriceCheckComponent) },
  { path: 'price-tip', loadComponent: () => import('./price-check/trade/price-tip.component').then((m) => m.PriceTipComponent) },
  { path: 'regex-quick', loadComponent: () => import('./stash-search/quick-regex.component').then((m) => m.QuickRegexComponent) },
  { path: 'monitor-quadro', loadComponent: () => import('./monitor/monitor-quadro.component').then((m) => m.MonitorQuadroComponent) },
  { path: 'templo-quadro', loadComponent: () => import('./templo/templo-quadro.component').then((m) => m.TemploQuadroComponent) },
  { path: 'precos-tela', loadComponent: () => import('./precos/precos-tela.component').then((m) => m.PrecosTelaComponent) },
  { path: 'templo-casas', loadComponent: () => import('./templo/templo-casas.component').then((m) => m.TemploCasasComponent) },

  // Janela principal.
  {
    path: '',
    loadComponent: () => import('./moldura/moldura.component').then((m) => m.MolduraComponent),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'monitor' },
      { path: 'monitor', loadComponent: () => import('./monitor/monitor.component').then((m) => m.MonitorComponent) },
      { path: 'regex', loadComponent: () => import('./stash-search/regex.component').then((m) => m.RegexComponent) },
      { path: 'ajustes', loadComponent: () => import('./ajustes/ajustes.component').then((m) => m.AjustesComponent) },
    ],
  },
  { path: '**', redirectTo: 'monitor' },
];
