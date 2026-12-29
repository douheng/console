# 斗衡 Console 品牌化

斗衡控制台基于 KubeSphere 3.4 Console 开发。

## 品牌配置

`server/config.yaml` 的 `client` 节点提供以下默认值：

- `title`：斗衡，用于浏览器标题和平台名称。
- `logo`：`/assets/douheng-logo.svg`，浅色背景字标。
- `logoLight`：`/assets/douheng-logo-light.svg`，应用商店深色背景字标。
- `sourceUrl`：默认留空；发布时应配置为实际交付版本 Console 的对应源码获取地址。上游仓库不能代替斗衡修改版本的对应源码。

登录、确认登录、密码确认、平台信息和关于页面使用内置斗衡字标，顶部导航允许通过配置覆盖。SVG 字标已将文字转为路径。

浏览器图标及集群组件图标使用 `src/assets/douheng-icon.svg`。新增 SVG 会由现有生产构建复制到 `dist/assets`。

## 兼容范围

控制台与斗衡后端配套使用。算力、AI 和原生资源接口使用 douheng.cn 下的 API 组，核心命名空间为 `douheng-system`。上游 KubeSphere API 保留原有协议。旧集群需要先迁移自研资源和配置，单独替换控制台会导致部分接口无法访问。

支持页面保留明确标注的上游项目及文档资源，移除上游企业版、云服务和商业工单推广。配置中的历史 `supportLinks` 暂时保留，当前支持页面不再使用它们。斗衡自己的支持地址确定后再接入。

## 开源归属

保留原有 LICENSE 和文件版权声明。关于及支持页面说明基于 KubeSphere 二次开发；Console 继续遵循原有 GNU AGPL 条款。品牌修改不表示整个斗衡产品开源。

## 验收

安装项目依赖并构建后，检查登录、确认登录、密码确认、首页导航、应用商店、平台信息、关于、支持、终端和错误页。检查简体中文、繁体中文、英文以及其他启用语言，并确认登录与集群请求仍使用原有协议标识。

上线前配置实际 Console 对应源码入口，并核实部署挂载的配置没有覆盖品牌默认值。

## 本机 Docker 打包

构建与运行阶段统一使用当前官方 `node:alpine`，不依赖旧的 `console-base` 镜像。2026-12-07 已验证拉取版本为 Node 26.14.0 / Alpine 3.25.0。

在 Console 根目录执行（代理端口按本机配置调整）：

```powershell
$env:HTTP_PROXY = 'http://127.0.0.1:7897'
$env:HTTPS_PROXY = 'http://127.0.0.1:7897'
docker build --pull --build-arg HTTP_PROXY=http://host.docker.internal:7897 --build-arg HTTPS_PROXY=http://host.docker.internal:7897 -f build/Dockerfile.douheng -t dh-console:v1.0.0 .
```

命令行代理用于查询镜像仓库；容器内代理使用 `host.docker.internal` 访问 Windows 代理。构建代理参数不作为运行镜像的环境变量保留。无需代理的环境可以省略这两个构建参数及环境变量。

旧 HappyPack 已从构建配置移除，改用 Babel loader。Webpack 4 的部分 loader 仍使用 MD4 作为构建缓存键，因此仅构建命令启用 OpenSSL legacy provider；运行镜像不设置 `NODE_OPTIONS`。

构建使用 Yarn 1.22.22 和当前 `yarn.lock` 安装依赖。Node Sass 已替换为 Dart Sass，Webpack 更新到兼容当前 Node 的 4.47.0。新镜像不再包含 Node 14；这不代表旧项目的所有 npm 依赖已经完成安全升级，也不等于零漏洞。

运行端口为 `8000`。登录测试可映射到本机：

```powershell
docker run --rm -p 127.0.0.1:30880:8000 dh-console:v1.0.0
```

访问 `http://localhost:30880/login`。实际登录及平台操作仍需要可访问的 ks-apiserver，后端地址和其他部署配置按原有方式配置。

镜像内附带 LICENSE 和当前 Console 源码包，构建时将镜像中的默认 `sourceUrl` 设置为 `/public/douheng-console-source.tar.gz`。若部署时整体覆盖 `server/config.yaml`，应同时保留该入口或提供等效的对应源码地址。
