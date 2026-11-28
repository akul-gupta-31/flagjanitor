/**
 * GitHub pull-request creation for an approved proposal (Person B's side of the
 * handoff: "Create the review branch from base_revision and commit only the
 * approved content. Use a single commit for multi-file proposals. Deduplicate
 * retries using the proposal ID").
 *
 * Uses the Git Data API so nothing touches the default branch:
 *   check for an existing branch/PR → verify before-blobs at the base commit and at
 *   the base branch head → create blobs (checked against after-blob IDs) → tree →
 *   one commit on base_revision → new branch → pull request.
 * Never merges. Server only; the token never leaves the server.
 */
import { ServiceError } from "./errors";

type Fetch = typeof fetch;

export interface PrFile {
  path: string;
  content: string;
  beforeBlobSha: string;
  afterBlobSha: string;
}

export interface PrInput {
  api: string;
  token: string;
  repo: string; // owner/name
  baseBranch: string;
  baseRevision: string;
  branch: string;
  title: string;
  body: string;
  files: PrFile[];
  fetcher?: Fetch;
}

export interface PrResult {
  url: string;
  number: number;
  state: "open" | "draft" | "merged" | "closed";
  branch: string;
  baseBranch: string;
  createdAt: string;
  existing: boolean;
}

function githubError(status: number, rateLimited: boolean, what: string): ServiceError {
  if (status === 401) return new ServiceError(401, "github_auth_expired", "GitHub rejected the dashboard's credentials.");
  if (status === 429 || (status === 403 && rateLimited)) return new ServiceError(429, "rate_limited", "GitHub rate limit reached. Wait, then retry.");
  if (status === 403) return new ServiceError(403, "github_forbidden", "The GitHub token lacks permission for this repository.");
  if (status === 404) return new ServiceError(404, "repo_not_found", "GitHub repository, commit or branch not found, or not visible to the token.");
  return new ServiceError(502, "github_error", `GitHub ${what} failed with HTTP ${status}.`);
}

export async function createPullRequest(input: PrInput): Promise<PrResult> {
  const fetcher = input.fetcher ?? fetch;
  const base = `${input.api}/repos/${input.repo}`;
  async function gh<T>(method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: T; rateLimited: boolean }> {
    let res: Response;
    try {
      res = await fetcher(base + path, {
        method,
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${input.token}`,
          "X-GitHub-Api-Version": "2022-11-28",
          "User-Agent": "FlagJanitor",
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      throw new ServiceError(502, "github_error", "GitHub could not be reached.");
    }
    const data = (await res.json().catch(() => null)) as T;
    return { status: res.status, data, rateLimited: res.headers.get("x-ratelimit-remaining") === "0" };
  }
  const ok = async <T,>(method: "GET" | "POST", path: string, body: unknown, what: string): Promise<T> => {
    const r = await gh<T>(method, path, body);
    if (r.status >= 300) throw githubError(r.status, r.rateLimited, what);
    return r.data;
  };
  const owner = input.repo.split("/")[0];
  type Pull = { html_url: string; number: number; state: "open" | "closed"; draft?: boolean; merged_at?: string | null; created_at: string };
  const toResult = (p: Pull, existing: boolean): PrResult => ({
    url: p.html_url,
    number: p.number,
    state: p.merged_at ? "merged" : p.draft ? "draft" : p.state,
    branch: input.branch,
    baseBranch: input.baseBranch,
    createdAt: p.created_at,
    existing,
  });
  const findExisting = async (): Promise<PrResult | null> => {
    const pulls = await ok<Pull[]>("GET", `/pulls?state=all&head=${encodeURIComponent(`${owner}:${input.branch}`)}`, undefined, "pull request lookup");
    return pulls[0] ? toResult(pulls[0], true) : null;
  };

  // 1. Deduplicate: the branch name is derived from the proposal ID and approved files.
  const ref = await gh<unknown>("GET", `/git/ref/heads/${input.branch.split("/").map(encodeURIComponent).join("/")}`);
  if (ref.status === 200) {
    const existing = await findExisting();
    if (existing) return existing;
  } else if (ref.status !== 404) throw githubError(ref.status, ref.rateLimited, "branch lookup");

  // 2. Verify the before-blobs at the base commit and at the current head of the base branch.
  type Commit = { sha: string; tree: { sha: string } };
  type Tree = { truncated: boolean; tree: { path: string; mode: string; type: string; sha: string }[] };
  const baseCommit = await ok<Commit>("GET", `/git/commits/${input.baseRevision}`, undefined, "base commit lookup");
  const baseTree = await ok<Tree>("GET", `/git/trees/${baseCommit.tree.sha}?recursive=1`, undefined, "base tree lookup");
  if (baseTree.truncated) throw new ServiceError(422, "incomplete_tree", "GitHub returned an incomplete tree; the files cannot be verified.");
  const modes = new Map<string, string>();
  for (const f of input.files) {
    const entry = baseTree.tree.find((t) => t.path === f.path && t.type === "blob");
    if (!entry || entry.sha !== f.beforeBlobSha)
      throw new ServiceError(409, "stale_proposal", `${f.path} at the base commit does not match the reviewed file. Rescan and review the new diff.`);
    modes.set(f.path, entry.mode);
  }
  const head = await ok<{ object: { sha: string } }>("GET", `/git/ref/heads/${encodeURIComponent(input.baseBranch)}`, undefined, "base branch lookup").catch((e: unknown) => {
    if (e instanceof ServiceError && e.code === "repo_not_found") throw new ServiceError(422, "invalid_base_branch", `Base branch "${input.baseBranch}" was not found.`);
    throw e;
  });
  if (head.object.sha !== input.baseRevision) {
    const headCommit = await ok<Commit>("GET", `/git/commits/${head.object.sha}`, undefined, "head commit lookup");
    const headTree = await ok<Tree>("GET", `/git/trees/${headCommit.tree.sha}?recursive=1`, undefined, "head tree lookup");
    for (const f of input.files) {
      const entry = headTree.tree.find((t) => t.path === f.path && t.type === "blob");
      if (!entry || entry.sha !== f.beforeBlobSha)
        throw new ServiceError(409, "stale_proposal", `${f.path} changed on ${input.baseBranch} since the scan. Rescan and review the new diff.`);
    }
  }

  // 3. One commit with only the approved content, on top of base_revision.
  const tree = [];
  for (const f of input.files) {
    const blob = await ok<{ sha: string }>("POST", "/git/blobs", { content: f.content, encoding: "utf-8" }, "blob creation");
    if (blob.sha !== f.afterBlobSha)
      throw new ServiceError(409, "content_mismatch", `GitHub's blob for ${f.path} does not match the reviewed content. Nothing was committed.`);
    tree.push({ path: f.path, mode: modes.get(f.path) ?? "100644", type: "blob", sha: blob.sha });
  }
  const newTree = await ok<{ sha: string }>("POST", "/git/trees", { base_tree: baseCommit.tree.sha, tree }, "tree creation");
  const commit = await ok<{ sha: string }>("POST", "/git/commits", { message: input.title, tree: newTree.sha, parents: [input.baseRevision] }, "commit creation");

  // 4. A new branch (never the default branch), then the pull request.
  const created = await gh<unknown>("POST", "/git/refs", { ref: `refs/heads/${input.branch}`, sha: commit.sha });
  if (created.status === 422) {
    const existing = await findExisting(); // a concurrent attempt won the race
    if (existing) return existing;
  } else if (created.status >= 300) throw githubError(created.status, created.rateLimited, "branch creation");

  const pr = await gh<Pull & { message?: string }>("POST", "/pulls", { title: input.title, body: input.body, head: input.branch, base: input.baseBranch });
  if (pr.status === 422) {
    const existing = await findExisting();
    if (existing) return existing;
    throw new ServiceError(422, "invalid_base_branch", "GitHub refused the pull request (check the base branch).");
  }
  if (pr.status >= 300) throw githubError(pr.status, pr.rateLimited, "pull request creation");
  return toResult(pr.data, false);
}
