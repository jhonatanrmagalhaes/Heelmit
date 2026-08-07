import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchGithubUsername, GithubAuthError } from "../github-publish";

function mockFetchOnce(response: Partial<Response> & { json?: () => Promise<unknown> }) {
  const fullResponse = {
    ok: response.ok ?? true,
    status: response.status ?? 200,
    json: response.json ?? (async () => ({})),
  } as Response;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => fullResponse)
  );
}

describe("fetchGithubUsername", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lowercases a mixed-case GitHub login for OCI-path safety", async () => {
    mockFetchOnce({ ok: true, status: 200, json: async () => ({ login: "SomeUser" }) });
    await expect(fetchGithubUsername("fake-token")).resolves.toBe("someuser");
  });

  it("leaves an already-lowercase login unchanged", async () => {
    mockFetchOnce({ ok: true, status: 200, json: async () => ({ login: "someuser" }) });
    await expect(fetchGithubUsername("fake-token")).resolves.toBe("someuser");
  });

  it("throws GithubAuthError on a 401 (invalid/expired token)", async () => {
    mockFetchOnce({ ok: false, status: 401, json: async () => ({}) });
    await expect(fetchGithubUsername("bad-token")).rejects.toBeInstanceOf(GithubAuthError);
  });

  it("throws GithubAuthError on other non-ok responses", async () => {
    mockFetchOnce({ ok: false, status: 500, json: async () => ({}) });
    await expect(fetchGithubUsername("token")).rejects.toBeInstanceOf(GithubAuthError);
  });

  it("throws GithubAuthError when the response has no login field", async () => {
    mockFetchOnce({ ok: true, status: 200, json: async () => ({}) });
    await expect(fetchGithubUsername("token")).rejects.toBeInstanceOf(GithubAuthError);
  });

  it("throws GithubAuthError when the network request itself fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      })
    );
    await expect(fetchGithubUsername("token")).rejects.toBeInstanceOf(GithubAuthError);
  });
});
