// 实验性合并构建：在 experimental/dsh-context 中运行 tsdown，并将产物同步到本包的 lib。
// 首次构建前需在该目录安装依赖（pnpm install --ignore-scripts）；不发布、不提交。
import { copyFileSync, existsSync, mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'experimental', 'dsh-context')
const runner = join(source, 'node_modules', 'tsdown', 'dist', 'run.mjs')
if (!existsSync(runner)) {
  console.error('缺少构建依赖：请先在 experimental/dsh-context 执行 pnpm install --ignore-scripts（建议另加 --frozen-lockfile）。')
  process.exit(1)
}
const result = spawnSync(process.execPath, [runner], { cwd: source, stdio: 'inherit' })
if (result.status !== 0) process.exit(result.status ?? 1)
const built = join(source, 'lib')
const target = join(root, 'lib')
mkdirSync(join(target, 'context'), { recursive: true })
copyFileSync(join(built, 'client.js'), join(target, 'client.js'))
copyFileSync(join(built, 'index.js'), join(target, 'context', 'index.js'))
copyFileSync(join(built, 'index.d.ts'), join(target, 'context', 'index.d.ts'))
copyFileSync(join(source, 'LICENSE'), join(target, 'context', 'LICENSE'))
console.log('已构建并同步实验产物：lib/client.js、lib/context/index.js')
