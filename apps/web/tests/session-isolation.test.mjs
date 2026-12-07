import test from "node:test";
import assert from "node:assert/strict";
import { SessionBoundary } from "../src/lib/session-scope.ts";
import {
  ApiRequestError,
  createScopedRequester,
  SessionChangedError,
} from "../src/lib/scoped-request.ts";

const session = (id, token = `token-${id}`) => ({
  data: { session: { user: { id }, access_token: token } },
  error: null,
});
const json = (value) =>
  new Response(JSON.stringify(value), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};

test("a parcel limit conflict preserves the server code and text", async () => {
  const scope = new SessionBoundary().transition("A");
  const request = createScopedRequester(scope, async () => session("A"), "https://api.example/v1", async () =>
    new Response(JSON.stringify({ message: "Límite de parcelas alcanzado", code: "PARCEL_LIMIT_REACHED" }), { status: 409 }),
  );
  await assert.rejects(request("/crops"), (error) => error instanceof ApiRequestError &&
    error.status === 409 && error.code === "PARCEL_LIMIT_REACHED" && error.message === "Límite de parcelas alcanzado");
});

test("a pending read from account A is aborted and cannot populate B after switching", async () => {
  const boundary = new SessionBoundary(),
    scope = boundary.transition("A"),
    response = deferred(),
    started = deferred();
  let sentSignal,
    applied = null,
    calls = 0;
  const request = createScopedRequester(
    scope,
    async () => session("A"),
    "https://api.example/v1",
    async (_url, options) => {
      calls++;
      sentSignal = options.signal;
      assert.equal(options.headers.get("Authorization"), "Bearer token-A");
      started.resolve();
      return response.promise;
    },
  );
  const loading = request("/crops").then((value) => {
    applied = value;
    return value;
  });
  await started.promise;
  boundary.transition("B");
  assert.equal(sentSignal.aborted, true);
  response.resolve(json([{ id: "private-crop-A" }]));
  await assert.rejects(loading, SessionChangedError);
  assert.equal(applied, null);
  assert.equal(calls, 1);
});

test("a stale PATCH /me form never uses the token of the newly active account", async () => {
  const boundary = new SessionBoundary(),
    scope = boundary.transition("A"),
    credentials = deferred();
  let fetchCount = 0;
  const request = createScopedRequester(
    scope,
    () => credentials.promise,
    "https://api.example/v1",
    async () => {
      fetchCount++;
      return json({});
    },
  );
  const saving = request("/me", {
    method: "PATCH",
    body: JSON.stringify({ full_name: "Name from account A form" }),
  });
  // Simulate Supabase storage observing B before its auth event reaches React.
  credentials.resolve(session("B"));
  await assert.rejects(saving, SessionChangedError);
  assert.equal(fetchCount, 0);
});

test("token refresh for the same user remains valid without clearing the identity scope", async () => {
  const boundary = new SessionBoundary(),
    scope = boundary.transition("A");
  assert.equal(boundary.transition("A"), scope);
  const request = createScopedRequester(
    scope,
    async () => session("A", "refreshed-token-A"),
    "https://api.example/v1",
    async (_url, options) => {
      assert.equal(
        options.headers.get("Authorization"),
        "Bearer refreshed-token-A",
      );
      return json({ id: "A" });
    },
  );
  assert.deepEqual(await request("/me"), { id: "A" });
  assert.equal(scope.signal.aborted, false);
});

test("A to B to A never reactivates a form from the first A session", async () => {
  const boundary = new SessionBoundary(),
    scope = boundary.transition("A");
  let credentialReads = 0,
    fetchCount = 0;
  const request = createScopedRequester(
    scope,
    async () => {
      credentialReads++;
      return session("A");
    },
    "https://api.example/v1",
    async () => {
      fetchCount++;
      return json({});
    },
  );
  boundary.transition("B");
  boundary.transition("A");
  await assert.rejects(
    request("/me", {
      method: "DELETE",
      body: JSON.stringify({ confirmation: "ELIMINAR" }),
    }),
    SessionChangedError,
  );
  assert.equal(credentialReads, 0);
  assert.equal(fetchCount, 0);
});

test("the password recovery write cannot retokenize under another account", async () => {
  const boundary = new SessionBoundary(),
    scope = boundary.transition("A");
  let fetchCount = 0;
  const request = createScopedRequester(
    scope,
    async () => session("B"),
    "https://project.example/auth/v1",
    async () => {
      fetchCount++;
      return json({});
    },
  );
  await assert.rejects(
    request("/user", {
      method: "PUT",
      body: JSON.stringify({ password: "from-old-form" }),
    }),
    SessionChangedError,
  );
  assert.equal(fetchCount, 0);
});

test("session changes during JSON parsing discard a late profile response", async () => {
  const boundary = new SessionBoundary(),
    scope = boundary.transition("A"),
    body = deferred(),
    parsing = deferred();
  const request = createScopedRequester(
    scope,
    async () => session("A"),
    "https://api.example/v1",
    async () => ({
      ok: true,
      status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: () => {
        parsing.resolve();
        return body.promise;
      },
    }),
  );
  const profile = request("/me");
  await parsing.promise;
  boundary.transition("B");
  body.resolve({ id: "A", role: "admin" });
  await assert.rejects(profile, SessionChangedError);
});

test("signing out cancels requests and prevents a follow-up mutation from an old upload flow", async () => {
  const boundary = new SessionBoundary(),
    scope = boundary.transition("A");
  let fetchCount = 0;
  const request = createScopedRequester(
    scope,
    async () => session("A"),
    "https://api.example/v1",
    async () => {
      fetchCount++;
      return json({ path: "A/private.webp" });
    },
  );
  const uploaded = await request("/uploads", {
    method: "POST",
    body: new FormData(),
  });
  boundary.transition(null);
  await assert.rejects(
    request("/crops/old-crop/reports", {
      method: "POST",
      body: JSON.stringify({ photo_paths: [uploaded.path] }),
    }),
    SessionChangedError,
  );
  assert.equal(fetchCount, 1);
});
