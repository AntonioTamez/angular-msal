import {
  Directive,
  TemplateRef,
  ViewContainerRef,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';

import { AuthService } from './auth.service';
import { toArray, type AppPermission } from './roles';

/**
 * Igual que `*appHasRole`, pero pregunta por **permiso** en vez de por rol.
 *
 * Es la que deberías usar en el 90 % de los casos: si mañana un rol nuevo hereda
 * el permiso, la plantilla no se toca.
 *
 * ```html
 * <button *appHasPermission="'usuarios.eliminar'">Eliminar</button>
 * ```
 */
@Directive({ selector: '[appHasPermission]' })
export class HasPermission {
  private readonly tpl = inject<TemplateRef<unknown>>(TemplateRef);
  private readonly vcr = inject(ViewContainerRef);
  private readonly auth = inject(AuthService);

  readonly appHasPermission = input.required<AppPermission | readonly AppPermission[]>();

  /** Plantilla alternativa cuando NO cumple. Se enlaza con la sintaxis `; else`. */
  readonly appHasPermissionElse = input<TemplateRef<unknown> | null>(null);

  private readonly allowed = computed(() => this.auth.can(toArray(this.appHasPermission())));

  constructor() {
    effect(() => {
      const show = this.allowed();
      const fallback = this.appHasPermissionElse();

      this.vcr.clear();
      if (show) {
        this.vcr.createEmbeddedView(this.tpl);
      } else if (fallback) {
        this.vcr.createEmbeddedView(fallback);
      }
    });
  }
}
