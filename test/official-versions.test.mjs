// 官方 0.3.0-rc.1–rc.5 版本矩阵：原件指纹、专属译文、还原目标及新增官方技能正文。
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { DATA_FORMAT_VERSION, isContentAddressedManifest, readBlob } from '../lib/storage.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DATA = path.join(ROOT, 'data')
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex')
const readSha = (digest) => readBlob(DATA, manifest, digest)
const readJson = (rel) => JSON.parse(fs.readFileSync(path.join(DATA, ...rel.split('/')), 'utf8'))
const manifest = readJson('manifest.json')
const editions = readJson('editions.json')
const VERSIONS = ['0.3.0-rc.1', '0.3.0-rc.2', '0.3.0-rc.3', '0.3.0-rc.4', '0.3.0-rc.5']

// 每一项按 rc.1…rc.5 顺序记录 [官方原件 SHA-256, 该版本应写入的译文 SHA-256]。
// 原件指纹来自五个官方安装程序的 app.asar；译文为以其为底稿生成的对应版本完整文件。
const OFFICIAL_EDITION_MATRIX = {
  'dsh-base/cordis.patch.yml': [
    ['fe32d4826a6760a87cb9ed18eb431f1db9e6cafba271d7ff5cf1237c24d43153', '5d148e0112e14c786e1a02ee464ceeb469adb488204902b16770dc9210829459'],
    ['846fdee7e4847b661d906fdd6fc08c0d267bdade2826da06679a91c91ad7e3fb', '041de32ebb0d43427f7cc5e76e4b6bcb627b84ac2e8c86d7d0f46605784cce25'],
    ['846fdee7e4847b661d906fdd6fc08c0d267bdade2826da06679a91c91ad7e3fb', '041de32ebb0d43427f7cc5e76e4b6bcb627b84ac2e8c86d7d0f46605784cce25'],
    ['846fdee7e4847b661d906fdd6fc08c0d267bdade2826da06679a91c91ad7e3fb', '041de32ebb0d43427f7cc5e76e4b6bcb627b84ac2e8c86d7d0f46605784cce25'],
    ['846fdee7e4847b661d906fdd6fc08c0d267bdade2826da06679a91c91ad7e3fb', '041de32ebb0d43427f7cc5e76e4b6bcb627b84ac2e8c86d7d0f46605784cce25'],
  ],
  'dsh-tool-pwsh/lib/index.js': [
    ['112895a8c7db4162a5adcc717e8200fd6d4b12caf1cf8fe3df3aaa40999de492', 'aaa383763a5cb2a4a9b6688622f1daca2b508fc8d9ccc3a1c7559290a0ea1904'],
    ['112895a8c7db4162a5adcc717e8200fd6d4b12caf1cf8fe3df3aaa40999de492', 'aaa383763a5cb2a4a9b6688622f1daca2b508fc8d9ccc3a1c7559290a0ea1904'],
    ['112895a8c7db4162a5adcc717e8200fd6d4b12caf1cf8fe3df3aaa40999de492', 'aaa383763a5cb2a4a9b6688622f1daca2b508fc8d9ccc3a1c7559290a0ea1904'],
    ['112895a8c7db4162a5adcc717e8200fd6d4b12caf1cf8fe3df3aaa40999de492', 'aaa383763a5cb2a4a9b6688622f1daca2b508fc8d9ccc3a1c7559290a0ea1904'],
    ['f993dd07252de4ef348ec9940b826159bcc5bd615a69802766332eb9889f646d', 'f35a838f3d85e5367cba73b78ef2a7c715db60e6e5a873885ce52851472b7162'],
  ],
  'dsh-cua/lib/index.js': [
    ['4a5f1e71912a620ea4a4a8ec2ac92e99507cca802c007a84d66e6b9f95fcbc8b', '8c4561a23386500eafae9c4575ca8e2d02dfc4923afe00670204126923d83471'],
    ['ccf867252dc48a05be67e92b2f670a8dc75fe90d5168391d62d18ebbf9478172', '46ea68b89376f1e97c80ea975f1fd5c70e49d411110173f11c646ce14e23e871'],
    ['710e9c3a5f432ba350997dd336bb5dda31bc746cd1ce9ac8395c6a1b1a8e4259', '9e3b82cc3b83b2e18caf271d31d2930c89934626f6c1d26cd7c5e9288b665f07'],
    ['710e9c3a5f432ba350997dd336bb5dda31bc746cd1ce9ac8395c6a1b1a8e4259', '9e3b82cc3b83b2e18caf271d31d2930c89934626f6c1d26cd7c5e9288b665f07'],
    ['710e9c3a5f432ba350997dd336bb5dda31bc746cd1ce9ac8395c6a1b1a8e4259', '9e3b82cc3b83b2e18caf271d31d2930c89934626f6c1d26cd7c5e9288b665f07'],
  ],
  'dsh-cua-windows/lib/index.js': [
    ['d70a77095fd41a4aa13b1ad2682f2e9e9752331164bc27c47b273683babbdcb4', 'bc182b5c587ce4c135b4711740663480bffbc847f01377c92fdd0192e699123a'],
    ['306335ae220f76c9be5faa0173e14e7f462e1822bbba0436856c8cf878d8da1a', 'dc212148abd335a210fb7d0b72841cb19ef816e487cba6bad20b93183be6c54c'],
    ['306335ae220f76c9be5faa0173e14e7f462e1822bbba0436856c8cf878d8da1a', 'dc212148abd335a210fb7d0b72841cb19ef816e487cba6bad20b93183be6c54c'],
    ['306335ae220f76c9be5faa0173e14e7f462e1822bbba0436856c8cf878d8da1a', 'dc212148abd335a210fb7d0b72841cb19ef816e487cba6bad20b93183be6c54c'],
    ['306335ae220f76c9be5faa0173e14e7f462e1822bbba0436856c8cf878d8da1a', 'dc212148abd335a210fb7d0b72841cb19ef816e487cba6bad20b93183be6c54c'],
  ],
  'dsh-agent-loop/lib/index.js': [
    ['07e844c0740a06bda2e6d5decab2fa65326d8b4e4bfd14ebe5f4dfa7300018e6', 'a379dbc31737b78d2973f236a0a62b36ba274340d80201afe3ab24f39bcfd015'],
    ['0fd3fdba8bc06c1b88e364495b93ee19809f6ea55eb9d00ab52268b2dc3c14d0', '0e327c69e4d0a758b0d644ebc5498d033113e015a00467887a616cebe471e18f'],
    ['0fd3fdba8bc06c1b88e364495b93ee19809f6ea55eb9d00ab52268b2dc3c14d0', '0e327c69e4d0a758b0d644ebc5498d033113e015a00467887a616cebe471e18f'],
    ['0fd3fdba8bc06c1b88e364495b93ee19809f6ea55eb9d00ab52268b2dc3c14d0', '0e327c69e4d0a758b0d644ebc5498d033113e015a00467887a616cebe471e18f'],
    ['0fd3fdba8bc06c1b88e364495b93ee19809f6ea55eb9d00ab52268b2dc3c14d0', '0e327c69e4d0a758b0d644ebc5498d033113e015a00467887a616cebe471e18f'],
  ],
  'dsh-working-directory-context/lib/index.js': [
    ['42374c06a72917f6754ecce46096d6e1d44d8cdb2a4f4fb335d59ef8b1b624c9', '91755842311dac71d9cedd13c0588ab1002b1c886acb46735c8446579c9b9cdf'],
    ['42374c06a72917f6754ecce46096d6e1d44d8cdb2a4f4fb335d59ef8b1b624c9', '91755842311dac71d9cedd13c0588ab1002b1c886acb46735c8446579c9b9cdf'],
    ['3c1b395a3d1a95d3943029e0a04615bc53430990f6f37aee7aae79b3008a29be', 'ca2856d58760469580df895d62cb37bb13dbf9c16fb5c85b784323cfed0b3cbb'],
    ['3c1b395a3d1a95d3943029e0a04615bc53430990f6f37aee7aae79b3008a29be', 'ca2856d58760469580df895d62cb37bb13dbf9c16fb5c85b784323cfed0b3cbb'],
    ['3c1b395a3d1a95d3943029e0a04615bc53430990f6f37aee7aae79b3008a29be', 'ca2856d58760469580df895d62cb37bb13dbf9c16fb5c85b784323cfed0b3cbb'],
  ],
  'dsh-tool-bash/lib/index.js': [
    ['2327fb5282a574cee7e6bad849b45a8b21de49c5531e7984986547cf8661ecf0', '3fb997fd208558aa876e9999296fb8b2761982a032ab8fd183fb426514e73e14'],
    ['2327fb5282a574cee7e6bad849b45a8b21de49c5531e7984986547cf8661ecf0', '3fb997fd208558aa876e9999296fb8b2761982a032ab8fd183fb426514e73e14'],
    ['2327fb5282a574cee7e6bad849b45a8b21de49c5531e7984986547cf8661ecf0', '3fb997fd208558aa876e9999296fb8b2761982a032ab8fd183fb426514e73e14'],
    ['83fb3c38b2364b80b557efbf5aaf3a93cea7256a8c2a4747d83dc4839db8231b', 'e048138bae87f2121d2a3b279865a1d7cac334680867cb480c0f47480f3cbbd2'],
    ['83fb3c38b2364b80b557efbf5aaf3a93cea7256a8c2a4747d83dc4839db8231b', 'e048138bae87f2121d2a3b279865a1d7cac334680867cb480c0f47480f3cbbd2'],
  ],
  'dsh-cua/assets/computer-use.md': [
    ['e2f1daf5450ea5a5c0ba0aa5a5f7a672910c3a05e861ae4383ebfcc5053e6ac0', 'a31fcb89f154e23d844bf4357cbdfdc833d999f7b40bb08ba1c7e32d672e3cb2'],
    ['e2f1daf5450ea5a5c0ba0aa5a5f7a672910c3a05e861ae4383ebfcc5053e6ac0', 'a31fcb89f154e23d844bf4357cbdfdc833d999f7b40bb08ba1c7e32d672e3cb2'],
    ['95588ff91fa3cb082546fb6b5675b9c6b731c30b80cbe847ffcfe7fb48e8861e', '74ddbdf3ce08accf4ec024f872827376af2951ffff928546dac2c0a93d999178'],
    ['95588ff91fa3cb082546fb6b5675b9c6b731c30b80cbe847ffcfe7fb48e8861e', '74ddbdf3ce08accf4ec024f872827376af2951ffff928546dac2c0a93d999178'],
    ['95588ff91fa3cb082546fb6b5675b9c6b731c30b80cbe847ffcfe7fb48e8861e', '74ddbdf3ce08accf4ec024f872827376af2951ffff928546dac2c0a93d999178'],
  ],
  'dsh-creation-recommendations/skills/personalized-pages.md': Array.from({ length: 5 }, () => ['218ce5b6d14b9fed0350ee9198d702f31d917b90632e83fb6c721ec486147354', 'dca7d48215e62b5f7d7c6b3376803691f1456c220099af3c072f9ccbbce47719']),
  'dsh-plugin-recommendations/skills/official-plugins.md': Array.from({ length: 5 }, () => ['6ebf1c92127307df0f901d8673cd58574e7532bdea920e5be4b05a93522c9c7f', '649503c6a1b7daccde3cb255f04eed77af09b4a2663273b36f9eae52c72c28d2']),
  'dsh-skill-badge/assets/dsh-badge.md': Array.from({ length: 5 }, () => ['d5eea609823a8d7265c39fd6af98d974132df9aa15fafc5020d3c60853db445e', '5ca30e5f3d4cf243adcdffb366b88f98ca99dff42de19d2d2701b19805f35385']),
}

test('分版本译文数据自洽：主数据为 rc.5，旧版原件、译文、适用版本均可验证', () => {
  assert.equal(manifest.formatVersion, DATA_FORMAT_VERSION)
  assert.equal(manifest.formatVersion, 3)
  assert.ok(isContentAddressedManifest(manifest))
  assert.equal(manifest.builtFor, '0.3.0-rc.5')
  assert.equal(manifest.files.length, 99)
  assert.equal(editions.formatVersion, 2)
  assert.equal(editions.variants.length, 9)
  assert.ok(editions.variants.every((v) => !('file' in v)), 'editions.json 只保存哈希引用')
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
  assert.equal(pkg.version, '1.4.9-alpha.1')
  // alpha 测试线 v1.4.9-alpha.1 从正式版 v1.4.8 起步并适配 DSH 0.4.1-alpha.1；旧稳定数据保持冻结。
  assert.equal(pkg.engines.dsh, '0.4.1-alpha.1')
  let localizedTotal = 0
  for (const item of manifest.files) {
    assert.equal(sha256(readSha(item.sourceSha256)), item.sourceSha256)
    assert.equal(sha256(readSha(item.sha256)), item.sha256)
    for (const variant of item.sourceVariants || []) {
      assert.deepEqual(Object.keys(variant), ['sha256'])
      assert.equal(sha256(readSha(variant.sha256)), variant.sha256, `原版变体哈希不一致：${item.path}`)
    }
    for (const localized of item.localizedVariants || []) {
      localizedTotal++
      assert.ok((item.sourceVariants || []).some((v) => v.sha256 === localized.sourceSha256), `专属译文缺少对应原版变体：${item.path}`)
      assert.deepEqual(Object.keys(localized).sort(), ['sha256', 'sourceSha256', 'versions'])
      assert.equal(sha256(readSha(localized.sha256)), localized.sha256, `专属译文哈希不一致：${item.path}`)
      assert.ok(localized.versions.length > 0 && localized.versions.every((v) => /^0\.3\.0-rc\.[1-4]$/.test(v)))
      assert.notEqual(localized.sha256, localized.sourceSha256)
      assert.notEqual(localized.sha256, item.sha256)
    }
  }
  assert.equal(localizedTotal, 9)
})

test('官方 rc.1–rc.5 原件指纹与选定译文稳定，旧版本不会被套用 rc.5 译文或代码', () => {
  for (const [rel, cases] of Object.entries(OFFICIAL_EDITION_MATRIX)) {
    const fullPath = 'dsh/node_modules/@deepseek-ai/' + rel
    const item = manifest.files.find((f) => f.location === 'asar' && f.path === fullPath)
    assert.ok(item, `缺少官方条目：${rel}`)
    assert.equal(item.group, 'official')
    for (let i = 0; i < VERSIONS.length; i++) {
      const [source, expectedTarget] = cases[i]
      let target
      if (source === item.sourceSha256) {
        target = item.sha256
      } else {
        assert.ok((item.sourceVariants || []).some((v) => v.sha256 === source), `${rel} 在 ${VERSIONS[i]} 的官方原件未登记为变体`)
        const hits = (item.localizedVariants || []).filter((v) => v.sourceSha256 === source)
        assert.equal(hits.length, 1, `${rel} 在 ${VERSIONS[i]} 应恰有一个专属译文`)
        assert.ok(hits[0].versions.includes(VERSIONS[i]), `${rel} 的专属译文版本范围应包含 ${VERSIONS[i]}`)
        assert.equal(sha256(readSha(hits[0].sha256)), hits[0].sha256)
        target = hits[0].sha256
      }
      assert.equal(target, expectedTarget, `${rel} @ ${VERSIONS[i]} 的译文目标不符`)
    }
  }
})

test('新增官方技能正文已全部纳入精翻，computer-use 两代内容分别翻译并保持技术标识', () => {
  const expected = {
    'dsh-cua/assets/computer-use.md': { label: 'computer-use 技能说明（官方）', variants: ['0.3.0-rc.1', '0.3.0-rc.2'] },
    'dsh-creation-recommendations/skills/personalized-pages.md': { label: 'personalized-pages 技能说明（官方）', variants: [] },
    'dsh-plugin-recommendations/skills/official-plugins.md': { label: 'official-plugins 技能说明（官方）', variants: [] },
    'dsh-skill-badge/assets/dsh-badge.md': { label: 'dsh-badge 技能说明（官方）', variants: [] },
  }
  for (const [rel, spec] of Object.entries(expected)) {
    const fullPath = 'dsh/node_modules/@deepseek-ai/' + rel
    const item = manifest.files.find((f) => f.location === 'asar' && f.path === fullPath)
    assert.ok(item, `缺少新增官方技能：${rel}`)
    assert.equal(item.group, 'official')
    assert.equal(item.category, 'skill-guide')
    assert.equal(item.label, spec.label)
    assert.deepEqual((item.localizedVariants || []).flatMap((v) => v.versions).sort(), spec.variants.sort())
    const zh = readSha(item.sha256).toString('utf8')
    assert.ok(/[\u4e00-\u9fff]/u.test(zh))
    assert.ok(!zh.includes('\uFFFD'))
  }
  const cua = manifest.files.find((f) => f.path.endsWith('/dsh-cua/assets/computer-use.md'))
  const zhNew = readSha(cua.sha256).toString('utf8')
  assert.ok(zhNew.includes('**强制前提：**') && zhNew.includes('`useSystemInput: true`') && zhNew.includes('`cua.getCapabilities()`'))
  assert.ok(!zhNew.includes('**Mandatory prerequisite:**'))
  const oldEdition = cua.localizedVariants[0]
  const zhOld = readSha(oldEdition.sha256).toString('utf8')
  assert.ok(zhOld.includes('下文中的级别是 cua 说明中定义的干扰级别。'))
  assert.ok(!zhOld.includes('强制前提：'), 'rc.1/rc.2 译文不应套用 rc.3+ 新增的强制前提段')
  assert.notEqual(sha256(Buffer.from(zhOld, 'utf8')), cua.sha256)
  // rc.1/rc.2 原文尚无 useSystemInput/invoke(elementId) 段落；两代都保留各自实际出现的 foregroundChanged。
  for (const text of [zhOld, zhNew]) assert.ok(text.includes('foregroundChanged: true'))
  assert.ok(zhNew.includes('`useSystemInput: true`') && zhNew.includes('`invoke(elementId)`'))
  assert.ok(!zhOld.includes('useSystemInput'), '旧版译文不应凭空加入新版才有的系统输入说明')
  const pluginsItem = manifest.files.find((f) => f.path.endsWith('/dsh-plugin-recommendations/skills/official-plugins.md'))
  const plugins = readSha(pluginsItem.sha256).toString('utf8')
  assert.ok(plugins.includes('"enable_official_plugin"') && plugins.includes('`installed: false`') && plugins.includes('`action-card`'))
  const badgeItem = manifest.files.find((f) => f.path.endsWith('/dsh-skill-badge/assets/dsh-badge.md'))
  const badge = readSha(badgeItem.sha256).toString('utf8')
  assert.ok(badge.includes('```markdown') && badge.includes('https://img.shields.io/badge/powered_by-dsh-4D6BFE?style=flat-square&logo=deepseek&logoColor=white') && badge.includes('121×20'))
})
