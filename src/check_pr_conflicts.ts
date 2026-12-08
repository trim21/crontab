import * as core from "@actions/core";
import { getOctokit } from "@actions/github";

const GIST_ID = "1f9bc2a382e30218714a71282106887e";
const GIST_FILE = "pr-conflicts.md";
const SEARCH_QUERY = "is:pr is:open author:@me archived:false";
const MERGEABLE_BATCH_SIZE = 20;

type MergeableState = "CONFLICTING" | "MERGEABLE" | "UNKNOWN";

interface PullRequest {
  id: string;
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  updatedAt: string;
  repository: { nameWithOwner: string };
}

interface SearchResult {
  search: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: PullRequest[];
  };
}

const token = process.env.GITHUB_TOKEN;
if (!token) {
  throw new Error("GITHUB_TOKEN is not set");
}

const octokit = getOctokit(token);

async function listOpenPullRequests(): Promise<PullRequest[]> {
  const pullRequests: PullRequest[] = [];
  let cursor: string | null = null;

  do {
    const result: SearchResult = await octokit.graphql<SearchResult>(
      `query ($searchQuery: String!, $cursor: String) {
        search(query: $searchQuery, type: ISSUE, first: 100, after: $cursor) {
          pageInfo { hasNextPage endCursor }
          nodes {
            ... on PullRequest {
              id
              number
              title
              url
              isDraft
              updatedAt
              repository { nameWithOwner }
            }
          }
        }
      }`,
      { searchQuery: SEARCH_QUERY, cursor },
    );

    pullRequests.push(...result.search.nodes);
    cursor = result.search.pageInfo.hasNextPage
      ? result.search.pageInfo.endCursor
      : null;
  } while (cursor);

  return pullRequests;
}

async function queryMergeability(
  ids: string[],
): Promise<Map<string, MergeableState>> {
  const mergeability = new Map<string, MergeableState>();

  for (let offset = 0; offset < ids.length; offset += MERGEABLE_BATCH_SIZE) {
    const batch = ids.slice(offset, offset + MERGEABLE_BATCH_SIZE);
    const fields = batch
      .map(
        (id, index) =>
          `pr${index}: node(id: ${JSON.stringify(id)}) { ... on PullRequest { mergeable } }`,
      )
      .join("\n");

    const data = await octokit.graphql<
      Record<string, { mergeable: MergeableState | null } | null>
    >(`query { ${fields} }`);
    batch.forEach((id, index) => {
      mergeability.set(id, data[`pr${index}`]?.mergeable ?? "UNKNOWN");
    });
  }

  return mergeability;
}

async function resolveMergeability(
  pullRequests: PullRequest[],
): Promise<Map<string, MergeableState>> {
  const mergeability = await queryMergeability(pullRequests.map((pr) => pr.id));

  // GitHub 偶尔还没算完 mergeability，等一会儿再查 UNKNOWN 的部分
  for (let attempt = 0; attempt < 3; attempt++) {
    const unknown = [...mergeability]
      .filter(([, value]) => value === "UNKNOWN")
      .map(([id]) => id);
    if (unknown.length === 0) {
      break;
    }

    await new Promise((resolve) => setTimeout(resolve, 2000));
    const retried = await queryMergeability(unknown);
    for (const [id, value] of retried) {
      mergeability.set(id, value);
    }
  }

  return mergeability;
}

function escapeCell(text: string): string {
  return text.replaceAll("|", "\\|");
}

function formatDate(date: string): string {
  return new Date(date).toISOString().slice(0, 10);
}

function renderReport(
  pullRequests: PullRequest[],
  mergeability: Map<string, MergeableState>,
): string {
  const conflicts = pullRequests.filter(
    (pr) => mergeability.get(pr.id) === "CONFLICTING",
  );
  const unknown = pullRequests.filter(
    (pr) => mergeability.get(pr.id) === "UNKNOWN",
  );
  const checkedAt = new Date().toISOString().slice(0, 16).replace("T", " ");

  const lines = [
    "# Open PR conflicts",
    "",
    `Checked at ${checkedAt} UTC · ${pullRequests.length} open PRs · ${conflicts.length} conflicting${unknown.length > 0 ? ` · ${unknown.length} unknown` : ""}`,
    "",
  ];

  if (conflicts.length === 0) {
    lines.push("No conflicting pull requests.", "");
  } else {
    lines.push(
      "| Repository | Pull request | Title | Updated |",
      "| --- | --- | --- | --- |",
      ...conflicts.map(
        (pr) =>
          `| ${pr.repository.nameWithOwner} | [#${pr.number}](${pr.url}) | ${escapeCell(pr.title)} | ${formatDate(pr.updatedAt)} |`,
      ),
      "",
    );
  }

  if (unknown.length > 0) {
    lines.push(
      "## Mergeability unknown",
      "",
      "| Repository | Pull request | Title |",
      "| --- | --- | --- |",
      ...unknown.map(
        (pr) =>
          `| ${pr.repository.nameWithOwner} | [#${pr.number}](${pr.url}) | ${escapeCell(pr.title)} |`,
      ),
      "",
    );
  }

  return lines.join("\n");
}

async function updateGist(report: string): Promise<void> {
  const { data: gist } = await octokit.request("GET /gists/{gist_id}", {
    gist_id: GIST_ID,
  });

  const files: Record<string, { content: string } | null> = {
    [GIST_FILE]: { content: report },
  };
  for (const filename of Object.keys(gist.files ?? {})) {
    if (filename !== GIST_FILE) {
      files[filename] = null;
    }
  }

  await octokit.request("PATCH /gists/{gist_id}", {
    gist_id: GIST_ID,
    // 删除文件要传 null，octokit 生成的类型没覆盖这个用法
    files: files as Record<string, { content?: string }>,
  });
}

async function main(): Promise<void> {
  const pullRequests = await listOpenPullRequests();
  core.info(`found ${pullRequests.length} open pull requests`);

  const mergeability = await resolveMergeability(pullRequests);
  const report = renderReport(pullRequests, mergeability);

  await updateGist(report);
  core.info(`updated gist ${GIST_ID}`);
}

main().catch((error) => {
  core.setFailed(error);
});
