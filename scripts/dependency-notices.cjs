// Copyright 2026 PanShu contributors. SPDX-License-Identifier: AGPL-3.0-or-later
// Read installed files only. Do not execute package entry points or follow links.
const fs = require('fs')
const path = require('path')

// Version-specific evidence from the frozen upstream tarballs. Never infer
// licensing for a newer release or silently skip its original notices.
const reviewed = {
  'domutils@1.5.1': 'BSD-2-Clause',
  'progress@1.1.8': 'MIT',
  'humanize-number@0.0.2': 'MIT',
  'only@0.0.2': 'MIT',
}

function collect(dir) {
  if (!fs.existsSync(dir)) return
  for (const name of fs.readdirSync(dir).sort()) {
    const folder = path.join(dir, name)
    if (name.startsWith('.') || !fs.lstatSync(folder).isDirectory()) continue
    if (name.startsWith('@')) {
      collect(folder)
      continue
    }
    const manifest = path.join(folder, 'package.json')
    if (!fs.existsSync(manifest) || !fs.lstatSync(manifest).isFile()) continue
    const pkg = JSON.parse(fs.readFileSync(manifest, 'utf8'))
    const key = pkg.name + '@' + pkg.version
    const license = pkg.license || pkg.licenses || reviewed[key] || 'Review required'
    console.log('\n##', pkg.name, pkg.version, JSON.stringify(license))
    for (const file of fs.readdirSync(folder).sort()) {
      if (!/^(licen[cs]e|notice|copyright|copying)([.-].*)?$/i.test(file)) continue
      const source = path.join(folder, file)
      if (fs.lstatSync(source).isFile()) console.log(fs.readFileSync(source, 'utf8'))
    }
    if (key === 'only@0.0.2' || key === 'humanize-number@0.0.2') {
      const text = fs.readFileSync(path.join(folder, 'Readme.md'), 'utf8')
      const grant = text.split(/^## License\s*$/m)[1]
      if (!grant || !grant.includes('MIT')) throw new Error('Review ' + key)
      console.log(grant.trim())
      if (key === 'humanize-number@0.0.2') {
        console.log('component/humanize-number contributors, MIT')
        console.log(fs.readFileSync(path.join(__dirname, 'MIT-permission.txt'), 'utf8'))
      }
    }
    collect(path.join(folder, 'node_modules'))
  }
}
collect('node_modules')
