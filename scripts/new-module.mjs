// node scripts/new-module.mjs <name>: a copy of modules/helloworld with its own name and id.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const name = process.argv[2] ?? '';
if (!/^[a-z][a-z0-9-]*$/.test(name)) throw Error('Give a name: small letters, digits and -');
const modules = resolve(import.meta.dirname, '../modules'), to = join(modules, name);
if (existsSync(to)) throw Error(`${to} exists`);
cpSync(join(modules, 'helloworld'), to, { recursive: true });
const file = join(to, 'plugin.cpp'), title = name[0].toUpperCase() + name.slice(1);
writeFileSync(file, readFileSync(file, 'utf8').replaceAll('com.example.helloworld', `com.example.${name}`).replaceAll('"Hello World"', `"${title}"`).replaceAll('HelloWorld', title.replaceAll('-', '_')));
console.log(`${to}\nChange the id and vendor in plugin.cpp, then: npm run build ${name}`);
