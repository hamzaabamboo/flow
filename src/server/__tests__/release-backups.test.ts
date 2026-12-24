import { execFileSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const DOCKER = `#!/bin/sh
case "$*" in
  *pg_dump*) echo dump ;;
  *pg_restore*) cat >/dev/null; [ -z "$BROKEN_BACKUP" ] ;;
  *printenv*) echo postgres://stub ;;
  *Healthcheck*) echo /healthz ;;
esac
`;
const HAND_MADE = [
  'hamflow-20200101-before-revamp.dump',
  'hamflow-20200101-before-release.dump',
  'hamflow-20200101T000000Z-before-before-revamp.dump',
  'hamflow-20200101T000000Z-before-sha-abc-before-release.dump',
  'notes.txt'
];
const automatic = Array.from(
  { length: 23 },
  (_, index) => `hamflow-202601${String(index + 1).padStart(2, '0')}T000000Z-before-sha-abc.dump`
);

let folder: string;

const release = (env: Record<string, string> = {}) =>
  execFileSync('sh', ['release.sh', 'sha-def'], {
    cwd: folder,
    env: { ...process.env, PATH: `${folder}/bin:${process.env.PATH}`, BROKEN_BACKUP: '', ...env },
    stdio: 'pipe'
  }).toString();
const backups = () => readdirSync(join(folder, 'backups'));

describe('release.sh backups', () => {
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'hamflow-release-'));
    mkdirSync(join(folder, 'bin'));
    mkdirSync(join(folder, 'backups'));
    copyFileSync('.github/workflows/release.sh', join(folder, 'release.sh'));
    writeFileSync(join(folder, 'check-pages.sh'), '');
    writeFileSync(join(folder, 'bin/docker'), DOCKER);
    chmodSync(join(folder, 'bin/docker'), 0o755);
    for (const name of [...HAND_MADE, ...automatic])
      writeFileSync(join(folder, 'backups', name), '');
  });

  afterEach(() => rmSync(folder, { recursive: true }));

  it('should keep the newest 20 and every backup with another name', () => {
    expect(release()).toContain('Healthy: sha-def');

    const left = backups();
    expect(left).toEqual(expect.arrayContaining([...HAND_MADE, ...automatic.slice(4)]));
    expect(left.filter((name) => automatic.slice(0, 4).includes(name))).toEqual([]);
    expect(left.filter((name) => name.endsWith('-before-sha-def.dump'))).toHaveLength(1);
  });

  it('should delete nothing when the release stops', () => {
    expect(() => release({ BROKEN_BACKUP: '1' })).toThrow();
    expect(backups()).toEqual(expect.arrayContaining([...HAND_MADE, ...automatic]));
  });
});
