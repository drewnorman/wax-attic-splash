import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { mergeSubject } from './merge-message.mjs';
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

test('ordinary merges keep the description and PR number, releases keep their title', () => {
  const commits = () => [
    'feat(ui): add painted arrows',
    'fix: include the shop link',
  ];
  assert.equal(
    mergeSubject('fix: hyphenate one-of-one consistently', 16, () => [
      'fix: hyphenate one-of-one consistently',
    ]),
    'chore(merge): hyphenate one-of-one consistently (#16)',
  );
  assert.equal(
    mergeSubject(
      'feat(scene): add controls (painted): arrows and flame',
      17,
      commits,
    ),
    'chore(merge): add controls (painted): arrows and flame (#17)',
  );
  assert.equal(
    mergeSubject('chore(master): release 0.4.0', 18, assert.fail),
    'chore(master): release 0.4.0 (#18)',
  );
});

test('a PR needs an individual commit with at least the promised release level', () => {
  for (const type of ['fix', 'perf', 'revert']) {
    const title = `${type}(ui): update controls`;
    assert.throws(
      () => mergeSubject(title, 1, () => ['docs: describe controls']),
      /patch/,
    );
    assert.match(
      mergeSubject(title, 1, () => [title]),
      /^chore\(merge\):/,
    );
    assert.match(
      mergeSubject(title, 1, () => ['feat: add controls']),
      /^chore\(merge\):/,
    );
  }
  assert.throws(
    () =>
      mergeSubject('feat: add controls', 1, () => [
        'fix: adjust controls',
        'test: check controls',
        'chore: mention feat: in text',
      ]),
    /minor/,
  );
  assert.throws(
    () =>
      mergeSubject('feat(ui)!: replace controls', 1, () => [
        'feat: add controls',
      ]),
    /major/,
  );
  for (const message of [
    'refactor(ui)!: remove old controls',
    'fix: replace controls\n\nBREAKING CHANGE: remove old controls',
    'feat: replace controls\n\nBREAKING-CHANGE: remove old controls',
  ]) {
    assert.equal(
      mergeSubject('chore!: replace controls', 1, () => [message]),
      'chore(merge): replace controls (#1)',
    );
  }
});

test('both dry and live merges reject release signals found only on a merge commit', async (t) => {
  for (const args of [['17', '--dry-run'], ['17']]) {
    const github = t.mock.fn((args) => {
      if (args[0] === 'pr') return { ...ready, title: 'feat: add controls' };
      assert.deepEqual(args, [
        'api',
        'repos/{owner}/{repo}/compare/base...head?per_page=100',
        '--paginate',
        '--slurp',
      ]);
      return [
        {
          commits: [
            { parents: [{}, {}], commit: { message: 'feat: merge a branch' } },
            { parents: [{}], commit: { message: 'fix: adjust controls' } },
          ],
        },
      ];
    });
    await assert.rejects(merge(args, github), /minor release/);
    assert.equal(github.mock.callCount(), 2);
  }
});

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
    ['ci: ' + 'x'.repeat(85), []],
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

test('reads all comparison pages and sends the validated subject, empty body and exact head SHA', async () => {
  const subject = 'chore(merge): add chapter controls (#17)';
  const responses = [
    { ...ready, title: 'feat(ui): add chapter controls' },
    [
      {
        commits: [
          { parents: [{}], commit: { message: 'fix: fade particles' } },
        ],
      },
      { commits: [{ parents: [{}], commit: { message: 'feat: add arrows' } }] },
    ],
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
  await merge(['17'], github);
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
