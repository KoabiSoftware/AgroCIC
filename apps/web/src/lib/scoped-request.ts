import type { SessionScope } from "./session-scope";

type TokenSession = { user: { id: string }; access_token: string };
type SessionResult = {
  data: { session: TokenSession | null };
  error?: { message: string } | null;
};

export class SessionChangedError extends Error {
  constructor() {
    super(
      "La cuenta activa cambió. Vuelve a abrir esta acción desde tu cuenta actual.",
    );
    this.name = "SessionChangedError";
  }
}

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.code = code;
  }
}

/** Never replace a request's identity with whichever account happens to be active later. */
export function createScopedRequester(
  scope: SessionScope,
  getSession: () => Promise<SessionResult>,
  baseUrl: string,
  fetcher: typeof fetch = fetch,
) {
  function assertCurrent() {
    if (!scope.userId || !scope.isCurrent()) throw new SessionChangedError();
  }
  return async function request<T = unknown>(
    path: string,
    options: RequestInit = {},
  ): Promise<T> {
    assertCurrent();
    const {
      data: { session },
      error,
    } = await getSession();
    assertCurrent();
    if (error) throw new Error(error.message);
    if (!session) throw new Error("Tu sesión ha terminado. Vuelve a ingresar.");
    if (session.user.id !== scope.userId) throw new SessionChangedError();
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${session.access_token}`);
    if (options.body && !(options.body instanceof FormData))
      headers.set("Content-Type", "application/json");
    const controller = new AbortController();
    const abort = () => controller.abort();
    scope.signal.addEventListener("abort", abort, { once: true });
    options.signal?.addEventListener("abort", abort, { once: true });
    if (scope.signal.aborted || options.signal?.aborted) controller.abort();
    let response: Response;
    try {
      response = await fetcher(baseUrl + path, {
        ...options,
        headers,
        cache: "no-store",
        signal: controller.signal,
      });
      assertCurrent();
      if (!response.ok) {
        const failure = await response
          .json()
          .catch(() => ({ message: "No se pudo completar la solicitud." }));
        assertCurrent();
        throw new ApiRequestError(
          Array.isArray(failure.message)
            ? failure.message.join(". ")
            : failure.message || "No se pudo completar la solicitud.",
          response.status,
          typeof failure.code === "string" ? failure.code : undefined,
        );
      }
      const result =
        response.status === 204
          ? undefined
          : /text\/csv|spreadsheetml\.sheet/.test(response.headers.get("content-type") ?? "")
            ? await response.blob()
            : await response.json();
      assertCurrent();
      return result as T;
    } catch (error) {
      assertCurrent();
      if (error instanceof TypeError)
        throw new Error(
          "No se pudo conectar con AgroCIC. Comprueba tu conexión y que la API esté en ejecución.",
        );
      throw error;
    } finally {
      scope.signal.removeEventListener("abort", abort);
      options.signal?.removeEventListener("abort", abort);
    }
  };
}
