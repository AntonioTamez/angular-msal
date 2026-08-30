import { inject } from '@angular/core';
import { Routes } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';

import { AuthService } from './auth/auth.service';
import { permissionGuard, roleGuard } from './auth/role.guard';
import type { AppPermission, AppRole } from './auth/roles';

/**
 * Metadatos que colgamos de cada ruta para construir el menú desde un solo sitio.
 * Así la ruta y su entrada de navegación nunca se desincronizan.
 */
export interface NavData {
  /** Texto del enlace. Si falta, la ruta no aparece en el menú. */
  readonly label?: string;
  /** Roles que pueden verlo. Vacío/ausente = visible para cualquier sesión. */
  readonly roles?: readonly AppRole[];
  /** Permisos que lo hacen visible. Se evalúa junto con `roles`. */
  readonly permissions?: readonly AppPermission[];
}

export const routes: Routes = [
  // `redirectTo` puede ser una función con acceso al inyector: landing según rol.
  { path: '', pathMatch: 'full', redirectTo: () => inject(AuthService).landingRouteNow() },

  {
    path: 'inicio',
    canActivate: [MsalGuard],
    data: { label: 'Inicio' } satisfies NavData,
    loadComponent: () => import('./pages/inicio/inicio').then((m) => m.Inicio),
  },
  {
    path: 'reportes',
    canActivate: [MsalGuard, permissionGuard('reportes.ver')],
    data: { label: 'Reportes', permissions: ['reportes.ver'] } satisfies NavData,
    loadComponent: () => import('./pages/reportes/reportes').then((m) => m.Reportes),
  },
  {
    path: 'admin',
    canActivate: [MsalGuard, roleGuard('Admin')],
    data: { label: 'Administración', roles: ['Admin'] } satisfies NavData,
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin),
  },

  {
    path: 'sin-permiso',
    loadComponent: () => import('./pages/sin-permiso/sin-permiso').then((m) => m.SinPermiso),
  },

  { path: '**', redirectTo: 'inicio' },
];
