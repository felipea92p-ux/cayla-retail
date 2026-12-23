// `next/navigation` al medir una pantalla (ADR-0767). `redirect()` y `notFound()` cortan el armado lanzando, como en Next: quien mide
// lo ve y lo dice («la pantalla redirigió a /login: el escenario no entra»). Los ganchos del navegador no existen del lado del servidor.
export class Redireccion extends Error {
  constructor(destino) {
    super(`La pantalla redirigió a ${destino}`);
    this.destino = destino;
  }
}
export class NoEncontrada extends Error {
  constructor() {
    super("La pantalla respondió «no encontrada»");
  }
}

export function redirect(destino) {
  throw new Redireccion(destino);
}
export function permanentRedirect(destino) {
  throw new Redireccion(destino);
}
export function notFound() {
  throw new NoEncontrada();
}
export function forbidden() {
  throw new NoEncontrada();
}
export function unauthorized() {
  throw new NoEncontrada();
}
/** Next la usa para dejar pasar sus propios cortes dentro de un `catch`: aquí, lo mismo. */
export function unstable_rethrow(error) {
  if (error instanceof Redireccion || error instanceof NoEncontrada) throw error;
}
export const RedirectType = { push: "push", replace: "replace" };
export class ReadonlyURLSearchParams extends URLSearchParams {}

const soloNavegador = (nombre) => () => {
  throw new Error(`${nombre}() es del navegador: un archivo del servidor no puede llamarlo.`);
};
export const useRouter = soloNavegador("useRouter");
export const usePathname = soloNavegador("usePathname");
export const useSearchParams = soloNavegador("useSearchParams");
export const useParams = soloNavegador("useParams");
export const useSelectedLayoutSegment = soloNavegador("useSelectedLayoutSegment");
export const useSelectedLayoutSegments = soloNavegador("useSelectedLayoutSegments");
export const useServerInsertedHTML = soloNavegador("useServerInsertedHTML");
