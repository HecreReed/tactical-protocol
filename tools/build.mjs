import {build} from 'esbuild';
import {readFile,writeFile,rm,mkdir} from 'node:fs/promises';
import {relative} from 'node:path';

const index=await readFile('index.html','utf8');
const result=await build({
  entryPoints:['src/main.js'],outdir:'dist',entryNames:'game-[hash]',
  bundle:true,minify:true,format:'esm',target:'es2021',external:['three'],write:false,
});
const file=result.outputFiles[0],path='./'+relative(process.cwd(),file.path).replaceAll('\\','/');
const pattern=/<script type="importmap">([\s\S]*?)<\/script>/;
const mapping=JSON.parse(index.match(pattern)[1]);
const old=mapping.imports['tactical-protocol'];
mapping.imports['tactical-protocol']=path;
const html=index.replace(pattern,'<script type="importmap">\n'+JSON.stringify(mapping,null,2)+'\n</script>');
await mkdir("dist",{recursive:true});
await writeFile(file.path,file.contents);
if(html!==index)await writeFile('index.html',html);
if(old!==path && /^\.\/dist\/game-[A-Z0-9]{8}\.js$/.test(old))await rm(old,{force:true});
console.log(path,Math.ceil(file.contents.length/1024)+' KiB');
