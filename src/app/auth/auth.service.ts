import { Service, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MsalBroadcastService, MsalService } from '@azure/msal-angular';
import { InteractionStatus, type AccountInfo } from '@azure/msal-browser';
import { filter } from 'rxjs';

import {
  PERMISSIONS_BY_ROLE,
  toArray,
  type AppPermission,
  type AppRole,
} from './roles';

/** Forma (parcial) de los claims del ID token que nos interesan. */
interface IdTokenClaims {
  roles?: string[];
  name?: string;
  preferred_username?: string;
}

/** Expande una lista de roles a la unión de sus permisos. */
function permissionsOf(roles: readonly string[]): ReadonlySet<AppPermission> {
  const acc = new Set<AppPermission>();
  for (const role of roles) {
    for (const permission of PERMISSIONS_BY_ROLE[role as AppRole] ?? []) {
      acc.add(permission);
    }
  }
  return acc;
}

/**
 * Fuente única de verdad de "quién es el usuario y qué puede hacer".
 *
 * Todo lo que en la guía vivía dentro de `App` (handleRedirect, cuenta activa,
 * claim `roles`) se centraliza aquí para que guards, directivas y componentes
 * lean exactamente lo mismo.
 */
@Service()
export class AuthService {
  private readonly msal = inject(MsalService);
  private readonly broadcast = inject(MsalBroadcastService);

  private readonly _account = signal<AccountInfo | null>(null);

  /** La cuenta MSAL activa, o `null` si no hay sesión. */
  readonly account = this._account.asReadonly();

  readonly isLoggedIn = computed(() => this._account() !== null);

  /** El claim `name` del ID token; si no viene, caemos al UPN/email. */
  readonly displayName = computed(
    () => this._account()?.name ?? this._account()?.username ?? null,
  );

  /**
   * Los app roles asignados.
   *
   * ⚠️ Cuando el usuario no tiene ningún rol, Entra **omite el claim entero** —
   * no manda `"roles": []`. Por eso el `?? []` es obligatorio.
   */
  readonly roles = computed<readonly string[]>(() => {
    const claims = this._account()?.idTokenClaims as IdTokenClaims | undefined;
    return claims?.roles ?? [];
  });

  /** Todos los permisos que acumulan los roles del usuario, sin duplicados. */
  readonly permissions = computed<ReadonlySet<AppPermission>>(() =>
    permissionsOf(this.roles()),
  );

  readonly isAdmin = computed(() => this.hasRole('Admin'));

  constructor() {
    // 1. Procesa la respuesta del redirect (el #code=... de la URL al volver de Microsoft).
    //    Si no hay redirect pendiente, simplemente no hace nada.
    this.msal.handleRedirectObservable().subscribe();

    // 2. Cada vez que TODA interacción termina, sincronizamos la cuenta activa.
    this.broadcast.inProgress$
      .pipe(
        filter((status) => status === InteractionStatus.None),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.syncAccount());
  }

  // --- Consultas (se pueden llamar dentro de computed/effect: leen signals) ---

  /** ¿Tiene este rol exacto? */
  hasRole(role: AppRole | string): boolean {
    return this.roles().includes(role);
  }

  /** ¿Tiene **al menos uno** de estos roles? Con lista vacía devuelve `true` (ruta pública). */
  hasAnyRole(roles: AppRole | readonly (AppRole | string)[]): boolean {
    const wanted = toArray(roles);
    return wanted.length === 0 || wanted.some((r) => this.roles().includes(r));
  }

  /** ¿Tiene **todos** estos roles? */
  hasAllRoles(roles: AppRole | readonly (AppRole | string)[]): boolean {
    return toArray(roles).every((r) => this.roles().includes(r));
  }

  /** ¿Puede hacer esto? Preferible a preguntar por rol en las plantillas. */
  can(permission: AppPermission | readonly AppPermission[]): boolean {
    const wanted = toArray(permission);
    return wanted.length === 0 || wanted.some((p) => this.permissions().has(p));
  }

  // --- Consultas "en caliente" (para guards) ---
  //
  // Un guard puede ejecutarse antes de que `inProgress$` haya emitido `None`, es decir,
  // antes de que el signal `account` esté poblado. Estos métodos leen directo de MSAL.

  /** Los roles leídos directamente de MSAL, sin pasar por el signal. */
  rolesNow(): readonly string[] {
    const account =
      this.msal.instance.getActiveAccount() ?? this.msal.instance.getAllAccounts()[0] ?? null;
    const claims = account?.idTokenClaims as IdTokenClaims | undefined;
    return claims?.roles ?? [];
  }

  hasAnyRoleNow(roles: AppRole | readonly (AppRole | string)[]): boolean {
    const wanted = toArray(roles);
    return wanted.length === 0 || wanted.some((r) => this.rolesNow().includes(r));
  }

  /** A dónde mandar al usuario según su rol. La usa el `redirectTo` de la ruta raíz. */
  landingRouteNow(): string {
    return this.hasAnyRoleNow('Admin') ? '/admin' : '/inicio';
  }

  canNow(permission: AppPermission | readonly AppPermission[]): boolean {
    const wanted = toArray(permission);
    if (wanted.length === 0) return true;
    const granted = permissionsOf(this.rolesNow());
    return wanted.some((p) => granted.has(p));
  }

  // --- Acciones ---

  login(): void {
    this.msal.loginRedirect({ scopes: ['user.read'] });
  }

  logout(): void {
    this.msal.logoutRedirect();
  }

  private syncAccount(): void {
    // MSAL soporta varias cuentas a la vez. La "activa" es la que se usa por defecto
    // para pedir tokens, y NO se elige sola: hay que fijarla nosotros.
    if (!this.msal.instance.getActiveAccount()) {
      const [first] = this.msal.instance.getAllAccounts();
      if (first) {
        this.msal.instance.setActiveAccount(first);
      }
    }
    this._account.set(this.msal.instance.getActiveAccount());
  }
}
