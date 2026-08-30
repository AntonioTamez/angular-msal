import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { App } from './app';
import { AuthService } from './auth/auth.service';
import type { NavData } from './app.routes';

/** Doble de `AuthService` con los roles fijos: nada de MSAL real en un test unitario. */
function fakeAuth(roles: readonly string[]) {
  const rolesSignal = signal(roles);
  return {
    roles: rolesSignal,
    displayName: signal(roles.length ? 'Usuario Demo' : null),
    hasAnyRole: (r: readonly string[] | string) =>
      ([] as readonly string[]).concat(r).length === 0 ||
      ([] as readonly string[]).concat(r).some((x) => rolesSignal().includes(x)),
    can: () => true,
    login: () => {},
    logout: () => {},
  } as unknown as AuthService;
}

const rutasDemo = [
  { path: 'inicio', data: { label: 'Inicio' } satisfies NavData, children: [] },
  { path: 'admin', data: { label: 'Administración', roles: ['Admin'] } satisfies NavData, children: [] },
];

function crear(roles: readonly string[]) {
  TestBed.configureTestingModule({
    imports: [App],
    providers: [provideRouter(rutasDemo), { provide: AuthService, useValue: fakeAuth(roles) }],
  });
  return TestBed.createComponent(App);
}

describe('App', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('no muestra el enlace de administración sin el rol Admin', async () => {
    const fixture = crear(['Reader']);
    await fixture.whenStable();
    const texto = (fixture.nativeElement as HTMLElement).querySelector('nav')?.textContent ?? '';
    expect(texto).toContain('Inicio');
    expect(texto).not.toContain('Administración');
  });

  it('muestra el enlace de administración con el rol Admin', async () => {
    const fixture = crear(['Admin']);
    await fixture.whenStable();
    const texto = (fixture.nativeElement as HTMLElement).querySelector('nav')?.textContent ?? '';
    expect(texto).toContain('Administración');
  });

  it('ofrece iniciar sesión cuando no hay cuenta', async () => {
    const fixture = crear([]);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('No has iniciado sesión');
  });
});
