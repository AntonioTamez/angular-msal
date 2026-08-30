import { Directive, computed, inject, input } from '@angular/core';

import { AuthService } from './auth.service';
import { toArray, type AppPermission, type AppRole } from './roles';

/**
 * **Deshabilita** el control (en vez de esconderlo) cuando el usuario no cumple.
 *
 * Ocultar vs. deshabilitar:
 * - **Ocultar** (`*appHasPermission`) cuando la acción no existe para ese usuario.
 * - **Deshabilitar** cuando la acción sí existe pero él no puede hacerla, y quieres
 *   que lo *vea* (p. ej. para que sepa que puede pedir el permiso). Además evita
 *   que la interfaz "salte" según quién entre.
 *
 * ```html
 * <button [appEnabledFor]="'usuarios.editar'">Guardar</button>
 * <input [appEnabledForRole]="'Admin'" [appEnabledForTitle]="'Solo administradores'" />
 * ```
 *
 * Pensado para controles nativos (`button`, `input`, `select`, `textarea`, `fieldset`),
 * que son los que respetan el atributo `disabled`.
 */
@Directive({
  selector: '[appEnabledFor], [appEnabledForRole]',
  host: {
    '[attr.disabled]': 'blocked() ? "" : null',
    '[attr.aria-disabled]': 'blocked()',
    '[attr.title]': 'blocked() ? appEnabledForTitle() : null',
    '[class.opacity-50]': 'blocked()',
    '[class.cursor-not-allowed]': 'blocked()',
  },
})
export class EnabledFor {
  private readonly auth = inject(AuthService);

  readonly appEnabledFor = input<AppPermission | readonly AppPermission[]>([]);
  readonly appEnabledForRole = input<AppRole | readonly AppRole[]>([]);

  /** Texto del tooltip cuando está bloqueado. */
  readonly appEnabledForTitle = input('No tienes permiso para esta acción');

  protected readonly blocked = computed(
    () =>
      !this.auth.can(toArray(this.appEnabledFor())) ||
      !this.auth.hasAnyRole(toArray(this.appEnabledForRole())),
  );
}
