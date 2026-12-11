import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const distDir = join(root, 'dist');

/**
 * Write flags that `--readonly` turns off in `dist/config.js`. The digest is still sent,
 * so a live run of `summarizeAndSendDailyEmail` changes nothing in the mailbox except the new digest.
 */
const READONLY_FLAGS = ['EMAIL_ARCHIVE_ENABLED', 'EMAIL_LABEL_ENABLED', 'EMAIL_WATERMARK_ENABLED'];
const readonly = process.argv.includes('--readonly');

if (existsSync(distDir)) {
  rmSync(distDir, { recursive: true });
}

execSync('npx tsc', { cwd: root, stdio: 'inherit' });

mkdirSync(distDir, { recursive: true });
copyFileSync(join(root, 'src', 'appsscript.json'), join(distDir, 'appsscript.json'));

if (readonly) {
  const configPath = join(distDir, 'config.js');
  let config = readFileSync(configPath, 'utf8');
  for (const flag of READONLY_FLAGS) {
    const pattern = new RegExp(`^const ${flag} = true;`, 'm');
    if (!pattern.test(config)) {
      throw new Error(`--readonly: "const ${flag} = true;" not found in dist/config.js`);
    }
    config = config.replace(pattern, `const ${flag} = false;`);
  }
  writeFileSync(configPath, config);
  console.log(`Read-only build: ${READONLY_FLAGS.join(', ')} set to false in dist/config.js`);
}

console.log('Build complete: dist/');
