import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { checkMergeMessage } from './merge-message.mjs';

const gh = (args, payload) =>
  JSON.parse(
    execFileSync('gh', args, {
      input: JSON.stringify(payload),
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['pipe', 'pipe', 'inherit'],
    }),
  );

function readCommits(pr, github) {
  // Compare the checked revisions, even when the PR branch isn't local.
  const pages = github([
    'api',
    `repos/{owner}/{repo}/compare/${pr.baseRefOid}...${pr.headRefOid}?per_page=100`,
    '--paginate',
    '--slurp',
  ]);
  return pages
    .flatMap((page) => page.commits)
    .filter(({ parents }) => parents.length < 2)
    .map(({ commit }) => commit.message);
}

function checkReady(pr) {
  if (pr.state !== 'OPEN' || pr.isDraft || pr.baseRefName !== 'master')
    throw new Error('Expected an open, non-draft PR targeting master.');
  if (!pr.headRefOid || !pr.baseRefOid)
    throw new Error('Missing base or head revision.');

  const checks = pr.statusCheckRollup;
  const expected = ['test', 'commitlint'];
  if (!pr.isCrossRepository) expected.push('preview');
  for (const name of expected) {
    if (
      !checks.some(
        (check) => check.name === name && check.conclusion === 'SUCCESS',
      )
    )
      throw new Error(`Missing or unsuccessful check: ${name}`);
  }
  for (const check of checks) {
    if (
      pr.isCrossRepository &&
      check.name === 'preview' &&
      check.conclusion === 'SKIPPED'
    )
      continue;
    const result = check.conclusion || check.state || check.status;
    if (result !== 'SUCCESS')
      throw new Error(`${check.name ?? check.context}: ${result}`);
  }
  if (pr.mergeStateStatus !== 'CLEAN')
    throw new Error(`PR is not ready to merge: ${pr.mergeStateStatus}`);
}

async function verifyPush(sha, github) {
  const expected = ['CI', 'Commitlint', 'Release Please'];
  const deadline = Date.now() + 10 * 60_000;
  while (Date.now() < deadline) {
    const runs = github([
      'run',
      'list',
      '--branch',
      'master',
      '--event',
      'push',
      '--commit',
      sha,
      '--json',
      'name,status,conclusion,url',
    ]);
    for (const run of runs) {
      if (run.status === 'completed' && run.conclusion !== 'success')
        throw new Error(`${run.name}: ${run.conclusion} ${run.url}`);
    }
    if (
      expected.every((name) =>
        runs.some((run) => run.name === name && run.conclusion === 'success'),
      )
    )
      return;
    await delay(10_000);
  }
  throw new Error(`Timed out waiting for master checks on ${sha}.`);
}

export async function merge(args, github = gh) {
  const { positionals, values } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      'dry-run': { type: 'boolean' },
      'body-file': { type: 'string' },
    },
  });
  const [number] = positionals;
  if (positionals.length !== 1 || !/^[1-9]\d*$/.test(number))
    throw new Error(
      'Usage: just merge PR_NUMBER [--dry-run] [--body-file PATH]',
    );

  const pr = github([
    'pr',
    'view',
    number,
    '--json',
    'title,state,isDraft,baseRefName,baseRefOid,headRefOid,isCrossRepository,mergeStateStatus,statusCheckRollup',
  ]);
  checkReady(pr);
  const body =
    values['body-file'] === undefined
      ? ''
      : readFileSync(values['body-file'], 'utf8')
          .replaceAll('\r\n', '\n')
          .trimEnd();
  const { subject, message } = checkMergeMessage(
    pr.title,
    number,
    () => readCommits(pr, github),
    body,
  );
  if (values['dry-run']) {
    console.log(`Dry run passed for ${pr.headRefOid}. No merge requested.`);
    return;
  }

  // Explicitly send an empty body so GitHub cannot substitute the PR description.
  const { merged, sha } = github(
    [
      'api',
      'repos/{owner}/{repo}/pulls/' + number + '/merge',
      '--method',
      'PUT',
      '--input',
      '-',
    ],
    {
      merge_method: 'merge',
      sha: pr.headRefOid,
      commit_title: subject,
      commit_message: body,
    },
  );
  if (!merged || !sha) throw new Error('GitHub did not confirm the merge.');
  console.log(`Merged as ${sha}. Verifying the commit and master checks.`);
  const { parents, message: actual } = github([
    'api',
    `repos/{owner}/{repo}/git/commits/${sha}`,
  ]);
  if (
    parents[0]?.sha !== pr.baseRefOid ||
    parents[1]?.sha !== pr.headRefOid ||
    actual.trimEnd() !== message
  )
    throw new Error(`Unexpected parents or message on merged commit ${sha}.`);
  await verifyPush(sha, github);
  console.log('Merge verified. Master checks passed.');
}

if (import.meta.main) {
  merge(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
