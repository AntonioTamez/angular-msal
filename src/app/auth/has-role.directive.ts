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
import { toArray, type AppRole } from './roles';

/**
 * Muestra el bloque solo si el usuario tiene **alguno** de los roles indicados.
 *
 * ```html
 * <button *appHasRole="'Admin'">Borrar</button>
 * <section *appHasRole="['Admin', 'Reader']">…</section>
 *
 * <p *appHasRole="'Admin'; else sinAcceso">Zona privada</p>
 * <ng-template #sinAcceso><p>No tienes permiso.</p></ng-template>
 * ```
 */
@Directive({ selector: '[appHasRole]' })
export class HasRole {
  private readonly tpl = inject<TemplateRef<unknown>>(TemplateRef);
  private readonly vcr = inject(ViewContainerRef);
  private readonly auth = inject(AuthService);

  readonly appHasRole = input.required<AppRole | readonly AppRole[]>();

  /** Plantilla alternativa cuando NO cumple. Se enlaza con la sintaxis `; else`. */
  readonly appHasRoleElse = input<TemplateRef<unknown> | null>(null);

  /** Invierte la condición: renderiza cuando el usuario **no** tiene el rol. */
  readonly appHasRoleNot = input(false);

  private readonly allowed = computed(() => {
    const ok = this.auth.hasAnyRole(toArray(this.appHasRole()));
    return this.appHasRoleNot() ? !ok : ok;
  });

  constructor() {
    // El rol vive en un signal, así que la vista se recrea sola si la cuenta
    // cambia (login, logout, cambio de cuenta activa) sin suscripciones manuales.
    effect(() => {
      const show = this.allowed();
      const fallback = this.appHasRoleElse();

      this.vcr.clear();
      if (show) {
        this.vcr.createEmbeddedView(this.tpl);
      } else if (fallback) {
        this.vcr.createEmbeddedView(fallback);
      }
    });
  }
}
