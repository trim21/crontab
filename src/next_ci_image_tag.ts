import * as fs from "node:fs";

const registry = process.env.CI_IMAGE_REGISTRY ?? "ghcr.io";
const repository = process.env.CI_IMAGE_REPOSITORY ?? "trim21/ci";
const username = process.env.GITHUB_ACTOR;
const password = process.env.GITHUB_TOKEN;

if (!username || !password) {
  throw new Error("GITHUB_ACTOR and GITHUB_TOKEN must be set");
}

async function getToken(): Promise<string> {
  const url = new URL(`https://${registry}/token`);
  url.searchParams.set("service", registry);
  url.searchParams.set("scope", `repository:${repository}:pull`);

  const response = await fetch(url, {
    headers: {
      Authorization: `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`,
    },
  });

  if (!response.ok) {
    throw new Error(
      `failed to get registry token: ${response.status} ${await response.text()}`,
    );
  }

  const body = (await response.json()) as { token?: string };
  if (!body.token) {
    throw new Error("registry token response did not contain a token");
  }
  return body.token;
}

async function listTags(token: string): Promise<string[]> {
  const tags: string[] = [];
  let next: string | null =
    `https://${registry}/v2/${repository}/tags/list?n=1000`;

  while (next) {
    const response: Response = await fetch(next, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!response.ok) {
      throw new Error(
        `failed to list image tags: ${response.status} ${await response.text()}`,
      );
    }

    const body = (await response.json()) as { tags?: string[] | null };
    if (body.tags) {
      tags.push(...body.tags);
    }

    const link = response.headers.get("link");
    const match = link?.match(/<([^>]+)>;\s*rel="next"/);
    next = match ? new URL(match[1], next).toString() : null;
  }

  return tags;
}

function nextTag(tags: string[]): string {
  const dateTag = new Date().toISOString().slice(0, 10).replaceAll("-", ".");
  const prefix = `${dateTag}.`;
  let max = -1;

  for (const tag of tags) {
    if (!tag.startsWith(prefix)) {
      continue;
    }
    const suffix = tag.slice(prefix.length);
    if (/^\d+$/.test(suffix)) {
      max = Math.max(max, Number(suffix));
    }
  }

  return `${dateTag}.${max + 1}`;
}

const token = await getToken();
const tags = await listTags(token);
const tag = nextTag(tags);

if (process.env.GITHUB_OUTPUT) {
  fs.appendFileSync(process.env.GITHUB_OUTPUT, `tag=${tag}\n`);
} else {
  console.log(tag);
}
