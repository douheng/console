# 斗衡 DouHeng 控制台

[官网](https://douheng.cn/) · [下载中心](https://douheng.cn/download/) · [使用文档](https://docs.douheng.cn/docs/) · [快速开始](https://docs.douheng.cn/docs/v1.0/start.html) · [核心仓库](https://github.com/douheng/douheng)

斗衡控制台是面向 Kubernetes 运维人员和 AI 工程师的 React Web 界面。可以在同一控制台切换集群、查看 GPU 和 NPU 的分配情况、部署推理服务，并追踪异常 Pod。控制台需要连接配套的斗衡 API 服务。

[English](README_en.md) · [版本记录](VERSIONS.md) · [路线图](ROADMAP.md) · [参与贡献](CONTRIBUTING.md)

[直接获取 AMD64 / ARM64 制品与校验清单](https://github.com/douheng/douheng#快速安装)

![斗衡推理演示](docs/images/inference.gif)

## 资源使用趋势

[![集群概览中的 CPU、内存和磁盘使用量及最近一小时趋势](docs/images/resource-trends.jpg)](https://docs.douheng.cn/docs/v1.0/analysis.html)

这张集群概览中，CPU 使用率为 8.44%，内存为 7%，磁盘为 63%。如果收到磁盘告警，先把时间范围切到告警发生时段，点击「刷新趋势」，再进入「资源分析」对比各节点。集群汇总值可能掩盖单个节点的容量压力。

| 想查什么 | 从哪里开始 |
| --- | --- |
| 哪个容器占用了加速卡？ | 进入[算力中心](https://docs.douheng.cn/docs/v1.0/capacity.html)，按设备型号找到节点，再核对单卡监控和容器归属 |
| 模型部署后能否响应请求？ | 在[模型推理](https://docs.douheng.cn/docs/v1.0/models.html)中核对服务状态，再通过对话或 API 验证返回内容 |
| 节点已就绪，为什么 Pod 仍在等待？ | 在[异常中心](https://docs.douheng.cn/docs/v1.0/diagnose.html)搜索 Pod，先看调度事件，再检查存储绑定和镜像拉取情况 |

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
