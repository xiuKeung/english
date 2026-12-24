# 英语课本点读网站：开发交接总指南

> 本文是当前实现的权威说明。任何新 AI 接手、增加一个单元、一个学期或一个新年级前，都应先阅读本文和 `docs/README.md`。

## 1. 项目目标与当前交付状态

这是一个纯静态、面向家庭使用的英语课本点读 PWA。孩子可在教材图上直接点英文，播放对应的教材原声或后备英语录音；还可进入单词学习、词义选择与听写练习。网站部署到 GitHub Pages，不需要后端、数据库或运行时 API。

当前已交付课程是：`shenzhen-hj-2025 / grade-2 / semester-1`（深圳沪教版二年级上册）。其中 Unit 1–6 和“其他”均可点读；PDF 第 49 页及之后归入“其他”。“其他”中的 Word list 支持单词学习和练习。

## 2. 运行与发布

```bash
cd /Users/xiaoqiang.zhangxq/Documents/Codex/english
zsh start.sh
```

打开 `http://127.0.0.1:4173/` 进行本地验证。所有路径必须保持相对路径，便于 GitHub Pages 部署和直接打开 `index.html`。

提交后将 `main` 推送到 `origin`；仓库的 Pages 地址是 `https://xiukeung.github.io/english/`。若 `git push` 报无用户名/设备未配置，先由用户在本机完成 GitHub 登录或配置 token，不能绕过认证。

## 3. 目录与职责

```text
index.html                         静态入口；显式加载课程 JS、音频清单和主程序
main.js                            播放、点读、练习、状态恢复、离线下载、所有课程注册
style.css                          页面视觉、热区、移动端布局
sw.js                              Service Worker：应用壳与离线缓存策略
content/curricula/<版本>/grade-<N>/semester-<N>/
  manifest.json                    课程元数据、PDF 页到单元的映射
  units/unit-1.js … unit-6.js      浏览器可直接加载的单元对象
  units/other.js                   PDF 第 49 页以后的“其他”对象
  practice/vocabulary/*.md|*.js    单词学习/听写的人工源表与浏览器数据
resources/curricula/<课程ID>/source/textbook.pdf         原始教材 PDF（保留并提交）
resources/curricula/<课程ID>/pages/*.png              原始页图：OCR、热区校正、重新压缩的来源（保留并提交）
resources/curricula/<课程ID>/pages/*.webp             发布页图；网页实际请求的图片
resources/curricula/<课程ID>/audio/<单元>/normal/*.m4a
                                    点读、单词学习、听力复用的音频
resources/curricula/<课程ID>/audio/manifest.js 自动生成的“内容 ID → 有效音频”索引
resources/curricula/<课程ID>/videos/manifest.js 各单元视频清单；同目录只放适合网页播放的 MP4
resources/curricula/<课程ID>/offline-assets.js        自动生成的离线资源、总字节数与版本号
resources/brand/listen-speak-read-512.png             全站“听、说、读”主题图（Banner）
resources/brand/listen-speak-read-180.png             iOS 主屏幕图标
resources/brand/listen-speak-read-any-192|512-v4.png  浏览器 Tab 与普通 PWA 图标
resources/brand/listen-speak-read-maskable-192|512-v4.png  Android 自适应图标与开屏图标
tools/build-pwa-icons.py                              由同一主题图生成四种 PWA 图标
tools/                             资源渲染、OCR、音频、WebP 构建脚本
docs/                              本指南及专题规范
```

### 品牌图标约定

- 所有全站视觉标识只放在 `resources/brand/`，目前唯一主题是 `listen-speak-read`：小朋友戴耳机读英语书，表达“听、说、读”。
- `-512.png` 用于 Banner，`-180.png` 用于 iOS 添加到主屏幕。Android 和浏览器 Tab 使用 `tools/build-pwa-icons.py` 从同一张 512 图生成的四张版本化 PNG；重新生成需要 Pillow。
- Manifest 分别登记 `purpose: "any"` 与 `purpose: "maskable"` 的 192、512 图标。两类图标的主体位置和比例相同，人物、书和字母气泡位于中心半径为宽度 40% 的安全圆内。
- 普通 `any` 图标外围透明；`maskable` 图标必须完全不透明，外围 RGB 与 Manifest 的 `background_color` `#8b3fc5` 完全一致。页面工具栏的 `theme_color` 仍沿用页面浅色背景。iOS 继续使用原有不透明 180 图标，由系统套用圆角。
- 更新 Android 图标时，修改生成脚本的版本号，运行脚本，更新 Manifest、HTML、Service Worker 的图标路径和缓存版本，运行 `node tools/build-web-assets.mjs --course <课程ID>` 重建离线清单。部署后删除旧主屏幕入口，再从 Android 浏览器重新安装，并检查冷启动、热启动。若仍有二次放大，核实安装浏览器或容器的启动动画行为。
- 不要重新创建或引用 `resources/icons/`：该旧目录已退役，避免出现两套不一致的应用图标。

### 文档如何使用

- `docs/point-reading-standard.md`：改热区、生成点读音频、调整页签时必读。
- `docs/asset-and-offline-workflow.md`：新增/替换页图、音频或离线内容时必读。
- `resources/curricula/<课程ID>/videos/README.md`：接入单元视频时参考；视频初次按需播放，按单元独立下载，不进入教材离线包。
- `docs/architecture.md`：需要扩展录音、发音识别、数据模型时参考。
- `docs/archive/NEXT_AI_CMD.md`：历史快照，内容停留在早期 Unit 1 阶段，不能据此改当前项目。
- `content/.../practice/README.md`：新增词表、听写或拼写素材时参考。

## 4. 关键实现规则（不可破坏）

1. **课程数据必须作为经典脚本预加载。** `index.html` 通过 `<script defer>` 依次加载各 `unit-N.js`、`other.js`、词表 JS、音频和视频 `manifest.js`，再加载 `main.js`。不要将首屏必需数据改成 `fetch()`，否则直接以 `file://` 打开时会失败。
   右上角册别选择器列出小学一年级至六年级的上、下册；当前只有二年级上册有课程内容。未录入的册显示空状态，不复用二年级教材，也不提供离线按钮。选中的课程 ID 存在 `little-ear:last-course`，刷新后恢复；接入新册时需在 `main.js` 的 `courseCatalog` 标为可用，并加载对应课程数据与资源，不能只启用选项。
2. **源数据路径仍写 PNG，渲染时统一转 WebP。** `main.js` 的 `optimizedPageImage()` 负责转换。这样热区数据与 OCR 源图同名，网页却不下载大 PNG。
3. **每一个可播放英语片段有稳定唯一 ID。** 例如 `u03-p17-03`。热点、音频、词汇练习和听力队列只通过 ID 关联，不能靠显示文本或文件名猜测。
4. **热区存原始紧贴文字的 OCR 百分比框。** 留白只由 `expandedHotspot()` 统一处理：左右各扩原框宽度 10%，上下各扩高度 5%，并裁在页面内。热区按钮保持空白，以 `aria-label` 提供文本。
5. **正常路径必须播放预生成 `.m4a`。** 只有音频清单不存在对应条目时才使用浏览器语音兜底；已有录音播放失败时应明确提示并允许重试，不得因浏览器播放限制、离线分段读取失败或旧请求被取消而悄悄改用 TTS。安卓可能发起音频 Range 请求，`sw.js` 必须从完整离线 m4a 构造 206 响应；视频初次按需联网，单独下载后可离线播放。
   首次播放失败会从专用离线缓存（其次为运行时缓存）读取完整文件，转换为 Blob 自动重试一次；仍失败才提示再次点击。确认完整缓存缺失时提示联网补下载，并解除“已离线”标记以允许增量补齐。切换播放和完成播放时释放 Blob URL，异步重试必须核对当前播放器，防止旧请求串音。
   点读和词汇练习共用同一录音选择逻辑，慢速开关通过保持音调的 `playbackRate=0.5` 放慢，正常为 1。不生成或保留单独的慢速文件。切换开关会立即更新正在播放的音频；“听拼写”为普通 0.8、慢速 0.6。
6. **点读、单词学习和听写优先复用本册单元视频原声。** 在本册 `audio/video-readings/index.json` 按来源单元登记视频文件、SHA-256、教材印刷页码、条目 ID 和秒级起止时间。多个热区属于同一句时共用完整句子。词组优先截取连续朗读。对齐先核对整句文字，再检查首尾和相邻台词，保留词尾及自然停顿。视频未朗读的纸面指令、例词和无法确认的条目记在同目录 `pending.tsv`，继续使用已有音源。
   运行 `node tools/extract-video-readings.mjs <课程ID>` 生成按单元存放的 M4A 和本册 `audio/video-readings.js`，在 HTML 中先于共享录音脚本加载。视频替换后需要重新核对切点并更新源文件哈希。运行 `node tools/build-web-assets.mjs --course <课程ID>` 更新基础离线包。安装过的设备可增量更新，MP4 仍由各单元独立缓存。
   没有视频整词录音时，词汇可使用共享词库。缺少整段词组录音时允许逐个播放词组中的完整单词。句子只用连续录音。外部录音来源与授权见各音源目录的 CREDITS.md。
   “听拼写”全册共用 `resources/shared/audio/alphabet/{a..z}-v6.m4a`。录音为 dersuperanton 的 [Alphabet Letters ABC Male](https://freesound.org/people/dersuperanton/sounds/434730/)，授权为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。源文件在 `tools/sources/dersuperanton-alphabet/434730.mp3`。运行 `node tools/generate-alphabet-audio.mjs` 按字母切分并转为单声道 AAC，每段包含作者、来源和授权。离线包只收录发布用的 M4A。
7. **不要首屏预下载整册。** 当前页优先，前后页空闲时预热；完整课程由家长主动点击“离线下载”。
8. **记住学习位置。** 单元、课本页、点读/单词视图和练习类型均使用 `localStorage` 恢复；改动渲染逻辑时不得清除这些键。

## 5. 新增一个完整年级/学期的交付流程

以下以 `<课程 ID>` 表示如 `shenzhen-hj-2026-grade-3-semester-1` 的新课程；不要把新课程资源混进现有二年级目录。

### A. 建课程骨架和源资料

1. 建立 `resources/curricula/<课程ID>/source/`，将原始 PDF 命名为 `textbook.pdf` 后放入并提交。
2. 新建 `content/curricula/<地区-版本-年份>/grade-<年级>/semester-<学期>/`；复制并改写 `manifest.json`，记录出版信息、页数、每个单元对应的 **PDF 页码**。
3. 从 PDF 导出每一页为命名稳定的 PNG，放入 `resources/curricula/<课程ID>/pages/`。建议格式为 `<课程短名>-page-<教材页>.png`，避免与其他年级同名冲突。保留 PNG；不要手工裁掉页底，因为这会改变热区坐标。
4. 使用 `tools/render-pdf-pages.swift`（或同等无损导出）生成页图，并用 `file`/图片预览确认页图方向与 PDF 一致。例如：

   ```bash
   swift tools/render-pdf-pages.swift resources/curricula/<课程ID>/source/textbook.pdf 1 60 resources/curricula/<课程ID>/pages
   ```

### B. 建单元点读数据

1. 对每张 PNG 运行本地 Apple Vision OCR：

   ```bash
   swift tools/extract-text-boxes.swift resources/curricula/<课程ID>/pages/<页图>.png | sort
   ```

2. 建 `units/unit-N.js`（或 `other.js`）。对象至少包括：

   ```js
   window.ENGLISH_UNIT_N = {
     id: "unit-N", title: "中文单元标题", englishTitle: "English title",
     sourcePages: [/* PDF 页码 */],
     words: [{ id: "uNN-word-01", text: "...", meaning: "..." }],
     sentences: [{ id: "uNN-p12-01", text: "...", meaning: "" }],
     pages: [{ label: "第 12 页", image: "./resources/curricula/<课程ID>/pages/<页图>.png", hotspots: [["uNN-p12-01", left, top, width, height]] }]
   };
   ```

3. 热区坐标采用百分比；Vision 坐标的原点在左下，换算为网页坐标：

   ```text
   left = x * 100
   top = (1 - y - height) * 100
   width = width * 100
   height = height * 100
   ```

4. 仅录入有意义的英文：单词、句子、对话、指令、标题、自然拼读内容等。剔除中文、二维码/扫描杂讯和明显 OCR 乱码；OCR 漏词（特别是 Word list）用教材人工补齐并手工校准框。
5. 在桌面和窄屏手机检查全部紫圈，尤其是首/尾字母、页边、相邻行与 Word list。详细标准见 `point-reading-standard.md`。

### C. 建词汇练习资料

1. 在新课程的 `practice/vocabulary/` 中建立 `word-list-N.md`：保留教材英文、中文、所属单元和教材页码，供人工核对、听写与拼写使用。
2. 建同名浏览器数据 JS（当前模式参见 `word-list-1.js`），每条保留稳定 `id`、`text`、`meaning`、`unit`、`sourcePage`。
3. 仅从教材已有单词抽取练习条目；这样单词学习可复用点读音频。

### D. 生成并核对音频

1. 先确保所有 `unit-N.js` 都能被加载、每条英文文本无乱码。
2. 先按[点读发音规范](./point-reading-standard.md#发音)定位视频台词、核对完整句、切片并复用。缺项查 Wikimedia Commons 等公开真人来源。以下命令用于需要整册生成静态合成后备音频的情形：

   ```bash
   node tools/generate-course-audio.mjs --all --course <课程ID> --units-root content/curricula/<地区-版本-年份>/grade-<年级>/semester-<学期>/units --normal-rate 150 --prune
   ```

   该脚本使用 macOS `say` 的 `Eddy (英语（美国）)` 音色，以 150 的语速生成 AAC/m4a。慢速由前端 0.5 倍播放实现；`--slow-rate` 参数已停用，新课本只需生成一套音频。
3. 只修一条时使用：

   ```bash
   node tools/generate-course-audio.mjs --unit unit-3 --course <课程ID> --units-root content/curricula/<地区-版本-年份>/grade-<年级>/semester-<学期>/units --id u03-p17-03 --force
   ```

4. 检查 `resources/curricula/<课程ID>/audio/manifest.js` 中存在该 ID，且网页 Network 面板不会出现 `.m4a` 404。听力顺序读取 `ENGLISH_LISTENING_TRACKS`，不可自行按文件名排序。

> `generate-course-audio.mjs` 已支持 `--course` 和 `--units-root`，新增课程必须传入这两个参数，避免写入错误课程目录。当前 `main.js` 的课程加载清单仍以二年级上册为主；新增课程时需把它改为由课程选择器驱动。

### D2. 接入单元视频（有视频时）

1. 在 `resources/curricula/<课程ID>/videos/` 建立 `manifest.js`。没有视频的单元不需要条目；没有任何视频时仍建立空清单 `window.ENGLISH_UNIT_VIDEOS = {};`，供页面和离线构建加载。单元键使用 `unit-1` 至 `unit-6`，另有需要时用 `other`。
2. 原始视频先备份到项目外的教材资料目录。检查编码：`ffprobe -v error -show_entries stream=codec_name,codec_type -of compact=p=0:nk=1 <原视频>`。网页资源推荐 MP4 + H.264 视频 + AAC 音频。HEVC 源视频先用 `ffmpeg` 转码；H.264/AAC 原视频可直接复制并命名为 `unitN-web.mp4`。项目 `videos/` 仅保留发布版，不放原始大文件。
3. 转码示例（视源视频尺寸和清晰度调整 `scale` 与 `crf`，完成后检查画面文字是否清晰）：

   ```bash
   ffmpeg -i input.mp4 -vf scale=720:-2 -c:v libx264 -preset veryfast -crf 25 -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart unitN-web.mp4
   ```

4. 在视频清单中按单元登记网页文件路径；路径相对 `index.html`，必须指向实际存在的文件。更新已有视频时，在路径后加该文件 SHA-256 的前 8 位作为 `?v=` 查询参数，让浏览器重新下载新版本：

   ```js
   window.ENGLISH_UNIT_VIDEOS = {
     "unit-1": [{ title: "第一单元视频", src: "./resources/curricula/<课程ID>/videos/unit1-web.mp4" }]
   };
   ```

   同一单元可有多条视频，也可给条目增加 `poster` 封面路径。网页的“视频”模式随底部单元切换而更新，使用浏览器原生播放控件；倍速选项以设备浏览器的菜单为准。切换单元或离开视频模式时应暂停旧视频。
5. `index.html` 必须在 `main.js` 之前加载当前课程的 `videos/manifest.js`；新增课程时需连同单元和音频数据一起切换视频清单。`build-web-assets.mjs` 根据清单按单元生成独立视频包，不把 MP4 加入教材包；“单元视频”右侧按钮只下载当前单元。`sw.js` 在线时按需获取，离线时从已缓存的完整 MP4 响应 Range 请求。发布后逐个单元检查在线和离线播放、拖动进度条、没有 404，手机端检查画面和原生倍速菜单。

### E. 生成发布图和离线资源

在所有页图、课程 JS 与音频最终确定后执行：

```bash
node tools/build-web-assets.mjs --quality 78
```

它会递归扫描每个 `resources/curricula/<课程ID>/pages/` 的 PNG，创建同名 WebP，并生成各课程自己的 `resources/curricula/<课程ID>/offline-assets.js`。该文件登记教材包（课程 JS、WebP、m4a、全站品牌图标与应用壳）及每单元独立视频包；顶部“离线下载”只使用教材包计算进度和版本。不能手改此文件。仅重建一套课程时可附加 `--course <课程ID>`。

如文字质量不足可用：

```bash
node tools/build-web-assets.mjs --quality 82 --force
```

每次新增或删除某课程的 `.js`、`.webp`、`.m4a`、清单中引用的 `.mp4`，或替换 `resources/brand/` 内的品牌图标后，都必须重新执行该命令并提交各课程新的 `offline-assets.js`，否则在线可用的内容不会完整离线化。

教材包和各单元视频包分别基于文件内容哈希生成版本号：更新某段视频不会提示重下教材包。替换原始 PNG 后，构建工具会自动重建比 PNG 更旧的同名 WebP；只改 PNG/PDF 本身不会进入离线包，必须运行构建命令。

### F. 接入前端并发布

1. 在 `index.html` 中按依赖顺序加入新课程的单元 JS、词表 JS、音频清单和视频清单；必须在 `main.js` 之前。
2. 顶部选择器已列出小学各年级上下册；新课程资料齐备后，将对应 `courseCatalog` 条目标记为可用，并使 `main.js` 按选择课程初始化：课程对象、`audioRoot`、词表、视频清单、单元标签均不可继续硬编码为二年级上册。离线模块按选择器的课程 ID 加载该册 `offline-assets.js`，在 `ENGLISH_OFFLINE_COURSES` 中读取各册独立的教材包和视频包；新增课程时须一并生成该文件。
3. 确保底部显示 Unit 1–6 与“其他”；“其他”总在 Unit 6 右侧。选中单元或页签时，当前项及相邻项应完整滚入横向可视区。
4. 更新 Service Worker 缓存版本（当应用壳策略变化时）并验证安装后刷新能获得新版本。
5. 提交 PNG、WebP、PDF、数据 JS、m4a、视频发布版 MP4、各 manifest 与离线清单，一并推送；原始视频备份不放进项目资源目录。

## 6. 离线下载如何工作

1. 当前选择册的 `resources/curricula/<课程ID>/offline-assets.js` 由构建脚本写入教材包与各单元视频包的文件列表、总字节和版本 hash。切换册时读取对应课程 ID 的清单；两册下载状态独立，切回旧册不用重下。
2. 页面加载后，`setupOfflineDownload()` 显示“离线下载 <大小>”。用户点击后以四个并发请求下载并写入 Cache Storage 的 `little-ear-offline`。下载开始即记录该资源版本；若中途刷新或关闭页面，下次打开会显示“继续离线下载”，扫描该缓存并只补下载缺失文件。
3. `sw.js` 保留该离线缓存，并在离线时从缓存响应；应用 HTML/CSS/JS 则优先联网获取，以便修复能及时到达。
4. 每次正常联网打开时，课程数据和离线清单网络优先；教材内容变化才更新教材包版本，视频变化只更新相应单元视频包版本。图片、音频和已经缓存的同版本视频在此之前继续可用。
5. 构建脚本输出每个包的 SHA-256 指纹。点击更新后扫描并核对离线缓存，仅下载新增、内容变化或缺失的文件；下载结果也校验指纹，避免旧缓存或部署中途版本不一致被标为完成。清单自身不参与自身哈希。Service Worker 的图片、音频和视频优先读取专用离线缓存；视频 Range 请求从完整 MP4 切片响应。中断时已完整下载的文件继续复用，未完成的单个视频需重下。

离线功能依赖 Service Worker/Cache Storage，必须用 `https://` 的 GitHub Pages 或 localhost 验证；`file://` 仅用于检查页面基本渲染，不能作为离线 PWA 验收环境。

## 7. 最低验收清单

```bash
node --check main.js
node --check tools/build-web-assets.mjs
node --check content/curricula/<...>/units/unit-N.js
git diff --check
```

另外必须人工验证：

- 每页 WebP 存在，且每个课程数据所引用的 PNG 都有同名 WebP。
- 每个热点 ID 都能在 `words` 或 `sentences` 中找到，点击后优先播放正确 m4a；不存在 404。
- 正常/慢速切换都有效；单词学习复用课本音频。
- “学习 → 开始记忆训练”每轮最多选 3 项，优先未独立拼对的词。新词先看完整拼写并听读，再用“试试补字母”练习：每个单词各随机遮住一个字母，按从左到右的顺序补回，再用乱序字母块拼词。已经独立拼对过的词直接进入本轮最后的 26 键听写。短语自动保留空格和标点，只输入字母。
- 拼图完成记录为引导拼对。听写错误时保留对上的字母，让孩子补回缺口，在其余待听写词之后重试，直到独立拼对。记录沿用 `words[id].memory`，记录引导拼对、独立拼对及错误次数；已独立拼对的词按上次成功时间从早到晚轮换。
- 中英互认（两个方向各一次）、听音选词义、听写均按轮练习；错题会继续进入本轮队列，直到答对才算完成，之后可手动“再练一轮”。
- 听写目前只选纯英文字母的单词。答题区按单词长度显示下划线，输入一个字母就替换一个下划线；删除和清空会恢复对应下划线。
- 听写题默认展示词义，不预填首字母。孩子可按需点击“给我提示”逐个查看开头字母线索，提示不会代替输入；至少保留最后一个字母不提示。错题重做会自动展示一个线索，再次答错则逐步增加。学习记录区分独立拼对与提示后拼对；提示后拼对仍需答对才能结束本轮，且仍列为需要复习，直到独立拼对。
- 三种练习答对后 1 秒、答错后 2 秒自动下一题，保留手动“下一题”。听音选词义、听写切题后 200ms 自动播放录音；手动播放取消本题待执行的自动播放。切换单元、模式、学习记录或页面进入后台时取消切题和自动播放定时器，避免后台跳题。
- 进度文案在基础题阶段显示 `基础题 x / 总题数`，错题阶段显示 `错题复习 · 待答对 N 题`；复习题再次答错时 N 不减少，答对后立即减少。
- 单词学习的“学习记录”按课程 ID 与单元存于浏览器 `localStorage`，记录看过的词、播放次数、首次正确率、完成轮次及尚未答对的待复习词。清除网站数据会清除记录；新增课程时应保持课程 ID 隔离。
- 刷新后恢复上次单元、页签和点读/单词视图。
- 点读教材图支持手机左右触摸、电脑鼠标左右拖动及触控板横向滑动切换当前单元的上一页、下一页；纵向滚动与点读热区仍可用。滑到本单元首尾页时停在边界，不会切到相邻单元；页码按钮与记忆的阅读位置同步更新。
- 首次打开先显示教材加载骨架，不会整册下载；窄屏顶部、学习按钮、紫色提示都不换行溢出。
- 在线点击顶部“离线下载”完成后断网刷新，随机打开不同单元页和播放音频仍可用；单独下载过的单元视频可离线播放和拖动，未下载的视频不标记为已离线。

## 8. 当前限制与下一位开发者的注意点

- 当前 UI 的年级下拉框只有“二年级 · 上册”一个选项；课程数据、音频根目录和脚本加载也以该课程为主。新增年级不是只复制资源，必须完成第 5F 节的多课程接入。
- `tools/generate-course-audio.mjs` 生成新课程时必须传 `--course`、`--units-root`；`tools/build-web-assets.mjs` 已经是跨课程、跨目录通用的。
- 旧的 `tools/generate-unit-1-audio.sh` 是历史脚本，速度为旧值且目录结构已过时；不要用于新内容。
- `resources/curricula/<课程ID>/source` 与 `resources/curricula/<课程ID>/pages/*.png` 现在按用户要求提交到 Git。它们不是网页运行时资源，网页只请求 WebP。
