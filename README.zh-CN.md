# one-plc

[English](./README.md) · **简体中文**

用 Node.js 采集冷库温度。每个测点从西门子 S7 数据块读取一个 REAL 值，解码为摄氏温度后写入 MySQL。无需设备即可运行离线示例，查看冷冻库、零度和冷藏库三种读数。

本项目从 S7-200 SMART 冷库采集原型中提取轮询逻辑，独立发布。示例全部使用模拟数据，未包含原现场配置、历史读数或原有 HTTP 服务。

## 运行离线示例

使用 Node.js 20.12 或更高版本。离线演示和测试无需安装依赖、配置账号或连接设备。

```sh
git clone https://github.com/OKFred/one-plc.git
cd one-plc
npm run demo
npm test
```

演示运行一轮，输出三条模拟读数。

```text
demo-a -18.25 °C
demo-b 0.00 °C
demo-c 3.25 °C
```

## 采集流程

1. [S7 适配器](./src/adapters.js) 按测点建立连接，从指定数据块读取四个字节，随后断开连接。对 PLC 只执行读取操作。
2. [轮询程序](./src/poll.js) 按大端格式解码 32 位浮点数，保留两位小数。0 °C 是有效读数，长度错误、非数值或无穷值会被拒绝。
3. 采集程序通过参数化 SQL 写入测点编号、UTC 采集时间和温度。[数据表](./schema.sql) 按测点和时间建立联合索引。
4. 某个测点读取或写入失败时，程序记录测点编号和失败阶段，继续处理其余测点。使用 `--repeat` 时，**本轮结束后**等待 60 秒再开始下一轮。失败的读数不会缓存或补传。

## 可选的设备接入

请在获得授权的测试环境中使用。离线示例会忽略本地设备和数据库配置。启用实机模式后，程序会读取已配置的设备，并**向 MySQL 写入数据**。

1. 执行 `npm install --no-save node-snap7@1.0.7 mysql2@3` 安装可选驱动。[S7 驱动](https://github.com/mathiask88/node-snap7) 是原生模块，需确认操作系统、Node.js 版本和编译工具链兼容。
2. 在测试数据库中执行 [schema.sql](./schema.sql)。将 [.env.example](./.env.example) 复制为 `.env`，填写四项 MySQL 配置。采集账号只需目标表的插入权限。
3. 将 [points.example.json](./points.example.json) 复制为 `points.local.json`，用测试设备确认过的参数替换示例地址和偏移量。这两份本地配置已由 Git 忽略，请勿强制提交。

| 字段 | 含义 |
| --- | --- |
| `id` | 测点唯一标识，由 1 到 64 个英文字母、数字、下划线或连字符组成 |
| `host` | PLC 的 IPv4 地址 |
| `rack`、`slot` | 控制器的机架号与插槽号 |
| `db`、`offset` | 数据块编号与字节偏移，指向以摄氏度表示的四字节 REAL 值 |

执行以下命令逐个读取所有测点。任一测点失败时，本轮结束后将返回非零退出码。

```sh
node --env-file=.env src/cli.js --live
```

如需持续轮询，在命令末尾加上 `--repeat`。按 Ctrl+C 后，程序会在当前测点处理完毕时退出。

## 验证范围

[离线测试](./test/poll.test.js) 覆盖读数解码、配置校验、连接释放、写入结果、单点故障隔离和轮询调度。测试使用模拟数据和替代接口。本公开版本尚未连接真实 PLC 或 MySQL 实例验证。
