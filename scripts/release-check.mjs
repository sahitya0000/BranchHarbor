import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const issues = [];
if (!manifest.publisher || manifest.publisher === 'branch-harbor-local') {
  issues.push('Set publisher to a Marketplace publisher ID you own.');
}
if (!manifest.license || manifest.license === 'UNLICENSED') {
  issues.push('Set license to an approved license and provide matching LICENSE text.');
}
if (!manifest.repository?.url?.startsWith('https://')) {
  issues.push('Set repository.url to the HTTPS source repository.');
}
if (!manifest.bugs?.url?.startsWith('https://')) {
  issues.push('Set bugs.url to the HTTPS issue tracker.');
}
if (issues.length) {
  console.error(`Marketplace publishing is blocked:\n${issues.map(issue => `- ${issue}`).join('\n')}`);
  process.exitCode = 1;
} else {
  console.log('Publishing identity, license and support metadata are configured. Run the documented release verification next.');
}