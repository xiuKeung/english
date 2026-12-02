// Shared letter names for spelling playback. Run on macOS; requires ffmpeg.
import {execFileSync} from 'node:child_process';
import {mkdirSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const root=new URL('../resources/shared/audio/alphabet/',import.meta.url);
mkdirSync(root,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'english-alphabet-'));
// Explicit spoken names prevent the voice from adding “capital”/“lowercase”,
// or interpreting single letters such as a/i as ordinary words.
const names=['ay','bee','see','dee','ee','eff','jee','aitch','eye','jay','kay','ell','em','en','oh','pee','cue','ar','ess','tee','you','vee','double you','ex','why','zee'];
// These spellings differ from the system's literal letter names. Use the
// letter mode directly, without adding “capital” or “lowercase”.
const literalNames=Object.fromEntries([..."aegmw"].map((letter)=>[letter,`[[char LTRL]]${letter}`]));
try {
  for(const letter of 'abcdefghijklmnopqrstuvwxyz') {
    const output=new URL(`${letter}-v${literalNames[letter]?3:2}.m4a`,root);
    if(existsSync(output)&&!process.argv.includes('--force'))continue;
    const source=join(temp,`${letter}.aiff`);
    execFileSync('say',['-v','Eddy (英语（美国）)','-r','150','-o',source,'--',literalNames[letter]||names[letter.charCodeAt(0)-97]]);
    execFileSync('ffmpeg',['-loglevel','error','-y','-i',source,'-c:a','aac','-b:a','64k',output.pathname]);
  }
} finally {
  rmSync(temp,{recursive:true,force:true});
}
console.log('Shared alphabet audio ready (26 letter names).');
