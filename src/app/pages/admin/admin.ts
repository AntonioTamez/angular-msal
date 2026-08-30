import { Component } from '@angular/core';

@Component({
  selector: 'app-admin',
  template: `
    <h2 class="text-xl font-semibold">Panel de administración</h2>
    <p class="mt-2 text-sm text-slate-600">
      Esta ruta está protegida con <code>canActivate: [MsalGuard, roleGuard('Admin')]</code>.
      Si llegas aquí sin el rol, el router te manda a <code>/sin-permiso</code>.
    </p>
  `,
})
export class Admin {}
