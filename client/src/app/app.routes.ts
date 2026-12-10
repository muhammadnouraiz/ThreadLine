import { Routes } from '@angular/router';
import { authGuard, guestGuard } from './core/auth.guard';

/** Every page is lazy-loaded and needs the login, except /login itself. */
export const routes: Routes = [
  {
    path: 'login',
    title: 'Log in · Threadline',
    canActivate: [guestGuard],
    loadComponent: () => import('./pages/login/login').then((m) => m.LoginPage),
  },
  {
    path: '',
    canActivateChild: [authGuard],
    children: [
      { path: '', title: 'Today · Threadline', loadComponent: () => import('./pages/today/today').then((m) => m.TodayPage) },
      { path: 'inbox', title: 'Inbox · Threadline', loadComponent: () => import('./pages/inbox/inbox').then((m) => m.InboxPage) },
      { path: 'log', title: 'Log · Threadline', loadComponent: () => import('./pages/log/log').then((m) => m.LogPage) },
      {
        path: 'projects',
        title: 'Projects · Threadline',
        loadComponent: () => import('./pages/projects/projects').then((m) => m.ProjectsPage),
      },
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
    ],
  },
  { path: '**', redirectTo: '' },
];
