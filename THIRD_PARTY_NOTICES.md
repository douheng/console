# PanShu Console 第三方来源

本项目基于 [KubeSphere Console v3.4.1](https://github.com/kubesphere/console/tree/v3.4.1) 修改。原项目代码适用 GNU AGPL v3，具体文件另有许可的按其原文执行。原作者的声明保留在相关文件中。上游项目未因此为本发行版提供担保或背书。

## Console 源码交付

上游文件中「version 3 or any later version」等授权继续有效。依赖以 [package.json](package.json) 和 [yarn.lock](yarn.lock) 为版本依据。发布时核对实际打包的 JavaScript、字体、图标和图片的授权，保留依赖中的 LICENSE、版权及归属文本。基础镜像和 Node.js 运行时另行核对。

## Roboto

Copyright 2011 Google Inc. All Rights Reserved.

[Roboto 字体](src/assets/fonts/Roboto)随附 [Apache License 2.0](src/assets/fonts/Roboto/LICENSE)。此许可仅适用于相应字体，不改变控制台的 AGPL 授权。

本文件是来源索引。发布者需按实际分发物附上各组件要求的许可全文、声明和对应源码或获取方式。依赖清单本身不能替代这些材料。

## 运行时和构建依赖

标准镜像的 /opt/kubesphere/console/DEPENDENCY-NOTICES.txt 记录安装的 npm 包版本、许可元数据以及随包提供的许可与归属文本。无许可文件的组件需要在发布前核实。该文件包含构建工具，不能据此认定所有依赖都进入了浏览器包。

## 锁定版本的许可补录

以下四个包的 package.json 缺少许可字段。构建脚本按包名和精确版本补录，并在 DEPENDENCY-NOTICES.txt 中附带许可文本。

| 包 | 许可 | 随包证据 |
|---|---|---|
| domutils 1.5.1 | BSD-2-Clause | LICENSE，Felix Böhm，两项再分发条件 |
| progress 1.1.8 | MIT | LICENSE，TJ Holowaychuk |
| only 0.0.2 | MIT | Readme.md 的 License 章节含全文 |
| humanize-number 0.0.2 | MIT | Readme.md 的 License 章节标注 MIT，component/humanize-number 未注明单独版权年份，另附 MIT 通用条款 |
