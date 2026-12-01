# 单元视频

本目录只放适合网页播放的发布版视频。原始视频先另存于项目外的教材资料目录；HEVC 视频转成 H.264/AAC，已有 H.264/AAC 的视频可以直接复制为发布版。视频多时可按 `videos/unit-1/` … `videos/unit-6/` 或 `videos/other/` 分类，在同目录的 `manifest.js` 中登记。例如：

```js
window.ENGLISH_UNIT_VIDEOS = {
  "unit-1": [
    { title: "Unit 1 视频", src: "./resources/curricula/<课程ID>/videos/unit1-web.mp4" }
  ]
};
```

同一单元可登记多条，顺序就是页面上的选择顺序。可选 `poster` 字段填写封面图路径。播放器使用浏览器原生控件，倍速选项以设备浏览器提供的菜单为准。初次播放按需加载；“单元视频”右侧的离线按钮只缓存当前单元的视频，顶部教材离线按钮不下载视频。视频文件及清单应随项目提交发布。推荐 MP4（H.264 视频、AAC 音频），以覆盖常见手机浏览器。更新已有视频时，在 `src` 后添加文件 SHA-256 前 8 位的 `?v=` 参数并重新生成离线清单。

本册六个原视频 `unit1.mp4` 至 `unit6.mp4` 已复制到项目外的家庭资料目录。项目的 `videos/` 只保留可发布的 `unit1-web.mp4` 至 `unit6-web.mp4`。其中 Unit 1、2 的原视频是 HEVC，已转为 H.264/AAC；Unit 3–6 的原视频本身已是 H.264/AAC，只需更名。今后遇到 HEVC，可用下面命令转换，然后把清单指向转换后的文件。更多步骤见 `docs/development-guide.md` 的视频章节：

```bash
ffmpeg -i input.mp4 -c:v libx264 -preset veryfast -crf 27 -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart output-web.mp4
```
