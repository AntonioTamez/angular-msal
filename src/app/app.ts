import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { AuthService } from './auth/auth.service';
import type { NavData } from './app.routes';

interface NavItem {
  readonly path: string;
  readonly label: string;
}

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly title = signal('angular-msal');
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  /**
   * Menú construido a partir de la configuración de rutas, filtrado por lo que
   * el usuario puede ver. Depende de `auth.roles()`, así que se recalcula solo
   * al iniciar o cerrar sesión.
   */
  protected readonly menu = computed<readonly NavItem[]>(() =>
    this.router.config
      .filter((route): route is typeof route & { path: string } => {
        const data = route.data as NavData | undefined;
        if (!data?.label || route.path === undefined) return false;
        return this.auth.hasAnyRole(data.roles ?? []) && this.auth.can(data.permissions ?? []);
      })
      .map((route) => ({ path: route.path, label: (route.data as NavData).label! })),
  );
}
