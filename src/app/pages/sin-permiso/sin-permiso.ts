import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';

import { AuthService } from '../../auth/auth.service';

@Component({
  selector: 'app-sin-permiso',
  imports: [RouterLink],
  template: `
    <h2 class="text-xl font-semibold">Sin permiso</h2>
    <p class="mt-2 text-sm text-slate-600">
      Tu cuenta no tiene el rol necesario para esa sección.
    </p>
    <p class="mt-1 text-sm">
      Roles actuales: <code>{{ auth.roles().join(', ') || '(ninguno)' }}</code>
    </p>
    <a routerLink="/inicio" class="mt-3 inline-block text-sm text-blue-700 underline">
      Volver al inicio
    </a>
  `,
})
export class SinPermiso {
  protected readonly auth = inject(AuthService);
}
