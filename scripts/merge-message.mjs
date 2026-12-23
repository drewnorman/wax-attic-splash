import { execFileSync } from 'node:child_process';

const header = /^([a-z]+)(?:\([^\r\n]*?\))?(!)?: (.+)$/;
const bumps = ['none', 'patch', 'minor', 'major'];

// Match the default Node release rules used by release-please-config.json.
function releaseLevel(message) {
  const parsed = header.exec(message.split(/\r?\n/, 1)[0]);
  if (!parsed) return 0;
  const [, type, breaking] = parsed;
  if (breaking || /^BREAKING[ -]CHANGE:[ \t]+\S/m.test(message)) return 3;
  if (type === 'feat') return 2;
  if (['fix', 'perf', 'revert'].includes(type)) return 1;
  return 0;
}

export function mergeSubject(title, number, readCommits) {
  const parsed = header.exec(title);
  if (!parsed) throw new Error('Expected a conventional PR title.');
  if (/^chore\(master\): release \d+\.\d+\.\d+/.test(title))
    return `${title} (#${number})`;

  const required = releaseLevel(title);
  if (
    required &&
    !readCommits().some((message) => releaseLevel(message) >= required)
  )
    throw new Error(
      `PR title implies a ${bumps[required]} release. Mark that change in an individual commit or correct the PR title before merging.`,
    );

  return `chore(merge): ${parsed[3]} (#${number})`;
}

function lint(message) {
  execFileSync('node_modules/.bin/commitlint', [], {
    input: message + '\n',
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}

export function checkMergeMessage(title, number, readCommits, body = '') {
  // Lint the original type and scope before replacing them in the merge subject.
  lint(title);
  const subject = mergeSubject(title, number, readCommits);
  const message = body ? `${subject}\n\n${body}` : subject;
  console.log(message);
  lint(message);
  return { subject, message };
}

if (import.meta.main) {
  const { PR_TITLE, PR_NUMBER, BASE_SHA, HEAD_SHA } = process.env;
  checkMergeMessage(PR_TITLE, PR_NUMBER, () =>
    execFileSync(
      'git',
      ['log', '--no-merges', '-z', '--format=%B', `${BASE_SHA}..${HEAD_SHA}`],
      { encoding: 'utf8' },
    ).split('\0'),
  );
}
