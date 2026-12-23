import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { merge } from './merge.mjs';

const ready = {
  title: 'ci: upgrade Google Cloud authentication action to v3',
  state: 'OPEN',
  isDraft: false,
  baseRefName: 'master',
  baseRefOid: 'base',
  headRefOid: 'head',
  mergeStateStatus: 'CLEAN',
  statusCheckRollup: ['commitlint', 'test', 'preview'].map((name) => ({
    name,
    conclusion: 'SUCCESS',
  })),
};

function bodyFile(t, body) {
  const dir = mkdtempSync(join(tmpdir(), 'wax-merge-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'merge body.txt');
  writeFileSync(file, body);
  return file;
}

test('dry run validates a wrapped body without requesting a merge', async (t) => {
  const file = bodyFile(
    t,
    'Use the Node 24 action in all three Firebase workflows\nwith the existing Workload Identity Federation configuration.',
  );
  const read = t.mock.fn(() => ready);
  await merge(['10', '--dry-run', '--body-file', file], read);
  assert.equal(read.mock.callCount(), 1);
});

test('Commitlint rejects the PR #10 body, invalid types and an oversized final subject', async (t) => {
  const file = bodyFile(
    t,
    'Use the Node 24 action in all three Firebase workflows with the existing Workload Identity Federation configuration.',
  );
  for (const [title, options] of [
    [ready.title, ['--body-file', file]],
    ['unknown: change a workflow', []],
    ['ci: ' + 'x'.repeat(94), []],
  ]) {
    const read = t.mock.fn(() => ({ ...ready, title }));
    await assert.rejects(merge(['10', ...options], read), /commitlint/);
    assert.equal(read.mock.callCount(), 1);
  }
});

test('unready PRs and missing, pending or failing checks block the merge', async () => {
  for (const update of [
    { isDraft: true },
    { state: 'CLOSED' },
    { baseRefName: 'other' },
    { headRefOid: null },
    { mergeStateStatus: 'BEHIND' },
    { statusCheckRollup: [] },
    {
      statusCheckRollup: [
        ...ready.statusCheckRollup,
        { name: 'test', conclusion: 'FAILURE' },
      ],
    },
    {
      statusCheckRollup: [
        ...ready.statusCheckRollup,
        { name: 'extra', status: 'IN_PROGRESS' },
      ],
    },
  ]) {
    await assert.rejects(
      merge(['10'], () => ({ ...ready, ...update })),
      /Expected|Missing|ready|check|FAILURE|IN_PROGRESS/,
    );
  }
});

test('sends the validated subject, an empty body and the exact head SHA', async () => {
  const subject = ready.title + ' (#10)';
  const responses = [
    ready,
    { merged: true, sha: 'result' },
    {
      parents: [{ sha: 'base' }, { sha: 'head' }],
      message: subject,
    },
    ['CI', 'Commitlint', 'Release Please'].map((name) => ({
      name,
      status: 'completed',
      conclusion: 'success',
    })),
  ];
  const github = (args, payload) => {
    if (responses.length === 3) {
      assert.ok(args.includes('PUT'));
      assert.deepEqual(payload, {
        merge_method: 'merge',
        sha: 'head',
        commit_title: subject,
        commit_message: '',
      });
    }
    return responses.shift();
  };
  await merge(['10'], github);
  assert.equal(responses.length, 0);
});

test('passes the linted body unchanged and stops if GitHub rejects a stale head', async (t) => {
  const body = 'Keep the existing identity provider.\nUse the Node 24 runtime.';
  const file = bodyFile(t, body + '\n');
  const github = t.mock.fn((args, payload) => {
    if (args[0] === 'pr') return ready;
    assert.equal(payload.commit_message, body);
    assert.equal(payload.sha, ready.headRefOid);
    throw new Error('Head changed');
  });
  await assert.rejects(
    merge(['10', '--body-file', file], github),
    /Head changed/,
  );
  assert.equal(github.mock.callCount(), 2);
});
