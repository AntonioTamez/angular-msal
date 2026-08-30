import { Component } from '@angular/core';

import { EnabledFor } from '../../auth/enabled-for.directive';

@Component({
  selector: 'app-reportes',
  imports: [EnabledFor],
  template: `
    <h2 class="text-xl font-semibold">Reportes</h2>
    <p class="mt-2 text-sm text-slate-600">
      Protegida con <code>permissionGuard('reportes.ver')</code>: entra cualquiera que
      tenga ese permiso, sin importar por qué rol lo obtuvo.
    </p>

    <button
      [appEnabledFor]="'reportes.exportar'"
      [appEnabledForTitle]="'Solo los administradores pueden exportar'"
      type="button"
      class="mt-3 rounded bg-slate-800 px-3 py-1 text-sm text-white"
    >
      Exportar a Excel
    </button>
  `,
})
export class Reportes {}
