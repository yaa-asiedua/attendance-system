import { spawnSync } from 'node:child_process';

/** Runs a command (e.g. the Prisma tool) and stops the script if it fails. */
export function run(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: true });
  if (r.status !== 0) throw new Error(`"${cmd} ${args.join(' ')}" failed`);
}
