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
  styleUrl: './app.css'
})
export class App {
  protected readonly title = signal('angular-msal');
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
