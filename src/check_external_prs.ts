import * as core from "@actions/core";
import { getOctokit } from "@actions/github";

const GIST_ID = "1f9bc2a382e30218714a71282106887e";
const GIST_FILE = "external-prs.md";
const SEARCH_QUERIES = [
  "is:pr is:open archived:false user:Trim21",
  "is:pr is:open archived:false user:bangumi",
];
const EXCLUDED_AUTHORS = new Set([
  "trim21",
  "renovate",
  "dependabot",
  "dependabot-preview",
]);
const EXCLUDED_REPOSITORIES = new Set(["bangumi/scripts"]);

interface PullRequest {
  id: string;
  number: number;
  title: string;
  url: string;
  isDraft: boolean;
  updatedAt: string;
  author: { login: string } | null;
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

async function listOpenPullRequests(
  searchQuery: string,
): Promise<PullRequest[]> {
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
              author { login }
              repository { nameWithOwner }
            }
          }
        }
      }`,
      { searchQuery, cursor },
    );

    pullRequests.push(...result.search.nodes);
    cursor = result.search.pageInfo.hasNextPage
      ? result.search.pageInfo.endCursor
      : null;
  } while (cursor);

  return pullRequests;
}

function isExcludedAuthor(author: PullRequest["author"]): boolean {
  if (!author) {
    return false;
  }
  return EXCLUDED_AUTHORS.has(
    author.login.toLowerCase().replace(/\[bot\]$/, ""),
  );
}

function escapeCell(text: string): string {
  return text.replaceAll("|", "\\|");
}

function formatDate(date: string): string {
  return new Date(date).toISOString().slice(0, 10);
}

function renderReport(pullRequests: PullRequest[]): string {
  const checkedAt = new Date().toISOString().slice(0, 16).replace("T", " ");
  const lines = [
    "# Open PRs from others",
    "",
    `Checked at ${checkedAt} UTC · ${pullRequests.length} open PRs`,
    "",
  ];

  if (pullRequests.length === 0) {
    lines.push("No open pull requests from others.", "");
  } else {
    lines.push(
      "| Repository | Pull request | Author | Title | Updated |",
      "| --- | --- | --- | --- | --- |",
      ...pullRequests.map(
        (pr) =>
          `| ${pr.repository.nameWithOwner} | [#${pr.number}](${pr.url}) | ${escapeCell(pr.author?.login ?? "ghost")} | ${escapeCell(pr.title)} | ${formatDate(pr.updatedAt)} |`,
      ),
      "",
    );
  }

  return lines.join("\n");
}

async function updateGist(report: string): Promise<void> {
  await octokit.request("PATCH /gists/{gist_id}", {
    gist_id: GIST_ID,
    files: {
      [GIST_FILE]: { content: report },
    },
  });
}

async function main(): Promise<void> {
  const pullRequests = new Map<string, PullRequest>();

  for (const query of SEARCH_QUERIES) {
    const found = await listOpenPullRequests(query);
    core.info(`found ${found.length} open pull requests for query: ${query}`);
    for (const pr of found) {
      pullRequests.set(pr.id, pr);
    }
  }

  const externalPullRequests = [...pullRequests.values()].filter(
    (pr) =>
      !isExcludedAuthor(pr.author) &&
      !EXCLUDED_REPOSITORIES.has(pr.repository.nameWithOwner.toLowerCase()),
  );
  core.info(`found ${externalPullRequests.length} external pull requests`);

  const report = renderReport(externalPullRequests);
  await updateGist(report);
  core.info(`updated gist ${GIST_ID}`);
}

main().catch((error) => {
  core.setFailed(error);
});
