# QUADRO 搭建工坊

QUADRO 搭建工坊是一个本机运行的 3D 搭建工具。你可以编辑搭建方案，在方案库中切换、复制或导入导出方案，并为所有方案维护一份共享的套装和散件库存。

## 环境要求

- Node.js 22.12 或更新版本，建议使用官方 Node.js LTS 发行包及其自带的 npm。
- 支持 WebGL 的现代浏览器。
- 首次安装前端依赖需要访问 npm 仓库。构建完成后可离线运行。

## 安装与启动

首次克隆并启动：

```sh
git clone https://github.com/pDeathlok/Quadro.git
cd Quadro
npm --prefix frontend ci
npm --prefix frontend run build
node server.mjs
```

如果已克隆项目或通过 ZIP 下载源码，请在项目根目录直接执行两条 npm 命令和启动命令。

打开 [http://127.0.0.1:4317/](http://127.0.0.1:4317/)。终端中按 Ctrl+C 停止服务。macOS 上完成首次构建后，也可以双击 `启动工坊.command` 启动并打开浏览器。

服务固定监听 IPv4 回环地址 `127.0.0.1`，只接受来自本机的连接，并校验 HTTP Host。请直接使用本机地址访问。

## 配置和数据

| 环境变量 | 默认值 | 用途 |
| --- | --- | --- |
| `QUADRO_PORT` | `4317` | HTTP 端口 |
| `QUADRO_PLANS_DIR` | 项目根目录下的 `plans/` | 方案和共享库存目录。相对路径以启动命令的当前目录为基准。 |

例如，在 macOS 或 Linux 上使用端口 4320 和独立的数据目录：

```sh
QUADRO_PORT=4320 QUADRO_PLANS_DIR=./local-data node server.mjs
```

- 方案会自动保存为 `*.quadro.json`。共享库存位于同一目录的 `inventory.json`。
- 备份时复制整个数据目录。恢复时先停止服务，再把备份文件放回数据目录并重新启动。
- 仓库自带一份入门方案 `plans/starter.quadro.json`。如果要保留原始示例，请先在方案库中复制一份再编辑。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| `frontend/src/` | React 界面、Three.js 视口、零件目录和方案模型 |
| `frontend/package.json`、`frontend/package-lock.json` | 前端依赖和锁文件 |
| `frontend/dist/` | 本地生成的前端文件，由 Node 服务提供 |
| `server.mjs` | 本机 HTTP 服务和 API |
| `plan-store.mjs`、`inventory-store.mjs` | 方案与库存的文件读写 |
| `plans/` | 入门方案及默认的本机数据目录 |

## 开发与排查

- 修改前端源码后，运行 `npm --prefix frontend run build`，然后刷新页面。修改 Node 服务代码后，重启服务。
- 首页返回 404 时，请先运行前端构建。检查 [健康接口](http://127.0.0.1:4317/api/v1/health) 是否返回 `{"app":"quadro-workshop"}`。
- 端口被占用时，通过 `QUADRO_PORT` 指定其他端口，并在浏览器地址中使用相同的端口。
- 用 `npm --prefix frontend audit` 检查前端依赖的已知漏洞。

界面操作见 [使用说明](使用说明.md)。
