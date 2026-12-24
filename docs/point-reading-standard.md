# 课本点读实现规范

本规范适用于深圳沪教版二年级英语项目的所有单元与“其他”内容。新增单元必须遵循它，以保持点读圈选、翻页和朗读体验一致。

## 页面与内容

- 每套课程的源图、发布图、音频和 PDF 都置于 `resources/curricula/<课程ID>/`。单元数据中的页面路径保留该课程 `pages/` 内的 PNG 名称，便于与 OCR 原图一一对应；网页运行时会统一转换并请求同名 WebP。原始 PDF 与 PNG 均按当前项目要求提交，用于校对与后续再处理。
- 每个单元提供一个浏览器安全的 `units/unit-N.js`，以经典 `<script>` 加载，保证用户直接以 `file://` 打开页面也可用。
- 单元对象包含 `words`、`sentences` 和 `pages`。每个可点读文本必须拥有稳定的唯一 ID，例如 `u03-line-01`。
- 页面条目使用 `{ label, image, hotspots }`；`hotspots` 项的格式为 `[id, left, top, width, height]`，所有数值均为页面百分比，且坐标是 **OCR 原始紧贴文本框**。

## 紫色热区

1. 先对导出的页面运行本地 Apple Vision OCR：

   ```bash
   swift tools/extract-text-boxes.swift resources/curricula/<课程ID>/pages/unit-3-page-18.png | sort
   ```

2. Vision 结果的坐标原点在左下角，转换为网页坐标时：

   ```text
   left = x * 100
   top = (1 - y - height) * 100
   width = width * 100
   height = height * 100
   ```

3. 不要在单元数据中手动加点击留白。`main.js` 的 `expandedHotspot()` 是唯一的通用留白入口，自动将原始框扩展为：

   - 左右：各为原框宽度的 10%
   - 上下：各为原框高度的 5%
   - 页面边界：自动截断，绝不越出页面

4. 热区按钮必须保持空白，不得重复展示英文文本；使用 `aria-label` 提供无障碍朗读说明。
5. 新增或校准坐标后，须在桌面与手机宽度检查紫圈是否覆盖完整英文且不误碰邻近文本。

## 发音

点读、单词学习和听写通过 `play()` 共用录音。先匹配本册视频原声，再查已有公开真人录音，最后使用本册预生成的合成音。条目没有可用文件时才使用浏览器英文 TTS。已登记的文件播放失败时提示重试，方便发现缺文件或缓存问题。慢速沿用同一文件，以 0.5 倍播放并保持音调。

### 按教材页码提取单元视频原声

1. 从单元数据和词表列出教材**印刷页码**、热区或词卡 ID、完整英文。OCR 把一句拆成多行时，先对照页图还原整句。例如第 48 页的 `Yi shoots down nine of the suns.` 跨两行，两处热区都应读完整的一句。
2. 用本册 `videos/` 下的发布版 MP4 定位台词。可先用 FFmpeg 导出单声道 16 kHz 音轨，以 Whisper 的词级时间戳查找候选，再用静音检测查看相邻停顿。紧邻的台词可用 PocketSphinx 强制对齐已核对的原文。识别时间戳只用于定位，尤其要复核人名、复数词尾和有背景音乐的段落。
3. 对照原视频试听候选片段和前后一句。起点放在第一个音之前，终点留足最后一个词的尾音，保留句内停顿。词组优先截完整的连续朗读。单词优先选单独示范的那一次。无法确认边界或视频跳读时，把条目记入 `audio/video-readings/pending.tsv`，再按下节补缺。
4. 编辑本册 `audio/video-readings/index.json`。每个单元记录 `unit`、`video`、源视频 `sha256` 和 `clips`。每段记录 `pages`、`text`、以秒计的 `start` 和 `end`，以及共用此段的 `ids`。可复用的完整词或词组另填小写 `term`。从项目根目录运行以下命令，替换实际课程 ID：

   ```bash
   course_id=shenzhen-hj-2025-grade-2-semester-1
   node tools/extract-video-readings.mjs "$course_id"
   node tools/build-web-assets.mjs --course "$course_id"
   ```

5. 第一条命令按索引切出 `audio/video-readings/unit-N/*.m4a` 并生成 `audio/video-readings.js`。新册在 HTML 中先加载本册索引，再加载共享录音脚本。视频哈希改变时，重新核对受影响单元的切点后再构建。第二条命令更新本册基础离线包。下载基础包后断网刷新，分别从热区、词卡和听写播放同一条目，检查整句首尾、词组连读和慢速效果；视频包继续按单元单独下载。

### 用公开真人录音补缺

- 先查 `resources/shared/audio/words/recordings.js` 和音源目录。同一词形已有合适录音时直接复用。新增时，可从英文维基词典词条的 Pronunciation 栏进入 Wikimedia Commons 文件页，也可在 Commons 按准确拼写搜索音频。优先找同一朗读者的美式录音，例如 Dvortygirl，并核对实际发音、词形、口音、作者和许可。[现有 Commons 来源记录](../resources/shared/audio/words/en-us/commons/CREDITS.md)
- Commons 缺词时，可用其他已有公开录音。例如从 LibriVox 原文定位含目标词的句子，再到对应章节核对并截取完整词。将选定录音转为单声道 AAC/M4A，放入相应语言及音源目录；在同目录 `CREDITS.md` 记录来源链接、朗读者、许可，节选另记章节和起止时间。将词形和路径登记到共享脚本，再重建离线清单。[现有 LibriVox 节选记录](../resources/shared/audio/words/en-us/librivox/CREDITS.md)
- 缺少词组整段原声时，词汇练习可按顺序播放各组成词的真人录音。每个词须保留教材中的词形，例如 `lanterns` 要有复数尾音。句子、对话和指令只用完整连续录音。

### 合成音兜底

真人来源缺失时，沿用本册 `audio/<单元>/normal/<内容ID>.m4a`。需要补文件时，用 `tools/generate-course-audio.mjs` 按内容 ID 生成正常速度 150 的音频，并刷新 `audio/manifest.js`。听力顺序沿用该清单的 `ENGLISH_LISTENING_TRACKS`。浏览器 TTS 用于没有静态音频映射的条目。新册参数和单条重建命令见[开发指南](./development-guide.md)。

## 页签与单元切换

- 页签选中后必须调用 `scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" })`，使完整页签进入横向可视区。
- 底部单元选择由课程目录的可用对象自动生成；新增单元须在 `index.html` 中先加载其静态 JS，再加入 `units`。
- PDF 第 49 页及之后统一归入 `other`，并以“其他”显示在 Unit 6 的右侧。

## 验证

每次提交前运行：

```bash
node --check main.js
node --check content/curricula/shenzhen-hj-2025/grade-2/semester-1/units/unit-N.js
git diff --check
```
