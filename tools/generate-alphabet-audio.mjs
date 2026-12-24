// Build the shared spelling clips from the ordinary male A–Z recording.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdirSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const master = fileURLToPath(new URL('./sources/dersuperanton-alphabet/434730.mp3', import.meta.url));
const output = new URL('../resources/shared/audio/alphabet/', import.meta.url);
const sourcePage = 'https://freesound.org/people/dersuperanton/sounds/434730/';
if (createHash('sha256').update(readFileSync(master)).digest('hex') !== '1513a493288463f93d24bbf1c995c05ea744d5ccc75f5665d185be0b23d3c374') {
  throw new Error('Recording changed. Check the A–Z boundaries before building.');
}

// Seconds in the master, including a short margin around each utterance.
const clips = {
  a:[0,.53], b:[1.19,1.80], c:[2.29,3.08], d:[3.70,4.38],
  e:[5.10,5.80], f:[6.41,7.03], g:[7.74,8.38], h:[9.21,9.95],
  i:[10.51,11.15], j:[11.79,12.43], k:[13.12,13.83], l:[14.59,15.25],
  m:[16.04,16.61], n:[17.52,18.20], o:[18.89,19.52], p:[20.54,21.14],
  q:[22.00,22.69], r:[23.60,24.26], s:[25.00,25.69], t:[26.62,27.23],
  u:[27.95,28.64], v:[29.52,30.19], w:[30.99,31.74], x:[32.52,33.26],
  y:[33.94,34.69], z:[35.30,36.02]
};
mkdirSync(output, {recursive:true});
for (const [letter, [start, end]] of Object.entries(clips)) {
  const target = fileURLToPath(new URL(`${letter}-v6.m4a`, output));
  execFileSync('ffmpeg', ['-v','error','-y','-i',master,'-ss',String(start),
    '-t',(end-start).toFixed(2),'-map_metadata','-1','-ac','1','-c:a','aac',
    '-b:a','64k','-movflags','+faststart','-metadata','artist=dersuperanton',
    '-metadata','album=Alphabet Letters ABC Male',
    '-metadata',`comment=${sourcePage} — CC BY 4.0 https://creativecommons.org/licenses/by/4.0/ — excerpt converted to mono AAC.`,
    target]);
}
console.log('Built 26 recorded letter names.');
