#!/usr/bin/env node
/**
 * Builds browser-facing assets for every course in resources/curricula/<id>/.
 * Each course keeps its source PDF, page PNG/WebP, audio and offline manifest
 * together so new grades never mix resources or offline-download sizes.
 *
 * Usage: node tools/build-web-assets.mjs [--quality 78] [--course <id>] [--force]
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const args=process.argv.slice(2);
const option=(name,fallback)=>{ const index=args.indexOf(name); return index===-1?fallback:args[index+1]; };
const quality=Number(option("--quality",78)), requestedCourse=option("--course",null), force=args.includes("--force");
if(!Number.isInteger(quality)||quality<1||quality>100) throw new Error("--quality must be an integer from 1 to 100");
const walk=(directory)=>existsSync(directory)?readdirSync(directory,{withFileTypes:true}).flatMap((entry)=>{ const path=join(directory,entry.name); return entry.isDirectory()?walk(path):[path]; }):[];
const include=(path)=>`./${relative(root,path).split("\\").join("/")}`;
const contentRoot=join(root,"content","curricula"), courseRoot=join(root,"resources","curricula"), brandRoot=join(root,"resources","brand");
const courses=walk(contentRoot).filter((path)=>path.endsWith("manifest.json")).map((manifestPath)=>({ ...JSON.parse(readFileSync(manifestPath,"utf8")), contentRoot:dirname(manifestPath) }));
const selected=courses.filter((course)=>!requestedCourse||course.id===requestedCourse);
if(!selected.length) throw new Error(requestedCourse?`Unknown course: ${requestedCourse}`:"No course manifests found");

let created=0, skipped=0;
for(const course of selected) {
  const pages=join(courseRoot,course.id,"pages");
  for(const source of walk(pages).filter((path)=>path.toLowerCase().endsWith(".png"))) {
    const output=source.replace(/\.png$/i,".webp");
    // Rebuild when the original page was changed after its WebP sibling. This
    // catches revised textbook images without requiring an easy-to-forget flag.
    if(existsSync(output)&&!force&&statSync(output).mtimeMs>=statSync(source).mtimeMs) { skipped+=1; continue; }
    mkdirSync(dirname(output),{recursive:true});
    execFileSync("cwebp",["-quiet","-q",String(quality),"-m","6",source,"-o",output],{stdio:"inherit"});
    created+=1;
  }
}

const commonAssets=["./","./index.html","./style.css","./main.js","./sw.js","./manifest.webmanifest"];
const recordingRegistry = join(root,"resources/shared/audio/words/recordings.js");
for(const course of selected) {
  const recordingContext = {window:{}};
  for (const dir of ["units", "practice/vocabulary"]) {
    for (const file of walk(join(course.contentRoot, dir)).filter(file => file.endsWith(".js"))) {
      runInNewContext(readFileSync(file, "utf8"), recordingContext);
    }
  }
  const videoReadings = join(courseRoot,course.id,"audio/video-readings.js");
  if (existsSync(videoReadings)) runInNewContext(readFileSync(videoReadings,"utf8"), recordingContext);
  runInNewContext(readFileSync(recordingRegistry,"utf8"), recordingContext);
  const usedRecordings = new Set();
  for (const data of Object.values(recordingContext.window)) {
    const words = Array.isArray(data) ? data : data.words || [];
    for (const item of words) {
      for (const path of recordingContext.window.recordedEnglishPaths(item.text, item.id, true) || []) {
        if (!existsSync(join(root, path))) throw new Error(`Missing vocabulary recording: ${path}`);
        usedRecordings.add(join(root, path));
      }
    }
    const items = [...words, ...(data.sentences || [])];
    for (const item of items) {
      for (const path of recordingContext.window.recordedEnglishPaths(item.text, item.id) || []) {
        usedRecordings.add(join(root, path));
      }
    }
  }
  const resourceRoot=join(courseRoot,course.id), pages=join(resourceRoot,"pages"), audio=join(resourceRoot,"audio"), videos=join(resourceRoot,"videos"), offline=join(resourceRoot,"offline-assets.js");
  const videoManifestAsset=include(join(videos,"manifest.js"));
  const assets=[...commonAssets,include(offline),videoManifestAsset];
  const audioContext = {window:{}};
  runInNewContext(readFileSync(join(audio,"manifest.js"),"utf8"), audioContext);
  const replacedClips = new Set();
  for (const [id, item] of Object.entries(audioContext.window.ENGLISH_AUDIO_ITEMS)) {
    const paths = recordingContext.window.recordedEnglishPaths(item.text, id);
    if (!paths) continue;
    for (const path of paths) {
      if (!existsSync(join(root,path))) throw new Error(`Missing shared recording: ${path}`);
    }
    replacedClips.add(join(audio, item.unit, "normal", id + ".m4a"));
  }
  // Keep video packs separate from the textbook pack. Each unit's keys match
  // the player URLs exactly, including revision queries.
  const videoManifest=readFileSync(join(videos,"manifest.js"),"utf8");
  const videoContext={window:{}};
  runInNewContext(videoManifest,videoContext,{filename:join(videos,"manifest.js")});
  const videoEntries=videoContext.window.ENGLISH_UNIT_VIDEOS||{};
  const videoPacks={};
  for(const [unitId,entries] of Object.entries(videoEntries)) {
    const videoAssets=[...new Set(entries.map((entry)=>entry.src))];
    for(const asset of videoAssets) {
      const path=asset?.split("?")[0];
      if(!path?.startsWith(include(videos)+"/")||!/(?:\.mp4|\.webm|\.m4v)$/i.test(path)||!existsSync(join(root,path.slice(2)))) throw new Error(`Missing course video: ${asset}`);
    }
    const sizes=Object.fromEntries(videoAssets.map((asset)=>[asset,statSync(join(root,asset.split("?")[0].slice(2))).size]));
    const hashes=Object.fromEntries(videoAssets.map((asset)=>[asset,createHash("sha256").update(readFileSync(join(root,asset.split("?")[0].slice(2)))).digest("hex")]));
    videoPacks[unitId]={assets:videoAssets,sizes,hashes,bytes:Object.values(sizes).reduce((sum,size)=>sum+size,0),version:createHash("sha256").update(JSON.stringify(hashes)).digest("hex").slice(0,12)};
  }
  for(const directory of [course.contentRoot,audio,pages,brandRoot,join(root,"resources","shared","audio")]) for(const file of walk(directory)) {
    if (replacedClips.has(file)) continue;
    if (file.startsWith(join(audio,"video-readings") + "/") && !usedRecordings.has(file)) continue;
    if (file.startsWith(dirname(recordingRegistry) + "/") && !usedRecordings.has(file) && file !== recordingRegistry) continue;
    if(file.startsWith(audio+"/")&&file.includes("/slow/")) continue;
    if(file.endsWith(".png")&&file.startsWith(pages)) continue;
    if(/\.(?:js|webp|m4a|png|svg)$/i.test(file)) assets.push(include(file));
  }
  const unique=[...new Set(assets)].sort();
  const assetFile=(asset)=>join(root,(asset==="./"?"./index.html":asset.split("?")[0]).slice(2));
  const sizes=Object.fromEntries(unique.map((asset)=>{ const file=assetFile(asset); return [asset,existsSync(file)&&statSync(file).isFile()?statSync(file).size:0]; }));
  const totalBytes=Object.values(sizes).reduce((total,size)=>total+size,0);
  // Hash actual publishable bytes, not just paths or sizes: a same-size audio
  // replacement or revised WebP must still offer an offline refresh. Exclude
  // the generated manifest itself to avoid a self-referential hash cycle.
  const hashes=Object.fromEntries(unique.filter((asset)=>asset!==include(offline)).map((asset)=>[asset,createHash("sha256").update(readFileSync(assetFile(asset))).digest("hex")]));
  // Updating only a video or its URL must not trigger a textbook redownload.
  const version=createHash("sha256").update(JSON.stringify(Object.fromEntries(Object.entries(hashes).filter(([asset])=>asset!==videoManifestAsset)))).digest("hex").slice(0,12);
  const pack={courseId:course.id,version,bytes:totalBytes,sizes,hashes,assets:unique,videoPacks};
  writeFileSync(offline,`// Generated by tools/build-web-assets.mjs\nwindow.ENGLISH_OFFLINE_COURSES ||= {};\nwindow.ENGLISH_OFFLINE_COURSES[${JSON.stringify(course.id)}]=${JSON.stringify(pack)};\nwindow.ENGLISH_OFFLINE_COURSE_ID=${JSON.stringify(course.id)};\n`,"utf8");
  console.log(`${course.id}: offline bundle ${unique.length} files, ${(totalBytes/1024/1024).toFixed(1)} MB.`);
}
console.log(`WebP build complete: ${created} created, ${skipped} already present.`);
