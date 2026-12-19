// Публикация на GitHub Pages: собирает игру и выкладывает папку dist в ветку gh-pages.
// Запуск: npm run deploy
import { execSync } from 'node:child_process';
import { writeFileSync, rmSync } from 'node:fs';

const run = (cmd, cwd) => execSync(cmd, { stdio: 'inherit', cwd });
const remote = execSync('git remote get-url origin').toString().trim();

run('npm run build');
writeFileSync('dist/.nojekyll', ''); // GitHub Pages отдаёт файлы как есть
rmSync('dist/.git', { recursive: true, force: true });
run('git init -q -b gh-pages', 'dist');
run('git add -A', 'dist');
const msg = ['Deploy Sunset Bastion', '', 'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>', 'Claude-Session: https://claude.ai/code/session_01UTprjL7HUXbi2La7byMKrF'];
run('git commit -q ' + msg.map((m) => '-m "' + m + '"').join(' ').replace(/-m "" /, ''), 'dist');
run(`git push -f ${remote} gh-pages`, 'dist');
rmSync('dist/.git', { recursive: true, force: true });
console.log('Опубликовано: ветка gh-pages обновлена');
