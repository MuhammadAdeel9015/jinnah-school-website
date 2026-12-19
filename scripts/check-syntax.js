'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const scanDirectories = ['api', 'scripts', 'tests'];
const files = [];

function collectJavaScript(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isDirectory()) collectJavaScript(absolutePath);
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(absolutePath);
  }
}

for (const directory of scanDirectories) {
  collectJavaScript(path.join(root, directory));
}

for (const file of files) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'inherit' });
}

console.log(`Syntax OK: ${files.length} JavaScript files checked.`);
