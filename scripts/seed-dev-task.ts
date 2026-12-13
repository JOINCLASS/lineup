// 開発用: サンプルタスクを 1 件保存する（タスクが無いときだけ）。実行: npx tsx scripts/seed-dev-task.ts
import { seedDevTask } from '../src/server/devSeed';

console.log(seedDevTask(process.cwd()) ? 'seeded dev-seed-task' : 'tasks already exist');
