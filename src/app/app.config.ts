import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';

import { 
  MSAL_INSTANCE, 
  MsalBroadcastService, 
  MsalService 
} from '@azure/msal-angular';
import { 
  BrowserCacheLocation, 
  LogLevel, 
  PublicClientApplication,
  IPublicClientApplication 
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
    { provide: MSAL_INSTANCE, useFactory: msalInstanceFactory },
    provideRouter(routes),
    MsalService,
    MsalBroadcastService,
  ],
};
