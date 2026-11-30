import { Routes } from '@angular/router';

const comingSoon = () => import('./pages/coming-soon/coming-soon').then((m) => m.ComingSoonPage);

/** Every page is lazy-loaded. The auth guard is added in Phase 8. */
export const routes: Routes = [
  { path: '', title: 'Today · Threadline', loadComponent: () => import('./pages/today/today').then((m) => m.TodayPage) },
  { path: 'log', title: 'Log · Threadline', loadComponent: () => import('./pages/log/log').then((m) => m.LogPage) },
  {
    path: 'projects',
    title: 'Projects · Threadline',
    loadComponent: () => import('./pages/projects/projects').then((m) => m.ProjectsPage),
  },
  { path: 'inbox', title: 'Inbox · Threadline', loadComponent: comingSoon, data: { title: 'Inbox', phase: 'Phase 5' } },
  {
    path: 'import',
    title: 'Import · Threadline',
    loadComponent: () => import('./pages/import/import').then((m) => m.ImportPage),
  },
  {
    path: 'export',
    title: 'Export · Threadline',
    loadComponent: () => import('./pages/export/export').then((m) => m.ExportPage),
  },
  { path: '**', redirectTo: '' },
];
