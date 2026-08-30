import { inject } from '@angular/core';
import { Router, type CanActivateFn, type CanMatchFn } from '@angular/router';

import { AuthService } from './auth.service';
import type { AppPermission, AppRole } from './roles';

/**
 * Deja pasar si el usuario tiene **alguno** de los roles; si no, manda a `/sin-permiso`.
 *
 * ```ts
 * { path: 'admin', canActivate: [MsalGuard, roleGuard('Admin')], … }
 * ```
 *
 * El orden importa: `MsalGuard` primero garantiza que haya sesión (y la inicia si
 * no la hay); `roleGuard` después revisa el rol.
 */
export function roleGuard(...permitidos: readonly AppRole[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);

    return auth.hasAnyRoleNow(permitidos) || router.createUrlTree(['/sin-permiso']);
  };
}

/** Igual que `roleGuard` pero razonando por permiso. Es el que conviene usar por defecto. */
export function permissionGuard(...requeridos: readonly AppPermission[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);

    return auth.canNow(requeridos) || router.createUrlTree(['/sin-permiso']);
  };
}

/**
 * Variante `canMatch`: en vez de bloquear, hace que la ruta **no exista** para quien
 * no cumple, así el router sigue evaluando las siguientes.
 *
 * Sirve para servir componentes distintos en la misma URL:
 *
 * ```ts
 * { path: 'inicio', canMatch: [roleMatch('Admin')], loadComponent: … InicioAdmin },
 * { path: 'inicio',                                  loadComponent: … InicioBasico },
 * ```
 *
 * Ventaja extra sobre `canActivate`: el bundle diferido del componente prohibido
 * ni siquiera se descarga.
 */
export function roleMatch(...permitidos: readonly AppRole[]): CanMatchFn {
  return () => inject(AuthService).hasAnyRoleNow(permitidos);
}
