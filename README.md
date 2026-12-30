# 斗衡 DouHeng 控制台

[官网](https://douheng.cn/) · [使用文档](https://docs.douheng.cn/docs/) · [快速开始](https://docs.douheng.cn/docs/v1.0/start.html) · [核心仓库](https://github.com/douheng/douheng)

控制台提供多集群管理、容器应用、算力中心、模型推理和运维诊断。使用前请准备配套的斗衡 API 服务。

## 部署

| 环境 | KT Web 操作 |
| --- | --- |
| 尚无 Kubernetes | [新建集群](https://docs.douheng.cn/docs/v1.0/kt-web.html)，选择 Kubernetes 版本并勾选斗衡，配置节点、仓库和离线制品 |
| 已有 Kubernetes | [在已有集群上安装斗衡](https://docs.douheng.cn/docs/v1.0/existing.html)，核对集群上下文和节点，选择镜像来源及平台组件 |

安装后按[验收清单](https://docs.douheng.cn/docs/v1.0/verify.html)检查节点、控制台和可选监控组件。

## 从源码构建

在仓库根目录运行以下命令。独立运行镜像时，请先在服务端配置可访问的斗衡后端。

```sh
docker build -f build/Dockerfile.douheng -t dh-console:v1.0.0 .
```

详见[品牌配置与本地调试](docs/douheng-branding.md)。标准镜像的「关于」页提供本版对应源码。覆盖控制台配置时请保留对应源码获取入口。

## 来源与许可

基于 [KubeSphere Console v3.4.1](https://github.com/kubesphere/console/tree/v3.4.1) 开发，采用 [GNU AGPL v3](LICENSE)。原文件允许使用后续许可版本的条款继续有效。

[DouHeng Core](https://github.com/douheng/douheng) · [Installer](https://github.com/douheng/installer) · [项目仓库](https://github.com/douheng/console) · [版权](COPYRIGHT) · [归属声明](NOTICE) · [修改记录](MODIFICATIONS.md) · [第三方来源](THIRD_PARTY_NOTICES.md) · [许可范围](LICENSING.md) · [商业使用](COMMERCIAL.md) · [补充说明](SUPPLEMENT.md) · [品牌使用](TRADEMARK.md)
