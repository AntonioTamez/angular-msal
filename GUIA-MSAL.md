# Guía paso a paso: MSAL + Angular 22

Objetivo: registrar una app en Microsoft Entra ID (antes Azure AD), integrarla en este proyecto Angular, iniciar sesión y mostrar tu nombre en pantalla.

Versiones que vamos a usar:

- `@azure/msal-angular` **6.0.3**
- `@azure/msal-browser` **5.18.0**
- Angular **22** (standalone + **zoneless** + signals)

---

## Antes de empezar: el modelo mental

MSAL implementa **OAuth 2.0 / OpenID Connect** con el flujo *Authorization Code + PKCE*. En 4 frases:

1. Tu app redirige el navegador a Microsoft (`login.microsoftonline.com`) diciendo "soy la app X, quiero estos permisos".
2. El usuario se autentica ahí (Microsoft nunca le da la contraseña a tu app).
3. Microsoft redirige de vuelta a tu app con un **código**; MSAL lo canjea por tokens.
4. MSAL guarda los tokens en `localStorage`/`sessionStorage` y te los da cuando los pidas.

Dos tokens distintos, y confundirlos es el error #1:

| Token | Para qué sirve | De dónde sale el nombre |
|---|---|---|
| **ID token** | Decir *quién es* el usuario. Tiene claims: `name`, `preferred_username`, `oid`, `tid`. | **Aquí** — de aquí sacaremos tu nombre |
| **Access token** | Llamar a una API (Microsoft Graph, tu backend). Se manda en `Authorization: Bearer ...`. | No lo leas tú, es para la API |

Los 4 parámetros de configuración que importan:

- **`clientId`** — el identificador de *tu app*. Se lo das a Microsoft para que sepa quién pregunta.
- **`authority`** — *dónde* se autentica: `https://login.microsoftonline.com/{tenantId}`. El tenant es tu organización.
- **`redirectUri`** — a dónde vuelve el navegador después del login. **Debe coincidir exactamente** con lo registrado en Azure.
- **`scopes`** — qué permisos pides (`user.read`, `openid`, `profile`...).

---

# FASE A — Configurar Microsoft Entra ID (portal de Azure)

> No necesitas suscripción de pago. Con una cuenta de trabajo/escuela, o creando un tenant gratis en [Microsoft 365 Developer Program](https://developer.microsoft.com/microsoft-365/dev-program), es suficiente.

## Paso A1 — Crear el registro de aplicación

1. Entra a <https://portal.azure.com>.
2. Busca **Microsoft Entra ID** en la barra superior.
3. Menú izquierdo → **App registrations** (Registros de aplicaciones).
4. Botón **+ New registration**.

Rellena:

| Campo | Valor |
|---|---|
| **Name** | `angular-msal-demo` |
| **Supported account types** | *Accounts in this organizational directory only (Single tenant)* |
| **Redirect URI** — plataforma | ⚠️ **Single-page application (SPA)** |
| **Redirect URI** — valor | `http://localhost:4200` |

> ⚠️ **El error más común de todos.** Si eliges la plataforma **Web** en vez de **SPA**, el login parecerá funcionar pero fallará al canjear el código con:
> `AADSTS9002326: Cross-origin token redemption is permitted only for the 'Single-Page Application' client-type.`
> **Web** espera un *client secret* (apps de servidor). Una SPA no puede guardar secretos, por eso usa PKCE y necesita el tipo SPA.

5. Clic en **Register**.

## Paso A2 — Copiar los dos IDs

Ya en la pantalla **Overview** del registro, copia y guarda:

- **Application (client) ID** → será tu `clientId`
- **Directory (tenant) ID** → será tu `tenantId`

Ambos son GUIDs tipo `11111111-2222-3333-4444-555555555555`. **No son secretos**, se pueden commitear sin problema.

## Paso A3 — Revisar la hoja Authentication

Menú izquierdo del registro → **Authentication**. Verifica:

- [ ] En **Single-page application** aparece `http://localhost:4200`.
- [ ] Si quieres el logout limpio, en **Front-channel logout URL** pon `http://localhost:4200`.
- [ ] En **Implicit grant and hybrid flows**, deja **ambas casillas DESMARCADAS** (`Access tokens` e `ID tokens`). Eso es del flujo implícito antiguo; MSAL v3+ usa auth code + PKCE y no lo necesita. Marcarlas no rompe nada pero es mala práctica.
- [ ] **No crees ningún client secret.** Una SPA es un *public client*: cualquier secreto sería visible en el bundle de JS.

## Paso A4 — Permisos de API

Menú izquierdo → **API permissions**. Deberías ver ya `Microsoft Graph → User.Read` (delegado), que Azure agrega por defecto. Eso basta para leer tu perfil.

Opcional: si eres admin del tenant, pulsa **Grant admin consent for {tu org}** para que ningún usuario vea la pantalla de consentimiento. Si no eres admin, no pasa nada: la primera vez el usuario acepta él mismo.

**Checkpoint Fase A:** tienes un `clientId` y un `tenantId` anotados, y el redirect URI registrado como **SPA**.

---

# FASE B — Login funcionando y tu nombre en pantalla

## Paso B1 — Instalar los paquetes

```powershell
npm install @azure/msal-angular @azure/msal-browser
```

Instala 2 cosas:
- `@azure/msal-browser` — la librería real, agnóstica de framework. Hace todo el trabajo.
- `@azure/msal-angular` — un wrapper fino: expone `MsalService`, `MsalGuard`, `MsalInterceptor` y `MsalBroadcastService` como providers de Angular.

## Paso B2 — Poner tus IDs en un archivo

Crea `src/app/auth/msal.env.ts`:

```ts
export const msalEnv = {
  clientId: 'PEGA-AQUI-TU-APPLICATION-CLIENT-ID',
  tenantId: 'PEGA-AQUI-TU-DIRECTORY-TENANT-ID',
} as const;
```

> Sobre `tenantId`, tres opciones válidas según a quién quieras dejar entrar:
> - `'<tu-guid>'` → **solo tu organización** (lo que registramos en A1). Empieza con esto.
> - `'organizations'` → cualquier cuenta de trabajo/escuela de cualquier tenant.
> - `'common'` → cuentas de trabajo **y** personales (Outlook, Xbox). Requiere cambiar *Supported account types* en Azure.

## Paso B3 — Configurar el provider de MSAL

Reemplaza `src/app/app.config.ts` por:

```ts
import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  MSAL_INSTANCE,
  MsalBroadcastService,
  MsalService,
} from '@azure/msal-angular';
import {
  BrowserCacheLocation,
  LogLevel,
  PublicClientApplication,
  type IPublicClientApplication,
} from '@azure/msal-browser';

import { routes } from './app.routes';
import { msalEnv } from './auth/msal.env';

export function msalInstanceFactory(): IPublicClientApplication {
  return new PublicClientApplication({
    auth: {
      clientId: msalEnv.clientId,
      authority: `https://login.microsoftonline.com/${msalEnv.tenantId}`,
      redirectUri: '/',
      postLogoutRedirectUri: '/',
    },
    cache: {
      // LocalStorage = la sesión sobrevive al cerrar la pestaña.
      // SessionStorage = se pierde. Para aprender, LocalStorage es más cómodo.
      cacheLocation: BrowserCacheLocation.LocalStorage,
    },
    system: {
      allowPlatformBroker: false, // desactiva el broker nativo de Windows (WAM)
      loggerOptions: {
        loggerCallback: (_level, message) => console.log(message),
        logLevel: LogLevel.Info, // ponlo en LogLevel.Verbose si algo falla
        piiLoggingEnabled: false,
      },
    },
  });
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    { provide: MSAL_INSTANCE, useFactory: msalInstanceFactory },
    MsalService,
    MsalBroadcastService,
  ],
};
```

Qué es cada pieza:

- **`MSAL_INSTANCE`** — un InjectionToken. Le entregas la instancia de `PublicClientApplication` ya construida; `MsalService` la recibe por DI.
- **`MsalService`** — el envoltorio Angular. Sus métodos devuelven `Observable` en vez de `Promise`. Con `.instance` accedes a la instancia cruda de msal-browser.
- **`MsalBroadcastService`** — expone `inProgress$` (¿hay una interacción en curso?) y `msalSubject$` (eventos: login exitoso, token adquirido, error...).
- **`redirectUri: '/'`** — se resuelve contra el `<base href="/">` de `index.html`, así que en dev es `http://localhost:4200/`. Coincide con lo registrado.

> No hace falta llamar a `initialize()` a mano. Desde msal-angular v5, los métodos hacen `await instance.initialize()` internamente antes de delegar.

## Paso B4 — El componente raíz

Reemplaza `src/app/app.ts` por:

```ts
import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterOutlet } from '@angular/router';
import { MsalBroadcastService, MsalService } from '@azure/msal-angular';
import { InteractionStatus, type AccountInfo } from '@azure/msal-browser';
import { filter } from 'rxjs';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly msal = inject(MsalService);
  private readonly broadcast = inject(MsalBroadcastService);

  protected readonly account = signal<AccountInfo | null>(null);

  /** El claim `name` del ID token; si no viene, caemos al UPN/email. */
  protected readonly displayName = computed(
    () => this.account()?.name ?? this.account()?.username ?? null,
  );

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

  protected login(): void {
    this.msal.loginRedirect({ scopes: ['user.read'] });
  }

  protected logout(): void {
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
    this.account.set(this.msal.instance.getActiveAccount());
  }
}
```

Tres cosas importantes de este componente:

1. **`handleRedirectObservable()` es obligatorio.** Sin esa llamada, tu app vuelve de Microsoft con el código en la URL y nadie lo canjea: el login "no pasa nada".
2. **Espera a `InteractionStatus.None`.** Si lees `getActiveAccount()` demasiado pronto, el redirect aún se está procesando y te devuelve `null`.
3. **`setActiveAccount` no es automático.** Es el olvido clásico que provoca `No account object provided to acquireTokenSilent`.

> **Nota zoneless:** los docs oficiales de MSAL llaman a `cdr.detectChanges()` aquí, porque los callbacks de MSAL corren fuera de Angular y con zone.js la vista no se enteraba. **Tú no lo necesitas**: al escribir en un `signal`, la señal notifica al scheduler y la vista se re-renderiza sola. Este proyecto es zoneless, así que la versión con signals es la correcta.

## Paso B5 — La plantilla

Reemplaza **todo** el contenido de `src/app/app.html` (borra el placeholder gigante de Angular) por:

```html
<main>
  <h1>Demo MSAL + Angular</h1>

  @if (displayName(); as name) {
    <p>Hola, <strong>{{ name }}</strong> 👋</p>
    <button type="button" (click)="logout()">Cerrar sesión</button>
  } @else {
    <p>No has iniciado sesión.</p>
    <button type="button" (click)="login()">Iniciar sesión con Microsoft</button>
  }
</main>

<router-outlet />
```

## Paso B6 — Probar

```powershell
npm start
```

Abre <http://localhost:4200> y:

1. Clic en **Iniciar sesión con Microsoft** → el navegador sale a `login.microsoftonline.com`.
2. Te autenticas. La primera vez verás la pantalla de consentimiento (a menos que hicieras admin consent en A4).
3. Vuelves a `localhost:4200` y debe aparecer **"Hola, {tu nombre}"**.
4. Recarga la página (F5): el nombre **sigue ahí**, porque la sesión está en `localStorage`.
5. Clic en **Cerrar sesión** → vuelves al estado inicial.

**Para inspeccionar qué pasó:** DevTools → Application → Local Storage → `http://localhost:4200`. Verás entradas con claves tipo `{clientId}.{tenantId}-login.windows.net-...`. Busca la del `idtoken` y pega su valor en <https://jwt.ms> para ver los claims (`name`, `preferred_username`, `oid`, `exp`...). Ahí está literalmente de dónde sale el nombre que muestras.

**Checkpoint Fase B:** ✅ Ya cumpliste el objetivo. Lo demás es opcional.

---

# FASE C (opcional) — Proteger rutas con MsalGuard

Cuando quieras que `/perfil` no sea accesible sin login.

## Paso C1 — Agregar la config del guard

En `app.config.ts`, añade los imports y la factory:

```ts
import {
  MSAL_GUARD_CONFIG,
  MsalGuard,
  type MsalGuardConfiguration,
} from '@azure/msal-angular';
import { InteractionType } from '@azure/msal-browser';

export function msalGuardConfigFactory(): MsalGuardConfiguration {
  return {
    interactionType: InteractionType.Redirect,
    authRequest: { scopes: ['user.read'] },
    loginFailedRoute: '/login-failed',
  };
}
```

Y en el array `providers`:

```ts
{ provide: MSAL_GUARD_CONFIG, useFactory: msalGuardConfigFactory },
MsalGuard,
```

## Paso C2 — Aplicarlo a una ruta

En `src/app/app.routes.ts`:

```ts
import { Routes } from '@angular/router';
import { MsalGuard } from '@azure/msal-angular';

export const routes: Routes = [
  {
    path: 'perfil',
    canActivate: [MsalGuard],
    loadComponent: () => import('./perfil/perfil').then((m) => m.Perfil),
  },
];
```

Si entras a `/perfil` sin sesión, `MsalGuard` dispara el login automáticamente y te devuelve a esa ruta al terminar.

---

# FASE D (opcional) — Llamar a Microsoft Graph

Aquí es donde entra el **access token** (el otro token). El `MsalInterceptor` lo adjunta solo.

## Paso D1 — Registrar interceptor y su config

En `app.config.ts`:

```ts
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import {
  MSAL_INTERCEPTOR_CONFIG,
  MsalInterceptor,
  type MsalInterceptorConfiguration,
} from '@azure/msal-angular';
import { InteractionType } from '@azure/msal-browser';

export function msalInterceptorConfigFactory(): MsalInterceptorConfiguration {
  const protectedResourceMap = new Map<string, string[]>([
    ['https://graph.microsoft.com/v1.0/me', ['user.read']],
  ]);

  return { interactionType: InteractionType.Redirect, protectedResourceMap };
}
```

Providers:

```ts
provideHttpClient(withInterceptorsFromDi()),
{ provide: HTTP_INTERCEPTORS, useClass: MsalInterceptor, multi: true },
{ provide: MSAL_INTERCEPTOR_CONFIG, useFactory: msalInterceptorConfigFactory },
```

> `withInterceptorsFromDi()` es imprescindible: `MsalInterceptor` es un interceptor de clase (estilo DI), no funcional. Sin eso, `provideHttpClient` lo ignora en silencio.

## Paso D2 — Usarlo

```ts
private readonly http = inject(HttpClient);

cargarPerfil(): void {
  this.http.get('https://graph.microsoft.com/v1.0/me').subscribe(console.log);
}
```

No pones ningún header: el interceptor mira la URL, la encuentra en el `protectedResourceMap`, pide silenciosamente un access token con scope `user.read` y añade el `Authorization: Bearer`.

> ⚠️ Desde MSAL Angular v5 el matching del `protectedResourceMap` es **estricto** por defecto. Usa la ruta exacta (`.../v1.0/me`) o un comodín (`https://graph.microsoft.com/v1.0/*`). Un prefijo suelto ya no basta.

---

# FASE E — Roles del usuario en el token

Objetivo: que al iniciar sesión llegue un claim `roles` con los roles asignados a tu usuario, y usarlos en Angular.

## Concepto: tres cosas distintas que la gente confunde

| Mecanismo | Claim | Alcance | Cuándo usarlo |
|---|---|---|---|
| **App roles** ← *lo que vamos a hacer* | `roles` | Definidos **dentro de tu app**. Se van con ella | Autorización de *tu* aplicación: `Admin`, `Lector`, `Aprobador` |
| **Grupos de seguridad** | `groups` | Del tenant, no de la app. Te llegan **GUIDs**, no nombres | Cuando la organización ya tiene grupos y quieres reutilizarlos |
| **Roles de directorio** (Global Admin, etc.) | — | Administrar **Azure/Entra**, no tu app | Nunca para autorizar tu app |

App roles gana casi siempre: si usas `groups`, tu app se rompe al desplegarla en otro tenant porque los GUIDs de grupo son distintos. Un app role llamado `Admin` vale `Admin` en cualquier tenant.

## Paso E1 — Definir los roles

1. Ve a <https://entra.microsoft.com> (el portal de Entra; también llegas desde portal.azure.com).
2. **Entra ID** → **App registrations** → tu app `angular-msal-demo`.
3. Menú izquierdo → **App roles** → **Create app role**.

Crea el primero:

| Campo | Valor |
|---|---|
| **Display name** | `Administrador` |
| **Allowed member types** | **Users/Groups** |
| **Value** | `Admin` |
| **Description** | `Puede administrar todo` |
| **Do you want to enable this app role?** | ✅ marcado |

**Apply**. Repite para un segundo rol: Display name `Lector`, Value `Reader`.

> ⚠️ **`Value` es lo único que llega al token.** El *Display name* es solo cosmético para el portal.
> - No puede tener espacios.
> - Es **sensible a mayúsculas**: si pones `Admin`, en tu código compara contra `'Admin'`, no `'admin'`.
> - **Allowed member types** debe ser *Users/Groups*. Si eliges *Applications*, el rol se convierte en un permiso de aplicación (para daemons sin usuario) y **nunca** aparecerá en el token de un usuario que inicia sesión.

## Paso E2 — Asignar el rol a tu usuario

👉 **Esto NO se hace en App registrations.** Es el tropiezo clásico.

Las dos caras de la misma app:

- **App registration** = la *definición* de la app (el plano). Aquí **defines** los roles.
- **Enterprise application** = la *instancia* de esa app en tu tenant (el service principal). Aquí **asignas** los roles a personas.

Pasos:

1. **Entra ID** → **Enterprise apps** → **All applications**.
2. Busca `angular-msal-demo` y ábrela. *(Si no aparece, quita el filtro "Application type: Enterprise Applications" — las apps que registras tú a veces salen bajo otro filtro.)*
3. Menú izquierdo → **Users and groups** → **+ Add user/group**.
4. En **Users and groups** → *None Selected* → busca tu cuenta (`antonio.tamez@hotmail.com`) → **Select**.
5. En **Select a role** → elige `Administrador` → **Select**.
6. **Assign**.

Debe quedar tu usuario listado con el rol `Administrador`.

> **Sobre licencias:** asignar a **usuarios individuales** es gratis, funciona en cualquier tenant. Asignar a **grupos** requiere **Microsoft Entra ID P1 o P2** (de pago). Como estás aprendiendo, asigna usuario por usuario.

> **Sobre tu cuenta concretamente:** tu `antonio.tamez@hotmail.com` es una cuenta Microsoft personal que vive como invitado en tu tenant. Los app roles **sí** se pueden asignar a invitados. Si no la encuentras en el buscador por el correo, prueba escribiendo tu nombre para mostrar (`antonio tamez salinas`).

## Paso E3 — (Opcional) Exigir asignación para entrar

Si quieres que **solo** los usuarios asignados puedan siquiera iniciar sesión:

**Enterprise apps** → tu app → **Properties** → **Assignment required?** = **Yes** → **Save**.

Diferencia importante:

- **No** (por defecto): cualquiera del tenant entra; quien no tiene rol simplemente no recibe claim `roles`.
- **Sí**: quien no está asignado recibe `AADSTS50105` y **no entra**.

## Paso E4 — ⚠️ Renovar el token (si no, no verás nada)

**Los roles se graban dentro del token en el momento en que se emite.** Tu token actual se emitió *antes* de crear los roles, así que no los tiene — y MSAL lo tiene cacheado en `localStorage`.

Haz esto para forzar un token nuevo:

1. Clic en **Cerrar sesión** en tu app.
2. DevTools (F12) → **Application** → **Local Storage** → `http://localhost:4200` → clic derecho → **Clear**.
3. Recarga e inicia sesión otra vez.

Si no haces esto vas a jurar que la configuración de Azure está mal cuando en realidad está bien. Es, de lejos, la confusión #1 con roles.

Verifica en <https://jwt.ms>: tu nuevo ID token debe traer ahora

```json
"roles": ["Admin"]
```

*(Nota: es siempre un **array de strings**, incluso con un solo rol.)*

## Paso E5 — Leerlos en Angular

En `src/app/app.ts`, agrega junto a `displayName`:

```ts
/** Los app roles asignados. Ojo: si no hay ninguno, el claim NO existe. */
protected readonly roles = computed<readonly string[]>(() => {
  const claims = this.account()?.idTokenClaims as { roles?: string[] } | undefined;
  return claims?.roles ?? [];
});

protected readonly isAdmin = computed(() => this.roles().includes('Admin'));
```

Y en `src/app/app.html`, dentro del bloque `@if (displayName(); as name)`:

```html
<p>Hola, <strong>{{ name }}</strong> 👋</p>

@if (roles().length) {
  <p>Tus roles: {{ roles().join(', ') }}</p>
} @else {
  <p>No tienes ningún rol asignado.</p>
}

@if (isAdmin()) {
  <button type="button">Panel de administración</button>
}
```

> **Detalle importante:** cuando el usuario **no tiene ningún rol**, Entra **omite el claim por completo** — no manda `"roles": []`. Por eso el `?? []` no es opcional, es lo que evita que te reviente con `undefined`.

## Paso E6 — Proteger una ruta por rol

Crea `src/app/auth/role.guard.ts`:

```ts
import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { MsalService } from '@azure/msal-angular';

/** Uso: canActivate: [MsalGuard, roleGuard('Admin')] */
export function roleGuard(...permitidos: readonly string[]): CanActivateFn {
  return () => {
    const msal = inject(MsalService);
    const router = inject(Router);

    const claims = msal.instance.getActiveAccount()?.idTokenClaims as
      | { roles?: string[] }
      | undefined;
    const roles = claims?.roles ?? [];

    return permitidos.some((r) => roles.includes(r)) || router.createUrlTree(['/sin-permiso']);
  };
}
```

Y en `src/app/app.routes.ts`:

```ts
{
  path: 'admin',
  canActivate: [MsalGuard, roleGuard('Admin')],
  loadComponent: () => import('./admin/admin').then((m) => m.Admin),
},
```

El orden importa: `MsalGuard` primero garantiza que haya sesión (y la inicia si no la hay); `roleGuard` después revisa el rol.

## 🔒 Lo más importante de toda esta fase

**La comprobación de roles en Angular es solo para la interfaz, nunca es seguridad.**

Tu código corre en la máquina del usuario. Cualquiera puede abrir DevTools, cambiar `isAdmin` a `true` y ver tu "Panel de administración". No pasa nada — mientras el backend haga su trabajo.

El reparto correcto:

- **Angular** usa los roles para *no mostrar botones inútiles*. Es UX.
- **Tu API** valida la **firma** del access token contra las llaves públicas de Microsoft (JWKS), y luego revisa el claim `roles`. **Eso** es la seguridad.

Si tu backend confía en un `?rol=admin` del query string o en un header que manda el cliente, no tienes autorización: tienes decoración.

---

# FASE F — Usar los roles en la interfaz

Ya tienes el claim `roles`. Ahora, qué hacer con él. Todo lo de esta fase está implementado en el repo.

## Concepto clave: no preguntes por rol, pregunta por permiso

Es tentador escribir `@if (isAdmin())` por toda la app. No lo hagas. El día que aparezca un rol `Supervisor` que también puede borrar usuarios, tienes que buscar y editar cien plantillas.

En vez de eso, mete una capa intermedia:

```
roles del token  →  mapa rol→permisos  →  la UI pregunta por permiso
   'Admin'            Admin: [...]          can('usuarios.eliminar')
```

Cuando cambian las reglas, tocas **un archivo**. `src/app/auth/roles.ts`:

```ts
export const APP_ROLES = ['Admin', 'Reader'] as const;
export type AppRole = (typeof APP_ROLES)[number];

export const APP_PERMISSIONS = [
  'usuarios.ver', 'usuarios.editar', 'usuarios.eliminar',
  'reportes.ver', 'reportes.exportar', 'config.editar',
] as const;
export type AppPermission = (typeof APP_PERMISSIONS)[number];

export const PERMISSIONS_BY_ROLE: Readonly<Record<AppRole, readonly AppPermission[]>> = {
  Admin:  ['usuarios.ver', 'usuarios.editar', 'usuarios.eliminar',
           'reportes.ver', 'reportes.exportar', 'config.editar'],
  Reader: ['usuarios.ver', 'reportes.ver'],
};
```

Al ser `as const`, TypeScript te autocompleta los permisos y te marca en rojo un `'usuarios.borrar'` mal escrito. Un string suelto no te avisa de nada.

## Paso F1 — Centralizar todo en un `AuthService`

En la Fase B toda la lógica de MSAL vivía dentro de `App`. Eso deja de servir en cuanto un guard o una directiva necesitan lo mismo. Se mueve a `src/app/auth/auth.service.ts`:

```ts
@Service()
export class AuthService {
  private readonly msal = inject(MsalService);
  private readonly broadcast = inject(MsalBroadcastService);
  private readonly _account = signal<AccountInfo | null>(null);

  readonly account = this._account.asReadonly();
  readonly isLoggedIn = computed(() => this._account() !== null);
  readonly displayName = computed(() => this._account()?.name ?? this._account()?.username ?? null);

  readonly roles = computed<readonly string[]>(() => {
    const claims = this._account()?.idTokenClaims as { roles?: string[] } | undefined;
    return claims?.roles ?? [];
  });

  readonly permissions = computed(() => permissionsOf(this.roles()));

  hasRole(role: AppRole | string) { return this.roles().includes(role); }
  hasAnyRole(roles: AppRole | readonly string[]) { /* … */ }
  can(permission: AppPermission | readonly AppPermission[]) { /* … */ }
  // …login(), logout(), y la sincronización de la cuenta activa
}
```

> `@Service()` es la forma corta de `@Injectable({ providedIn: 'root' })` en Angular v22+. Mismo comportamiento: singleton, tree-shakeable.

Como `roles` es un `computed` sobre un `signal`, **toda la UI reacciona sola**: al iniciar o cerrar sesión los menús, botones y campos se recalculan sin una sola suscripción manual.

### El detalle que te va a morder: guards vs. signals

El signal `account` se llena cuando `inProgress$` emite `None`. Un guard de ruta puede correr **antes** de eso y ver `roles() === []` en un usuario que sí es Admin.

Dos defensas, y conviene poner las dos:

1. Métodos `rolesNow()` / `hasAnyRoleNow()` / `canNow()` que leen **directo de la instancia de MSAL**, sin pasar por el signal. Son los que usan los guards.
2. Instanciar el servicio **antes** de la primera navegación, en `app.config.ts`:

```ts
provideAppInitializer(() => { inject(AuthService); }),
```

Sin esto, la primera carga en `/admin` puede rebotarte a `/sin-permiso` y a la segunda funcionar. Un bug intermitente, de los peores de diagnosticar.

## Paso F2 — Mostrar y ocultar

### Opción rápida: `@if`

Para un caso suelto, con el servicio inyectado basta:

```html
@if (auth.can('usuarios.eliminar')) {
  <button type="button">Eliminar</button>
}
```

### Opción reutilizable: directivas estructurales

`src/app/auth/has-permission.directive.ts` (y su gemela `has-role.directive.ts`):

```ts
@Directive({ selector: '[appHasPermission]' })
export class HasPermission {
  private readonly tpl = inject<TemplateRef<unknown>>(TemplateRef);
  private readonly vcr = inject(ViewContainerRef);
  private readonly auth = inject(AuthService);

  readonly appHasPermission = input.required<AppPermission | readonly AppPermission[]>();
  readonly appHasPermissionElse = input<TemplateRef<unknown> | null>(null);

  private readonly allowed = computed(() => this.auth.can(toArray(this.appHasPermission())));

  constructor() {
    effect(() => {
      const show = this.allowed();
      const fallback = this.appHasPermissionElse();
      this.vcr.clear();
      if (show) this.vcr.createEmbeddedView(this.tpl);
      else if (fallback) this.vcr.createEmbeddedView(fallback);
    });
  }
}
```

Uso:

```html
<button *appHasPermission="'usuarios.eliminar'">Eliminar</button>

<p *appHasRole="'Admin'; else sinAcceso">Zona privada</p>
<ng-template #sinAcceso><p>No tienes permiso.</p></ng-template>

<section *appHasRole="['Admin', 'Reader']">Visible para cualquiera de los dos</section>
```

> **Por qué `effect` y no `ngOnInit`:** la condición es un signal. El `effect` re-renderiza el bloque solo si el usuario cambia de cuenta o cierra sesión, sin `OnDestroy` ni `unsubscribe`.
>
> **La micro-sintaxis del `; else`:** Angular traduce `*appHasPermission="X; else Y"` a los inputs `appHasPermission` y `appHasPermission**Else**`. El nombre del segundo input **debe** ser el del primero + `Else`, o no enlaza.

## Paso F3 — Habilitar y deshabilitar

Ocultar no siempre es lo correcto. Un botón que aparece y desaparece según quién entra hace que la interfaz "salte" y que nadie sepa que la función existe.

| Situación | Qué hacer |
|---|---|
| La acción **no existe** para ese usuario | Ocultar (`*appHasPermission`) |
| La acción existe pero él **no puede** ejecutarla | Deshabilitar, con tooltip que explique por qué |
| Datos sensibles (columna de sueldos) | Ocultar — y que el backend tampoco los mande |

`src/app/auth/enabled-for.directive.ts`:

```ts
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
  readonly appEnabledForTitle = input('No tienes permiso para esta acción');

  protected readonly blocked = computed(
    () => !this.auth.can(toArray(this.appEnabledFor())) ||
          !this.auth.hasAnyRole(toArray(this.appEnabledForRole())),
  );
}
```

```html
<button [appEnabledFor]="'config.editar'" type="button">Guardar</button>

<input [appEnabledForRole]="'Admin'"
       [appEnabledForTitle]="'Solo administradores'" />
```

Notas de implementación:

- Se usa `[attr.disabled]` y no `[disabled]`: la propiedad solo existe en controles de formulario, así que un binding de propiedad reventaría sobre un `<div>`. El atributo es seguro en cualquier elemento.
- `aria-disabled` es lo que anuncia el lector de pantalla. Sin él, deshabilitar es solo un cambio visual.
- El `host` object en vez de `@HostBinding`: es lo que pide Angular v22.
- Funciona sobre controles nativos (`button`, `input`, `select`, `textarea`, `fieldset`), que son los que respetan `disabled`. Sobre un `<div>` con `(click)` tendrías que bloquear el evento tú.

## Paso F4 — Menú de navegación que se filtra solo

Un menú con enlaces que llevan a "Sin permiso" es una mala interfaz. Mejor: cuelga los metadatos de la propia ruta y deriva el menú de ahí, así ruta y enlace no se desincronizan nunca.

`app.routes.ts`:

```ts
export interface NavData {
  readonly label?: string;
  readonly roles?: readonly AppRole[];
  readonly permissions?: readonly AppPermission[];
}

export const routes: Routes = [
  // `redirectTo` acepta una función con acceso al inyector: landing según rol.
  { path: '', pathMatch: 'full', redirectTo: () => inject(AuthService).landingRouteNow() },
  {
    path: 'inicio',
    canActivate: [MsalGuard],
    data: { label: 'Inicio' } satisfies NavData,
    loadComponent: () => import('./pages/inicio/inicio').then((m) => m.Inicio),
  },
  {
    path: 'reportes',
    canActivate: [MsalGuard, permissionGuard('reportes.ver')],
    data: { label: 'Reportes', permissions: ['reportes.ver'] } satisfies NavData,
    loadComponent: () => import('./pages/reportes/reportes').then((m) => m.Reportes),
  },
  {
    path: 'admin',
    canActivate: [MsalGuard, roleGuard('Admin')],
    data: { label: 'Administración', roles: ['Admin'] } satisfies NavData,
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin),
  },
  { path: 'sin-permiso', loadComponent: () => import('./pages/sin-permiso/sin-permiso').then((m) => m.SinPermiso) },
  { path: '**', redirectTo: 'inicio' },
];
```

`app.ts`:

```ts
protected readonly menu = computed(() =>
  this.router.config
    .filter((route) => {
      const data = route.data as NavData | undefined;
      if (!data?.label || route.path === undefined) return false;
      return this.auth.hasAnyRole(data.roles ?? []) && this.auth.can(data.permissions ?? []);
    })
    .map((route) => ({ path: route.path!, label: (route.data as NavData).label! })),
);
```

```html
<nav>
  @for (item of menu(); track item.path) {
    <a [routerLink]="'/' + item.path" routerLinkActive="font-semibold">{{ item.label }}</a>
  }
</nav>
```

> `satisfies NavData` en vez de `: NavData`: valida la forma sin ensanchar el tipo de `data`, que el router espera como `Data`.

## Paso F5 — Guards: `canActivate` vs. `canMatch`

`src/app/auth/role.guard.ts` trae tres:

```ts
export function roleGuard(...permitidos: readonly AppRole[]): CanActivateFn {
  return () => {
    const auth = inject(AuthService);
    const router = inject(Router);
    return auth.hasAnyRoleNow(permitidos) || router.createUrlTree(['/sin-permiso']);
  };
}

export function permissionGuard(...requeridos: readonly AppPermission[]): CanActivateFn { /* igual con canNow */ }

export function roleMatch(...permitidos: readonly AppRole[]): CanMatchFn {
  return () => inject(AuthService).hasAnyRoleNow(permitidos);
}
```

La diferencia importa:

| | `canActivate` | `canMatch` |
|---|---|---|
| Qué hace al fallar | Bloquea y redirige | La ruta **no existe**; el router sigue buscando |
| El `loadComponent` prohibido | Ya se descargó | **No se descarga** |
| Sirve para | Negar acceso | Servir contenido distinto en la misma URL |

Con `canMatch` puedes tener dos componentes en la misma ruta:

```ts
{ path: 'inicio', canMatch: [roleMatch('Admin')], loadComponent: () => …InicioAdmin },
{ path: 'inicio',                                 loadComponent: () => …InicioBasico },
```

El orden manda: el router se queda con el primero que hace match.

> Bonus de `canMatch`: el JS del panel de administración ni siquiera viaja al navegador de un usuario `Reader`. No es seguridad (el backend sigue siendo el que manda), pero sí evita regalar tu código a quien no le toca.

## Paso F6 — Configurar `MsalGuard`

`MsalGuard` necesita su propio token de configuración, o falla al inyectarlo. En `app.config.ts`:

```ts
export function msalGuardConfigFactory(): MsalGuardConfiguration {
  return { interactionType: InteractionType.Redirect, authRequest: { scopes: ['user.read'] } };
}

// providers:
{ provide: MSAL_GUARD_CONFIG, useFactory: msalGuardConfigFactory },
MsalGuard,
```

## Otras cosas que puedes hacer con el rol

Más allá de mostrar/ocultar/deshabilitar:

| Idea | Cómo |
|---|---|
| **Landing distinta por rol** | Ya implementado: `redirectTo: () => inject(AuthService).landingRouteNow()` en la ruta `''` |
| **Columnas de tabla condicionales** | `@if (auth.can('usuarios.editar')) { <th>Correo</th> }` en `thead` y `tbody` |
| **Campos de formulario** | `[appEnabledFor]` sobre el control, y en Signal Forms una validación `disabled()` que dependa del permiso |
| **No pedir datos que no vas a mostrar** | `if (auth.can('reportes.ver')) this.http.get(...)`. Ahorra llamadas que el backend va a rechazar con 403 |
| **Menú contextual / acciones masivas** | Filtra el array de acciones por permiso antes de renderizarlo |
| **Rutas hijas completas** | `canActivateChild: [roleGuard('Admin')]` en la ruta padre protege todo el subárbol de una |
| **Prefetch selectivo** | `canMatch` evita descargar chunks que ese usuario nunca abrirá |
| **Modo solo-lectura global** | Un `computed` `esSoloLectura` que apague todos los formularios de golpe |
| **Diagnóstico** | Muestra `roles()` en un pie de página en dev: te ahorra media hora cada vez que "no funciona" |
| **Rol simulado en dev** | Un signal que sobrescriba `roles()` cuando `!isDevMode()` sea falso, para probar la UI de cada rol sin cambiar de cuenta en Azure |

## Recordatorio (otra vez, porque importa)

Todo lo de esta fase es **experiencia de usuario**, no seguridad. Un `disabled` se quita desde DevTools en dos segundos y una ruta se navega a mano. La autorización real es el backend validando la firma del access token y su claim `roles` en cada petición.

---

# Errores comunes y cómo leerlos

| Síntoma / error | Causa | Solución |
|---|---|---|
| `AADSTS9002326: Cross-origin token redemption...` | La plataforma en Azure es **Web**, no **SPA** | Portal → Authentication → borra la URI de Web y agrégala bajo *Single-page application* |
| `AADSTS50011: redirect URI does not match` | El `redirectUri` no coincide **exactamente** (puerto, `http`/`https`, slash final) | Haz que Azure y `app.config.ts` digan lo mismo, carácter por carácter |
| Vuelves del login pero no pasa nada, sigue "No has iniciado sesión" | Falta `handleRedirectObservable()` | Paso B4, punto 1 |
| `displayName()` es `null` aunque hay sesión | Leíste la cuenta antes de que terminara la interacción, o no fijaste la cuenta activa | Paso B4, puntos 2 y 3 |
| `BrowserAuthError: interaction_in_progress` | Hay dos llamadas de login simultáneas, o quedó basura de un intento anterior | Borra `localStorage` del sitio y recarga. No llames `loginRedirect` dos veces |
| `No account object provided to acquireTokenSilent` | Nunca se llamó a `setActiveAccount` | Paso B4, `syncAccount()` |
| `AADSTS65001: user or administrator has not consented` | Falta consentimiento para el scope | Portal → API permissions → *Grant admin consent* |
| El interceptor no agrega el token | Falta `withInterceptorsFromDi()`, o la URL no hace match estricto | Fase D, notas |
| El popup se cierra solo / se bloquea | Bloqueador de popups | Usa `loginRedirect` (lo que hace esta guía) en vez de `loginPopup` |
| **No aparece el claim `roles`** aunque asignaste el rol | El token está cacheado y se emitió antes de la asignación | Logout + borrar `localStorage` + login. **Paso E4** |
| No aparece `roles` y el cache ya está limpio | Asignaste en *App registrations* en vez de *Enterprise apps* | Paso E2 |
| No aparece `roles`, asignaste a un **grupo** | La asignación por grupo requiere Entra ID P1/P2 | Asigna al usuario directamente |
| No aparece `roles`, el rol existe y está asignado | El app role tiene *Allowed member types* = **Applications** | Cámbialo a **Users/Groups** (Paso E1) |
| `AADSTS50105: user is not assigned to a role for the application` | Activaste *Assignment required = Yes* y ese usuario no está asignado | Asígnalo, o pon la propiedad en *No* |
| `roles` llega pero tu `if` nunca entra | Diferencia de mayúsculas entre el campo `Value` y tu código | El claim usa el `Value` exacto: `Admin` ≠ `admin` |
| El guard de rol rebota en la **primera** carga y funciona al recargar | El guard corrió antes de que el signal `account` estuviera poblado | Usa `hasAnyRoleNow()` y `provideAppInitializer(() => { inject(AuthService); })`. Paso F1 |
| `NullInjectorError: No provider for MSAL_GUARD_CONFIG` | Falta registrar la config de `MsalGuard` | Paso F6 |
| La directiva `*appHasRole="'X'; else Y"` ignora el `else` | El input no se llama `appHasRoleElse` | La micro-sintaxis exige *nombre del input* + `Else`. Paso F2 |
| El menú no se actualiza al iniciar sesión | Construiste el menú como array plano en vez de `computed` sobre `auth.roles()` | Paso F4 |

**Para depurar cualquier cosa:** pon `logLevel: LogLevel.Verbose` en `app.config.ts` y mira la consola. MSAL loguea cada paso del flujo.

---

# Al pasar a producción

1. **Agrega el redirect URI de producción** en Azure (`https://mi-app.com`). Los redirect URIs de dev y prod conviven sin problema en el mismo registro.
2. `clientId` y `tenantId` **no son secretos** — van en el bundle de todas formas. Lo que nunca debe existir en una SPA es un *client secret*.
3. Considera `BrowserCacheLocation.SessionStorage` si tu política de seguridad prefiere que la sesión muera al cerrar la pestaña.
4. Sirve **siempre sobre HTTPS**.

---

# Referencias

- Repo oficial: <https://github.com/AzureAD/microsoft-authentication-library-for-js/tree/dev/lib/msal-angular>
- Configuración: <https://github.com/AzureAD/microsoft-authentication-library-for-js/blob/dev/lib/msal-angular/docs/configuration.md>
- Redirects: <https://github.com/AzureAD/microsoft-authentication-library-for-js/blob/dev/lib/msal-angular/docs/redirects.md>
- FAQ: <https://github.com/AzureAD/microsoft-authentication-library-for-js/blob/dev/lib/msal-angular/FAQ.md>
- Ejemplo standalone: <https://github.com/AzureAD/microsoft-authentication-library-for-js/tree/dev/samples/msal-angular-samples/angular-standalone-sample>
