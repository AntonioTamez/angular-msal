import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter } from '@angular/router';

import {
  MSAL_GUARD_CONFIG,
  MSAL_INSTANCE,
  MsalBroadcastService,
  MsalGuard,
  MsalService,
  type MsalGuardConfiguration
} from '@azure/msal-angular';
import {
  BrowserCacheLocation,
  InteractionType,
  LogLevel,
  PublicClientApplication,
  IPublicClientApplication
} from '@azure/msal-browser';

import { routes } from './app.routes';
import { AuthService } from './auth/auth.service';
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

/** Qué hace `MsalGuard` cuando entras a una ruta protegida sin sesión. */
export function msalGuardConfigFactory(): MsalGuardConfiguration {
  return {
    interactionType: InteractionType.Redirect,
    authRequest: { scopes: ['user.read'] },
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: MSAL_INSTANCE, useFactory: msalInstanceFactory },
    { provide: MSAL_GUARD_CONFIG, useFactory: msalGuardConfigFactory },
    provideRouter(routes),
    MsalService,
    MsalBroadcastService,
    MsalGuard,
    // Instancia `AuthService` antes de la primera navegación: así procesa el
    // redirect y fija la cuenta activa ANTES de que corran los guards de rol.
    provideAppInitializer(() => {
      inject(AuthService);
    }),
  ],
};
