// shortcut: this PC's Smart App Control blocks Next's native SWC; use the wasm build locally. Vercel uses plain `next`.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
process.env.NEXT_TEST_WASM_DIR ??= fileURLToPath(new URL('../node_modules/@next/swc-wasm-nodejs', import.meta.url));
const args = process.argv.slice(2);
if (['dev', 'build'].includes(args[0]) && !args.includes('--webpack')) args.push('--webpack');
spawn(process.execPath, [fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url)), ...args], { stdio: 'inherit' })
  .on('exit', (c) => process.exit(c ?? 1));
