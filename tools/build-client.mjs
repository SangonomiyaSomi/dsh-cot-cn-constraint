// 构建独立客户端 bundle：src/client/index.tsx -> lib/client.js
// 需要 Bun（与旧实验构建一致）。优先使用环境变量 BUN_EXECUTABLE，其次 PATH 中的 bun。
// 生成物只依赖 DSH 客户端模块表提供的 react / react-dom / react/jsx-runtime，不包含 dsh-context。
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const entry = join(root, 'src', 'client', 'index.tsx')
const outDir = join(root, 'lib')
const tmp = join(outDir, '.client.build.cjs')
const targetFile = join(outDir, 'client.js')
const bun = process.env.BUN_EXECUTABLE || (process.platform === 'win32' ? 'bun.exe' : 'bun')
if (process.env.BUN_EXECUTABLE && !existsSync(bun)) {
  console.error(`BUN_EXECUTABLE 不存在：${bun}`)
  process.exit(1)
}
mkdirSync(outDir, { recursive: true })
const args = [
  'build', entry,
  '--target=browser', '--format=cjs', '--minify',
  '--external=react', '--external=react/jsx-runtime', '--external=react/jsx-dev-runtime', '--external=react-dom',
  `--outfile=${tmp}`,
]
const result = spawnSync(bun, args, { cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } })
if (result.error) {
  console.error(`无法启动 Bun（${bun}）：${result.error.message}`)
  process.exit(1)
}
if (result.status !== 0) {
  console.error(`Bun 构建失败，退出码 ${result.status}`)
  try { rmSync(tmp, { force: true }) } catch { /* ignore */ }
  process.exit(result.status ?? 1)
}
const body = readFileSync(tmp, 'utf8').replace(/\r\n/g, '\n')
try { rmSync(tmp, { force: true }) } catch { /* ignore */ }
const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const offset = -now.getTimezoneOffset()
const sign = offset >= 0 ? '+' : '-'
const iso = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
const banner = [
  '/**',
  ` * ${pkg.name} v${pkg.version}`,
  ' * Standalone client for the DSH 0.4.1-alpha.1 test build: prompt manager, prompt injection panel, language statistics tab.',
  ` * license: ${pkg.license}`,
  ` * @built ${iso}`,
  ' */',
  '',
].join('\n')
const wrapped = `${banner}window.__ModuleLoader__.load({ id: ${JSON.stringify(pkg.name)}, factory: (require) => {\nvar module = { exports: {} }; var exports = module.exports;\n${body}\nreturn module.exports; } });\n`
writeFileSync(targetFile, wrapped, 'utf8')
const digest = createHash('sha256').update(readFileSync(targetFile)).digest('hex')
console.log(`built lib/client.js ${statSync(targetFile).size} bytes sha256=${digest} (from ${basename(entry)}, excludes dsh-context)`)
