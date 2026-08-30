/**
 * Catálogo de roles y permisos de la app.
 *
 * Los valores de `APP_ROLES` deben coincidir **carácter por carácter** con el campo
 * `Value` de los App roles definidos en Entra ID (App registrations → App roles).
 * El claim `roles` del ID token es sensible a mayúsculas.
 */
export const APP_ROLES = ['Admin', 'Reader'] as const;

export type AppRole = (typeof APP_ROLES)[number];

/**
 * Permisos = lo que el usuario *puede hacer*, no lo que *es*.
 *
 * La UI debería preguntar por permisos (`can('usuarios.eliminar')`) y no por roles
 * (`isAdmin()`). Así, cuando mañana aparezca un rol `Supervisor` que también borra
 * usuarios, tocas solo este mapa y no cien plantillas.
 */
export const APP_PERMISSIONS = [
  'usuarios.ver',
  'usuarios.editar',
  'usuarios.eliminar',
  'reportes.ver',
  'reportes.exportar',
  'config.editar',
] as const;

export type AppPermission = (typeof APP_PERMISSIONS)[number];

/** Qué permisos otorga cada rol. Un usuario acumula los de todos sus roles. */
export const PERMISSIONS_BY_ROLE: Readonly<Record<AppRole, readonly AppPermission[]>> = {
  Admin: [
    'usuarios.ver',
    'usuarios.editar',
    'usuarios.eliminar',
    'reportes.ver',
    'reportes.exportar',
    'config.editar',
  ],
  Reader: ['usuarios.ver', 'reportes.ver'],
};

/** Normaliza `'Admin'` o `['Admin', 'Reader']` a un array, para APIs que aceptan ambos. */
export function toArray<T>(value: T | readonly T[]): readonly T[] {
  return Array.isArray(value) ? (value as readonly T[]) : ([value] as readonly T[]);
}
