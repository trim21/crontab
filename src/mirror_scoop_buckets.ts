import * as fs from "node:fs";
import * as path from "node:path";
import assert from "node:assert";

import { exec as _exec, type ExecOptions } from "@actions/exec";

const cwd = process.cwd();
const repoName = process.env.NAME;
if (!repoName) {
  throw new Error("NAME is not set");
}
const repoDir = path.join(cwd, "repos", repoName);
const options: ExecOptions = { cwd: repoDir };

async function exec(
  cmd: string,
  args: string[],
  opt?: ExecOptions,
): Promise<void> {
  await _exec(cmd, args, { ...opt });
}

async function main(): Promise<void> {
  const accessToken = process.env.ACCESS_TOKEN;
  const url = process.env.URL;
  assert(accessToken, "no access token given");
  assert(url, "no url given");

  if (!fs.existsSync(repoDir)) {
    const remote = `https://trim21:${accessToken}@gitee.com/scoop-bucket/${repoName}.git`;
    await exec("git", ["clone", url, repoDir]);
    await exec("git", ["remote", "add", "gitee", remote], options);
  } else {
    await exec("git", ["fetch", "origin"], options);
  }

  await exec("git", ["remote", "prune", "origin"], options);
  await exec("git", ["fetch", "gitee"], options);
  await exec("git", ["reset", "--hard"], options);
  await exec("git", ["checkout", "master"], options);
  await exec("git", ["reset", "--hard", "origin/master"], options);
  await exec("git", ["push", "--force", "gitee"], options);
  await exec("git", ["gc"], options);
}

await main();
