import { Component, computed, inject, signal } from '@angular/core';

import { AuthService } from '../../auth/auth.service';
import { EnabledFor } from '../../auth/enabled-for.directive';
import { HasPermission } from '../../auth/has-permission.directive';
import { HasRole } from '../../auth/has-role.directive';

interface Usuario {
  readonly id: number;
  readonly nombre: string;
  readonly correo: string;
}

@Component({
  selector: 'app-inicio',
  imports: [HasRole, HasPermission, EnabledFor],
  template: `
    <h2 class="text-xl font-semibold">Inicio</h2>

    <section class="mt-4 rounded border border-slate-300 p-4">
      <h3 class="font-medium">Lo que dice tu token</h3>
      @if (auth.roles().length) {
        <p class="mt-1 text-sm">Roles: <code>{{ auth.roles().join(', ') }}</code></p>
      } @else {
        <p class="mt-1 text-sm">No tienes ningún rol asignado.</p>
      }
      <p class="mt-1 text-sm">
        Permisos derivados:
        <code>{{ permisos().join(', ') || '(ninguno)' }}</code>
      </p>
    </section>

    <!-- 1. MOSTRAR / OCULTAR por rol -->
    <section class="mt-4 rounded border border-slate-300 p-4">
      <h3 class="font-medium">1. Mostrar u ocultar por rol</h3>

      <p *appHasRole="'Admin'; else soloLectura" class="mt-1 text-sm">
        Ves esto porque eres <strong>Admin</strong>.
      </p>
      <ng-template #soloLectura>
        <p class="mt-1 text-sm">Ves esto porque <strong>no</strong> eres Admin.</p>
      </ng-template>

      <p *appHasRole="['Admin', 'Reader']" class="mt-1 text-sm">
        Ves esto si tienes <em>cualquiera</em> de los dos roles.
      </p>
    </section>

    <!-- 2. MOSTRAR / OCULTAR por permiso (lo recomendable) -->
    <section class="mt-4 rounded border border-slate-300 p-4">
      <h3 class="font-medium">2. Mostrar u ocultar por permiso</h3>
      <div class="mt-2 flex gap-2">
        <button type="button" class="rounded bg-slate-200 px-3 py-1 text-sm">Ver</button>

        <button
          *appHasPermission="'usuarios.editar'"
          type="button"
          class="rounded bg-slate-200 px-3 py-1 text-sm"
        >
          Editar
        </button>

        <button
          *appHasPermission="'usuarios.eliminar'"
          type="button"
          class="rounded bg-red-600 px-3 py-1 text-sm text-white"
        >
          Eliminar
        </button>
      </div>
    </section>

    <!-- 3. HABILITAR / DESHABILITAR -->
    <section class="mt-4 rounded border border-slate-300 p-4">
      <h3 class="font-medium">3. Habilitar o deshabilitar</h3>
      <p class="text-sm text-slate-600">
        El control se ve siempre, pero solo funciona si tienes el permiso.
      </p>
      <div class="mt-2 flex items-center gap-2">
        <input
          [appEnabledFor]="'config.editar'"
          [appEnabledForTitle]="'Necesitas el permiso config.editar'"
          class="rounded border border-slate-300 px-2 py-1 text-sm"
          placeholder="Nombre de la organización"
        />
        <button
          [appEnabledFor]="'config.editar'"
          type="button"
          class="rounded bg-slate-800 px-3 py-1 text-sm text-white"
        >
          Guardar configuración
        </button>
      </div>
    </section>

    <!-- 4. FILTRAR DATOS / COLUMNAS -->
    <section class="mt-4 rounded border border-slate-300 p-4">
      <h3 class="font-medium">4. Columnas y acciones de una tabla</h3>
      <table class="mt-2 w-full text-left text-sm">
        <thead>
          <tr class="border-b border-slate-300">
            <th class="py-1">Nombre</th>
            @if (auth.can('usuarios.editar')) {
              <th class="py-1">Correo</th>
            }
            <th class="py-1">Acciones</th>
          </tr>
        </thead>
        <tbody>
          @for (u of usuarios(); track u.id) {
            <tr class="border-b border-slate-100">
              <td class="py-1">{{ u.nombre }}</td>
              @if (auth.can('usuarios.editar')) {
                <td class="py-1">{{ u.correo }}</td>
              }
              <td class="py-1">
                <button
                  [appEnabledFor]="'usuarios.eliminar'"
                  type="button"
                  class="rounded border border-slate-300 px-2 text-xs"
                >
                  Eliminar
                </button>
              </td>
            </tr>
          }
        </tbody>
      </table>
    </section>
  `,
})
export class Inicio {
  protected readonly auth = inject(AuthService);

  protected readonly permisos = computed(() => [...this.auth.permissions()]);

  protected readonly usuarios = signal<readonly Usuario[]>([
    { id: 1, nombre: 'Ada Lovelace', correo: 'ada@example.com' },
    { id: 2, nombre: 'Alan Turing', correo: 'alan@example.com' },
  ]);
}
